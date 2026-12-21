/* Панель «Безопасность входа»: список попыток подбора и блокировок.
   Разметка приходит из admin/modals.php только вошедшим, данные —
   из api/security.php только администратору. */
(function () {
  'use strict';

  const Api = window.DivizionApi;
  if (!Api) return;

  let modal = null;
  let loading = false;

  function byId(id) {
    return document.getElementById(id);
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function plural(count, one, few, many) {
    const n = Math.abs(Number(count) || 0);
    const tail10 = n % 10;
    const tail100 = n % 100;
    if (tail100 > 10 && tail100 < 20) return many;
    if (tail10 > 1 && tail10 < 5) return few;
    if (tail10 === 1) return one;
    return many;
  }

  function fmtTime(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    if (isNaN(date.getTime())) return '';
    const minutes = Math.max(0, Math.round((Date.now() - date.getTime()) / 60000));
    if (minutes < 1) return 'только что';
    if (minutes < 60) return minutes + ' ' + plural(minutes, 'минуту', 'минуты', 'минут') + ' назад';
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return hours + ' ' + plural(hours, 'час', 'часа', 'часов') + ' назад';
    const days = Math.floor(hours / 24);
    return days + ' ' + plural(days, 'день', 'дня', 'дней') + ' назад';
  }

  function fmtFull(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    return isNaN(date.getTime()) ? '' : date.toLocaleString('ru-RU');
  }

  function fmtRemaining(seconds) {
    const total = Math.max(0, Number(seconds) || 0);
    if (total <= 0) return 'снята';
    if (total < 3600) return Math.max(1, Math.ceil(total / 60)) + ' мин';
    const hours = Math.floor(total / 3600);
    const minutes = Math.round((total % 3600) / 60);
    return hours + ' ч' + (minutes ? ' ' + minutes + ' мин' : '');
  }

  function roleLabel(role) {
    if (role === 'admin') return 'администратор';
    if (role === 'site') return 'служебная учётка';
    return '';
  }

  function showError(message) {
    const box = byId('security-error');
    if (!box) return;
    box.textContent = message || '';
    box.hidden = !message;
  }

  function emptyState(icon, title, text) {
    return '<div class="records-empty">' +
      '<svg class="icon" aria-hidden="true"><use href="#' + icon + '"/></svg>' +
      '<strong>' + esc(title) + '</strong>' +
      '<span>' + esc(text) + '</span>' +
    '</div>';
  }

  function renderBlock(block) {
    const targets = Array.isArray(block.targets) && block.targets.length
      ? 'Пробовали войти: ' + block.targets.map(esc).join(', ')
      : 'Цели попыток уже удалены из журнала';
    const hits = Number(block.attempts) > 0
      ? Number(block.attempts) + ' ' + plural(block.attempts, 'попытка', 'попытки', 'попыток') + ' · '
      : '';
    const until = fmtFull(block.until);
    return '<div class="record-row record-row--user">' +
      '<div class="record-row-main">' +
        '<strong>' + esc(block.ip) + '</strong>' +
        '<span>' + targets + '</span>' +
        '<span title="' + esc(until) + '">Осталось: ' + esc(fmtRemaining(block.remaining)) +
          ' · ' + hits + 'серия №' + esc(block.strikes) + '</span>' +
      '</div>' +
      '<div class="record-row-actions">' +
        '<button class="record-row-btn record-row-btn--danger" type="button" data-security-unblock="' + esc(block.ip) + '">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-shield"/></svg> Разблокировать' +
        '</button>' +
      '</div>' +
    '</div>';
  }

  function renderAttempt(attempt) {
    const account = attempt.account && attempt.account.exists
      ? [
          attempt.account.name ? esc(attempt.account.name) : '',
          attempt.account.callsign ? esc(attempt.account.callsign) : '',
          roleLabel(attempt.account.role) ? esc(roleLabel(attempt.account.role)) : ''
        ].filter(Boolean).join(' · ')
      : '<span class="security-unknown">учётной записи с таким логином нет</span>';
    const when = fmtTime(attempt.lastAt);
    return '<div class="record-row record-row--user">' +
      '<div class="record-row-main">' +
        '<strong>' + esc(attempt.login) + '</strong>' +
        '<span>' + account + '</span>' +
        '<span title="' + esc(fmtFull(attempt.lastAt)) + '">' + esc(attempt.ip) + ' · ' +
          esc(attempt.count) + ' ' + plural(attempt.count, 'попытка', 'попытки', 'попыток') +
          (when ? ' · ' + esc(when) : '') + '</span>' +
      '</div>' +
    '</div>';
  }

  function renderSummary(data) {
    const box = byId('security-summary');
    if (!box) return;
    const summary = data.summary || {};
    const parts = [];
    if (summary.attempts) {
      parts.push('за сутки: ' + summary.attempts + ' ' + plural(summary.attempts, 'попытка', 'попытки', 'попыток'));
      parts.push('адресов: ' + summary.ips);
      parts.push('логинов: ' + summary.logins);
    } else {
      parts.push('за сутки неудачных попыток не было');
    }
    if (summary.blocked === 1) {
      parts.push('заблокирован 1 адрес');
    } else if (summary.blocked > 1) {
      parts.push('заблокировано ' + summary.blocked + ' ' + plural(summary.blocked, 'адрес', 'адреса', 'адресов'));
    }
    box.textContent = 'Итог: ' + parts.join(' · ');
  }

  function render(data) {
    const list = byId('security-list');
    if (!list) return;
    const blocks = Array.isArray(data.blocks) ? data.blocks : [];
    const attempts = Array.isArray(data.attempts) ? data.attempts : [];
    const limits = data.limits || {};
    const guard = limits.guardAttempts && limits.guardWindowMinutes
      ? 'Порог: ' + limits.guardAttempts + ' неудач за ' + limits.guardWindowMinutes + ' минут — блокировка на час, третья серия за сутки — на 24 часа.'
      : 'Перебор блокируется автоматически.';

    list.innerHTML =
      '<h3 class="security-subhead">Заблокированные адреса</h3>' +
      (blocks.length
        ? blocks.map(renderBlock).join('')
        : emptyState('i-shield', 'Сейчас никто не заблокирован', guard)) +
      '<h3 class="security-subhead">Неудачные попытки за сутки</h3>' +
      (attempts.length
        ? attempts.map(renderAttempt).join('')
        : emptyState('i-check', 'Попыток подбора не было', 'Никто не ошибался с паролем за последние сутки.'));

    renderSummary(data);
  }

  async function load() {
    if (loading) return;
    const button = byId('security-refresh');
    loading = true;
    if (button) button.disabled = true;
    showError('');
    const summary = byId('security-summary');
    if (summary) summary.textContent = 'Загружаем данные…';
    try {
      const data = await Api.get('api/security.php');
      render(data || {});
    } catch (error) {
      const message = error && error.status === 403
        ? 'Панель доступна только администратору сайта.'
        : (error && error.message) || 'Не удалось загрузить данные.';
      showError(message);
      const list = byId('security-list');
      if (list) list.innerHTML = '';
      if (summary) summary.textContent = 'Данные недоступны.';
    } finally {
      loading = false;
      if (button) button.disabled = false;
    }
  }

  async function unblock(ip, button) {
    if (!ip || !button || button.disabled) return;
    showError('');
    button.disabled = true;
    const label = button.innerHTML;
    button.textContent = 'Снимаем…';
    try {
      await Api.post('api/security.php', { action: 'unblock', ip: ip });
      await load();
    } catch (error) {
      showError((error && error.message) || 'Не удалось снять блокировку.');
      button.disabled = false;
      button.innerHTML = label;
    }
  }

  function open() {
    modal = byId('security-modal');
    if (!modal) return;
    modal.__lastFocus = document.activeElement;
    modal.hidden = false;
    document.body.classList.add('no-scroll');
    const closeButton = modal.querySelector('.modal-close');
    window.setTimeout(function () {
      if (closeButton && document.contains(closeButton)) {
        closeButton.focus({ preventScroll: true });
      }
    }, 40);
    load();
  }

  function close() {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('no-scroll');
    const back = modal.__lastFocus;
    if (back && document.contains(back)) {
      try { back.focus({ preventScroll: true }); } catch (error) { }
    }
  }

  document.addEventListener('click', function (event) {
    const target = event.target;
    if (!target || !target.closest) return;

    if (target.closest('#security-refresh')) {
      event.preventDefault();
      load();
      return;
    }

    const unblockButton = target.closest('[data-security-unblock]');
    if (unblockButton) {
      event.preventDefault();
      unblock(unblockButton.getAttribute('data-security-unblock'), unblockButton);
    }
  });

  document.addEventListener('keydown', function (event) {
    if (!modal || modal.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = Array.prototype.filter.call(
      modal.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'),
      function (node) { return node.offsetParent !== null; }
    );
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  window.DivizionSecurity = { open: open, reload: load };
})();
