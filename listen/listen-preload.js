// Подготовка браузера до загрузки mumble-web:
// 1) тихий микрофон, чтобы не показывать запрос разрешения;
// 2) учёт аудиоконтекстов, чтобы включить звук после клика пользователя.
(function () {
  'use strict';

  var params = new URLSearchParams(window.location.search);
  window.__dvzListen = {
    guest: params.get('username') || '',
    channel: params.get('channel') || 'Весь_Эфир'
  };

  var OrigAudioContext = window.AudioContext || window.webkitAudioContext;

  if (OrigAudioContext) {
    function WrappedAudioContext() {
      var context = new OrigAudioContext(...arguments);
      window.__dvzAudioContexts = window.__dvzAudioContexts || [];
      window.__dvzAudioContexts.push(context);
      return context;
    }

    WrappedAudioContext.prototype = OrigAudioContext.prototype;
    window.AudioContext = WrappedAudioContext;
    window.webkitAudioContext = WrappedAudioContext;
  }

  window.__dvzResumeAudio = function () {
    var contexts = window.__dvzAudioContexts || [];
    var pending = [];

    contexts.forEach(function (context) {
      if (!context || context.state !== 'suspended') return;
      try {
        pending.push(context.resume().catch(function () { /* браузер попросит жест */ }));
      } catch (error) {
        /* контекст уже закрыт */
      }
    });

    return Promise.all(pending);
  };

  function resumeOnGesture() {
    window.__dvzResumeAudio();
  }

  ['pointerdown', 'keydown', 'touchstart'].forEach(function (type) {
    window.addEventListener(type, resumeOnGesture, { passive: true, capture: true });
  });

  function silentStream() {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;

    var context = new Ctx();
    var destination = context.createMediaStreamDestination();
    var oscillator = context.createOscillator();
    var gain = context.createGain();

    gain.gain.value = 0;
    oscillator.connect(gain);
    gain.connect(destination);
    oscillator.start();

    window.__dvzSilentContext = context;
    window.__dvzSilentOscillator = oscillator;

    if (context.state === 'suspended') {
      context.resume().catch(function () { /* включится после жеста */ });
    }

    return destination.stream;
  }

  try {
    if (!navigator.mediaDevices) {
      Object.defineProperty(navigator, 'mediaDevices', {
        value: {},
        configurable: true
      });
    }
  } catch (error) {
    /* некоторые браузеры не дают менять объект */
  }

  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    var originalGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);

    navigator.mediaDevices.getUserMedia = function (constraints) {
      if (!constraints || !constraints.audio) {
        return originalGetUserMedia(constraints);
      }

      try {
        var stream = silentStream();
        if (stream) return Promise.resolve(stream);
      } catch (error) {
        /* ниже вернём обычный запрос, чтобы клиент показал понятную ошибку */
      }

      return originalGetUserMedia(constraints);
    };
  }
}());
