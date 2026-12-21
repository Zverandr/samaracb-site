






(function () {
  'use strict';

  var config = window.DIVIZION_LISTEN || {};
  var radioConfig = config.radio || {};
  var channels = radioConfig.channels || [
    { name: '3_Repiter', label: 'R3', short: 'R3', hint: 'Репитер 3' },
    { name: '6_Repiter', label: 'R6', short: 'R6', hint: 'Репитер 6' },
    { name: '9ка Самара', label: '9-ка', short: '9-ка', hint: 'Девятка' },
    { name: 'Весь_Эфир', label: 'Весь эфир', short: 'Весь', hint: 'Общий канал' }
  ];

  var host = radioConfig.host || 'srvzvr.ru';
  var port = radioConfig.port || 64739;
  var SAMPLE_RATE = 24000;
  var LOOKAHEAD = 0.24;
  var MAX_DRIFT = 1.4;
  var STORAGE_VOLUME = 'dvz.radio.volume.v1';
  var STORAGE_CHANNEL = 'dvz.chat.radio.channel.v1';
  var STORAGE_AUTOPLAY = 'dvz.radio.autoplay.v1';
  var AUTOPLAY_CHANNEL = 'Весь_Эфир';
  var lock = window.DivizionRadioLock || null;

  var els = {
    chip: document.getElementById('radio-chip'),
    toggle: document.getElementById('radio-toggle'),
    state: document.getElementById('radio-state'),
    menu: document.getElementById('radio-menu'),
    stop: document.querySelector('[data-radio-stop]'),
    volume: document.getElementById('radio-volume'),
    volumeValue: document.getElementById('radio-volume-value')
  };

  if (!els.chip || !els.toggle || !els.menu) return;

  var socket = null;
  var context = null;
  var gain = null;
  var nextTime = 0;
  var playing = false;
  var streamActive = false;
  var current = null;
  var streamRate = SAMPLE_RATE;
  var reconnectTimer = 0;
  var reconnectAttempts = 0;
  var toastTimer = 0;
  var volume = 0.3;
  var preferredChannel = AUTOPLAY_CHANNEL;
  var menuOpen = false;
  var audioBlocked = false;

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
  


  var audioUnlockedByUser = false;

  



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
      preferredChannel = savedChannel;
    }
  } catch (error) {
     
  }

  if (els.volume) els.volume.value = String(Math.round(volume * 100));
  paintVolume();

  function paintVolume() {
    if (!els.volumeValue) return;
    els.volumeValue.textContent = Math.round(volume * 100) + '%';
  }

  function channelInfo(name) {
    for (var i = 0; i < channels.length; i += 1) {
      if (channels[i].name === name) return channels[i];
    }
    return { name: name, label: name, hint: '' };
  }

  

  function chipLabel(info) {
    return info.label || info.short || '';
  }

  function listenUrl(name) {
    var secure = window.location.protocol === 'https:' && radioConfig.secure !== false;
    return (secure ? 'wss://' : 'ws://') + host + ':' + port +
      '/listen?channel=' + encodeURIComponent(name);
  }

  function emitPrefs(immediate) {
    try {
      document.dispatchEvent(new CustomEvent('dvz-radio-prefs', {
        detail: {
          volume: Math.round(volume * 100),
          channel: preferredChannel,
          immediate: Boolean(immediate)
        }
      }));
    } catch (error) {
       
    }
  }

  function saveVolume(notify) {
    try {
      window.localStorage.setItem(STORAGE_VOLUME, String(Math.round(volume * 100)));
    } catch (error) {
       
    }
    if (notify !== false) emitPrefs(false);
  }

  function saveChannel(notify) {
    try {
      window.localStorage.setItem(STORAGE_CHANNEL, preferredChannel);
    } catch (error) {
       
    }
    if (notify !== false) emitPrefs(true);
  }

  function autoplayAllowed() {
    try {
      if (window.localStorage.getItem(STORAGE_AUTOPLAY) === '0') return false;
    } catch (error) {
       
    }

     
    var connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    return !(connection && connection.saveData);
  }

  function rememberAutoplay(enabled) {
    try {
      window.localStorage.setItem(STORAGE_AUTOPLAY, enabled ? '1' : '0');
    } catch (error) {
       
    }
  }

  


  function armAudioUnlock() {
    var events = ['pointerdown', 'keydown', 'touchstart'];

    function unlock() {
      audioUnlockedByUser = true;
      resumeAudio();

      

      window.setTimeout(function () {
        if (!context || context.state === 'running') {
          for (var i = 0; i < events.length; i += 1) {
            els.chip.removeEventListener(events[i], unlock, true);
          }
        }
      }, 400);
    }

    for (var i = 0; i < events.length; i += 1) {
      els.chip.addEventListener(events[i], unlock, true);
    }
  }

  function applyGain() {
    if (!gain) return;
    gain.gain.value = playing ? volume : 0;
  }

  function setState(text, tone) {
    var info = current ? channelInfo(current) : null;
    /* На кнопке всегда видно, какой канал сейчас играет. Служебные
       подписи («Ожидание…», «Нет связи») уходят в подсказку, а
       состояние связи показывает точка на аватаре. */
    var label = (info && tone !== 'idle') ? chipLabel(info) : text;

    /* Если браузер не дал включить звук, кнопка не должна выглядеть
       играющей: точка становится янтарной, а подсказка просит нажать. */
    if (audioBlocked && tone === 'live') tone = 'wait';

    if (els.state) els.state.textContent = label;
    els.chip.dataset.state = tone || 'idle';
    els.chip.classList.toggle('is-live', tone === 'live');
    els.toggle.setAttribute('aria-pressed', tone === 'live' ? 'true' : 'false');

    var link = 'idle';
    if (current) {
      if (socket && socket.readyState === 1) {
        link = 'online';
      } else if (socket && socket.readyState === 0) {
        link = 'connecting';
      } else {
        link = tone === 'wait' ? 'connecting' : 'offline';
      }
    }
    if (tone === 'error' && current) link = 'offline';
    els.chip.dataset.link = link;

    var title = text === 'В другой вкладке'
      ? 'Эфир звучит в другой вкладке'
      : 'Слушать эфир';
    if (current) {
      title = (link === 'online'
        ? 'Связь с сервером есть'
        : link === 'offline'
          ? 'Связь с сервером потеряна'
          : 'Подключение к серверу…') + ' · ' + label;
      if (audioBlocked) title += '. Нажмите, чтобы включить звук';
    }
    els.toggle.setAttribute('title', title);
    els.toggle.setAttribute('aria-label', title);

     
     
    if (typeof window.__dvzFitHeader === 'function') window.__dvzFitHeader();
  }

  function toast(message) {
    var node = document.getElementById('radio-toast');
    if (!node) return;

    node.textContent = message;
    node.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      node.hidden = true;
    }, 4200);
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
      toast('Браузер не поддерживает Web Audio.');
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
      toast('Не удалось включить звук: ' + error.message);
      return false;
    }
  }

  function resumeAudio() {
    if (!context) return;

    

    if (!audioUnlockedByUser) return;

    function live() {
      if (audioBlocked) {
        audioBlocked = false;
        applyGain();
        if (current) setState(chipLabel(channelInfo(current)), 'live');
      }
    }

    

    startOutput();

    if (context.state === 'suspended') {
      context.resume().then(live).catch(function () {
         
      });
      return;
    }

    live();
  }

  function playPcm(buffer) {
    if (!buffer || buffer.byteLength < 2 || buffer.byteLength % 2 !== 0) return;
    if (!ensureAudio()) return;
    if (context.state !== 'running') {
      if (!audioBlocked) {
        audioBlocked = true;
        if (current) setState('Нажмите', 'wait');
      }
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

  function setPlaying(value) {
    playing = value;
    if (value) {
      nextTime = 0;
      resumeAudio();
    } else if (mediaEl) {
      try { mediaEl.pause(); } catch (error) { }
    }
    applyGain();
    paintMediaSession();
  }

  function closeSocket() {
    var ws = socket;
    socket = null;

    if (!ws) return;

    try { ws.close(1000, 'stop'); } catch (error) { }
  }

  function scheduleReconnect() {
    window.clearTimeout(reconnectTimer);
    if (!current) return;

    reconnectAttempts += 1;
    var delay = Math.min(12000, 1200 * reconnectAttempts);

    reconnectTimer = window.setTimeout(function () {
      if (current) connect(current);
    }, delay);
  }

  function connect(name) {
    if (!name) return;

    window.clearTimeout(reconnectTimer);
    closeSocket();

    current = name;
    streamActive = false;
    streamRate = SAMPLE_RATE;

    var info = channelInfo(name);
    setState(chipLabel(info) + '…', 'wait');
    setPlaying(true);

    var ws;

    try {
      ws = new WebSocket(listenUrl(name));
    } catch (error) {
      setState('Нет связи', 'error');
      scheduleReconnect();
      return;
    }

    socket = ws;
    ws.binaryType = 'arraybuffer';

    ws.onopen = function () {
      if (socket !== ws) return;
      reconnectAttempts = 0;
      setState('Ожидание…', 'wait');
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
          setState(chipLabel(info), 'live');
        } else if (message.type === 'idle') {
          streamActive = false;
          setState(chipLabel(info), 'wait');
        } else if (message.type === 'error') {
          setState('Ошибка', 'error');
          toast(message.message || 'Мост сообщил об ошибке.');
        }

        return;
      }

      if (event.data instanceof ArrayBuffer) {
        if (!streamActive) {
          streamActive = true;
          setState(chipLabel(info), 'live');
        }
        playPcm(event.data);
      }
    };

    ws.onerror = function () {
      if (socket !== ws) return;
      setState('Нет связи', 'error');
    };

    ws.onclose = function () {
      if (socket !== ws) return;
      socket = null;
      streamActive = false;
      setState('Нет связи', 'error');
      scheduleReconnect();
    };
  }

  function stop(options) {
    

    if (!(options && options.silent)) rememberAutoplay(false);
    if (lock) lock.release();
    current = null;
    streamActive = false;
    window.clearTimeout(reconnectTimer);
    reconnectAttempts = 0;
    closeSocket();
    setPlaying(false);
    setState('Эфир', 'idle');
    if (els.stop) els.stop.hidden = true;
    closeMenu();
    paintMediaSession();
  }

  function selectChannel(name, options) {
    if (!ensureAudio()) return;

    

    if (lock && !lock.acquire({ steal: Boolean(options && options.steal) })) {
      setState('В другой вкладке', 'idle');
      return;
    }

    rememberAutoplay(true);
    resumeAudio();

    var info = channelInfo(name);
    if (info.name === name) {
      preferredChannel = name;
      saveChannel();
    }

    


    if (current === name && socket && socket.readyState === 1) {
      setState(streamActive ? chipLabel(info) : 'Ожидание…',
        streamActive ? 'live' : 'wait');
      if (els.stop) els.stop.hidden = false;
      closeMenu();
      return;
    }

    setState(chipLabel(info) + '…', 'wait');
    setPlaying(true);
    if (els.stop) els.stop.hidden = false;
    closeMenu();

    connect(name);
  }

  function openMenu() {
    announceMenu('radio');
    menuOpen = true;
    els.menu.hidden = false;
    els.toggle.setAttribute('aria-expanded', 'true');
    els.chip.classList.add('is-open');
  }

  function closeMenu() {
    menuOpen = false;
    els.menu.hidden = true;
    els.toggle.setAttribute('aria-expanded', 'false');
    els.chip.classList.remove('is-open');
  }

  function toggleMenu() {
    if (menuOpen) closeMenu();
    else openMenu();
  }

  els.toggle.addEventListener('click', function (event) {
    event.stopPropagation();
    toggleMenu();
  });

  els.menu.addEventListener('click', function (event) {
    var item = event.target.closest('[data-radio-channel]');
    if (item) {
      selectChannel(item.getAttribute('data-radio-channel'), { steal: true });
      return;
    }

    if (event.target.closest('[data-radio-stop]')) stop();
  });

  if (els.stop) {
    els.stop.addEventListener('click', function (event) {
      event.stopPropagation();
      stop();
    });
  }

  if (els.volume) {
    els.volume.addEventListener('input', function () {
      volume = Math.max(0, Math.min(100, Number(els.volume.value))) / 100;
      saveVolume();
      paintVolume();
      applyGain();
    });
    /* Отпускание ползунка — сохраняем сразу, без задержки. */
    els.volume.addEventListener('change', function () {
      emitPrefs(true);
    });
  }

  document.addEventListener('click', function (event) {
    if (menuOpen && !els.chip.contains(event.target)) closeMenu();
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && menuOpen) closeMenu();
  });

  /* Любое другое открытое меню закрывает эфир. */
  document.addEventListener(MENU_EVENT, function (event) {
    var name = event && event.detail ? event.detail.menu : '';
    if (name && name !== 'radio') closeMenu();
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') {
       
      if (playing) startOutput();
      return;
    }

    if (context && context.state === 'suspended' && playing) resumeAudio();
    if (!socket && current) connect(current);
  });

   
  window.addEventListener('storage', function (event) {
    if (event.key !== STORAGE_VOLUME) return;
    var value = Number(event.newValue);
    if (!isFinite(value)) return;
    volume = Math.max(0, Math.min(100, value)) / 100;
    if (els.volume) els.volume.value = String(Math.round(volume * 100));
    paintVolume();
    applyGain();
  });

  window.addEventListener('pageshow', function (event) {
    if (!event.persisted || !current || socket) return;

    if (lock && !lock.acquire({ steal: false })) {
      current = null;
      setState('В другой вкладке', 'idle');
      return;
    }

    connect(current);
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

  

  if (lock) {
    lock.onLost(function () {
      current = null;
      streamActive = false;
      audioBlocked = false;
      window.clearTimeout(reconnectTimer);
      reconnectAttempts = 0;
      closeSocket();
      setPlaying(false);
      setState('В другой вкладке', 'idle');
      if (els.stop) els.stop.hidden = true;
      closeMenu();
    });
  }

  function paintMediaSession() {
    if (!('mediaSession' in navigator)) return;

    var title = current
      ? 'Эфир · ' + chipLabel(channelInfo(current))
      : 'Прямой эфир · Дивизион 63';

    try {
      if (window.MediaMetadata) {
        navigator.mediaSession.metadata = new window.MediaMetadata({
          title: title,
          artist: 'Самара · радиосвязь',
          album: 'Mumble',
          artwork: [{ src: 'assets/emblema-divizion.png', sizes: '512x512', type: 'image/png' }]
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
      if (!current) {
        selectChannel(preferredChannel);
        return;
      }
      setPlaying(true);
      if (!socket) connect(current);
      paintMediaSession();
    });

    handle('pause', function () {
      stop({ silent: true });
    });

    handle('stop', function () {
      stop({ silent: true });
    });

    paintMediaSession();
  }

  setupMediaSession();

  setState('Эфир', 'idle');
  applyGain();
   
  armAudioUnlock();

  



  if (autoplayAllowed()) {
    window.setTimeout(function () {
      if (!current && autoplayAllowed() && !(lock && lock.isBusy())) selectChannel(preferredChannel);
    }, 1200);
  }

   
  /* Применяем сохранённые на сервере настройки эфира. Событие об
     изменении не отправляем: это не действие пользователя в этой сессии. */
  function applyPrefs(prefs) {
    if (!prefs) return;
    if (typeof prefs.volume === 'number' && isFinite(prefs.volume)) {
      volume = Math.max(0, Math.min(100, prefs.volume)) / 100;
      if (els.volume) els.volume.value = String(Math.round(volume * 100));
      paintVolume();
      applyGain();
      saveVolume(false);
    }
    if (typeof prefs.channel === 'string' && prefs.channel
      && channelInfo(prefs.channel).name === prefs.channel) {
      preferredChannel = prefs.channel;
      saveChannel(false);
    }
  }

  window.__dvzRadio = function () {
    return {
      channel: current,
      preferredChannel: preferredChannel,
      playing: playing,
      streamActive: streamActive,
      audioState: context ? context.state : 'none',
      volume: volume,
      gain: gain ? gain.gain.value : null,
      nextTime: nextTime,
      autoplay: autoplayAllowed(),
      blocked: audioBlocked,
      background: mediaMode,
      mediaState: mediaEl ? (mediaEl.paused ? 'paused' : 'playing') : 'none'
    };
  };
  window.__dvzRadio.applyPrefs = applyPrefs;
  window.__dvzRadio.getPrefs = function () {
    return { volume: Math.round(volume * 100), channel: preferredChannel };
  };
})();
