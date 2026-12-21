


(function () {
  'use strict';

  const Store = window.DivizionStore || null;
  const STORAGE_KEY = 'dvz.site.text.v1';

  const BLOCKS = [
    {
      id: 'brand',
      title: 'Шапка сайта',
      mount: '.site-header .brand',
      fields: [
        { key: 'name', label: 'Название клуба', selector: '.site-header .brand-name', type: 'textnode' },
        { key: 'sub', label: 'Подпись под названием', selector: '.site-header .brand-sub', type: 'text' }
      ]
    },
    {
      id: 'hero',
      title: 'Первый экран',
      mount: '#hero .hero-copy',
      fields: [
        { key: 'kicker', label: 'Надпись над эмблемой', selector: '#hero .signature-kicker', type: 'textnode' },
        { key: 'lead', label: 'Текст под эмблемой', selector: '#hero .hero-lead', type: 'paragraph' },
        { key: 'ctaEvents', label: 'Кнопка «Ближайшие встречи»', selector: '#hero .hero-actions .btn-primary', type: 'textnode' },
        { key: 'meta1', label: 'Строка под кнопками — частота', selector: '#hero .hero-meta li:nth-child(1)', type: 'textnode' },
        { key: 'meta2', label: 'Строка под кнопками — время', selector: '#hero .hero-meta li:nth-child(2)', type: 'textnode' },
        { key: 'meta3', label: 'Строка под кнопками — место', selector: '#hero .hero-meta li:nth-child(3)', type: 'textnode' },
        { key: 'chipLabel', label: 'Карточка «Основной канал» — подпись', selector: '#hero .hero-chip--band small', type: 'text' },
        { key: 'chipValue', label: 'Карточка «Основной канал» — значение', selector: '#hero .hero-chip--band strong', type: 'text' },
        { key: 'liveHead', label: 'Карточка эфира — заголовок', selector: '#hero .hero-live-head', type: 'textnode' },
        { key: 'liveTime', label: 'Карточка эфира — время', selector: '#hero .hero-live-time', type: 'text' },
        { key: 'liveLabel', label: 'Карточка эфира — подпись', selector: '#hero .hero-live-label', type: 'text' },
        { key: 'liveFreq', label: 'Карточка эфира — частота', selector: '#hero .hero-live-freq', type: 'textnode' }
      ]
    },
    {
      id: 'stats',
      title: 'Блок «Дивизион в цифрах»',
      mount: '.stats .container',
      fields: [
        { key: 's1v', label: 'Цифра — 1', selector: '.stats .stat:nth-child(1) .stat-value', type: 'text' },
        { key: 's1l', label: 'Подпись — 1', selector: '.stats .stat:nth-child(1) .stat-label', type: 'text' },
        { key: 's1n', label: 'Пояснение — 1', selector: '.stats .stat:nth-child(1) .stat-note', type: 'text' },
        { key: 's2v', label: 'Цифра — 2', selector: '.stats .stat:nth-child(2) .stat-value', type: 'text' },
        { key: 's2l', label: 'Подпись — 2', selector: '.stats .stat:nth-child(2) .stat-label', type: 'text' },
        { key: 's2n', label: 'Пояснение — 2', selector: '.stats .stat:nth-child(2) .stat-note', type: 'text' },
        { key: 's3v', label: 'Цифра — 3', selector: '.stats .stat:nth-child(3) .stat-value', type: 'text' },
        { key: 's3l', label: 'Подпись — 3', selector: '.stats .stat:nth-child(3) .stat-label', type: 'text' },
        { key: 's3n', label: 'Пояснение — 3', selector: '.stats .stat:nth-child(3) .stat-note', type: 'text' }
      ]
    },
    {
      id: 'news',
      title: 'Раздел «Новости» — заголовок и описание',
      mount: '#news .section-head-copy',
      fields: [
        { key: 'title', label: 'Заголовок', selector: '#news .section-title', type: 'lines' },
        { key: 'desc', label: 'Описание', selector: '#news .section-desc', type: 'paragraph' }
      ]
    },
    {
      id: 'events',
      title: 'Блок «Ближайшие встречи»',
      mount: '#events .section-head-copy',
      fields: [
        { key: 'eyebrow', label: 'Надзаголовок', selector: '#events .eyebrow', type: 'text' },
        { key: 'title', label: 'Заголовок', selector: '#events .section-title', type: 'text' },
        { key: 'desc', label: 'Описание', selector: '#events .section-desc', type: 'paragraph' },
        { key: 'footnote', label: 'Сноска под календарём', selector: '#events .section-footnote', type: 'textnode' }
      ]
    },
    {
      id: 'about',
      title: 'Раздел «О клубе»',
      mount: '#about .about-copy',
      fields: [
        { key: 'eyebrow', label: 'Надзаголовок', selector: '#about .eyebrow', type: 'text' },
        { key: 'title', label: 'Заголовок', selector: '#about .section-title', type: 'text' },
        { key: 'p1', label: 'Абзац 1', selector: '#about .about-copy > p:nth-of-type(1)', type: 'paragraph' },
        { key: 'p2', label: 'Абзац 2', selector: '#about .about-copy > p:nth-of-type(2)', type: 'paragraph' },
        { key: 'quote', label: 'Цитата', selector: '#about .about-quote p', type: 'paragraph' },
        { key: 'cite', label: 'Подпись цитаты', selector: '#about .about-quote cite', type: 'text' },
        { key: 'f1t', label: 'Преимущество 1 — название', selector: '#about .feature-grid .feature:nth-child(1) strong', type: 'text' },
        { key: 'f1d', label: 'Преимущество 1 — текст', selector: '#about .feature-grid .feature:nth-child(1) span', type: 'text' },
        { key: 'f2t', label: 'Преимущество 2 — название', selector: '#about .feature-grid .feature:nth-child(2) strong', type: 'text' },
        { key: 'f2d', label: 'Преимущество 2 — текст', selector: '#about .feature-grid .feature:nth-child(2) span', type: 'text' },
        { key: 'f3t', label: 'Преимущество 3 — название', selector: '#about .feature-grid .feature:nth-child(3) strong', type: 'text' },
        { key: 'f3d', label: 'Преимущество 3 — текст', selector: '#about .feature-grid .feature:nth-child(3) span', type: 'text' },
        { key: 'f4t', label: 'Преимущество 4 — название', selector: '#about .feature-grid .feature:nth-child(4) strong', type: 'text' },
        { key: 'f4d', label: 'Преимущество 4 — текст', selector: '#about .feature-grid .feature:nth-child(4) span', type: 'text' },
        { key: 'float1t', label: 'Плашка на схеме — заголовок', selector: '#about .about-float--top strong', type: 'text' },
        { key: 'float1d', label: 'Плашка на схеме — подпись', selector: '#about .about-float--top small', type: 'text' },
        { key: 'float2t', label: 'Плашка сообщества — заголовок', selector: '#about .about-float--bottom strong', type: 'text' },
        { key: 'float2d', label: 'Плашка сообщества — подпись', selector: '#about .about-float--bottom small', type: 'text' },
        { key: 'link', label: 'Ссылка «Как к нам попасть»', selector: '#about .about-copy .text-link', type: 'textnode' }
      ]
    },
    {
      id: 'active',
      title: 'Раздел «Актив» — заголовок и описание',
      mount: '#active .section-head-copy',
      fields: [
        { key: 'eyebrow', label: 'Надзаголовок', selector: '#active .eyebrow', type: 'text' },
        { key: 'title', label: 'Заголовок', selector: '#active .section-title', type: 'text' },
        { key: 'desc', label: 'Описание', selector: '#active .section-desc', type: 'paragraph' }
      ]
    },
    {
      id: 'museum',
      title: 'Раздел «Музей» — заголовок и описание',
      mount: '#exhibits .section-head-copy',
      fields: [
        { key: 'eyebrow', label: 'Надзаголовок', selector: '#exhibits .eyebrow', type: 'text' },
        { key: 'title', label: 'Заголовок', selector: '#exhibits .section-title', type: 'lines' },
        { key: 'desc', label: 'Описание', selector: '#exhibits .section-desc', type: 'paragraph' }
      ]
    },
    {
      id: 'museum-video',
      title: 'Блок «Видео из музея»',
      mount: '#videos .mu-index-head',
      fields: [
        { key: 'eyebrow', label: 'Надзаголовок', selector: '#videos .eyebrow', type: 'text' },
        { key: 'title', label: 'Заголовок', selector: '#videos .mu-index-title', type: 'text' },
        { key: 'desc', label: 'Описание', selector: '#videos .mu-video-desc', type: 'paragraph' },
        { key: 'v1t', label: 'Видео 1 — название', selector: '#videos .mu-video-card:nth-of-type(1) h3', type: 'text' },
        { key: 'v1s', label: 'Видео 1 — подпись', selector: '#videos .mu-video-card:nth-of-type(1) p', type: 'text' },
        { key: 'v2t', label: 'Видео 2 — название', selector: '#videos .mu-video-card:nth-of-type(2) h3', type: 'text' },
        { key: 'v2s', label: 'Видео 2 — подпись', selector: '#videos .mu-video-card:nth-of-type(2) p', type: 'text' },
        { key: 'footnote', label: 'Сноска', selector: '#videos .section-footnote span', type: 'paragraph' }
      ]
    },
    {
      id: 'zhzl',
      title: 'Раздел «ЖЗЛ» — заголовок и описание',
      mount: '#people .section-head-copy',
      fields: [
        { key: 'eyebrow', label: 'Надзаголовок', selector: '#people .eyebrow', type: 'text' },
        { key: 'title', label: 'Заголовок', selector: '#people .section-title', type: 'lines' },
        { key: 'desc', label: 'Описание', selector: '#people .section-desc', type: 'paragraph' },
        { key: 'footnote', label: 'Сноска', selector: '#people .section-footnote span', type: 'paragraph' }
      ]
    },
    {
      id: 'frequencies',
      title: 'Раздел «Частоты»',
      mount: '#frequencies .section-head-copy',
      fields: [
        { key: 'eyebrow', label: 'Надзаголовок', selector: '#frequencies .eyebrow', type: 'text' },
        { key: 'title', label: 'Заголовок', selector: '#frequencies .section-title', type: 'text' },
        { key: 'desc', label: 'Описание', selector: '#frequencies .section-desc', type: 'paragraph' },
        { key: 'note', label: 'Блок «Нет рации?» (можно HTML)', selector: '#frequencies .freq-note p', type: 'html' }
      ]
    },
    {
      id: 'callsigns',
      title: 'Раздел «Участники клуба» — заголовок и описание',
      mount: '#callsigns .section-head-copy',
      fields: [
        { key: 'eyebrow', label: 'Надзаголовок', selector: '#callsigns .eyebrow', type: 'text' },
        { key: 'desc', label: 'Описание', selector: '#callsigns .section-desc', type: 'paragraph' }
      ]
    },
    {
      id: 'srr',
      title: 'Раздел «СРР» — заголовок и описание',
      mount: '#srr .section-head-copy',
      fields: [
        { key: 'eyebrow', label: 'Надзаголовок', selector: '#srr .eyebrow', type: 'text' },
        { key: 'title', label: 'Заголовок', selector: '#srr .section-title', type: 'text' },
        { key: 'desc', label: 'Описание', selector: '#srr .section-desc', type: 'paragraph' }
      ]
    },
    {
      id: 'users',
      title: 'Раздел «Визитные карточки» — надзаголовок и заголовок',
      mount: '#users .section-head-copy',
      fields: [
        { key: 'eyebrow', label: 'Надзаголовок', selector: '#users .eyebrow', type: 'text' },
        { key: 'title', label: 'Заголовок', selector: '#users-title', type: 'text' }
      ]
    },
    {
      id: 'mumble',
      title: 'Раздел «Mumble»',
      mount: '#mumble .section-head-copy',
      fields: [
        { key: 'eyebrow', label: 'Надзаголовок раздела', selector: '#mumble .eyebrow', type: 'text' },
        { key: 'title', label: 'Заголовок раздела', selector: '#mumble .section-title', type: 'text' },
        { key: 'desc', label: 'Описание раздела', selector: '#mumble .section-desc', type: 'paragraph' },
        { key: 'panelKicker', label: 'Панель эфира — надпись', selector: '#mumble .mumble-kicker', type: 'text' },
        { key: 'panelTitle', label: 'Панель эфира — название канала', selector: '#mumble .mumble-title', type: 'text' },
        { key: 'startTitle', label: 'Подключение — заголовок', selector: '#mumble .mumble-start h4', type: 'text' },
        { key: 'startText', label: 'Подключение — текст', selector: '#mumble .mumble-start p', type: 'paragraph' },
        { key: 'startHint', label: 'Подключение — подсказка', selector: '#mumble .mumble-hint', type: 'text' },
        { key: 'server', label: 'Параметры — сервер', selector: '#mumble .mumble-facts div:nth-child(1) dd', type: 'text' },
        { key: 'port', label: 'Параметры — порт', selector: '#mumble .mumble-facts div:nth-child(2) dd', type: 'text' },
        { key: 'channel', label: 'Параметры — канал', selector: '#mumble .mumble-facts div:nth-child(3) dd', type: 'text' },
        { key: 'sideTitle', label: 'Карточка «Нужен голос?» — заголовок', selector: '#mumble .mumble-card:nth-child(2) h3', type: 'text' },
        { key: 'sideText', label: 'Карточка «Нужен голос?» — текст', selector: '#mumble .mumble-card:nth-child(2) p', type: 'paragraph' },
        { key: 'note', label: 'Примечание под боковыми карточками', selector: '#mumble .mumble-note', type: 'paragraph' }
      ]
    },
    {
      id: 'leaders',
      title: 'Раздел «Руководство клуба» — заголовок',
      mount: '#leaders .section-head-copy',
      fields: [
        { key: 'eyebrow', label: 'Надзаголовок', selector: '#leaders .eyebrow', type: 'text' },
        { key: 'title', label: 'Заголовок', selector: '#leaders .section-title', type: 'text' }
      ]
    },
    {
      id: 'join',
      title: 'Раздел «Вступай»',
      mount: '#join .join-copy',
      fields: [
        { key: 'eyebrow', label: 'Надзаголовок', selector: '#join .join-copy .eyebrow', type: 'text' },
        { key: 'title', label: 'Заголовок', selector: '#join .join-copy .section-title', type: 'lines' },
        { key: 'lead', label: 'Текст под заголовком', selector: '#join .join-copy > p', type: 'paragraph' },
        { key: 'b1', label: 'Пункт 1', selector: '#join .join-benefits li:nth-child(1)', type: 'textnode' },
        { key: 'b2', label: 'Пункт 2', selector: '#join .join-benefits li:nth-child(2)', type: 'textnode' },
        { key: 'b3', label: 'Пункт 3', selector: '#join .join-benefits li:nth-child(3)', type: 'textnode' },
        { key: 'formTitle', label: 'Заголовок заявки', selector: '#join .join-form-head h3', type: 'text' },
        { key: 'formText', label: 'Текст заявки', selector: '#join .join-contact-text', type: 'paragraph' },
        { key: 'charterTitle', label: 'Карточка устава — название', selector: '#join .join-charter-copy strong', type: 'text' },
        { key: 'charterText', label: 'Карточка устава — текст', selector: '#join .join-charter-copy > span', type: 'paragraph' }
      ]
    },
    {
      id: 'footer',
      title: 'Подвал сайта',
      mount: '.site-footer .footer-brand',
      fields: [
        { key: 'about', label: 'Описание клуба в подвале', selector: '.footer-brand > p', type: 'paragraph' },
        { key: 'social', label: 'Ссылка «ВКонтакте»', selector: '.footer-socials a', type: 'textnode' },
        { key: 'c1', label: 'Контакты — частота', selector: '.footer-col--contact p:nth-of-type(1)', type: 'textnode' },
        { key: 'c2', label: 'Контакты — репитер', selector: '.footer-col--contact p:nth-of-type(2)', type: 'textnode' },
        { key: 'c3', label: 'Контакты — адрес', selector: '.footer-col--contact p:nth-of-type(3)', type: 'textnode' },
        { key: 'c4', label: 'Контакты — круглый стол', selector: '.footer-col--contact p:nth-of-type(4)', type: 'textnode' }
      ]
    },
    {
      id: 'charter',
      title: 'Устав клуба — шапка окна',
      mount: '#charter-modal .charter-head',
      fields: [
        { key: 'eyebrow', label: 'Надзаголовок', selector: '#charter-modal .charter-head .eyebrow', type: 'text' },
        { key: 'title', label: 'Заголовок', selector: '#charter-heading', type: 'text' },
        { key: 'lead', label: 'Описание', selector: '#charter-modal .charter-lead', type: 'paragraph' }
      ]
    }
  ];

  const DEFAULTS = {};
  let overrides = readStore();
  let isAdmin = false;
  let activeBlock = null;
  let lastFocus = null;
  let modal = null;
  let form = null;
  let fieldsHost = null;
  let errorBox = null;

  function escapeHTML(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function text(value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  }

  function readStore() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (error) {
      return {};
    }
  }

  function writeStore() {
    try {
      if (Object.keys(overrides).length) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
      } else {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch (error) {   }
  }

  function selectors(field) {
    return Array.isArray(field.selector) ? field.selector : [field.selector];
  }

  function findOne(field) {
    const list = selectors(field);
    for (let i = 0; i < list.length; i += 1) {
      const node = document.querySelector(list[i]);
      if (node) return node;
    }
    return null;
  }

  function findMany(field) {
    const result = [];
    selectors(field).forEach(function (selector) {
      const nodes = document.querySelectorAll(selector);
      for (let i = 0; i < nodes.length; i += 1) result.push(nodes[i]);
    });
    return result;
  }

  function firstTextNode(node) {
    if (!node) return null;
    for (let i = 0; i < node.childNodes.length; i += 1) {
      const child = node.childNodes[i];
      if (child.nodeType === 3 && child.nodeValue.trim()) return child;
    }
    return null;
  }

  function readField(field) {
    const node = findOne(field);
    if (!node) return '';
    if (field.type === 'textnode') {
      const textNode = firstTextNode(node);
      return textNode ? textNode.nodeValue.trim() : '';
    }
    if (field.type === 'html') return node.innerHTML.trim();
    if (field.type === 'lines') return readLines(node);
    return node.textContent.trim();
  }

  function readLines(node) {
    const clone = node.cloneNode(true);
    const breaks = clone.querySelectorAll('br');
    for (let i = 0; i < breaks.length; i += 1) {
      const br = breaks[i];
      if (br.parentNode) br.parentNode.replaceChild(document.createTextNode('\n'), br);
    }
    return clone.textContent.replace(/\r/g, '').split('\n')
      .map(function (line) { return line.trim(); })
      .filter(function (line) { return line.length; })
      .join('\n');
  }

  function applyField(field, value) {
    const nodes = findMany(field);
    if (!nodes.length) return;
    nodes.forEach(function (node) {
      if (field.type === 'textnode') {
        const textNode = firstTextNode(node);
        if (textNode) textNode.nodeValue = ' ' + value;
        return;
      }
      if (field.type === 'html') {
        node.innerHTML = value;
        return;
      }
      if (field.type === 'lines') {
        node.innerHTML = value.split('\n').map(function (line) {
          return escapeHTML(line.trim());
        }).filter(Boolean).join('<br>');
        return;
      }
      node.textContent = value;
    });
  }

  function collectDefaults() {
    BLOCKS.forEach(function (block) {
      DEFAULTS[block.id] = {};
      block.fields.forEach(function (field) {
        DEFAULTS[block.id][field.key] = readField(field);
      });
    });
  }

  function applyAll() {
    BLOCKS.forEach(function (block) {
      const saved = overrides[block.id] || {};
      block.fields.forEach(function (field) {
        if (Object.prototype.hasOwnProperty.call(saved, field.key)) {
          applyField(field, saved[field.key]);
        }
      });
    });
  }

   

  function removePencils() {
    const nodes = document.querySelectorAll('.site-edit-btn');
    for (let i = 0; i < nodes.length; i += 1) nodes[i].remove();
    const hosts = document.querySelectorAll('.site-edit-host');
    for (let i = 0; i < hosts.length; i += 1) hosts[i].classList.remove('site-edit-host');
  }

  function renderPencils() {
    if (!isAdmin) return;
    BLOCKS.forEach(function (block) {
      const host = document.querySelector(block.mount);
      if (!host) return;
      if (host.querySelector('.site-edit-btn')) return;
      host.classList.add('site-edit-host');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'pencil-btn is-icon-only site-edit-btn';
      button.setAttribute('data-site-edit', block.id);
      button.setAttribute('aria-label', 'Редактировать: ' + block.title);
      button.setAttribute('title', 'Редактировать: ' + block.title);
      button.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-edit"/></svg>';
      host.appendChild(button);
    });
  }

  function setAdmin(value) {
    const next = Boolean(value);
    if (next === isAdmin) return;
    isAdmin = next;
    if (!isAdmin) {
      closeEditor();
      removePencils();
    } else {
      renderPencils();
    }
  }

   

  function buildModal() {
    if (modal) return;
    modal = document.createElement('div');
    modal.className = 'modal site-edit-modal';
    modal.id = 'site-edit-modal';
    modal.hidden = true;
    modal.innerHTML =
      '<div class="modal-backdrop" data-site-close></div>' +
      '<div class="modal-shell editor-shell site-edit-shell" role="dialog" aria-modal="true" aria-labelledby="site-edit-heading">' +
        '<button class="modal-close icon-btn" type="button" data-site-close aria-label="Закрыть редактор">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>' +
        '</button>' +
        '<form class="editor-form" id="site-edit-form" novalidate>' +
          '<header class="editor-head">' +
            '<span class="eyebrow">Контент сайта</span>' +
            '<h2 id="site-edit-heading">Редактировать блок</h2>' +
            '<p id="site-edit-intro">Правки сохраняются в этом браузере и сразу видны на сайте.</p>' +
          '</header>' +
          '<div id="site-edit-fields"></div>' +
          '<div class="form-message" id="site-edit-error" role="alert" hidden></div>' +
          '<div class="editor-actions">' +
            '<button class="btn btn-ghost" type="button" id="site-edit-reset">Сбросить блок</button>' +
            '<button class="btn btn-ghost" type="button" data-site-close>Отмена</button>' +
            '<button class="btn btn-primary" type="submit" id="site-edit-submit">' +
              '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg> Сохранить' +
            '</button>' +
          '</div>' +
        '</form>' +
      '</div>';
    document.body.appendChild(modal);

    form = modal.querySelector('#site-edit-form');
    fieldsHost = modal.querySelector('#site-edit-fields');
    errorBox = modal.querySelector('#site-edit-error');

    form.addEventListener('submit', saveEditor);
    modal.addEventListener('click', function (event) {
      if (event.target.closest('[data-site-close]')) {
        event.preventDefault();
        closeEditor();
      }
    });
    const reset = modal.querySelector('#site-edit-reset');
    if (reset) reset.addEventListener('click', resetBlock);
  }

  function fieldMarkup(field, value) {
    const multiline = field.type === 'paragraph' || field.type === 'lines' || field.type === 'html';
    const hint = field.type === 'lines' ? '<small class="field-hint">Каждая строка — новая строка на сайте.</small>' :
      (field.type === 'html' ? '<small class="field-hint">Можно использовать простой HTML: &lt;strong&gt;, &lt;a href&gt;.</small>' : '');
    if (multiline) {
      return '<label class="field">' +
        '<span>' + escapeHTML(field.label) + '</span>' +
        '<textarea rows="' + (field.type === 'paragraph' ? '3' : '2') + '" data-site-field="' + escapeHTML(field.key) + '">' +
          escapeHTML(value) +
        '</textarea>' + hint +
      '</label>';
    }
    return '<label class="field">' +
      '<span>' + escapeHTML(field.label) + '</span>' +
      '<input type="text" data-site-field="' + escapeHTML(field.key) + '" value="' + escapeHTML(value) + '" autocomplete="off">' +
    '</label>';
  }

  function openEditor(blockId) {
    if (!isAdmin) return;
    const block = BLOCKS.find(function (entry) { return entry.id === blockId; });
    if (!block) return;
    buildModal();
    activeBlock = block;
    lastFocus = document.activeElement;

    const heading = modal.querySelector('#site-edit-heading');
    if (heading) heading.textContent = block.title;

    fieldsHost.innerHTML = block.fields.map(function (field) {
      const saved = overrides[block.id] || {};
      const value = Object.prototype.hasOwnProperty.call(saved, field.key)
        ? saved[field.key]
        : DEFAULTS[block.id][field.key];
      return fieldMarkup(field, value == null ? '' : value);
    }).join('');

    if (errorBox) {
      errorBox.textContent = '';
      errorBox.hidden = true;
    }
    modal.hidden = false;
    document.body.classList.add('no-scroll');
    window.setTimeout(function () {
      const first = fieldsHost.querySelector('input, textarea');
      if (first) first.focus({ preventScroll: true });
    }, 40);
  }

  function closeEditor() {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    activeBlock = null;
    document.body.classList.remove('no-scroll');
    if (lastFocus && document.contains(lastFocus)) {
      window.setTimeout(function () { lastFocus.focus({ preventScroll: true }); }, 30);
    }
  }

  function showError(message) {
    if (!errorBox) return;
    errorBox.textContent = message || '';
    errorBox.hidden = !message;
  }

  function readEditor() {
    const values = {};
    activeBlock.fields.forEach(function (field) {
      const input = fieldsHost.querySelector('[data-site-field="' + field.key + '"]');
      values[field.key] = input ? input.value : '';
    });
    return values;
  }

  function saveEditor(event) {
    event.preventDefault();
    if (!activeBlock) return;
    const values = readEditor();
    const saved = {};
    activeBlock.fields.forEach(function (field) {
      const value = String(values[field.key] == null ? '' : values[field.key]).replace(/\r/g, '').trim();
      const fallback = String(DEFAULTS[activeBlock.id][field.key] == null ? '' : DEFAULTS[activeBlock.id][field.key]).trim();
      if (!value) return;
      if (value === fallback) return;
      saved[field.key] = value;
    });

    if (Object.keys(saved).length) overrides[activeBlock.id] = saved;
    else delete overrides[activeBlock.id];
    writeStore();

    const block = activeBlock;
    block.fields.forEach(function (field) {
      applyField(field, Object.prototype.hasOwnProperty.call(saved, field.key) ? saved[field.key] : DEFAULTS[block.id][field.key]);
    });

    showError('');
    closeEditor();
    showToast('Блок сохранён', block.title);
  }

  function resetBlock() {
    if (!activeBlock) return;
    const block = activeBlock;
    delete overrides[block.id];
    writeStore();
    block.fields.forEach(function (field) {
      applyField(field, DEFAULTS[block.id][field.key]);
    });
    closeEditor();
    showToast('Блок сброшен', 'Вернулись исходные тексты: ' + block.title);
  }

   

  function showToast(title, message) {
    let stack = document.getElementById('site-toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.className = 'toast-stack';
      stack.id = 'site-toast-stack';
      stack.setAttribute('aria-live', 'polite');
      document.body.appendChild(stack);
    }
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML = '<span class="toast-icon"><svg class="icon" aria-hidden="true"><use href="#i-check"/></svg></span>' +
      '<div><strong>' + escapeHTML(title) + '</strong>' +
      (message ? '<span>' + escapeHTML(message) + '</span>' : '') + '</div>';
    stack.appendChild(toast);
    window.setTimeout(function () {
      toast.classList.add('is-leaving');
      window.setTimeout(function () { toast.remove(); }, 260);
    }, 3200);
  }

   

  document.addEventListener('click', function (event) {
    const button = event.target.closest('[data-site-edit]');
    if (!button) return;
    event.preventDefault();
    openEditor(button.getAttribute('data-site-edit'));
  });

  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    if (modal && !modal.hidden) closeEditor();
  });

   

  collectDefaults();
  applyAll();
  renderPencils();

  if (Store) {
    if (typeof Store.getUser === 'function') {
      const user = Store.getUser();
      setAdmin(user && user.isAdmin);
    }
    if (typeof Store.init === 'function') {
      Store.init().then(function (user) {
        setAdmin(user && user.isAdmin);
      }).catch(function () {   });
    }
    if (typeof Store.onChange === 'function') {
      Store.onChange(function (user) {
        setAdmin(user && user.isAdmin);
      });
    }
  }

   
  window.addEventListener('load', function () { renderPencils(); });
  window.addEventListener('hashchange', function () { renderPencils(); });
})();
