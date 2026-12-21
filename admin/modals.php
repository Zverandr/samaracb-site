<?php
/* Служебные модалки: редакторы разделов и админ-панели.
   Отдаются только вошедшим — гостю скрипт пустой, поэтому служебной
   разметки нет ни в исходнике главной, ни в DOM постороннего.
   Подключается синхронным <script> до defer-скриптов: к моменту, когда
   app.js и редакторы разделов ищут элементы, они уже в документе. */
declare(strict_types=1);

require __DIR__ . '/../api/bootstrap.php';

session_start_once();

header('Content-Type: application/javascript; charset=utf-8');
header('Cache-Control: no-store, max-age=0');
header('X-Content-Type-Options: nosniff');

$signed = !empty($_SESSION['uid']) || isset($_COOKIE['dvz_remember']);
if (!$signed) {
    http_response_code(204);
    exit;
}

$html = <<<'DVZ_HTML'
<div class="modal records-modal" id="records-modal" hidden>
    <div class="modal-backdrop" data-close></div>
    <div class="modal-shell records-shell" role="dialog" aria-modal="true" aria-labelledby="records-heading">
      <button class="modal-close icon-btn" type="button" data-close aria-label="Закрыть управление записями">
        <svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>
      </button>

      <header class="records-head">
        <span class="eyebrow">Админ-панель</span>
        <h2 id="records-heading">Управление записями</h2>
        <p>Новости — в разделе «Новости», встречи — на главной и в ленте, материалы музея — в разделе «Музей», истории — в ЖЗЛ. Изменения сохраняются в этом браузере.</p>
          <p class="window-access is-admin"><svg class="icon" aria-hidden="true"><use href="#i-shield"/></svg>Это видит только администратор сайта</p>
      </header>

      <div class="records-tabs" role="tablist" aria-label="Разделы записей">
        <button class="records-tab is-active" type="button" role="tab" data-records-tab="news" aria-selected="true">Новости <span data-records-count="news">0</span></button>
        <button class="records-tab" type="button" role="tab" data-records-tab="events" aria-selected="false">События <span data-records-count="events">0</span></button>
        <button class="records-tab" type="button" role="tab" data-records-tab="museum" aria-selected="false">Музей <span data-records-count="museum">0</span></button>
        <button class="records-tab" type="button" role="tab" data-records-tab="callsigns" aria-selected="false">Позывные <span data-records-count="callsigns">0</span></button>
        <button class="records-tab" type="button" role="tab" data-records-tab="zhzl" aria-selected="false">ЖЗЛ <span data-records-count="zhzl">0</span></button>
      </div>

      <p class="records-where" id="records-where">Новости показываются в разделе «Новости».</p>

      <div class="records-toolbar">
        <label class="search records-search" for="records-search">
          <svg class="icon" aria-hidden="true"><use href="#i-search"/></svg>
          <input type="search" id="records-search" placeholder="Поиск по записям" autocomplete="off">
        </label>
        <button class="btn btn-primary btn-sm" type="button" id="records-add">
          <svg class="icon" aria-hidden="true"><use href="#i-plus"/></svg>
          <span>Добавить</span>
        </button>
      </div>

      <div class="records-list" id="records-list" role="tabpanel"></div>
      <p class="records-note">Демо-режим: все изменения хранятся локально и не отправляются на сервер.</p>
    </div>
  </div>

<div class="modal records-modal" id="registered-modal" hidden>
    <div class="modal-backdrop" data-close></div>
    <div class="modal-shell records-shell" role="dialog" aria-modal="true" aria-labelledby="registered-heading">
      <button class="modal-close icon-btn" type="button" data-close aria-label="Закрыть список зарегистрированных">
        <svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>
      </button>

      <header class="records-head">
        <span class="eyebrow">Админ-панель</span>
        <h2 id="registered-heading">Зарегистрированные на сайте</h2>
        <p>Новый участник регистрируется одной формой: строка реестра, учётная запись и визитка создаются сразу. Здесь — вход, права и данные уже созданных учётных записей.</p>
          <p class="window-access is-team"><svg class="icon" aria-hidden="true"><use href="#i-key"/></svg>Это видят администратор и редактор реестра</p>
      </header>

      <div class="records-toolbar">
        <label class="search records-search" for="registered-search">
          <svg class="icon" aria-hidden="true"><use href="#i-search"/></svg>
          <input type="search" id="registered-search" placeholder="Поиск по имени, позывному или почте" autocomplete="off">
        </label>
        <button class="btn btn-primary btn-sm" type="button" id="registered-add-btn">
          <svg class="icon" aria-hidden="true"><use href="#i-plus"/></svg>
          <span>Новый участник</span>
        </button>
        <button class="btn btn-ghost btn-sm" type="button" id="registered-show-cards">
          <svg class="icon" aria-hidden="true"><use href="#i-users"/></svg>
          <span>Показать карточки с доступом</span>
        </button>
      </div>

      <div class="records-list" id="registered-list" role="list"></div>
      <p class="records-note">Учётная запись создаётся в карточке участника. Удаление здесь закрывает вход на сайт, но не удаляет строку из реестра позывных.</p>
    </div>
  </div>

<div class="modal" id="record-editor-modal" hidden>
    <div class="modal-backdrop" data-close></div>
    <div class="modal-shell editor-shell" role="dialog" aria-modal="true" aria-labelledby="record-editor-heading">
      <button class="modal-close icon-btn" type="button" data-close aria-label="Закрыть редактор записи">
        <svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>
      </button>
      <form class="editor-form" id="record-editor-form" novalidate>
        <header class="editor-head">
          <span class="eyebrow" id="record-editor-eyebrow">Запись</span>
          <h2 id="record-editor-heading">Редактировать запись</h2>
          <p id="record-editor-intro">Заполните поля и сохраните изменения.</p>
          <p class="window-access is-admin"><svg class="icon" aria-hidden="true"><use href="#i-shield"/></svg>Это видит только администратор сайта</p>
        </header>
        <div id="record-editor-fields"></div>
        <div class="form-message" id="record-editor-error" role="alert" hidden></div>
        <div class="editor-actions">
          <button class="btn btn-ghost records-danger" type="button" id="record-editor-delete">Удалить</button>
          <button class="btn btn-ghost" type="button" data-close>Отмена</button>
          <button class="btn btn-primary" type="submit" id="record-editor-submit">
            <svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>
            Сохранить
          </button>
        </div>
      </form>
    </div>
  </div>

<div class="modal" id="user-editor-modal" hidden>
    <div class="modal-backdrop" data-close></div>
    <div class="modal-shell editor-shell editor-shell--sm" role="dialog" aria-modal="true" aria-labelledby="user-editor-heading">
      <button class="modal-close icon-btn" type="button" data-close aria-label="Закрыть редактор пользователя">
        <svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>
      </button>
      <form class="editor-form" id="user-editor-form" novalidate>
        <header class="editor-head">
          <span class="eyebrow">Пользователи</span>
          <h2 id="user-editor-heading">Новый пользователь</h2>
          <p id="user-editor-intro">Создайте учётную запись и отметьте права.</p>
          <p class="window-access is-team"><svg class="icon" aria-hidden="true"><use href="#i-key"/></svg>Это видят администратор и редактор реестра</p>
        </header>
        <div class="field-row">
          <label class="field" for="user-editor-name">
            <span>Имя <em>*</em></span>
            <input type="text" id="user-editor-name" autocomplete="off" placeholder="Иван Петров">
          </label>
          <label class="field" for="user-editor-callsign">
            <span>Гражданский позывной <em>*</em></span>
            <input type="text" id="user-editor-callsign" autocomplete="off" placeholder="R4HXX">
          </label>
        </div>
        <div class="field-row">
          <label class="field" for="user-editor-radio">
            <span>Радиолюбительский позывной</span>
            <input type="text" id="user-editor-radio" maxlength="24" autocomplete="off" placeholder="R4HXX">
          </label>
          <label class="field" for="user-editor-email">
            <span>Почтовый ящик <em>*</em></span>
            <input type="email" id="user-editor-email" autocomplete="off" placeholder="call@example.ru">
          </label>
        </div>
        <label class="field" for="user-editor-position">
          <span>Должность в клубе</span>
          <input type="text" id="user-editor-position" maxlength="80" autocomplete="off" placeholder="Например, председатель президиума">
        </label>
        <label class="field" for="user-editor-bio">
          <span>Дополнительная информация <em>до 600 символов</em></span>
          <textarea id="user-editor-bio" rows="4" maxlength="600" placeholder="О себе, QTH, аппаратура, диапазоны, удобное время для связи."></textarea>
          <small class="field-hint vc-counter"><span id="user-editor-bio-count">0</span> / 600</small>
          <small class="field-hint">Телефон в визитке не указываем — для связи используйте почтовый ящик.</small>
        </label>
        <div class="field-row">
          <label class="field" for="user-editor-login">
            <span>Логин</span>
            <input type="text" id="user-editor-login" maxlength="64" autocomplete="off" placeholder="По умолчанию — гражданский позывной">
            <small class="field-hint">Участник входит по логину, гражданскому или радиолюбительскому позывному. Для администратора логин — почтовый ящик.</small>
          </label>
          <label class="field" for="user-editor-password">
            <span id="user-editor-password-label">Пароль <em>*</em></span>
            <input type="password" id="user-editor-password" autocomplete="new-password" placeholder="Минимум 8 символов, буквы и цифра">
            <small class="field-hint">Не короче 8 символов, с буквами и цифрой; не должен повторять логин или позывной.</small>
          </label>
        </div>
        <section class="editor-access" aria-labelledby="user-editor-rights-title">
          <h3 id="user-editor-rights-title">Права</h3>
          <p class="user-role-mode">Режим: <strong id="user-editor-role-mode">Участник клуба — без особых прав</strong></p>
          <label class="check-row" for="user-editor-leader">
            <input type="checkbox" id="user-editor-leader">
            <span><strong>Руководитель клуба</strong> — доступ к разделу «Руководство клуба» и закрытым новостям.</span>
          </label>
          <label class="check-row" for="user-editor-editor">
            <input type="checkbox" id="user-editor-editor">
            <span><strong>Редактор</strong> — может добавлять новости и позывные.</span>
          </label>
          <label class="check-row" for="user-editor-extended">
            <input type="checkbox" id="user-editor-extended">
            <span><strong>Дать доступ к расширенной информации о позывных</strong> — участник увидит радиолюбительские позывные, почту, должность и дополнительные сведения в карточках.</span>
          </label>
          <label class="check-row" for="user-editor-admin">
            <input type="checkbox" id="user-editor-admin">
            <span><strong>Администратор</strong> — полный доступ: записи, пользователи и их права.</span>
          </label>
          <span class="user-rights-hint" id="user-editor-admin-hint" hidden>Со своей учётной записи права администратора снять нельзя.</span>
        </section>
        <div class="form-message" id="user-editor-error" role="alert" hidden></div>
        <div class="editor-actions">
          <button class="btn btn-ghost" type="button" id="user-editor-card" hidden>
            <svg class="icon" aria-hidden="true"><use href="#i-user"/></svg>
            Визитка
          </button>
          <button class="btn btn-ghost records-danger" type="button" id="user-editor-delete" hidden>Удалить</button>
          <button class="btn btn-ghost" type="button" data-close>Отмена</button>
          <button class="btn btn-primary" type="submit" id="user-editor-submit">
            <svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>
            Создать пользователя
          </button>
        </div>
      </form>
    </div>
  </div>

<div class="modal" id="member-new-modal" hidden>
    <div class="modal-backdrop" data-close></div>
    <div class="modal-shell editor-shell editor-shell--sm member-new-shell" role="dialog" aria-modal="true" aria-labelledby="member-new-heading">
      <button class="modal-close icon-btn" type="button" data-close aria-label="Закрыть регистрацию участника">
        <svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>
      </button>
      <button class="modal-close icon-btn member-new-expand" type="button" id="member-new-expand" aria-label="Развернуть на весь экран" title="Развернуть на весь экран" aria-pressed="false">
        <svg class="icon member-new-expand-icon member-new-expand-icon--expand" aria-hidden="true"><use href="#i-expand"/></svg>
        <svg class="icon member-new-expand-icon member-new-expand-icon--collapse" aria-hidden="true"><use href="#i-collapse"/></svg>
      </button>
      <form class="editor-form member-new-form" id="member-new-form" novalidate>
        <header class="editor-head">
          <span class="eyebrow" id="member-new-eyebrow">Новый участник</span>
          <h2 id="member-new-heading">Зарегистрировать участника</h2>
          <p id="member-new-intro">Одна форма создаёт строку реестра, учётную запись и визитку. Результат появится сразу после сохранения.</p>
          <p class="window-access is-team">
            <svg class="icon" aria-hidden="true"><use href="#i-key"/></svg>
            Это видят администратор и редактор реестра
          </p>
        </header>

        <div class="member-new-grid">
        <div class="member-new-col member-new-col--photo">
        <div class="member-new-id" id="member-new-id" hidden>
          <span>ID участника в базе</span>
          <strong id="member-new-id-value"></strong>
        </div>

        <div class="member-new-photo">
          <img class="member-new-photo-img" id="member-new-photo-preview" src="assets/card-example.png" alt="Фото участника" width="216" height="216">
          <div class="member-new-photo-body">
            <div class="member-new-photo-actions">
              <button class="btn btn-ghost btn-sm" type="button" id="member-new-photo-btn">
                <svg class="icon" aria-hidden="true"><use href="#i-user"/></svg>
                Загрузить фото
              </button>
              <button class="btn btn-ghost btn-sm" type="button" id="member-new-photo-remove" hidden>Убрать</button>
            </div>
            <small class="member-new-photo-hint" id="member-new-photo-hint">JPEG, PNG или WebP. Квадрат 200×200, не больше 150 КБ.</small>
            <input type="file" id="member-new-photo" accept="image/jpeg,image/png,image/webp" hidden>
          </div>
        </div>
        </div>

        <div class="member-new-col">
        <div class="field-row">
          <label class="field" for="member-new-callsign">
            <span>Гражданский позывной <em>*</em></span>
            <input type="text" id="member-new-callsign" maxlength="40" autocomplete="off" placeholder="Например, Маяк">
          </label>
          <label class="field" for="member-new-radio">
            <span>Радиолюбительский позывной</span>
            <input type="text" id="member-new-radio" maxlength="24" autocomplete="off" placeholder="Например, R4HXX">
          </label>
        </div>

        <label class="field" for="member-new-name">
          <span>Имя <em>*</em></span>
          <input type="text" id="member-new-name" maxlength="120" autocomplete="off" placeholder="Иван Петров">
        </label>

        <label class="field" for="member-new-position">
          <span>Должность в клубе</span>
          <input type="text" id="member-new-position" maxlength="80" autocomplete="off" placeholder="Например, заместитель председателя президиума">
        </label>

        </div>

        <div class="member-new-col">
        <section class="editor-access member-new-login" aria-labelledby="member-new-login-title">
          <h3 id="member-new-login-title">Регистрация на сайте <span class="member-new-badge" id="member-new-account-badge" hidden></span></h3>
          <div class="field-row">
            <label class="field" for="member-new-email">
              <span>Почтовый ящик (логин) <em>*</em></span>
              <input type="email" id="member-new-email" maxlength="190" autocomplete="username" placeholder="name@example.ru">
            </label>
            <label class="field" for="member-new-login">
              <span>Логин</span>
              <input type="text" id="member-new-login" maxlength="190" autocomplete="username" readonly placeholder="Заполнится почтовым ящиком">
            </label>
          </div>
          <div class="member-new-pass-row">
            <label class="field" for="member-new-password">
              <span>Пароль <em id="member-new-password-required">*</em></span>
              <input type="password" id="member-new-password" autocomplete="new-password" placeholder="Минимум 8 символов, буквы и цифра">
            </label>
            <div class="member-new-reset" id="member-new-reset" hidden>
              <button class="btn btn-ghost btn-sm" type="button" id="member-new-reset-btn">
                <svg class="icon" aria-hidden="true"><use href="#i-send"/></svg>
                Сбросить пароль и отправить его на почту участнику
              </button>
            </div>
          </div>
          <p class="field-hint" id="member-new-password-hint">Логин — почтовый ящик участника. Пароль администратор задаёт вручную и передаёт участнику.</p>
          <p class="member-new-reset-status" id="member-new-reset-status" role="status"></p>
        </section>

        <div class="field-row">
          <label class="field" for="member-new-date">
            <span>Дата регистрации в клубе</span>
            <input type="text" id="member-new-date" autocomplete="off" placeholder="ГГГГ.ММ.ДД">
          </label>
          <label class="field" for="member-new-roundtable">
            <span>Участие в круглых столах</span>
            <select id="member-new-roundtable">
              <option value="">Не указано</option>
              <option value="yes">Да</option>
              <option value="rare">Редко</option>
              <option value="no">Нет</option>
            </select>
          </label>
        </div>

        <label class="field" for="member-new-bio">
          <span>Дополнительная информация <em>до 600 символов</em></span>
          <textarea id="member-new-bio" rows="3" maxlength="600" placeholder="О себе, QTH, аппаратура, диапазоны — коротко."></textarea>
        </label>
        </div>

        <div class="member-new-col">
        <section class="editor-access member-new-links" aria-labelledby="member-new-links-title">
          <h3 id="member-new-links-title">Прошлые позывные и ссылки</h3>
          <div class="field-row">
            <label class="field" for="member-new-radio-prev">
              <span>Предыдущий позывной</span>
              <input type="text" id="member-new-radio-prev" maxlength="24" autocomplete="off" placeholder="Например, R4HXX">
            </label>
            <label class="field" for="member-new-vk">
              <span>ВКонтакте</span>
              <input type="text" id="member-new-vk" maxlength="200" autocomplete="off" placeholder="https://vk.com/…">
            </label>
          </div>
          <div class="field-row">
            <label class="field" for="member-new-telegram">
              <span>Telegram</span>
              <input type="text" id="member-new-telegram" maxlength="200" autocomplete="off" placeholder="@nickname или ссылка">
            </label>
            <label class="field" for="member-new-website">
              <span>Сайт</span>
              <input type="text" id="member-new-website" maxlength="200" autocomplete="off" placeholder="https://…">
            </label>
          </div>
        </section>

        <section class="editor-access member-new-access" aria-labelledby="member-new-access-title">
          <h3 id="member-new-access-title">Отметки и права</h3>
          <label class="check-row" for="member-new-leader" data-member-role-field>
            <input type="checkbox" id="member-new-leader">
            <span><strong>Руководитель клуба</strong> — эмблема в реестре, доступ к руководству и новостям.</span>
          </label>
          <label class="check-row" for="member-new-active">
            <input type="checkbox" id="member-new-active">
            <span><strong>Активный участник</strong> — отметка в выгрузке реестра.</span>
          </label>
          <label class="check-row" for="member-new-editor" data-member-role-field>
            <input type="checkbox" id="member-new-editor">
            <span><strong>Редактор новостей</strong> — пишет новости и правит старые публикации.</span>
          </label>
          <label class="check-row" for="member-new-callsigns" data-member-role-field>
            <input type="checkbox" id="member-new-callsigns">
            <span><strong>Редактор базы позывных</strong> — ведёт реестр и учётные записи участников.</span>
          </label>
          <label class="check-row" for="member-new-site" data-member-role-field>
            <input type="checkbox" id="member-new-site">
            <span><strong>Пользователь сайта</strong> — смотрит новости и ставит лайки без клубных прав.</span>
          </label>
          <label class="check-row" for="member-new-extended" data-member-role-field>
            <input type="checkbox" id="member-new-extended">
            <span><strong>Расширенный доступ</strong> — видит радиопозывные, почту и должности в карточках.</span>
          </label>
        </section>
        </div>
        </div>

        <div class="form-message" id="member-new-error" role="alert" hidden></div>
        <div class="editor-actions member-new-actions">
          <button class="btn btn-ghost" type="button" id="member-new-visit" title="Показать визитку" hidden>
            <svg class="icon" aria-hidden="true"><use href="#i-arrow-up-right"/></svg>
            Визитка
          </button>
          <div class="member-new-actions-main">
            <button class="btn btn-ghost records-danger" type="button" id="member-new-delete" title="Удалить карточку" hidden>
              <svg class="icon" aria-hidden="true"><use href="#i-trash"/></svg>
              Удалить
            </button>
            <button class="btn btn-ghost" type="button" data-close>Отмена</button>
            <button class="btn btn-primary" type="submit" id="member-new-submit">
              <svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>
              Сохранить
            </button>
          </div>
        </div>
      </form>

      <div class="member-new-success" id="member-new-success" hidden>
        <span class="member-new-success-icon" aria-hidden="true">
          <svg class="icon"><use href="#i-check"/></svg>
        </span>
        <span class="eyebrow">Готово</span>
        <h2 id="member-new-success-heading">Участник зарегистрирован</h2>
        <p class="member-new-success-lead">
          <strong id="member-new-success-name"></strong>
          <span id="member-new-success-sign"></span>
        </p>
        <ul class="member-new-success-list" role="list">
          <li>
            <svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>
            <span><strong>Строка реестра</strong><small>Появилась в «Участниках клуба»</small></span>
          </li>
          <li>
            <svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>
            <span><strong>Учётная запись</strong><small id="member-new-success-login"></small></span>
          </li>
          <li>
            <svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>
            <span><strong>Визитка</strong><small id="member-new-success-card"></small></span>
          </li>
        </ul>
        <p class="member-new-success-warn" id="member-new-success-warn" hidden></p>
        <div class="member-new-success-actions">
          <a class="btn btn-primary" href="#" id="member-new-open-card" target="_blank" rel="noopener">
            <svg class="icon" aria-hidden="true"><use href="#i-arrow-up-right"/></svg>
            Открыть визитку
          </a>
          <button class="btn btn-ghost" type="button" id="member-new-open-registry">
            <svg class="icon" aria-hidden="true"><use href="#i-list"/></svg>
            Показать в реестре
          </button>
          <button class="btn btn-ghost" type="button" id="member-new-again">Добавить ещё</button>
        </div>
      </div>
    </div>
  </div>

<div class="modal" id="card-editor-modal" hidden>
    <div class="modal-backdrop" data-close></div>
    <div class="modal-shell editor-shell" role="dialog" aria-modal="true" aria-labelledby="card-editor-heading">
      <button class="modal-close icon-btn" type="button" data-close aria-label="Закрыть редактор карточки">
        <svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>
      </button>
      <form class="editor-form" id="card-editor-form" novalidate>
        <header class="editor-head">
          <span class="eyebrow">Карточка участника</span>
          <h2 id="card-editor-heading">Карточка участника</h2>
          <p id="card-editor-intro">Фото обрезается по центру до 200×200 и сжимается до 150 КБ. Карточка открывается в папке users/ с позывным.</p>
          <p class="window-access is-admin"><svg class="icon" aria-hidden="true"><use href="#i-shield"/></svg>Это видит только администратор сайта</p>
        </header>
        <input type="hidden" id="card-editor-key">
        <input type="hidden" id="card-editor-email">

        <div class="vc-photo-editor" id="card-editor-photo-block">
          <div class="vc-photo-preview" id="card-editor-preview" aria-hidden="true"></div>
          <div class="vc-photo-controls">
            <span class="vc-field-label">Фото 200×200</span>
            <div class="vc-photo-actions">
              <label class="btn btn-ghost btn-sm vc-file-btn" for="card-editor-photo">
                <svg class="icon" aria-hidden="true"><use href="#i-image"/></svg>
                Выбрать фото
              </label>
              <input class="vc-file-input" type="file" id="card-editor-photo" accept="image/jpeg,image/png,image/webp">
              <button class="btn btn-ghost btn-sm" type="button" id="card-editor-photo-remove">Убрать</button>
            </div>
            <small class="field-hint" id="card-editor-photo-hint">JPEG, PNG или WebP. Квадрат 200×200, не больше 150 КБ.</small>
          </div>
        </div>

        <div class="field-row">
          <label class="field" for="card-editor-name">
            <span>Имя</span>
            <input type="text" id="card-editor-name" maxlength="120" autocomplete="off" placeholder="Имя и фамилия">
          </label>
          <label class="field" for="card-editor-call">
            <span>Гражданский позывной <em>*</em></span>
            <input type="text" id="card-editor-call" maxlength="80" autocomplete="off" placeholder="Например, Пример">
          </label>
        </div>

        <div class="field-row">
          <label class="field" id="card-editor-radio-field" for="card-editor-radio">
            <span>Радиолюбительский позывной (активный)</span>
            <input type="text" id="card-editor-radio" maxlength="24" autocomplete="off" placeholder="Например, R4HXX">
          </label>
          <label class="field" for="card-editor-radio-prev">
            <span>Прошлый радиолюбительский позывной</span>
            <input type="text" id="card-editor-radio-prev" maxlength="24" autocomplete="off" placeholder="Если был раньше">
          </label>
        </div>

        <div class="field-row">
          <label class="field" for="card-editor-joined">
            <span>Дата регистрации в клубе</span>
            <input type="text" id="card-editor-joined" autocomplete="off" placeholder="ГГГГ.ММ.ДД">
          </label>
          <label class="field" for="card-editor-position">
            <span>Должность в клубе</span>
            <input type="text" id="card-editor-position" maxlength="80" autocomplete="off" placeholder="Если нет — «Участник Дивизиона»">
          </label>
        </div>

        <label class="vc-check" for="card-editor-sk">
          <input type="checkbox" id="card-editor-sk">
          <span><strong>SK</strong> — Silent Key. Памятная отметка об участнике.</span>
        </label>

        <div class="field-row">
          <label class="field" for="card-editor-mail">
            <span>Почтовый ящик</span>
            <input type="email" id="card-editor-mail" maxlength="80" autocomplete="off" placeholder="name@example.ru">
          </label>
          <label class="field" for="card-editor-vk">
            <span>ВКонтакте</span>
            <input type="url" id="card-editor-vk" maxlength="200" autocomplete="off" placeholder="https://vk.com/…">
          </label>
        </div>

        <div class="field-row">
          <label class="field" for="card-editor-telegram">
            <span>Telegram</span>
            <input type="text" id="card-editor-telegram" maxlength="200" autocomplete="off" placeholder="@nickname или ссылка">
          </label>
          <label class="field" for="card-editor-website">
            <span>Сайт</span>
            <input type="url" id="card-editor-website" maxlength="200" autocomplete="off" placeholder="https://…">
          </label>
        </div>

        <label class="field" for="card-editor-bio">
          <span>Свободная информация <em>до 600 символов</em></span>
          <textarea id="card-editor-bio" rows="4" maxlength="600" placeholder="О себе, QTH, аппаратура, диапазоны, удобное время для связи."></textarea>
          <small class="field-hint vc-counter"><span id="card-editor-bio-count">0</span> / 600</small>
          <small class="field-hint">Телефон в карточке не указываем — для связи используйте почтовый ящик.</small>
        </label>

        <p class="vc-path" id="card-editor-path" hidden></p>
        <div class="form-message" id="card-editor-error" role="alert" hidden></div>
        <div class="editor-actions">
          <button class="btn btn-ghost vc-danger" type="button" id="card-editor-delete" hidden>Удалить карточку</button>
          <button class="btn btn-ghost" type="button" data-close>Отмена</button>
          <button class="btn btn-primary" type="submit" id="card-editor-submit">
            <svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>
            Сохранить карточку
          </button>
        </div>
      </form>
    </div>
  </div>

<div class="modal" id="news-editor-modal" hidden>
    <div class="modal-backdrop" data-close></div>
    <div class="modal-shell editor-shell" role="dialog" aria-modal="true" aria-labelledby="news-editor-heading">
      <button class="modal-close icon-btn" type="button" data-close aria-label="Закрыть редактор новости">
        <svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>
      </button>
      <form class="editor-form" id="news-editor-form" novalidate>
        <header class="editor-head">
          <span class="eyebrow">Админ-панель</span>
          <h2 id="news-editor-heading">Новая новость</h2>
          <p id="news-editor-intro">Материал сразу появится в ленте. Фотографии сохраняются в этом браузере.</p>
          <p class="window-access is-team"><svg class="icon" aria-hidden="true"><use href="#i-key"/></svg>Это видят администратор, руководство и редактор новостей</p>
        </header>
        <input type="hidden" id="news-editor-id">

        <div class="field-row">
          <label class="field">
            <span>Заголовок <em>*</em></span>
            <input type="text" id="news-editor-title" placeholder="О чём материал" maxlength="140" required>
          </label>
          <label class="field">
            <span>Дата <em>*</em></span>
            <input type="date" id="news-editor-date" required>
          </label>
        </div>

        <div class="field-row">
          <label class="field">
            <span>Раздел сайта <em>*</em></span>
            <select id="news-editor-section" required>
              <option value="news">Новости</option>
              <option value="home">Главная</option>
              <option value="about">О клубе</option>
              <option value="museum">Музей</option>
              <option value="zhzl">ЖЗЛ</option>
              <option value="frequencies">Частоты</option>
              <option value="callsigns">Позывные</option>
              <option value="join">Вступить</option>
            </select>
            <small class="field-hint">Новость будет относиться к выбранному разделу.</small>
          </label>
          <label class="field">
            <span>Рубрика</span>
            <select id="news-editor-category">
              <option value="efir">Эфир</option>
              <option value="events">Встречи</option>
              <option value="club">Клуб</option>
              <option value="reports">Отчёты</option>
            </select>
          </label>
        </div>

        <section class="editor-access" aria-labelledby="news-editor-access-title">
          <h3 id="news-editor-access-title">Доступ к новости</h3>
          <label class="check-row" for="news-editor-members">
            <input type="checkbox" id="news-editor-members">
            <span><strong>Только для авторизованных</strong> — гости увидят карточку, но прочитать новость смогут после входа.</span>
          </label>
          <label class="check-row" for="news-editor-leaders">
            <input type="checkbox" id="news-editor-leaders">
            <span><strong>Только для руководителей клуба</strong> — доступ получат только отмеченные руководители и администратор.</span>
          </label>
        </section>

        <label class="field">
          <span>Краткое описание</span>
          <input type="text" id="news-editor-excerpt" placeholder="Пара строк для карточки" maxlength="240">
        </label>

        <label class="field">
          <span>Текст новости</span>
          <textarea id="news-editor-body" rows="9" placeholder="Основной текст. Enter — новая строка, пустая строка — новый абзац. Ссылки станут кликабельными."></textarea>
          <small class="field-hint">Пустая строка разделяет абзацы. Форматирование исходных материалов заменится обычным текстом.</small>
        </label>

        <section class="editor-links" aria-labelledby="news-editor-links-title">
          <div class="editor-links-head">
            <h3 id="news-editor-links-title">Видео и источник</h3>
            <p>Ссылку на ролик можно заменить или очистить. Обложка видео необязательна.</p>
          </div>
          <div class="field-row">
            <label class="field">
              <span>Ссылка на видео</span>
              <input type="text" id="news-editor-video" placeholder="https://vk.com/video-..." inputmode="url" autocomplete="off">
            </label>
            <label class="field">
              <span>Обложка видео</span>
              <input type="text" id="news-editor-poster" placeholder="content/news/…/photos/poster.jpg или https://…" inputmode="url" autocomplete="off">
            </label>
          </div>
          <label class="field">
            <span>Ссылка на источник</span>
            <input type="text" id="news-editor-source" placeholder="https://samaracb.ru/novosti/..." inputmode="url" autocomplete="off">
          </label>
        </section>

        <section class="editor-photos" aria-labelledby="news-editor-photos-title">
          <div class="editor-photos-head">
            <div>
              <h3 id="news-editor-photos-title">Фотографии</h3>
              <p>До 4 штук, первая станет обложкой. Перетаскивайте фото мышкой, чтобы изменить порядок.</p>
            </div>
            <label class="upload-btn" id="news-editor-upload">
              <svg class="icon" aria-hidden="true"><use href="#i-image"/></svg>
              <span>Загрузить фото</span>
              <input type="file" id="news-editor-files" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden>
            </label>
          </div>
          <div class="editor-photo-grid" id="news-editor-photos"></div>
          <div class="editor-photos-empty" id="news-editor-photos-empty">Пока без фотографий. Можно сохранить и текстовую новость.</div>
        </section>

        <section class="editor-photos editor-media" aria-labelledby="news-editor-media-title">
          <div class="editor-photos-head">
            <div>
              <h3 id="news-editor-media-title">Аудио, видео и PDF</h3>
              <p>До 4 файлов. Аудио — до 100 МБ, PDF — до 25 МБ, видео — до 100 МБ.</p>
            </div>
            <label class="upload-btn" id="news-editor-media-upload">
              <svg class="icon" aria-hidden="true"><use href="#i-paperclip"/></svg>
              <span>Добавить файл</span>
              <input type="file" id="news-editor-media-files" accept="audio/*,video/*,application/pdf,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.flac,.mp4,.m4v,.webm,.ogv,.mov,.pdf" multiple hidden>
            </label>
          </div>
          <div class="editor-media-list" id="news-editor-media-list"></div>
          <div class="editor-photos-empty" id="news-editor-media-empty">Пока без вложений. Можно добавить аудиозапись, видеоролик или PDF.</div>
          <p class="editor-folder" id="news-editor-folder" hidden></p>
        </section>

        <div class="form-message" id="news-editor-error" role="alert" hidden></div>
        <div class="editor-actions">
          <button class="btn btn-ghost records-danger" type="button" id="news-editor-delete" hidden>Удалить новость</button>
          <button class="btn btn-ghost" type="button" data-close>Отмена</button>
          <button class="btn btn-primary" type="submit" id="news-editor-submit">
            <svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>
            Сохранить новость
          </button>
        </div>
      </form>
    </div>
  </div>

<div class="modal" id="callsign-editor-modal" hidden>
    <div class="modal-backdrop" data-close></div>
    <div class="modal-shell editor-shell editor-shell--sm" role="dialog" aria-modal="true" aria-labelledby="callsign-editor-heading">
      <button class="modal-close icon-btn" type="button" data-close aria-label="Закрыть редактор позывного">
        <svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>
      </button>
      <form class="editor-form" id="callsign-editor-form" novalidate>
        <header class="editor-head">
          <span class="eyebrow">Реестр</span>
          <h2 id="callsign-editor-heading">Новый позывной</h2>
          <p>Дата показывается на сайте в формате ГГГГ.ММ.ДД.</p>
          <p class="window-access is-team"><svg class="icon" aria-hidden="true"><use href="#i-key"/></svg>Это видят администратор и редактор реестра</p>
        </header>
        <input type="hidden" id="callsign-editor-id">

        <div class="field-row">
          <label class="field">
            <span>Гражданский позывной <em>*</em></span>
            <input type="text" id="callsign-editor-sign" placeholder="Например, Маяк" maxlength="40" required>
          </label>
          <label class="field">
            <span>Имя</span>
            <input type="text" id="callsign-editor-name" placeholder="Имя корреспондента" maxlength="60">
          </label>
        </div>

        <div class="field-row">
          <label class="field">
            <span>Почтовый ящик</span>
            <input type="email" id="callsign-editor-email" placeholder="name@example.ru" maxlength="80" autocomplete="off">
          </label>
          <label class="field">
            <span>Радиолюбительский позывной</span>
            <input type="text" id="callsign-editor-radio" placeholder="Например, R4HXX" maxlength="24" autocomplete="off">
          </label>
        </div>

        <label class="field" for="callsign-editor-position" id="callsign-editor-position-field">
          <span>Должность в клубе</span>
          <input type="text" id="callsign-editor-position" placeholder="Например, председатель президиума" maxlength="80" autocomplete="off">
        </label>

        <div id="callsign-editor-admin-fields">
        <label class="field" for="callsign-editor-roundtable">
          <span>Участие в круглых столах</span>
          <select id="callsign-editor-roundtable">
            <option value="">Не указано</option>
            <option value="yes">Да</option>
            <option value="rare">Редко</option>
            <option value="no">Нет</option>
          </select>
        </label>

        <label class="field">
          <span>Дата регистрации в клубе</span>
          <input type="text" id="callsign-editor-date" placeholder="ГГГГ.ММ.ДД" autocomplete="off">
        </label>

        <label class="check-row check-row--sk" id="callsign-editor-sk-row">
          <input type="checkbox" id="callsign-editor-sk">
          <span><strong>SK</strong> — Silent Key, память о радисте</span>
        </label>
        <label class="check-row check-row--leader" id="callsign-editor-leader-row">
          <input type="checkbox" id="callsign-editor-leader">
          <span><strong>Руководство клуба</strong> — эмблема рядом с позывным и фильтр «Руководство»</span>
        </label>
        <label class="check-row check-row--active" id="callsign-editor-active-row">
          <input type="checkbox" id="callsign-editor-active">
          <span><strong>Активный участник</strong> — отметка в выгрузке реестра (Excel, JSON, YAML)</span>
        </label>
        </div>

        <section class="callsign-access" id="callsign-editor-access" hidden aria-labelledby="callsign-editor-access-title">
          <div class="callsign-access-head">
            <h3 class="callsign-card-row-title" id="callsign-editor-access-title">Учётная запись на сайте</h3>
            <span class="callsign-access-state" id="callsign-editor-access-state">Нет учётной записи</span>
          </div>

          <div class="callsign-access-actions">
            <button class="btn btn-ghost btn-sm" type="button" id="callsign-editor-access-save">
              <svg class="icon" aria-hidden="true"><use href="#i-key"/></svg>
              <span id="callsign-editor-access-save-label">Зарегистрировать участника</span>
            </button>
            <a class="btn btn-ghost btn-sm" href="#users" id="callsign-editor-card-open" target="_blank" rel="noopener" hidden>
              <svg class="icon" aria-hidden="true"><use href="#i-arrow-up-right"/></svg>
              Открыть карточку
            </a>
          </div>
          <small class="field-hint" id="callsign-editor-access-hint"></small>
        </section>

        <div class="form-message" id="callsign-editor-error" role="alert" hidden></div>
        <div class="editor-actions">
          <button class="btn btn-ghost" type="button" data-close>Отмена</button>
          <button class="btn btn-primary" type="submit" id="callsign-editor-submit">
            <svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>
            Сохранить позывной
          </button>
        </div>
      </form>
    </div>
  </div>

<div class="modal" id="mu-editor" hidden>
    <div class="modal-backdrop" data-mu-close></div>
    <div class="modal-shell editor-shell" role="dialog" aria-modal="true" aria-labelledby="mu-editor-heading">
      <button class="modal-close icon-btn" type="button" data-mu-close aria-label="Закрыть редактор музея">
        <svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>
      </button>
      <form class="editor-form" id="mu-editor-form" novalidate>
        <header class="editor-head">
          <span class="eyebrow" id="mu-editor-eyebrow">Админ-панель</span>
          <h2 id="mu-editor-heading">Редактировать запись</h2>
          <p id="mu-editor-intro">Изменения сохранятся в этом браузере и сразу появятся на странице музея.</p>
          <p class="window-access is-admin"><svg class="icon" aria-hidden="true"><use href="#i-shield"/></svg>Это видит только администратор сайта</p>
        </header>
        <input type="hidden" id="mu-editor-id">
        <div id="mu-editor-fields"></div>

        <section class="editor-photos" aria-labelledby="mu-photos-title">
          <div class="editor-photos-head">
            <div>
              <h3 id="mu-photos-title">Фотографии</h3>
              <p>До 9 штук. Первая фотография станет обложкой карточки.</p>
            </div>
            <label class="upload-btn" id="mu-upload-photo">
              <svg class="icon" aria-hidden="true"><use href="#i-image"/></svg>
              <span>Загрузить фото</span>
              <input type="file" id="mu-photo-input" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden>
            </label>
          </div>
          <div class="editor-photo-grid" id="mu-photo-grid"></div>
          <div class="editor-photos-empty" id="mu-photo-empty">Пока без фотографий. Можно сохранить и без них.</div>
        </section>

        <section class="editor-photos editor-media" aria-labelledby="mu-files-title">
          <div class="editor-photos-head">
            <div>
              <h3 id="mu-files-title">PDF-документы</h3>
              <p>До 4 файлов, до 25 МБ каждый. Документы откроются в карточке музея.</p>
            </div>
            <label class="upload-btn" id="mu-upload-file">
              <svg class="icon" aria-hidden="true"><use href="#i-paperclip"/></svg>
              <span>Добавить PDF</span>
              <input type="file" id="mu-file-input" accept="application/pdf,.pdf" multiple hidden>
            </label>
          </div>
          <div class="editor-media-list" id="mu-media-list"></div>
          <div class="editor-photos-empty" id="mu-media-empty">Пока без PDF-документов.</div>
        </section>

        <div class="form-message" id="mu-editor-error" role="alert" hidden></div>
        <div class="editor-actions">
          <button class="btn btn-ghost records-danger" type="button" id="mu-editor-delete">Удалить</button>
          <button class="btn btn-ghost" type="button" data-mu-close>Отмена</button>
          <button class="btn btn-primary" type="submit" id="mu-editor-submit">
            <svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>
            Сохранить
          </button>
        </div>
      </form>
    </div>
  </div>

<div class="modal" id="zhzl-editor" hidden>
    <div class="modal-backdrop" data-zj-close></div>
    <div class="modal-shell editor-shell" role="dialog" aria-modal="true" aria-labelledby="zhzl-editor-heading">
      <button class="modal-close icon-btn" type="button" data-zj-close aria-label="Закрыть редактор истории">
        <svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>
      </button>
      <form class="editor-form" id="zhzl-editor-form" novalidate>
        <header class="editor-head">
          <span class="eyebrow" id="zhzl-editor-eyebrow">Админ-панель</span>
          <h2 id="zhzl-editor-heading">Редактировать историю</h2>
          <p id="zhzl-editor-intro">Изменения сохранятся в этом браузере и сразу появятся на странице ЖЗЛ.</p>
          <p class="window-access is-admin"><svg class="icon" aria-hidden="true"><use href="#i-shield"/></svg>Это видит только администратор сайта</p>
        </header>
        <input type="hidden" id="zhzl-editor-id">
        <div id="zhzl-editor-fields"></div>

        <section class="editor-photos" aria-labelledby="zhzl-photo-title">
          <div class="editor-photos-head">
            <div>
              <h3 id="zhzl-photo-title">Портрет героя</h3>
              <p>Одно фото с компьютера. Оно станет обложкой карточки.</p>
            </div>
            <label class="upload-btn" id="zhzl-upload-photo">
              <svg class="icon" aria-hidden="true"><use href="#i-image"/></svg>
              <span>Загрузить портрет</span>
              <input type="file" id="zhzl-photo-input" accept="image/jpeg,image/png,image/webp,image/gif" hidden>
            </label>
          </div>
          <div class="editor-photo-grid" id="zhzl-photo-grid"></div>
          <div class="editor-photos-empty" id="zhzl-photo-empty">Пока без портрета. Можно сохранить историю и без фото.</div>
        </section>

        <section class="editor-photos" aria-labelledby="zhzl-gallery-title">
          <div class="editor-photos-head">
            <div>
              <h3 id="zhzl-gallery-title">Фотографии истории</h3>
              <p>До 8 штук. Добавятся в галерею под рассказом.</p>
            </div>
            <label class="upload-btn" id="zhzl-upload-gallery">
              <svg class="icon" aria-hidden="true"><use href="#i-image"/></svg>
              <span>Загрузить фото</span>
              <input type="file" id="zhzl-gallery-input" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden>
            </label>
          </div>
          <div class="editor-photo-grid" id="zhzl-gallery-grid"></div>
          <div class="editor-photos-empty" id="zhzl-gallery-empty">Пока без дополнительных фотографий.</div>
        </section>

        <div class="form-message" id="zhzl-editor-error" role="alert" hidden></div>
        <div class="editor-actions">
          <button class="btn btn-ghost records-danger" type="button" id="zhzl-editor-delete">Удалить</button>
          <button class="btn btn-ghost" type="button" data-zj-close>Отмена</button>
          <button class="btn btn-primary" type="submit" id="zhzl-editor-submit">
            <svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>
            Сохранить
          </button>
        </div>
      </form>
    </div>
  </div>

<div class="modal" id="freq-editor" hidden>
    <div class="modal-backdrop" data-freq-close></div>
    <div class="modal-shell editor-shell" role="dialog" aria-modal="true" aria-labelledby="freq-editor-heading">
      <button class="modal-close icon-btn" type="button" data-freq-close aria-label="Закрыть редактор частоты">
        <svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>
      </button>
      <form class="editor-form" id="freq-editor-form" novalidate>
        <header class="editor-head">
          <span class="eyebrow" id="freq-editor-eyebrow">Админ-панель</span>
          <h2 id="freq-editor-heading">Добавить частоту</h2>
          <p id="freq-editor-intro">Изменения сохранятся в этом браузере и сразу появятся в разделе «Частоты».</p>
          <p class="window-access is-admin"><svg class="icon" aria-hidden="true"><use href="#i-shield"/></svg>Это видит только администратор сайта</p>
        </header>
        <div id="freq-editor-fields"></div>
        <div class="form-message" id="freq-editor-error" role="alert" hidden></div>
        <div class="editor-actions">
          <button class="btn btn-ghost records-danger" type="button" id="freq-editor-delete">Удалить</button>
          <button class="btn btn-ghost" type="button" data-freq-close>Отмена</button>
          <button class="btn btn-primary" type="submit" id="freq-editor-submit">
            <svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>
            Сохранить
          </button>
        </div>
      </form>
    </div>
  </div>

<div class="modal" id="active-editor" hidden>
    <div class="modal-backdrop" data-active-close></div>
    <div class="modal-shell editor-shell" role="dialog" aria-modal="true" aria-labelledby="active-editor-heading">
      <button class="modal-close icon-btn" type="button" data-active-close aria-label="Закрыть редактор записи">
        <svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>
      </button>
      <form class="editor-form" id="active-editor-form" novalidate>
        <header class="editor-head">
          <span class="eyebrow">Админ-панель</span>
          <h2 id="active-editor-heading">Добавить запись</h2>
          <p>Изменения сохранятся в этом браузере и сразу появятся в разделе «Актив».</p>
          <p class="window-access is-admin"><svg class="icon" aria-hidden="true"><use href="#i-shield"/></svg>Это видит только администратор сайта</p>
        </header>

        <div class="field active-photo-field">
          <span>Фотография</span>
          <div class="active-photo-edit">
            <span class="active-photo-preview" id="active-photo-preview"></span>
            <div class="active-photo-controls">
              <div class="active-photo-actions">
                <button class="btn btn-ghost btn-sm" type="button" id="active-photo-pick">Загрузить фото</button>
                <button class="btn btn-ghost btn-sm" type="button" id="active-photo-remove" hidden>Убрать фото</button>
              </div>
              <small class="field-hint" id="active-photo-hint">Квадратное фото 200×200. Без фото показывается эмблема Дивизиона.</small>
            </div>
          </div>
          <input type="file" id="active-photo-input" accept="image/jpeg,image/png,image/webp" hidden>
        </div>

        <label class="field" for="active-field-group">
          <span>Блок <em>*</em></span>
          <select id="active-field-group" data-field="group"></select>
        </label>

        <label class="field" for="active-field-role">
          <span>Должность или роль <em>*</em></span>
          <input type="text" id="active-field-role" data-field="role" placeholder="Заместитель председателя" autocomplete="off">
        </label>

        <div class="field-row">
          <label class="field" for="active-field-name">
            <span>Имя <em>*</em></span>
            <input type="text" id="active-field-name" data-field="name" placeholder="Иван" autocomplete="off">
          </label>
          <label class="field" for="active-field-call">
            <span>Позывной</span>
            <input type="text" id="active-field-call" data-field="call" placeholder="Пример" autocomplete="off">
          </label>
        </div>

        <div class="field-row">
          <label class="field" for="active-field-sign">
            <span>Радиолюбительский позывной</span>
            <input type="text" id="active-field-sign" data-field="sign" placeholder="R4HXX" autocomplete="off">
          </label>
          <label class="field" for="active-field-email">
            <span>Почта</span>
            <input type="email" id="active-field-email" data-field="email" placeholder="pozivnoy@samaracb.ru" autocomplete="off">
          </label>
        </div>

        <label class="field" for="active-field-link">
          <span>История ЖЗЛ</span>
          <select id="active-field-link" data-field="link"></select>
          <small class="field-hint">Если выбрать историю, имя на карточке станет ссылкой.</small>
        </label>

        <div class="form-message" id="active-editor-error" role="alert" hidden></div>
        <div class="editor-actions">
          <button class="btn btn-ghost records-danger" type="button" id="active-editor-delete">Удалить</button>
          <button class="btn btn-ghost" type="button" data-active-close>Отмена</button>
          <button class="btn btn-primary" type="submit" id="active-editor-submit">
            <svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>
            Сохранить
          </button>
        </div>
      </form>
    </div>
  </div>

<div class="modal" id="active-group-editor" hidden>
    <div class="modal-backdrop" data-active-group-close></div>
    <div class="modal-shell editor-shell" role="dialog" aria-modal="true" aria-labelledby="active-group-heading">
      <button class="modal-close icon-btn" type="button" data-active-group-close aria-label="Закрыть редактор блока">
        <svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>
      </button>
      <form class="editor-form" id="active-group-form" novalidate>
        <header class="editor-head">
          <span class="eyebrow">Админ-панель</span>
          <h2 id="active-group-heading">Новый блок</h2>
          <p>Блок — это группа карточек: президиум, техническая группа, службы клуба и любые другие.</p>
          <p class="window-access is-admin"><svg class="icon" aria-hidden="true"><use href="#i-shield"/></svg>Это видит только администратор сайта</p>
        </header>

        <label class="field" for="active-group-title">
          <span>Название блока <em>*</em></span>
          <input type="text" id="active-group-title" placeholder="Например, Молодёжное направление" autocomplete="off">
          <small class="field-hint" id="active-group-hint">Название блока стоит над карточками участников.</small>
        </label>

        <div class="form-message" id="active-group-error" role="alert" hidden></div>
        <div class="editor-actions">
          <button class="btn btn-ghost records-danger" type="button" id="active-group-delete">Удалить блок</button>
          <button class="btn btn-ghost" type="button" data-active-group-close>Отмена</button>
          <button class="btn btn-primary" type="submit" id="active-group-submit">
            <svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>
            Сохранить
          </button>
        </div>
      </form>
    </div>
  </div>

<div class="modal" id="srr-editor" hidden>
    <div class="modal-backdrop" data-srr-close></div>
    <div class="modal-shell editor-shell" role="dialog" aria-modal="true" aria-labelledby="srr-editor-heading">
      <button class="modal-close icon-btn" type="button" data-srr-close aria-label="Закрыть редактор записи">
        <svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>
      </button>
      <form class="editor-form" id="srr-editor-form" novalidate>
        <header class="editor-head">
          <span class="eyebrow">Админ-панель</span>
          <h2 id="srr-editor-heading">Добавить запись</h2>
          <p>Изменения сохранятся в этом браузере и сразу появятся в разделе «СРР».</p>
          <p class="window-access is-admin"><svg class="icon" aria-hidden="true"><use href="#i-shield"/></svg>Это видит только администратор сайта</p>
        </header>

        <label class="field" for="srr-field-group">
          <span>Блок <em>*</em></span>
          <select id="srr-field-group" data-field="group"></select>
        </label>

        <label class="field" for="srr-field-title">
          <span>Заголовок <em>*</em></span>
          <input type="text" id="srr-field-title" data-field="title" placeholder="Например, Как вступить в СРР" autocomplete="off">
        </label>

        <div class="field-row">
          <label class="field" for="srr-field-tag">
            <span>Рубрика</span>
            <input type="text" id="srr-field-tag" data-field="tag" placeholder="Членство" autocomplete="off">
          </label>
          <label class="field" for="srr-field-date">
            <span>Дата</span>
            <input type="text" id="srr-field-date" data-field="date" placeholder="12 марта 2026" autocomplete="off">
          </label>
        </div>

        <label class="field" for="srr-field-excerpt">
          <span>Краткий текст</span>
          <textarea id="srr-field-excerpt" data-field="excerpt" rows="4" placeholder="О чём материал и кому он будет полезен"></textarea>
        </label>

        <div class="field-row">
          <label class="field" for="srr-field-link">
            <span>Ссылка</span>
            <input type="text" id="srr-field-link" data-field="link" placeholder="https://srr.ru/… или #join" autocomplete="off">
          </label>
          <label class="field" for="srr-field-link-label">
            <span>Подпись ссылки</span>
            <input type="text" id="srr-field-link-label" data-field="link-label" placeholder="Открыть на srr.ru" autocomplete="off">
          </label>
        </div>

        <label class="field" for="srr-field-photo">
          <span>Фото (необязательно)</span>
          <input type="text" id="srr-field-photo" data-field="photo" placeholder="https://… или content/srr/…" autocomplete="off">
          <small class="field-hint">Адрес картинки. Если поле пустое, карточка будет без фотографии.</small>
        </label>

        <div class="form-message" id="srr-editor-error" role="alert" hidden></div>
        <div class="editor-actions">
          <button class="btn btn-ghost records-danger" type="button" id="srr-editor-delete">Удалить</button>
          <button class="btn btn-ghost" type="button" data-srr-close>Отмена</button>
          <button class="btn btn-primary" type="submit" id="srr-editor-submit">
            <svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>
            Сохранить
          </button>
        </div>
      </form>
    </div>
  </div>

<div class="modal" id="srr-group-editor" hidden>
    <div class="modal-backdrop" data-srr-group-close></div>
    <div class="modal-shell editor-shell" role="dialog" aria-modal="true" aria-labelledby="srr-group-heading">
      <button class="modal-close icon-btn" type="button" data-srr-group-close aria-label="Закрыть редактор блока">
        <svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>
      </button>
      <form class="editor-form" id="srr-group-form" novalidate>
        <header class="editor-head">
          <span class="eyebrow">Админ-панель</span>
          <h2 id="srr-group-heading">Новый блок</h2>
          <p>Блок — это группа материалов: о Союзе, самарское отделение, документы и другие темы.</p>
          <p class="window-access is-admin"><svg class="icon" aria-hidden="true"><use href="#i-shield"/></svg>Это видит только администратор сайта</p>
        </header>

        <label class="field" for="srr-group-title">
          <span>Название блока <em>*</em></span>
          <input type="text" id="srr-group-title" placeholder="Например, Новости СРР" autocomplete="off">
          <small class="field-hint" id="srr-group-hint">Название и описание блока стоят над карточками материалов.</small>
        </label>

        <label class="field" for="srr-group-lead">
          <span>Описание блока</span>
          <textarea id="srr-group-lead" rows="3" placeholder="Коротко расскажите, о чём этот блок"></textarea>
        </label>

        <div class="form-message" id="srr-group-error" role="alert" hidden></div>
        <div class="editor-actions">
          <button class="btn btn-ghost records-danger" type="button" id="srr-group-delete">Удалить блок</button>
          <button class="btn btn-ghost" type="button" data-srr-group-close>Отмена</button>
          <button class="btn btn-primary" type="submit" id="srr-group-submit">
            <svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>
            Сохранить
          </button>
        </div>
      </form>
    </div>
  </div>
DVZ_HTML;

/* Панель безопасности входа. Лежит в том же закрытом файле: гость её
   не получает, а данные всё равно отдаёт только api/security.php
   и только администратору. */
$html .= <<<'DVZ_SEC'

<div class="modal" id="security-modal" hidden>
    <div class="modal-backdrop" data-close></div>
    <div class="modal-shell records-shell" role="dialog" aria-modal="true" aria-labelledby="security-heading">
      <button class="modal-close icon-btn" type="button" data-close aria-label="Закрыть безопасность входа">
        <svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>
      </button>

      <header class="records-head">
        <span class="eyebrow">Админ-панель</span>
        <h2 id="security-heading">Безопасность входа</h2>
        <p>Неудачные попытки входа за последние сутки и адреса, заблокированные за перебор паролей. Блокировка снимается сама, но её можно снять вручную.</p>
        <p class="window-access is-admin"><svg class="icon" aria-hidden="true"><use href="#i-shield"/></svg>Это видит только администратор сайта</p>
      </header>

      <p class="records-where" id="security-summary">Загружаем данные…</p>

      <div class="records-toolbar">
        <p class="security-note">Разблокировка также сбрасывает счётчик попыток этого адреса.</p>
        <button class="btn btn-ghost btn-sm" type="button" id="security-refresh">
          <svg class="icon" aria-hidden="true"><use href="#i-clock"/></svg>
          <span>Обновить</span>
        </button>
      </div>

      <div class="form-message" id="security-error" role="alert" hidden></div>
      <div class="records-list" id="security-list"></div>
    </div>
  </div>
DVZ_SEC;

$json = json_encode($html, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
if ($json === false) {
    http_response_code(500);
    exit;
}

echo 'document.body.insertAdjacentHTML("beforeend",' . $json . ');';
