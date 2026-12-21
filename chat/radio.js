








(function () {
  'use strict';

  var triggers = Array.prototype.slice.call(document.querySelectorAll('[data-chat-radio]'));
  var menu = document.getElementById('chat-radio-menu');
  if (!triggers.length || !menu) return;

  var CHANNELS = [
    { name: '3_Repiter', label: 'R3', hint: 'Репитер 3' },
    { name: '6_Repiter', label: 'R6', hint: 'Репитер 6' },
    { name: '9ка Самара', label: '9-ка', hint: 'Девятка' },
    { name: 'Весь_Эфир', label: 'Весь эфир', hint: 'Общий канал' }
  ];

  var HOST = 'srvzvr.ru';
  var PORT = 64739;
  var DEFAULT_CHANNEL = 'Весь_Эфир';
  var SAMPLE_RATE = 24000;
  var LOOKAHEAD = 0.24;
  var MAX_DRIFT = 1.4;
  var STORAGE_VOLUME = 'dvz.radio.volume.v1';
  var STORAGE_CHANNEL = 'dvz.chat.radio.channel.v1';
  var lock = window.DivizionRadioLock || null;

  var stateLabels = Array.prototype.slice.call(document.querySelectorAll('[data-chat-radio-state]'));
  var chipLabels = Array.prototype.slice.call(document.querySelectorAll('[data-chat-radio-chip]'));
  var volumeInputs = [
    document.getElementById('chat-radio-volume'),
    document.getElementById('chat-radio-volume-menu')
  ].filter(Boolean);
  var volumeValues = [
    document.getElementById('chat-radio-volume-value'),
    document.getElementById('chat-radio-volume-menu-value')
  ].filter(Boolean);
  var channelButtons = Array.prototype.slice.call(menu.querySelectorAll('[data-chat-radio-channel]'));
  var stopButton = menu.querySelector('[data-chat-radio-stop]');

  var socket = null;
  var context = null;
  var gain = null;
  var nextTime = 0;
  var playing = false;
  var streamActive = false;
  var streamRate = SAMPLE_RATE;
  var reconnectTimer = 0;
  var reconnectAttempts = 0;
  var volume = 0.3;
  var currentChannel = DEFAULT_CHANNEL;
  var menuOpen = false;
  var positionTrigger = null;

  var MENU_EVENT = 'dvz-menu-open';
  function announceMenu(name) {
    try {
      document.dispatchEvent(new CustomEvent(MENU_EVENT, { detail: { menu: name } }));
    } catch (error) {
      var event = document.createEvent('CustomEvent');
      event.initCustomEvent(MENU_EVENT, false, false, { menu: name });
      document.dispatchEvent(event);
    }
  }

  



  var mediaEl = null;
  var mediaDest = null;
  var mediaMode = false;
  var mediaPlayed = false;

  try {
    var savedVolume = window.localStorage.getItem(STORAGE_VOLUME);
    if (savedVolume !== null) {
      var parsed = Number(savedVolume);
      if (isFinite(parsed)) volume = Math.max(0, Math.min(100, parsed)) / 100;
    }
  } catch (error) {
     
  }

  try {
    var savedChannel = window.localStorage.getItem(STORAGE_CHANNEL);
    if (savedChannel && channelInfo(savedChannel).name === savedChannel) {
      currentChannel = savedChannel;
    }
  } catch (error) {
     
  }

  function channelInfo(name) {
    for (var i = 0; i < CHANNELS.length; i += 1) {
      if (CHANNELS[i].name === name) return CHANNELS[i];
    }
    return null;
  }

  function channelLabel(name) {
    var info = channelInfo(name);
    return info ? info.label : name;
  }

  function idleText() {
    return channelLabel(currentChannel) + ' · выключено';
  }

  function liveText() {
    return channelLabel(currentChannel) + ' · играет';
  }

  function emitPrefs(immediate) {
    try {
      document.dispatchEvent(new CustomEvent('dvz-radio-prefs', {
        detail: {
          volume: Math.round(volume * 100),
          channel: currentChannel,
          immediate: Boolean(immediate)
        }
      }));
    } catch (error) {
       
    }
  }

  function saveChannel(notify) {
    try {
      window.localStorage.setItem(STORAGE_CHANNEL, currentChannel);
    } catch (error) {
       
    }
    if (notify !== false) emitPrefs(true);
  }

  function paintVolume() {
    var percent = Math.round(volume * 100);
    volumeInputs.forEach(function (input) { input.value = String(percent); });
    volumeValues.forEach(function (output) { output.textContent = percent + '%'; });
  }

  function saveVolume(notify) {
    try {
      window.localStorage.setItem(STORAGE_VOLUME, String(Math.round(volume * 100)));
    } catch (error) {
       
    }
    if (notify !== false) emitPrefs(false);
  }

  function setVolume(value) {
    var parsed = Number(value);
    if (!isFinite(parsed)) return;
    volume = Math.max(0, Math.min(100, parsed)) / 100;
    paintVolume();
    applyGain();
    saveVolume();
  }

  function paintChannels() {
    channelButtons.forEach(function (button) {
      var active = button.getAttribute('data-chat-radio-channel') === currentChannel;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-checked', active ? 'true' : 'false');
    });

    if (stopButton) stopButton.hidden = !playing;
  }

  function listenUrl(name) {
    var secure = window.location.protocol === 'https:';
    return (secure ? 'wss://' : 'ws://') + HOST + ':' + PORT +
      '/listen?channel=' + encodeURIComponent(name || currentChannel);
  }

  function applyGain() {
    if (!gain) return;
    gain.gain.value = playing ? volume : 0;
  }

  function setState(text, tone) {
    triggers.forEach(function (button) {
      button.classList.toggle('is-live', tone === 'live');
      button.classList.toggle('is-wait', tone === 'wait');
      button.classList.toggle('is-error', tone === 'error');
      button.setAttribute('aria-pressed', tone === 'live' ? 'true' : 'false');
      var action = 'Эфир · ' + channelLabel(currentChannel);
      if (tone === 'live') action += ' · играет';
      else if (tone === 'wait') action += ' · подключение';
      else if (tone === 'error') action += ' · нет связи';
      button.setAttribute('aria-label', action);
      button.setAttribute('title', action);
    });

    /* Подпись на кнопке — всегда канал: пока эфир выключен, просто «Эфир». */
    var chipText = tone === 'idle' ? 'Эфир' : channelLabel(currentChannel);
    chipLabels.forEach(function (label) {
      label.textContent = chipText;
    });

    stateLabels.forEach(function (label) {
      label.textContent = text;
    });
  }

  

  function keepScreenAudio() {
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
    } catch (error) {
       
    }
  }

  function enableBackgroundOutput() {
    if (!context || typeof context.createMediaStreamDestination !== 'function') return false;

    try {
      mediaDest = context.createMediaStreamDestination();
      mediaEl = document.createElement('audio');
      mediaEl.setAttribute('playsinline', '');
      mediaEl.setAttribute('webkit-playsinline', '');
      mediaEl.setAttribute('x-webkit-airplay', 'allow');
      mediaEl.playsInline = true;
      mediaEl.preload = 'none';
      mediaEl.srcObject = mediaDest.stream;
      mediaEl.style.cssText = 'position:fixed;left:-9999px;bottom:0;width:1px;height:1px;opacity:0;pointer-events:none';
      (document.body || document.documentElement).appendChild(mediaEl);
      gain.connect(mediaDest);
      mediaMode = true;
      return true;
    } catch (error) {
      mediaEl = null;
      mediaDest = null;
      mediaMode = false;
      return false;
    }
  }

   
  function directOutput() {
    if (!gain || !context || !mediaMode) return;
    mediaMode = false;
    try { gain.disconnect(); } catch (error) { }
    try { gain.connect(context.destination); } catch (error) { }
    try {
      mediaEl.pause();
      mediaEl.srcObject = null;
    } catch (error) { }
  }

  function startOutput() {
    if (!context) return;
    if (!mediaMode || !mediaEl) {
      if (context.state === 'suspended') context.resume().catch(function () { });
      return;
    }

    var started = mediaEl.play();
    if (started && typeof started.then === 'function') {
      started.then(function () {
        mediaPlayed = true;
      }).catch(function () {
         
        if (!mediaPlayed) directOutput();
      });
    }
  }

  function ensureAudio() {
    if (context) return true;

    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) {
      setState('Браузер не поддерживает звук', 'error');
      return false;
    }

    try {
      context = new Ctx();
      gain = context.createGain();
      gain.gain.value = 0;

      if (!enableBackgroundOutput()) {
        gain.connect(context.destination);
      }

      keepScreenAudio();
      return true;
    } catch (error) {
      setState('Не удалось включить звук', 'error');
      return false;
    }
  }

  function resumeAudio() {
    if (!context) return;

    

    startOutput();

    if (context.state === 'suspended') {
      context.resume().then(startOutput).catch(function () {
         
      });
      return;
    }
  }

  function playPcm(buffer) {
    if (!buffer || buffer.byteLength < 2 || buffer.byteLength % 2 !== 0) return;
    if (!ensureAudio()) return;
    if (context.state !== 'running') {
      resumeAudio();
      return;
    }

    var samples = new Int16Array(buffer);
    if (samples.length === 0) return;

    var audioBuffer;

    try {
      audioBuffer = context.createBuffer(1, samples.length, streamRate);
    } catch (error) {
      return;
    }

    var data = audioBuffer.getChannelData(0);
    for (var i = 0; i < samples.length; i += 1) {
      data[i] = samples[i] / 32768;
    }

    var source = context.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(gain);

    var now = context.currentTime;

    if (nextTime < now + 0.05 || nextTime > now + MAX_DRIFT) {
      nextTime = now + LOOKAHEAD;
    }

    source.start(nextTime);
    nextTime += audioBuffer.duration;

    source.onended = function () {
      try { source.disconnect(); } catch (error) { }
    };
  }

  function closeSocket() {
    var ws = socket;
    socket = null;

    if (!ws) return;

    try { ws.close(1000, 'stop'); } catch (error) { }
  }

  function scheduleReconnect() {
    window.clearTimeout(reconnectTimer);
    if (!playing) return;

    reconnectAttempts += 1;
    var delay = Math.min(12000, 1200 * reconnectAttempts);

    reconnectTimer = window.setTimeout(function () {
      if (playing) connect();
    }, delay);
  }

  function connect() {
    window.clearTimeout(reconnectTimer);
    closeSocket();

    streamActive = false;
    streamRate = SAMPLE_RATE;
    setState('Подключается…', 'wait');

    var ws;

    try {
      ws = new WebSocket(listenUrl(currentChannel));
    } catch (error) {
      setState('Нет связи — переподключение…', 'error');
      scheduleReconnect();
      return;
    }

    socket = ws;
    ws.binaryType = 'arraybuffer';

    ws.onopen = function () {
      if (socket !== ws) return;
      reconnectAttempts = 0;
      setState('Ожидание эфира…', 'wait');
    };

    ws.onmessage = function (event) {
      if (socket !== ws) return;

      if (typeof event.data === 'string') {
        var message;

        try {
          message = JSON.parse(event.data);
        } catch (error) {
          return;
        }

        if (message.type === 'stream') {
          streamActive = true;
          if (message.sampleRate >= 8000 && message.sampleRate <= 48000) {
            streamRate = message.sampleRate;
          }
          setState(liveText(), 'live');
        } else if (message.type === 'idle') {
          streamActive = false;
          setState('Ожидание эфира…', 'wait');
        } else if (message.type === 'error') {
          setState(message.message || 'Мост сообщил об ошибке', 'error');
        }

        return;
      }

      if (event.data instanceof ArrayBuffer) {
        if (!streamActive) {
          streamActive = true;
          setState(liveText(), 'live');
        }
        playPcm(event.data);
      }
    };

    ws.onerror = function () {
      if (socket !== ws) return;
      setState('Нет связи — переподключение…', 'error');
    };

    ws.onclose = function () {
      if (socket !== ws) return;
      socket = null;
      streamActive = false;
      if (!playing) return;
      setState('Нет связи — переподключение…', 'error');
      scheduleReconnect();
    };
  }

  function start(name) {
    if (!ensureAudio()) return;

    

    if (lock && !lock.acquire({ steal: true })) {
      setState('Эфир в другой вкладке', 'idle');
      return;
    }

    if (name && channelInfo(name)) currentChannel = name;
    saveChannel();
    playing = true;
    nextTime = 0;
    resumeAudio();
    applyGain();
    connect();
    paintChannels();
    paintMediaSession();
  }

  function stop() {
    playing = false;
    streamActive = false;
    nextTime = 0;
    window.clearTimeout(reconnectTimer);
    reconnectAttempts = 0;
    closeSocket();
    if (lock) lock.release();
    applyGain();
    if (mediaEl) {
      try { mediaEl.pause(); } catch (error) { }
    }
    setState(idleText(), 'idle');
    paintChannels();
    paintMediaSession();
  }

  function chooseChannel(name) {
    if (!channelInfo(name)) return;

    var same = name === currentChannel;
    currentChannel = name;
    saveChannel();
    paintChannels();
    closeMenu();

     
    if (same && playing && socket && socket.readyState === 1) {
      setState(streamActive ? liveText() : 'Ожидание эфира…',
        streamActive ? 'live' : 'wait');
      return;
    }

    start(name);
  }

  function positionMenu() {
    if (!menuOpen) return;

    var trigger = positionTrigger || triggers[0];
    var rect = trigger.getBoundingClientRect();
    var margin = 8;
    var top;

    if (window.innerWidth <= 760) {
      /* Из шапки чата меню выходит под шапкой, из карточки участника —
         под карточкой, чтобы не накрывать её нижнюю часть. */
      var head = trigger.closest ? (trigger.closest('.chat-main-head') || trigger.closest('.chat-me')) : null;
      var anchor = head ? head.getBoundingClientRect().bottom : rect.bottom;
      top = anchor + 8;
      menu.style.width = (window.innerWidth - 24) + 'px';
      menu.style.left = '12px';
      menu.style.right = 'auto';
      menu.style.top = top + 'px';
      menu.style.bottom = 'auto';
      menu.style.maxHeight = Math.max(220, window.innerHeight - top - 12) + 'px';
      return;
    }

    var width = Math.min(320, window.innerWidth - margin * 2);
    var left = Math.max(margin, Math.min(rect.right - width, window.innerWidth - width - margin));
    top = rect.bottom + 8;

    menu.style.width = width + 'px';
    menu.style.left = left + 'px';
    menu.style.right = 'auto';
    menu.style.top = top + 'px';
    menu.style.bottom = 'auto';

    var available = window.innerHeight - top - 12;
    if (menu.offsetHeight > available) {
      menu.style.maxHeight = Math.max(200, available) + 'px';
    } else {
      menu.style.maxHeight = '';
    }
  }

  function openMenu(trigger) {
    announceMenu('radio');
    positionTrigger = trigger || triggers[0];
    menuOpen = true;
    paintChannels();
    paintVolume();
    menu.hidden = false;
    triggers.forEach(function (button) {
      button.setAttribute('aria-expanded', 'true');
    });
    positionMenu();
  }

  function closeMenu() {
    menuOpen = false;
    menu.hidden = true;
    triggers.forEach(function (button) {
      button.setAttribute('aria-expanded', 'false');
    });
  }

  triggers.forEach(function (trigger) {
    trigger.addEventListener('click', function (event) {
      event.preventDefault();
      if (menuOpen && positionTrigger === trigger) closeMenu();
      else openMenu(trigger);
    });
  });

  menu.addEventListener('click', function (event) {
    var channel = event.target.closest('[data-chat-radio-channel]');
    if (channel) {
      chooseChannel(channel.getAttribute('data-chat-radio-channel'));
      return;
    }

    if (event.target.closest('[data-chat-radio-stop]')) {
      stop();
      closeMenu();
    }
  });

  document.addEventListener('click', function (event) {
    if (!menuOpen) return;
    if (menu.contains(event.target)) return;

    for (var i = 0; i < triggers.length; i += 1) {
      if (triggers[i].contains(event.target)) return;
    }

    closeMenu();
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && menuOpen) closeMenu();
  });

  /* Любое другое открытое меню закрывает эфир. */
  document.addEventListener(MENU_EVENT, function (event) {
    var name = event && event.detail ? event.detail.menu : '';
    if (name && name !== 'radio') closeMenu();
  });

  window.addEventListener('resize', positionMenu);

  volumeInputs.forEach(function (input) {
    input.addEventListener('input', function () {
      setVolume(input.value);
    });
    /* Отпускание ползунка — сохраняем сразу, без задержки. */
    input.addEventListener('change', function () {
      emitPrefs(true);
    });
  });

  window.addEventListener('pagehide', function () {
    

    if (playing) {
      startOutput();
      return;
    }

    window.clearTimeout(reconnectTimer);
    closeSocket();
    if (lock) lock.release();
  });

  window.addEventListener('pageshow', function (event) {
    if (!event.persisted || !playing) return;

    if (lock && !lock.acquire({ steal: false })) {
      playing = false;
      applyGain();
      setState('Эфир в другой вкладке', 'idle');
      paintChannels();
      return;
    }

    connect();
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') {
       
      if (playing) startOutput();
      return;
    }

    if (context && context.state === 'suspended' && playing) resumeAudio();
  });

  

  window.addEventListener('storage', function (event) {
    if (event.key !== STORAGE_VOLUME) return;
    var value = Number(event.newValue);
    if (!isFinite(value)) return;
    volume = Math.max(0, Math.min(100, value)) / 100;
    paintVolume();
    applyGain();
  });

   
  if (lock) {
    lock.onLost(function () {
      playing = false;
      streamActive = false;
      nextTime = 0;
      window.clearTimeout(reconnectTimer);
      reconnectAttempts = 0;
      closeSocket();
      applyGain();
      setState('Эфир в другой вкладке', 'idle');
      paintChannels();
    });
  }

  function paintMediaSession() {
    if (!('mediaSession' in navigator)) return;

    try {
      if (window.MediaMetadata) {
        navigator.mediaSession.metadata = new window.MediaMetadata({
          title: 'Эфир · ' + channelLabel(currentChannel),
          artist: 'Самара · радиосвязь',
          album: 'Mumble',
          artwork: [{ src: '../assets/emblema-divizion.png', sizes: '512x512', type: 'image/png' }]
        });
      }
      navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
    } catch (error) {
       
    }
  }

   
  function setupMediaSession() {
    if (!('mediaSession' in navigator)) return;

    function handle(name, action) {
      try { navigator.mediaSession.setActionHandler(name, action); } catch (error) { }
    }

    handle('play', function () {
      if (!playing) start(currentChannel);
      else startOutput();
    });

    handle('pause', function () {
      stop();
    });

    handle('stop', function () {
      stop();
    });

    paintMediaSession();
  }

  setupMediaSession();

  paintVolume();
  paintChannels();
  setState(lock && lock.isBusy() ? 'Эфир в другой вкладке' : idleText(), 'idle');

   
  /* Применяем сохранённые на сервере громкость и канал. Событие об
     изменении не отправляем: это не действие пользователя. */
  function applyPrefs(prefs) {
    if (!prefs) return;
    if (typeof prefs.volume === 'number' && isFinite(prefs.volume)) {
      volume = Math.max(0, Math.min(100, prefs.volume)) / 100;
      paintVolume();
      applyGain();
      saveVolume(false);
    }
    if (typeof prefs.channel === 'string' && prefs.channel
      && channelInfo(prefs.channel) && channelInfo(prefs.channel).name === prefs.channel) {
      currentChannel = prefs.channel;
      saveChannel(false);
      paintChannels();
    }
  }

  window.__dvzChatRadio = function () {
    return {
      playing: playing,
      streamActive: streamActive,
      audioState: context ? context.state : 'none',
      volume: volume,
      gain: gain ? gain.gain.value : null,
      reconnectAttempts: reconnectAttempts,
      channel: currentChannel,
      menuOpen: menuOpen,
      background: mediaMode,
      mediaState: mediaEl ? (mediaEl.paused ? 'paused' : 'playing') : 'none'
    };
  };
  window.__dvzChatRadio.applyPrefs = applyPrefs;
  window.__dvzChatRadio.getPrefs = function () {
    return { volume: Math.round(volume * 100), channel: currentChannel };
  };
})();
