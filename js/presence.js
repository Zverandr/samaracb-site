


(function () {
  'use strict';

  var box = document.getElementById('site-presence');
  if (!box) return;

  var onlineEl = box.querySelector('[data-presence-online]');
  var todayEl = box.querySelector('[data-presence-today]');
  if (!onlineEl || !todayEl) return;

  var ENDPOINT = 'api/presence.php';
  var CACHE_KEY = 'dvz.presence.v1';
  var CACHE_TTL = 60 * 1000;
  var HEARTBEAT_MS = 60 * 1000;
  var GUEST_STORAGE_KEY = 'dvz.guest.id.v1';
  var guestKeyCache = '';

  


  function randomGuestKey() {
    var bytes = new Uint8Array(16);
    var i;
    try {
      if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
        window.crypto.getRandomValues(bytes);
      } else {
        for (i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
      }
    } catch (error) {
      for (i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    }
    var out = '';
    for (i = 0; i < bytes.length; i += 1) {
      out += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
    }
    return out;
  }

  function guestKey() {
    if (guestKeyCache) return guestKeyCache;
    var key = '';
    try {
      key = String(window.localStorage.getItem(GUEST_STORAGE_KEY) || '');
    } catch (error) {
      key = '';
    }
    if (!/^[a-f0-9]{16,64}$/.test(key)) {
      key = randomGuestKey();
      try {
        window.localStorage.setItem(GUEST_STORAGE_KEY, key);
      } catch (error) {
         
      }
    }
    guestKeyCache = key;
    return key;
  }

  function labels(value) {
    return Array.isArray(value)
      ? value.map(function (item) { return String(item || '').trim(); }).filter(Boolean)
      : [];
  }

  function renderList(el, items, emptyText, adminSet) {
    if (!el) return;
    el.textContent = '';
    if (!items.length) {
      el.textContent = emptyText;
      el.classList.add('is-empty');
      return;
    }
    el.classList.remove('is-empty');
    items.forEach(function (item, index) {
      if (index) el.appendChild(document.createTextNode(', '));
      var span = document.createElement('span');
      span.className = 'footer-presence-name';
      span.textContent = item;
      if (adminSet && adminSet[String(item || '').trim().toLowerCase()]) {
        span.classList.add('is-admin');
        span.title = 'Руководство клуба или администратор';
      }
      el.appendChild(span);
    });
  }

  function guestsWord(count) {
    var tail100 = Math.abs(count) % 100;
    var tail10 = tail100 % 10;
    if (tail100 > 10 && tail100 < 20) return 'гостей';
    if (tail10 > 1 && tail10 < 5) return 'гостя';
    if (tail10 === 1) return 'гость';
    return 'гостей';
  }

  function render(data) {
    if (!data || typeof data !== 'object') return;
    var online = labels(data.online);
    var today = labels(data.today);
    var adminSet = {};
    labels(data.admins).forEach(function (item) {
      adminSet[String(item || '').trim().toLowerCase()] = true;
    });
    

    var guests = Math.max(0, Math.round(Number(data.guestsOnline) || 0));
    var onlineItems = online.slice();
    if (guests > 0) {
      onlineItems.push(guests + ' ' + guestsWord(guests));
    } else if (!onlineItems.length) {
      onlineItems.push('1 гость');
    }
    renderList(onlineEl, onlineItems, '1 гость', adminSet);
    renderList(todayEl, today, 'пока никого', adminSet);
    box.hidden = false;
  }

  function readCache() {
    try {
      var raw = window.localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return null;
      if (Date.now() - Number(data.at) > CACHE_TTL) return null;
      return data.stats && typeof data.stats === 'object' ? data.stats : null;
    } catch (error) {
      return null;
    }
  }

  function saveCache(stats) {
    try {
      window.localStorage.setItem(CACHE_KEY, JSON.stringify({ stats: stats, at: Date.now() }));
    } catch (error) {
       
    }
  }

  var cached = readCache();
  if (cached) render(cached);

  if (typeof window.fetch !== 'function') {
    if (!cached) box.hidden = true;
    return;
  }

  function load(mark) {
    var headers = { Accept: 'application/json' };
    if (mark) headers['Content-Type'] = 'application/json';
    window.fetch(ENDPOINT, {
      method: mark ? 'POST' : 'GET',
      headers: headers,
      body: mark ? JSON.stringify({ guest: guestKey() }) : undefined,
      cache: 'no-store',
      credentials: 'same-origin',
      keepalive: mark
    })
      .then(function (response) {
        var type = response.headers.get('content-type') || '';
        if (!response.ok || type.indexOf('application/json') === -1) throw new Error('presence unavailable');
        return response.json();
      })
      .then(function (data) {
        if (!data || !Array.isArray(data.online) || !Array.isArray(data.today)) throw new Error('presence invalid');
        render(data);
        saveCache(data);
      })
      .catch(function () {
        if (!cached) box.hidden = true;
      });
  }

  

  function boot() {
    var store = window.DivizionStore;
    if (!store || typeof store.init !== 'function') {
      load(true);
      return;
    }
    store.init()
      .then(function () {
        load(true);
        if (typeof store.onChange === 'function') {
          store.onChange(function () { load(true); });
        }
      })
      .catch(function () { load(true); });
  }

  boot();

  window.setInterval(function () {
    if (document.hidden) return;
    load(true);
  }, HEARTBEAT_MS);

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) load(true);
  });
})();
