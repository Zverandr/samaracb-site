(function () {
  'use strict';

  var config = window.DIVIZION_LISTEN || {};
  var stream = config.divizionStream || {};
  var DIRECT = stream.direct || 'http://srvzvr.ru:8000/stream.mp3';
  var SECURE = stream.secure || 'https://srvzvr.ru:64739/icecast/stream.mp3';
  var STATUS_DIRECT = stream.statusDirect || 'http://srvzvr.ru:8000/api/status';
  var STATUS_SECURE = stream.statusSecure || 'https://srvzvr.ru:64739/icecast/api/status';
  var TOOLTIP = 'Онлайн радио FilarmoniS.ru';

  /* «Солнышко» показывается, когда радио FilarmoniS в эфире, и скрыто,
     когда эфира нет. Признак — поле live в /api/status. */
  var HIDDEN_CLASS = 'radio-divizion-hidden';
  var CHECK_TIMEOUT = 6000;
  var CHECK_INTERVAL = 30000;

  var buttons = Array.prototype.slice.call(
    document.querySelectorAll('[data-radio-divizion]')
  );
  if (!buttons.length) return;

  var audio = null;
  var active = false;
  var available = false;
  var checking = false;
  var pollTimer = null;

  function streamUrl() {
    /* На HTTPS прямой http://srvzvr.ru:8000 браузер блокирует как mixed content,
       поэтому там тот же поток идёт через TLS-прокси моста. */
    return window.location.protocol === 'https:' ? SECURE : DIRECT;
  }

  function statusUrl() {
    return window.location.protocol === 'https:' ? STATUS_SECURE : STATUS_DIRECT;
  }

  function paint(on) {
    buttons.forEach(function (button) {
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
      button.title = TOOLTIP;
    });
  }

  function setAvailable(on) {
    available = on;
    buttons.forEach(function (button) {
      button.classList.toggle(HIDDEN_CLASS, !on);
    });
    if (!on && active) stop();
  }

  function isOnAir(data) {
    return !!(data && data.live);
  }

  /* Запасная проверка: если /api/status не ответил, смотрим сам поток.
     Радио играет — значит, эфир есть. */
  function probeStream(callback) {
    var element = new Audio();
    var finished = false;

    function finish(ok) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try { element.pause(); } catch (error) { /* ещё не играл */ }
      element.removeAttribute('src');
      try { element.load(); } catch (error) { /* не критично */ }
      callback(ok);
    }

    var timer = setTimeout(function () { finish(false); }, CHECK_TIMEOUT);

    ['loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough', 'playing']
      .forEach(function (name) {
        element.addEventListener(name, function () { finish(true); });
      });
    element.addEventListener('error', function () { finish(false); });

    element.muted = true;
    element.preload = 'auto';
    element.src = streamUrl();

    var promise = element.play();
    if (promise && promise.catch) {
      promise.catch(function () {
        /* Автовоспроизведение запрещено — ждём событий загрузки до таймаута. */
      });
    }
  }

  function checkShow() {
    if (checking) return;

    if (typeof window.fetch !== 'function') {
      setAvailable(false);
      return;
    }

    checking = true;

    var controller = typeof window.AbortController === 'function'
      ? new AbortController()
      : null;

    var timer = setTimeout(function () {
      if (controller) controller.abort();
    }, CHECK_TIMEOUT);

    function done(show) {
      clearTimeout(timer);
      checking = false;
      setAvailable(show);
    }

    var request = { cache: 'no-store' };
    if (controller) request.signal = controller.signal;

    fetch(statusUrl(), request).then(function (response) {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.json();
    }).then(function (data) {
      clearTimeout(timer);
      if (data && typeof data.live === 'boolean') {
        done(isOnAir(data));
      } else {
        probeStream(done);
      }
    }, function () {
      clearTimeout(timer);
      probeStream(done);
    });
  }

  function schedule() {
    if (pollTimer) return;

    pollTimer = setInterval(checkShow, CHECK_INTERVAL);

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) checkShow();
    });
    window.addEventListener('online', checkShow);
  }

  function ensureAudio() {
    if (audio) return audio;

    audio = new Audio();
    audio.preload = 'none';
    window.__radioDivizionAudio = audio;
    audio.addEventListener('playing', function () {
      if (active) paint(true);
      else { try { audio.pause(); } catch (error) { /* уже остановлен */ } }
    });
    audio.addEventListener('pause', function () { paint(false); });
    audio.addEventListener('ended', function () { paint(false); });
    audio.addEventListener('error', function () {
      active = false;
      paint(false);
      setAvailable(false);
    });

    return audio;
  }

  /* Штатный чип «Эфир» — это отдельный WebSocket-поток. Перед включением
     MP3 останавливаем его, чтобы два источника не звучали одновременно. */
  function stopSiteRadio() {
    var stopButton = document.querySelector('[data-radio-stop]');
    var state = typeof window.__dvzRadio === 'function' ? window.__dvzRadio() : null;
    if (stopButton && state && state.playing) {
      try { stopButton.click(); } catch (error) { /* уже остановлен */ }
    }
  }

  function stop() {
    active = false;
    if (!audio) {
      paint(false);
      return;
    }
    try { audio.pause(); } catch (error) { /* уже остановлен */ }
    audio.removeAttribute('src');
    try { audio.load(); } catch (error) { /* не критично */ }
    paint(false);
  }

  function start() {
    stopSiteRadio();

    active = true;
    paint(true);

    var element = ensureAudio();
    element.src = streamUrl();

    var promise = element.play();
    if (promise && promise.then) {
      promise.then(function () { if (active) paint(true); }, function () {
        if (!active) return;
        active = false;
        paint(false);
        setAvailable(false);
      });
    }
  }

  buttons.forEach(function (button) {
    button.addEventListener('click', function (event) {
      event.preventDefault();
      if (button.getAttribute('aria-pressed') === 'true') stop();
      else start();
    });
  });

  var radioMenu = document.getElementById('radio-menu');
  if (radioMenu) {
    radioMenu.addEventListener('click', function (event) {
      if (event.target.closest('[data-radio-channel]')) stop();
    });
  }

  /* До первой проверки кнопки нет на странице, даже если в HTML класс
     скрытия не попал (например, из-за кеша). */
  setAvailable(false);
  checkShow();
  schedule();
}());
