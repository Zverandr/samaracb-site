(function () {
  'use strict';

  /* Маленькая точка на кнопке «Эфир» — лампочка доступности сервера
     эфира. Опрашиваем служебный адрес моста: ответил — зелёная, не
     ответил — красная. Сама кнопка зеленеет отдельно, когда звук реально
     играет (это состояние выставляет radio.js). */
  var chip = document.getElementById('radio-chip');
  if (!chip) return;

  var STATUS_URL = 'https://srvzvr.ru:64739/health';
  var CHECK_TIMEOUT = 6000;
  var CHECK_INTERVAL = 30000;

  var checking = false;
  var pollTimer = 0;

  function paint(state) {
    chip.setAttribute('data-server', state);
  }

  function check() {
    if (checking) return;
    checking = true;

    if (typeof window.fetch !== 'function') {
      paint('offline');
      checking = false;
      return;
    }

    var controller = typeof window.AbortController === 'function'
      ? new AbortController()
      : null;
    var timer = window.setTimeout(function () {
      if (controller) controller.abort();
    }, CHECK_TIMEOUT);

    function done(ok) {
      window.clearTimeout(timer);
      paint(ok ? 'online' : 'offline');
      checking = false;
    }

    var request = { cache: 'no-store' };
    if (controller) request.signal = controller.signal;

    fetch(STATUS_URL, request).then(function (response) {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.json();
    }).then(function (data) {
      /* Мост ответил и подтвердил, что жив: /health отдаёт {"ok":true}. */
      done(Boolean(data && data.ok));
    }, function () {
      done(false);
    });
  }

  function schedule() {
    if (pollTimer) return;
    pollTimer = window.setInterval(check, CHECK_INTERVAL);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) check();
    });
    window.addEventListener('online', check);
    window.addEventListener('offline', function () { paint('offline'); });
  }

  paint('checking');
  check();
  schedule();
}());
