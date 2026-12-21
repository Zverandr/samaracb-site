


(function () {
  'use strict';

  const Store = window.DivizionStore;
  if (!Store) return;
  const Api = window.DivizionApi;

  const KEY = 'dvz.leaders.v1';
  const VOTE_OPTIONS = [
    { value: 'for', label: 'За', short: 'За' },
    { value: 'against', label: 'Против', short: 'Против' },
    { value: 'abstain', label: 'Воздержался', short: 'Воздержался' },
    { value: 'discuss', label: 'Требуется обсудить', short: 'Обсудить' }
  ];
  const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

  const els = {};
  const state = {
    filter: 'all',
    query: '',
    composerOpen: false,
    pendingDelete: '',
    openComments: new Set()
  };
  let deleteTimer = 0;
  let cache = null;
  let loaded = false;
  let loadError = '';
  let syncing = false;
  let shellPromise = null;
  const SHELL_URL = 'leaders/section.html?v=20261231-1';

  function $(selector, root) { return (root || document).querySelector(selector); }

  function escapeHTML(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  function uid() {
    return 'ld-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function plural(count, forms) {
    const abs = Math.abs(count) % 100;
    const last = abs % 10;
    if (abs > 10 && abs < 20) return forms[2];
    if (last > 1 && last < 5) return forms[1];
    if (last === 1) return forms[0];
    return forms[2];
  }

  function pad(value) { return String(value).padStart(2, '0'); }

  function formatDate(stamp) {
    const date = new Date(Number(stamp) || Date.now());
    if (Number.isNaN(date.getTime())) return '';
    return date.getDate() + ' ' + MONTHS[date.getMonth()] + ' ' + date.getFullYear() +
      ', ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
  }

   

  function isRemote() {
    return Boolean(Store.isRemote && Store.isRemote());
  }

  function readTopics() {
    if (isRemote()) return Array.isArray(cache) ? cache : [];
    try {
      const raw = window.localStorage.getItem(KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list.filter(function (item) { return item && item.id; }) : [];
    } catch (error) {
      return [];
    }
  }

  function writeTopics(list) {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(list));
      return true;
    } catch (error) {
      return false;
    }
  }

  function applyRemote(data) {
    cache = data && Array.isArray(data.topics) ? data.topics : [];
    loaded = true;
    loadError = '';
  }

  async function loadTopics(force) {
    if (!isRemote()) return readTopics();
    if (!canUse()) {
      cache = [];
      return cache;
    }
    if (loaded && !force) return cache;
    try {
      applyRemote(await Api.get('api/leaders.php'));
    } catch (error) {
      loadError = error.message || 'Не удалось загрузить темы.';
      loaded = false;
    }
    return readTopics();
  }

  async function remoteAction(payload) {
    const data = await Api.post('api/leaders.php', payload);
    applyRemote(data);
    return data;
  }

  function findTopic(id) {
    return readTopics().find(function (item) { return item.id === id; });
  }

  function updateTopic(id, updater) {
    const list = readTopics();
    const index = list.findIndex(function (item) { return item.id === id; });
    if (index === -1) return null;
    const next = updater(list[index]);
    if (!next) return null;
    list[index] = next;
    if (!writeTopics(list)) {
      showToast('Не удалось сохранить', 'В браузере закончилось место для данных.');
      return null;
    }
    return next;
  }

   

  function showToast(title, text, type) {
    const stack = $('#toast-stack');
    if (!stack) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML =
      '<span class="toast-icon"><svg class="icon" aria-hidden="true"><use href="#' + (type === 'info' ? 'i-wave' : 'i-check') + '"/></svg></span>' +
      '<div><strong>' + escapeHTML(title) + '</strong>' +
      (text ? '<span>' + escapeHTML(text) + '</span>' : '') + '</div>';
    stack.appendChild(toast);
    while (stack.children.length > 3) stack.removeChild(stack.firstElementChild);
    window.setTimeout(function () {
      toast.classList.add('is-leaving');
      window.setTimeout(function () { toast.remove(); }, 280);
    }, 4300);
  }

   

  function currentUser() { return Store.getUser(); }
  function canUse() { const user = currentUser(); return Boolean(user && user.isLeader); }

  function syncOpenLink(user) {
    if (els.openLink) els.openLink.hidden = !(user && user.isLeader);
  }

  function bindGateLogin(root) {
    const button = root ? root.querySelector('#ld-gate-login') : null;
    if (!button) return;
    button.addEventListener('click', function () {
      const login = $('#login-btn');
      if (login) login.click();
    });
  }

  function renderGateOnly(user) {
    if (!els.root) return;
    els.root.innerHTML =
      '<div class="ld-gate" id="ld-gate">' +
        '<span class="ld-gate-icon"><svg class="icon icon--xl" aria-hidden="true"><use href="#i-lock"/></svg></span>' +
        '<h3>Доступ только для руководителей клуба</h3>' +
        (user
          ? '<p id="ld-gate-text">Раздел доступен только участникам группы «Руководство клуба». Попросите администратора открыть вам доступ.</p>'
          : '') +
        (user ? '' : '<button class="btn btn-primary btn-sm" type="button" id="ld-gate-login">Войти в клуб</button>') +
      '</div>';
    els.gate = $('#ld-gate', els.root);
    els.gateText = $('#ld-gate-text', els.root);
    els.gateLogin = $('#ld-gate-login', els.root);
    els.app = null;
    bindGateLogin(els.root);
    syncOpenLink(user);
  }

  function ensureShell() {
    if (els.app) return Promise.resolve(true);
    if (shellPromise) return shellPromise;
    if (!els.root) return Promise.resolve(false);
    els.root.innerHTML = '<div class="ld-gate"><h3>Загружаем раздел…</h3></div>';
    shellPromise = fetch(SHELL_URL, { credentials: 'same-origin', cache: 'no-cache' })
      .then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.text();
      })
      .then(function (html) {
        els.root.innerHTML = html;
        cacheElements();
        bindEvents();
        return true;
      })
      .catch(function () {
        shellPromise = null;
        if (!els.root) return false;
        els.root.innerHTML =
          '<div class="ld-gate" id="ld-gate">' +
            '<span class="ld-gate-icon"><svg class="icon icon--xl" aria-hidden="true"><use href="#i-lock"/></svg></span>' +
            '<h3>Не удалось открыть раздел</h3>' +
            '<p>Проверьте связь и попробуйте ещё раз.</p>' +
            '<button class="btn btn-ghost btn-sm" type="button" id="ld-gate-retry">Повторить</button>' +
          '</div>';
        const retry = $('#ld-gate-retry', els.root);
        if (retry) retry.addEventListener('click', function () {
          shellPromise = null;
          sync();
        });
        return false;
      });
    return shellPromise;
  }

  function sync() {
    if (!els.section) return;
    const user = currentUser();
    if (!user || !user.isLeader) {
      renderGateOnly(user);
      return;
    }
    syncOpenLink(user);
    ensureShell().then(function (ok) {
      if (!ok) return;
      render();
      if (String(window.location.hash || '').indexOf('#leaders') === 0) {
        loadTopics(true).then(render);
      }
    });
  }

  function renderGate(user) {
    if (!els.gate) return;
    els.gate.hidden = canUse();
    if (els.gateText) {
      els.gateText.hidden = !user;
      els.gateText.textContent = user
        ? 'Раздел доступен только участникам группы «Руководство клуба». Попросите администратора открыть вам доступ.'
        : '';
    }
    if (els.gateLogin) els.gateLogin.hidden = Boolean(user);
    if (els.createBtn) els.createBtn.hidden = !canUse();
  }

   

  function bodyMarkup(text) {
    const value = String(text || '').trim();
    if (!value) return '';
    return value.split(/\n{2,}/).map(function (block) {
      return '<p>' + escapeHTML(block).replace(/\n/g, '<br>') + '</p>';
    }).join('');
  }

  function votersOf(topic, value) {
    const votes = topic.votes || {};
    return Object.keys(votes).map(function (email) { return votes[email]; }).filter(function (vote) {
      return vote && vote.value === value;
    });
  }

  function votedNames(list) {
    return list.map(function (vote) { return escapeHTML(vote.name || 'Участник'); }).join(', ');
  }

  function voteMarkup(topic, user) {
    const closed = topic.status === 'closed';
    const votes = topic.votes || {};
    const mine = votes[user.email] ? votes[user.email].value : '';
    const buttons = VOTE_OPTIONS.map(function (option) {
      const count = votersOf(topic, option.value).length;
      const active = mine === option.value;
      return '<button class="ld-vote' + (active ? ' is-active' : '') + '" type="button"' +
        ' data-ld-vote="' + option.value + '" data-ld-topic="' + escapeHTML(topic.id) + '"' +
        ' aria-pressed="' + (active ? 'true' : 'false') + '"' +
        (closed ? ' disabled' : '') + '>' +
        '<span class="ld-vote-name">' + escapeHTML(option.label) + '</span>' +
        '<span class="ld-vote-count">' + count + '</span>' +
        '</button>';
    }).join('');

    const tally = VOTE_OPTIONS.map(function (option) {
      const voters = votersOf(topic, option.value);
      if (!voters.length) return '';
      return '<li><span class="ld-tally-name">' + escapeHTML(option.short) + ':</span> ' + votedNames(voters) + '</li>';
    }).filter(Boolean).join('');

    const total = Object.keys(votes).length;
    return '<section class="ld-vote-block" aria-label="Голосование">' +
      '<div class="ld-block-head">' +
        '<h4>Голосование</h4>' +
        '<span class="ld-block-note">' + (closed
          ? 'Закрыто · проголосовало ' + total
          : 'Открытое · можно изменить до закрытия · проголосовало ' + total) + '</span>' +
      '</div>' +
      '<div class="ld-votes">' + buttons + '</div>' +
      (tally ? '<ul class="ld-tally" role="list">' + tally + '</ul>' : '<p class="ld-muted">Голосов пока нет.</p>') +
    '</section>';
  }

  function commentsMarkup(topic, user) {
    const closed = topic.status === 'closed';
    const comments = Array.isArray(topic.comments) ? topic.comments : [];
    const open = state.openComments.has(topic.id);
    const list = comments.length
      ? '<ul class="ld-comments-list" role="list">' + comments.map(function (comment) {
          return '<li class="ld-comment">' +
            '<div class="ld-comment-head">' +
              '<strong>' + escapeHTML(comment.name || 'Участник') + '</strong>' +
              '<time datetime="' + new Date(Number(comment.at) || Date.now()).toISOString() + '">' + formatDate(comment.at) + '</time>' +
            '</div>' +
            '<p>' + escapeHTML(comment.text || '').replace(/\n/g, '<br>') + '</p>' +
          '</li>';
        }).join('') + '</ul>'
      : '<p class="ld-muted">Комментариев пока нет.</p>';

    const form = closed
      ? '<p class="ld-muted ld-comments-closed"><svg class="icon" aria-hidden="true"><use href="#i-lock"/></svg> Обсуждение закрыто вместе с темой.</p>'
      : '<form class="ld-comment-form" data-ld-comment-form="' + escapeHTML(topic.id) + '">' +
          '<label class="sr-only" for="ld-comment-' + escapeHTML(topic.id) + '">Комментарий</label>' +
          '<textarea id="ld-comment-' + escapeHTML(topic.id) + '" name="text" rows="2" maxlength="1200" placeholder="Написать комментарий…" required></textarea>' +
          '<button class="btn btn-primary btn-sm" type="submit">' +
            '<svg class="icon" aria-hidden="true"><use href="#i-send"/></svg> Отправить' +
          '</button>' +
        '</form>';

    return '<details class="ld-comments" data-ld-comments="' + escapeHTML(topic.id) + '"' + (open ? ' open' : '') + '>' +
      '<summary>Комментарии <span class="ld-comment-count">' + comments.length + '</span></summary>' +
      list + form +
    '</details>';
  }

  function cardMarkup(topic, user) {
    const closed = topic.status === 'closed';
    const mine = topic.authorEmail === user.email;
    const canManage = mine || user.isAdmin;
    const acks = topic.acks || {};
    const acked = Boolean(acks[user.email]);
    const ackNames = Object.keys(acks).map(function (email) { return acks[email] && acks[email].name; }).filter(Boolean);
    const pendingDelete = state.pendingDelete === topic.id;

    const tools = canManage
      ? '<div class="ld-card-tools">' +
          '<button class="btn btn-ghost btn-sm" type="button" data-ld-close="' + escapeHTML(topic.id) + '">' +
            (closed ? 'Открыть снова' : 'Закрыть тему') +
          '</button>' +
          (closed
            ? '<button class="ld-delete' + (pendingDelete ? ' is-confirm' : '') + '" type="button" data-ld-delete="' + escapeHTML(topic.id) + '"' +
                ' aria-label="' + (pendingDelete ? 'Подтвердить удаление темы' : 'Удалить тему') + '"' +
                ' title="' + (pendingDelete ? 'Нажмите ещё раз, чтобы удалить' : 'Удалить тему') + '">' +
                '<svg class="icon" aria-hidden="true"><use href="#i-trash"/></svg>' +
                (pendingDelete ? '<span>Удалить?</span>' : '') +
              '</button>'
            : '') +
        '</div>'
      : '';

    const status = closed
      ? '<span class="ld-badge ld-badge--closed">Закрыта</span>'
      : '<span class="ld-badge ld-badge--open">Открыта</span>';

    return '<article class="ld-card' + (closed ? ' is-closed' : '') + '" data-ld-card="' + escapeHTML(topic.id) + '">' +
      '<header class="ld-card-head">' +
        '<div class="ld-card-heading">' +
          status +
          '<h3 class="ld-card-title">' + escapeHTML(topic.title) + '</h3>' +
          '<p class="ld-card-meta">' +
            'Создал(а) ' + escapeHTML(topic.authorName || 'Руководитель') +
            ' · <time datetime="' + new Date(Number(topic.createdAt) || Date.now()).toISOString() + '">' + formatDate(topic.createdAt) + '</time>' +
            (closed && topic.closedAt ? ' · закрыта ' + formatDate(topic.closedAt) : '') +
          '</p>' +
        '</div>' +
        tools +
      '</header>' +
      '<div class="ld-card-body">' + bodyMarkup(topic.body) + '</div>' +
      '<div class="ld-ack-row">' +
        '<button class="ld-ack' + (acked ? ' is-done' : '') + '" type="button" data-ld-ack="' + escapeHTML(topic.id) + '"' +
          ' aria-pressed="' + (acked ? 'true' : 'false') + '"' + (closed ? ' disabled' : '') + '>' +
          '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg> ' +
          (acked ? 'Ознакомлен' : 'Отметить «Ознакомлен»') +
        '</button>' +
        (ackNames.length
          ? '<p class="ld-ack-list">Ознакомились (' + ackNames.length + '): ' + ackNames.map(escapeHTML).join(', ') + '</p>'
          : '<p class="ld-ack-list ld-muted">Отметку «Ознакомлен» пока никто не поставил.</p>') +
      '</div>' +
      voteMarkup(topic, user) +
      commentsMarkup(topic, user) +
    '</article>';
  }

  function visibleTopics(topics) {
    const query = state.query.trim().toLowerCase();
    return topics.filter(function (topic) {
      if (state.filter === 'open' && topic.status === 'closed') return false;
      if (state.filter === 'closed' && topic.status !== 'closed') return false;
      if (!query) return true;
      const haystack = [topic.title, topic.body, topic.authorName].join(' ').toLowerCase();
      return haystack.indexOf(query) !== -1;
    }).sort(function (a, b) {
      return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
    });
  }

  function render() {
    if (!els.section) return;
    const user = currentUser();
    const allowed = Boolean(user && user.isLeader);

    if (els.openLink) els.openLink.hidden = !allowed;
    renderGate(user);
    if (els.app) els.app.hidden = !allowed;
    if (els.composer) els.composer.hidden = !allowed || !state.composerOpen;
    if (!allowed) {
      if (els.list) els.list.innerHTML = '';
      if (els.count) els.count.textContent = 'Закрытый раздел';
      updateTabs([]);
      return;
    }

    if (els.list && isRemote() && !loaded) {
      els.list.innerHTML = '<div class="ld-empty">' +
        '<svg class="icon icon--xl" aria-hidden="true"><use href="#i-users"/></svg>' +
        '<h3>' + (loadError ? 'Не удалось загрузить' : 'Загружаем темы…') + '</h3>' +
        '<p>' + escapeHTML(loadError || 'Секунду, данные приходят с сервера.') + '</p>' +
        (loadError ? '<button class="btn btn-ghost btn-sm" type="button" data-ld-reset>Повторить</button>' : '') +
      '</div>';
      if (els.count) els.count.textContent = loadError ? 'Нет связи с сервером' : 'Загрузка…';
      updateTabs([]);
      return;
    }

    const topics = readTopics();
    const openCount = topics.filter(function (topic) { return topic.status !== 'closed'; }).length;
    if (els.count) {
      els.count.textContent = topics.length
        ? topics.length + ' ' + plural(topics.length, ['тема', 'темы', 'тем']) + ' · ' + openCount + ' ' + plural(openCount, ['открыта', 'открыты', 'открыто'])
        : 'Пока нет тем';
    }
    updateTabs(topics);

    const items = visibleTopics(topics);
    if (!els.list) return;
    if (!items.length) {
      els.list.innerHTML = '<div class="ld-empty">' +
        '<svg class="icon icon--xl" aria-hidden="true"><use href="#' + (state.query ? 'i-search' : 'i-users') + '"/></svg>' +
        '<h3>' + (state.query ? 'Ничего не найдено' : 'Тем пока нет') + '</h3>' +
        '<p>' + (state.query
          ? 'Попробуйте изменить запрос или сбросить фильтр.'
          : 'Создайте первую тему: вопрос, повестку заседания или организационное поручение.') + '</p>' +
        (state.query
          ? '<button class="btn btn-ghost btn-sm" type="button" data-ld-reset>Сбросить поиск</button>'
          : '') +
      '</div>';
      return;
    }
    els.list.innerHTML = items.map(function (topic) { return cardMarkup(topic, user); }).join('');
  }

  function updateTabs(topics) {
    const counts = {
      all: topics.length,
      open: topics.filter(function (topic) { return topic.status !== 'closed'; }).length,
      closed: topics.filter(function (topic) { return topic.status === 'closed'; }).length
    };
    Object.keys(counts).forEach(function (key) {
      const node = $('[data-ld-count="' + key + '"]');
      if (node) node.textContent = counts[key];
    });
    document.querySelectorAll('[data-ld-filter]').forEach(function (chip) {
      const active = chip.getAttribute('data-ld-filter') === state.filter;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }

   

  function setFilter(filter) {
    state.filter = filter;
    render();
  }

  async function toggleAck(id, user) {
    const topic = findTopic(id);
    if (!topic || topic.status === 'closed') return;
    const acks = topic.acks || {};
    const wasAcked = Boolean(acks[user.email]);
    if (isRemote()) {
      try {
        await remoteAction({ action: 'ack', topicId: id });
      } catch (error) {
        showToast('Не удалось сохранить', error.message || 'Попробуйте ещё раз.');
        return;
      }
    } else {
      updateTopic(id, function (current) {
        const nextAcks = Object.assign({}, current.acks || {});
        if (wasAcked) delete nextAcks[user.email];
        else nextAcks[user.email] = { name: user.name, at: Date.now() };
        return Object.assign({}, current, { acks: nextAcks });
      });
    }
    showToast(wasAcked ? 'Отметка снята' : 'Ознакомлен', wasAcked ? 'Тема больше не отмечена как прочитанная.' : 'Отметка сохранена для этой темы.');
    render();
  }

  async function castVote(id, value, user) {
    const topic = findTopic(id);
    if (!topic || topic.status === 'closed') return;
    const option = VOTE_OPTIONS.find(function (item) { return item.value === value; });
    if (!option) return;
    const current = (topic.votes || {})[user.email];
    if (current && current.value === value) return;
    if (isRemote()) {
      try {
        await remoteAction({ action: 'vote', topicId: id, choice: value });
      } catch (error) {
        showToast('Не удалось проголосовать', error.message || 'Попробуйте ещё раз.');
        return;
      }
    } else {
      updateTopic(id, function (item) {
        const nextVotes = Object.assign({}, item.votes || {});
        nextVotes[user.email] = { value: value, name: user.name, at: Date.now() };
        return Object.assign({}, item, { votes: nextVotes });
      });
    }
    showToast('Голос учтён', 'Ваш выбор: ' + option.label + '. Можно изменить до закрытия темы.');
    render();
  }

  async function toggleStatus(id, user) {
    const topic = findTopic(id);
    if (!topic) return;
    if (topic.authorEmail !== user.email && !user.isAdmin) {
      showToast('Недостаточно прав', 'Закрывать тему может автор или администратор.');
      return;
    }
    const closing = topic.status !== 'closed';
    if (isRemote()) {
      try {
        await remoteAction({ action: closing ? 'close' : 'reopen', topicId: id });
      } catch (error) {
        showToast('Не удалось изменить тему', error.message || 'Попробуйте ещё раз.');
        return;
      }
    } else {
      updateTopic(id, function (item) {
        return Object.assign({}, item, {
          status: closing ? 'closed' : 'open',
          closedAt: closing ? Date.now() : null,
          closedBy: closing ? user.name : null
        });
      });
    }
    showToast(closing ? 'Тема закрыта' : 'Тема открыта', closing
      ? 'Голосование и комментарии закрыты, результаты остались на месте.'
      : 'Можно снова голосовать и комментировать.');
    render();
  }

  async function requestDelete(id, user) {
    const topic = findTopic(id);
    if (!topic) return;
    if (topic.authorEmail !== user.email && !user.isAdmin) {
      showToast('Недостаточно прав', 'Удалить тему может автор или администратор.');
      return;
    }
    if (topic.status !== 'closed') {
      showToast('Сначала закройте тему', 'Удалить можно только закрытую тему.');
      return;
    }
    if (state.pendingDelete !== id) {
      state.pendingDelete = id;
      render();
      window.clearTimeout(deleteTimer);
      deleteTimer = window.setTimeout(function () {
        if (state.pendingDelete === id) {
          state.pendingDelete = '';
          render();
        }
      }, 4000);
      return;
    }
    window.clearTimeout(deleteTimer);
    state.pendingDelete = '';
    if (isRemote()) {
      try {
        await remoteAction({ action: 'delete', topicId: id });
      } catch (error) {
        showToast('Не удалось удалить', error.message || 'Попробуйте ещё раз.');
        return;
      }
    } else {
      const list = readTopics().filter(function (item) { return item.id !== id; });
      writeTopics(list);
    }
    state.openComments.delete(id);
    showToast('Тема удалена', 'Запись убрана из раздела руководства.');
    render();
  }

  async function addComment(id, text, user) {
    const value = String(text || '').trim();
    if (value.length < 2) return false;
    const topic = findTopic(id);
    if (!topic || topic.status === 'closed') {
      showToast('Обсуждение закрыто', 'Вернуть тему в работу может автор или администратор.');
      return false;
    }
    if (isRemote()) {
      try {
        await remoteAction({ action: 'comment', topicId: id, text: value });
      } catch (error) {
        showToast('Не удалось отправить', error.message || 'Попробуйте ещё раз.');
        return false;
      }
    } else {
      updateTopic(id, function (item) {
        const comments = Array.isArray(item.comments) ? item.comments.slice() : [];
        comments.push({ id: uid(), email: user.email, name: user.name, at: Date.now(), text: value });
        return Object.assign({}, item, { comments: comments });
      });
    }
    state.openComments.add(id);
    showToast('Комментарий добавлен', 'Его увидят все руководители клуба.');
    render();
    return true;
  }

  async function createTopic(title, body, user) {
    if (isRemote()) {
      try {
        await remoteAction({ action: 'create', title: title, body: body });
      } catch (error) {
        setFormError(error.message || 'Не удалось создать тему.');
        return false;
      }
    } else {
      const topics = readTopics();
      topics.push({
        id: uid(),
        title: title,
        body: body,
        authorEmail: user.email,
        authorName: user.name,
        createdAt: Date.now(),
        status: 'open',
        closedAt: null,
        closedBy: null,
        acks: {},
        votes: {},
        comments: []
      });
      if (!writeTopics(topics)) {
        showToast('Не удалось сохранить', 'В браузере закончилось место для данных.');
        return false;
      }
    }
    state.filter = 'all';
    state.query = '';
    if (els.search) els.search.value = '';
    state.composerOpen = false;
    if (els.composerForm) els.composerForm.reset();
    setFormError('');
    showToast('Тема создана', 'Руководители клуба увидят её в этом разделе.');
    render();
    return true;
  }

  function setFormError(message) {
    if (!els.error) return;
    els.error.textContent = message || '';
    els.error.hidden = !message;
  }

   

  function bindEvents() {    if (els.createBtn) {
      els.createBtn.addEventListener('click', function () {
        state.composerOpen = true;
        render();
        if (els.title) els.title.focus();
      });
    }

    if (els.composerForm) {
      els.composerForm.addEventListener('submit', function (event) {
        event.preventDefault();
        const user = currentUser();
        if (!user || !user.isLeader) return;
        const title = els.title ? els.title.value.trim() : '';
        const body = els.text ? els.text.value.trim() : '';
        if (title.length < 3) {
          setFormError('Укажите тему — хотя бы 3 символа.');
          if (els.title) els.title.focus();
          return;
        }
        if (body.length < 3) {
          setFormError('Добавьте описание: что нужно решить или обсудить.');
          if (els.text) els.text.focus();
          return;
        }
        createTopic(title, body, user);
      });
      els.composerForm.addEventListener('input', function () { setFormError(''); });
    }

    [els.composerCancel, els.composerClose].forEach(function (button) {
      if (!button) return;
      button.addEventListener('click', function () {
        state.composerOpen = false;
        if (els.composerForm) els.composerForm.reset();
        setFormError('');
        render();
      });
    });

    if (els.search) {
      els.search.addEventListener('input', function () {
        state.query = els.search.value;
        render();
      });
    }

    if (els.toolbar) {
      els.toolbar.addEventListener('click', function (event) {
        const chip = event.target.closest('[data-ld-filter]');
        if (chip) setFilter(chip.getAttribute('data-ld-filter'));
      });
    }

    if (els.list) {
      els.list.addEventListener('click', function (event) {
        const user = currentUser();
        if (!user || !user.isLeader) return;
        const reset = event.target.closest('[data-ld-reset]');
        if (reset) {
          if (loadError && isRemote()) {
            loadError = '';
            loaded = false;
            render();
            loadTopics(true).then(render);
            return;
          }
          state.query = '';
          if (els.search) els.search.value = '';
          render();
          return;
        }
        const ack = event.target.closest('[data-ld-ack]');
        if (ack) {
          toggleAck(ack.getAttribute('data-ld-ack'), user);
          return;
        }
        const vote = event.target.closest('[data-ld-vote]');
        if (vote) {
          castVote(vote.getAttribute('data-ld-topic'), vote.getAttribute('data-ld-vote'), user);
          return;
        }
        const closeBtn = event.target.closest('[data-ld-close]');
        if (closeBtn) {
          toggleStatus(closeBtn.getAttribute('data-ld-close'), user);
          return;
        }
        const remove = event.target.closest('[data-ld-delete]');
        if (remove) {
          requestDelete(remove.getAttribute('data-ld-delete'), user);
        }
      });

      els.list.addEventListener('submit', function (event) {
        const form = event.target.closest('[data-ld-comment-form]');
        if (!form) return;
        event.preventDefault();
        const user = currentUser();
        if (!user || !user.isLeader) return;
        const field = form.querySelector('textarea[name="text"]');
        const value = field ? field.value : '';
        if (!String(value).trim()) return;
        addComment(form.getAttribute('data-ld-comment-form'), value, user);
      });

      els.list.addEventListener('toggle', function (event) {
        const details = event.target;
        if (!details || !details.getAttribute || !details.getAttribute('data-ld-comments')) return;
        const id = details.getAttribute('data-ld-comments');
        if (details.open) state.openComments.add(id);
        else state.openComments.delete(id);
      }, true);
    }

    if (els.gateLogin) {
      els.gateLogin.addEventListener('click', function () {
        const login = $('#login-btn');
        if (login) login.click();
      });
    }
  }

  function cacheElements() {
    els.section = $('#leaders');
    els.root = $('#ld-root');
    els.gate = $('#ld-gate');
    els.gateText = $('#ld-gate-text');
    els.gateLogin = $('#ld-gate-login');
    els.app = $('#ld-app');
    els.createBtn = $('#ld-create-btn');
    els.composer = $('#ld-composer-form');
    els.composerForm = $('#ld-composer-form');
    els.composerCancel = $('#ld-composer-cancel');
    els.composerClose = $('#ld-composer-close');
    els.title = $('#ld-title');
    els.text = $('#ld-text');
    els.error = $('#ld-error');
    els.toolbar = $('#ld-toolbar');
    els.search = $('#ld-search');
    els.list = $('#ld-list');
    els.count = $('#ld-count');
    els.openLink = $('#leaders-open');
  }

  function openLeaders() {
    if (String(window.location.hash || '') === '#leaders') sync();
    else window.location.hash = '#leaders';
    const dropdown = $('#user-dropdown');
    if (dropdown) dropdown.hidden = true;
    const chip = $('#user-chip-btn');
    if (chip) chip.setAttribute('aria-expanded', 'false');
  }

  function bindGlobal() {
    if (els.openLink) els.openLink.addEventListener('click', openLeaders);
    window.addEventListener('hashchange', function () {
      if (String(window.location.hash || '').indexOf('#leaders') !== 0) return;
      sync();
    });
  }

  function boot() {
    cacheElements();
    if (!els.section) return;
    bindGlobal();
    const ready = Store.init ? Store.init() : Promise.resolve();
    ready.then(sync).catch(sync);
    Store.onChange(function () {
      cache = null;
      loaded = false;
      loadError = '';
      sync();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
}());
