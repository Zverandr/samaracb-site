


(function () {
  'use strict';

  var box = document.getElementById('site-visits');
  if (!box) return;

  var valueEl = box.querySelector('[data-visits-value]');
  if (!valueEl) return;

  var totalEl = box.querySelector('[data-visits-total]');
  var sinceEl = box.querySelector('[data-visits-since]');
  var sinceDateEl = box.querySelector('[data-visits-since-date]');

  var ENDPOINT = 'api/visits.php';
  var CACHE_KEY = 'dvz.visits.v6';
  var CACHE_TTL = 5 * 60 * 1000;

  function formatNumber(value) {
    var number = Number(value);
    if (!isFinite(number) || number < 0) return '0';
    return number.toLocaleString('ru-RU');
  }

   
  function formatDate(value) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
    if (!match) return '';
    return match[3] + '.' + match[2] + '.' + match[1];
  }

  function renderSince(data) {
    if (!sinceEl || !sinceDateEl) return;
    var date = formatDate(data.since);
    if (!date) {
      sinceEl.hidden = true;
      sinceDateEl.textContent = '';
      return;
    }
    sinceDateEl.textContent = date;
    sinceEl.hidden = false;
  }

  function render(data) {
    if (!data || typeof data !== 'object') return;
    var today = Number(data.visitors);
    if (!isFinite(today) || today < 0) return;

    valueEl.textContent = formatNumber(today);
    if (totalEl) {
      var total = Number(data.total);
      if (isFinite(total) && total >= 0) totalEl.textContent = formatNumber(total);
    }

    renderSince(data);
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
  if (cached) {
    render(cached);
  }

  if (typeof window.fetch !== 'function') {
    if (!cached) box.hidden = true;
    return;
  }

  window.fetch(ENDPOINT, {
    method: 'POST',
    headers: { Accept: 'application/json' },
    body: '',
    cache: 'no-store',
    credentials: 'same-origin',
    keepalive: true
  })
    .then(function (response) {
      var type = response.headers.get('content-type') || '';
      if (!response.ok || type.indexOf('application/json') === -1) throw new Error('visits unavailable');
      return response.json();
    })
    .then(function (data) {
      if (!data || !isFinite(Number(data.visitors))) throw new Error('visits invalid');
      render(data);
      saveCache(data);
    })
    .catch(function () {
       
      if (!cached) box.hidden = true;
    });
})();
