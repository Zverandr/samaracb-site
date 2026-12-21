 
(function () {
  'use strict';

  var config = window.DIVIZION_LISTEN || {};
  var channel = config.channel || 'Весь_Эфир';
  var prefix = config.guestPrefix || 'web';
  var digits = config.guestDigits || 2;
  var mumble = config.mumble || { host: 'm.samarasdr.com', port: 64738 };
  var gateway = config.gateway || { host: window.location.hostname, port: 443 };
  var connectTimeout = config.connectTimeout || 25000;
  var webAppUrl = config.webAppUrl || 'https://srvzvr.ru:64739/index.html?mini=1';
  var webAppName = 'divizion-mumble-app';

  function webAppFeatures() {
    var screenW = window.screen && window.screen.availWidth ? window.screen.availWidth : 1280;
    var screenH = window.screen && window.screen.availHeight ? window.screen.availHeight : 800;
    var width = Math.max(720, Math.min(1180, screenW - 160));
    var height = Math.max(520, Math.min(820, screenH - 140));
    var left = Math.max(0, Math.round((screenW - width) / 2));
    var top = Math.max(0, Math.round((screenH - height) / 2) - 20);
    return 'popup=yes,width=' + width + ',height=' + height +
      ',left=' + left + ',top=' + top +
      ',resizable=yes,scrollbars=yes,menubar=no,toolbar=no,location=no,status=no';
  }

  function openWebApp(event) {
    if (event && (event.defaultPrevented || event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return;

    var win = null;
    try {
      win = window.open(webAppUrl, webAppName, webAppFeatures());
    } catch (error) {
      win = null;
    }

     
    if (!win) return;

    if (event) event.preventDefault();
    try {
      win.focus();
    } catch (error) {   }
  }

  function initWebAppLinks() {
    document.querySelectorAll('[data-mumble-app]').forEach(function (link) {
      link.addEventListener('click', openWebApp);
    });
  }

  initWebAppLinks();

  var els = {
    connect: document.getElementById('mumble-connect'),
    retry: document.getElementById('mumble-retry'),
    disconnect: document.getElementById('mumble-disconnect'),
    frame: document.getElementById('mumble-frame'),
    start: document.getElementById('mumble-start'),
    loading: document.getElementById('mumble-loading'),
    error: document.getElementById('mumble-error'),
    errorText: document.getElementById('mumble-error-text'),
    status: document.getElementById('mumble-status'),
    guestBadge: document.getElementById('mumble-guest-badge'),
    loginValue: document.getElementById('mumble-login-value'),
    copy: document.getElementById('mumble-copy'),
    copyStatus: document.getElementById('mumble-copy-status'),
    download: document.getElementById('mumble-download'),
    stateLabel: document.getElementById('mumble-state-label'),
    loadingGuest: document.getElementById('mumble-loading-guest')
  };

  if (!els.connect || !els.frame) return;

  var guest = '';
  var connecting = false;
  var connected = false;
  var timeoutId = 0;
  var hintId = 0;
  var monitorId = 0;
  var misses = 0;

  function randomNumber(max) {
    if (window.crypto && window.crypto.getRandomValues) {
      var values = new Uint32Array(1);
      window.crypto.getRandomValues(values);
      return (values[0] % max) + 1;
    }
    return Math.floor(Math.random() * max) + 1;
  }

  function makeGuest() {
    var max = Math.pow(10, digits) - 1;
    var number = randomNumber(max);
    var text = String(number);

    while (text.length < digits) text = '0' + text;
    return prefix + text;
  }

  function buildMumbleUrl(name) {
    return 'mumble://' + encodeURIComponent(name || 'web01') +
      '@' + mumble.host + ':' + mumble.port +
      '/' + encodeURIComponent(channel) + '?version=1.2.0';
  }

  function buildFrameUrl(name) {
    var params = new URLSearchParams();
    params.set('address', gateway.host);
    params.set('port', String(gateway.port));
    params.set('username', name);
    params.set('joinDialog', 'true');
    params.set('channel', channel);
    return 'listen/index.html?' + params.toString();
  }

  function syncLinks() {
    var url = buildMumbleUrl(guest);
    document.querySelectorAll('[data-mumble-link]').forEach(function (link) {
      link.setAttribute('href', url);
    });
  }

  function setGuest(name) {
    guest = name;

    if (els.guestBadge) els.guestBadge.textContent = name;
    if (els.loginValue) els.loginValue.textContent = name;
    if (els.loadingGuest) els.loadingGuest.textContent = 'Логин: ' + name;

    syncLinks();
  }

  function setStatus(text, tone) {
    if (!els.status) return;
    els.status.textContent = text;
    if (tone) els.status.dataset.tone = tone;
    else els.status.removeAttribute('data-tone');
  }

  function setState(text, tone) {
    if (!els.stateLabel) return;
    els.stateLabel.textContent = text;

    var label = els.stateLabel.parentElement;
    if (label && label.classList.contains('pulse-label')) {
      label.dataset.state = tone || 'idle';
    }
  }

  function clearTimers() {
    window.clearTimeout(timeoutId);
    timeoutId = 0;
    window.clearTimeout(hintId);
    hintId = 0;
    window.clearInterval(monitorId);
    monitorId = 0;
    misses = 0;
  }

  function stopFrame() {
    try {
      if (els.frame.getAttribute('src') !== 'about:blank') {
        els.frame.setAttribute('src', 'about:blank');
      }
    } catch (error) {
       
    }
  }

  function showStart() {
    if (els.start) els.start.hidden = false;
    if (els.loading) els.loading.hidden = true;
    if (els.error) els.error.hidden = true;
    if (els.disconnect) els.disconnect.hidden = true;
    if (els.guestBadge) els.guestBadge.hidden = true;
    setState('Канал ' + channel, 'idle');
  }

  function fail(message) {
    connecting = false;
    connected = false;
    clearTimers();
    stopFrame();

    if (els.start) els.start.hidden = true;
    if (els.loading) els.loading.hidden = true;
    if (els.error) els.error.hidden = false;
    if (els.errorText) els.errorText.textContent = message || 'Не удалось подключиться к эфиру.';
    if (els.disconnect) els.disconnect.hidden = true;
    if (els.guestBadge) els.guestBadge.hidden = true;

    setStatus(message || 'Ошибка подключения', 'error');
    setState('Эфир недоступен', 'error');
  }

  function markJoined() {
    connected = true;
    connecting = false;
    clearTimers();

    if (els.start) els.start.hidden = true;
    if (els.loading) els.loading.hidden = true;
    if (els.error) els.error.hidden = true;
    if (els.disconnect) els.disconnect.hidden = false;
    if (els.guestBadge) els.guestBadge.hidden = false;

    setStatus('Вы в эфире · ' + guest, 'live');
    setState('В эфире', 'live');

    startMonitor();
    tryResumeAudio();
  }

  function tryResumeAudio() {
    try {
      var frameWindow = els.frame.contentWindow;
      if (frameWindow && typeof frameWindow.__dvzResumeAudio === 'function') {
        frameWindow.__dvzResumeAudio();
      }
    } catch (error) {
       
    }
  }

  function startMonitor() {
    window.clearInterval(monitorId);
    misses = 0;

    monitorId = window.setInterval(function () {
      if (!connected) return;

      try {
        var doc = els.frame.contentDocument;
        if (!doc) return;

        var errorDialog = doc.querySelector('.error-dialog');
        if (errorDialog && errorDialog.style.display !== 'none' &&
            (errorDialog.textContent || '').trim()) {
          fail('Соединение с эфиром прервано. Попробуйте подключиться ещё раз.');
          return;
        }

        if (doc.querySelector('.channel-root .channel')) {
          misses = 0;
          return;
        }

        misses += 1;
        if (misses >= 2) {
          fail('Соединение с эфиром прервано. Попробуйте подключиться ещё раз.');
        }
      } catch (error) {
         
      }
    }, 3000);
  }

  function connect() {
    if (connecting) return;

    connecting = true;
    connected = false;
    clearTimers();

    var name = makeGuest();
     
    for (var attempt = 0; attempt < 4 && name === guest; attempt += 1) name = makeGuest();
    setGuest(name);

    if (els.start) els.start.hidden = true;
    if (els.error) els.error.hidden = true;
    if (els.loading) els.loading.hidden = false;
    if (els.disconnect) els.disconnect.hidden = true;
    if (els.guestBadge) els.guestBadge.hidden = true;

    setStatus('Подключаемся к эфиру…', 'wait');
    setState('Подключение…', 'wait');

    els.frame.setAttribute('src', buildFrameUrl(name));

    hintId = window.setTimeout(function () {
      if (connecting) setStatus('Клиент загружается, это может занять до минуты…', 'wait');
    }, 15000);

    timeoutId = window.setTimeout(function () {
      if (connected) return;
      fail('Сервер эфира не ответил. Попробуйте ещё раз через минуту или откройте Mumble на компьютере.');
    }, connectTimeout);
  }

  function disconnect() {
    connecting = false;
    connected = false;
    clearTimers();
    stopFrame();
    showStart();
    setStatus('Отключено');
  }

  function onFrameMessage(event) {
    if (event.source !== els.frame.contentWindow) return;

    var data = event.data;
    if (!data || data.source !== 'dvz-listen') return;
    if (data.guest && data.guest !== guest) return;

    if (data.status === 'ready') {
      if (connecting) setStatus('Клиент загружен, подключаемся к серверу…', 'wait');
      return;
    }

    if (data.status === 'connecting') {
      if (connecting) setStatus('Соединяемся с сервером Mumble…', 'wait');
      return;
    }

    if (data.status === 'connected') {
      if (connecting) setStatus('Соединение установлено, входим в «' + channel + '»…', 'wait');
      return;
    }

    if (data.status === 'joined') {
       
      if (connecting) markJoined();
      return;
    }

    if (data.status === 'needs-gesture') {
      if (connecting || connected) setStatus('Нажмите «Включить звук» в плеере.', 'wait');
      return;
    }

    if (data.status === 'audio-on') {
      if (connected) setStatus('Вы в эфире · ' + guest, 'live');
      return;
    }

    if (data.status === 'error') {
       
      if (data.message && window.console) window.console.warn('[mumble]', data.message);
      if (connecting || connected) {
        fail('Не удалось подключиться к эфиру. Проверьте соединение и попробуйте ещё раз.');
      }
      return;
    }

    if (data.status === 'disconnected') {
      if (connected) fail('Соединение с эфиром прервано. Попробуйте подключиться ещё раз.');
    }
  }

  function legacyCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(area);
    area.select();

    var ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (error) {
      ok = false;
    }

    area.remove();
    return ok;
  }

  function copyConnection() {
    var text = 'Mumble\nСервер: ' + mumble.host + '\nПорт: ' + mumble.port +
      '\nКанал: ' + channel + '\nЛогин: ' + (guest || makeGuest());

    function done(ok) {
      if (!els.copyStatus) return;
      els.copyStatus.textContent = ok
        ? 'Данные скопированы.'
        : 'Не удалось скопировать — выделите данные вручную.';
      window.setTimeout(function () {
        if (els.copyStatus) els.copyStatus.textContent = '';
      }, 4000);
    }

    if (window.navigator.clipboard && window.navigator.clipboard.writeText) {
      window.navigator.clipboard.writeText(text).then(function () {
        done(true);
      }).catch(function () {
        done(legacyCopy(text));
      });
      return;
    }

    done(legacyCopy(text));
  }

  function viewIsMumble() {
    return String(window.location.hash || '').replace(/^#/, '') === 'mumble';
  }

  function init() {
    setGuest(makeGuest());
    stopFrame();
    showStart();
    setStatus('Готово к подключению');

    if (els.download) {
      els.download.setAttribute('href', config.downloadUrl || 'https://www.mumble.info/downloads/');
    }

    els.connect.addEventListener('click', connect);
    if (els.retry) els.retry.addEventListener('click', connect);
    if (els.disconnect) els.disconnect.addEventListener('click', disconnect);
    if (els.copy) els.copy.addEventListener('click', copyConnection);

    window.addEventListener('message', onFrameMessage);
    window.addEventListener('hashchange', function () {
      if (!viewIsMumble() && (connecting || connected)) disconnect();
    });
    window.addEventListener('pagehide', stopFrame);
  }

  init();
}());
