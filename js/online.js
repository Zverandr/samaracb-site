

(function () {
  'use strict';

  var MAP_LL = '50.232421,53.225510';
  


  var MAP_ZOOM = 11;
  var MAP_ZOOM_MIN = 9;
  var MAP_ZOOM_MAX = 15;
  var MAP_REFRESH_MS = 2 * 60 * 1000;
  

  var TRAFFIC_URL = 'api/traffic.php';
  var WEATHER_URL = 'https://api.open-meteo.com/v1/forecast?latitude=53.1959&longitude=50.1002' +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day' +
    '&timezone=Europe%2FSamara&wind_speed_unit=ms';
  

  var WEATHER_MAP_URL = 'https://embed.windy.com/embed2.html' +
    '?lat=53.1959&lon=50.1002&detailLat=53.1959&detailLon=50.1002' +
    '&width=450&height=450&zoom=9&level=surface&overlay=temp&product=ecmwf' +
    '&menu=&message=&marker=&calendar=now&pressure=&type=map&location=coordinates' +
    '&detail=&metricWind=default&metricTemp=default&radarRange=-1';
  var ISS_URL = 'https://api.wheretheiss.at/v1/satellites/25544';

  

  var RADIO_STATIONS = [
    { id: '63', name: 'Бизнес ФМ', url: 'https://bfm.hostingradio.ru:8004/fm' },
    { id: '67', name: 'Radio Record', url: 'https://radiorecord.hostingradio.ru/rr_main96.aacp' },
    { id: '85', name: 'Русское Радио', url: 'https://rusradio.hostingradio.ru/rusradio128.mp3' },
    { id: '87', name: 'Максимум', url: 'https://maximum.hostingradio.ru/maximum128.mp3' },
    { id: '614', name: 'Коммерсантъ FM', url: 'https://kommersant77.hostingradio.ru:8016/kommersant128.mp3' },
    { id: '620', name: 'УВБ-76', url: 'https://www.uvb76radio.ru/radio' },
    { id: '644', name: 'Вести FM', url: 'https://icecast-vgtrk.cdnvideo.ru/vestifm_mp3_192kbps' },
    { id: '1021', name: 'КП Россия', url: 'https://kpradio.hostingradio.ru:8000/russia.radiokp128.mp3' },
    { id: '1023', name: 'КП Москва', url: 'https://kpradio.hostingradio.ru:8000/128' },
    { id: '1262', name: 'ChilloutFM', url: 'https://listen2.myradio24.com/8795' },
    { id: '2028', name: 'Classic FM', url: 'https://classic.amgradio.ru/classicfm.aacp' },
    { id: '2032', name: 'Сказка FM', url: 'https://skazka.amgradio.ru/skazka.aacp' },
    { id: '2178', name: 'Соловьёв LIVE FM', url: 'https://solovievfm.hostingradio.ru/solovievfm128.aacp' },
    { id: '2196', name: '8 BIT FM', url: 'https://myradio24.org/85516' },
    { id: '2477', name: 'Ульяновск FM', url: 'https://online.ulskfm.ru/104i2_mp3' },
    { id: '2508', name: 'Хит FM', url: 'https://hitfm.hostingradio.ru/hitfm128.mp3' },
    { id: '2562', name: 'DEEP IN SPACE', url: 'https://stream.drugradio.ru:8020/stream128' },
    { id: '2585', name: 'Серебряный Дождь', url: 'https://silverrain.hostingradio.ru/silver128.mp3' }
  ];

  var WEATHER_CODES = {
    0: 'Ясно',
    1: 'Малооблачно',
    2: 'Облачно',
    3: 'Пасмурно',
    45: 'Туман',
    48: 'Изморозь',
    51: 'Слабая морось',
    53: 'Морось',
    55: 'Сильная морось',
    56: 'Ледяная морось',
    57: 'Сильная ледяная морось',
    61: 'Слабый дождь',
    63: 'Дождь',
    65: 'Сильный дождь',
    66: 'Ледяной дождь',
    67: 'Сильный ледяной дождь',
    71: 'Слабый снег',
    73: 'Снег',
    75: 'Сильный снег',
    77: 'Снежная крупа',
    80: 'Слабый ливень',
    81: 'Ливень',
    82: 'Сильный ливень',
    85: 'Слабый снегопад',
    86: 'Сильный снегопад',
    95: 'Гроза',
    96: 'Гроза с градом',
    99: 'Сильная гроза с градом'
  };

  var started = false;
  var weatherTimer = 0;
  var issTimer = 0;
  var mapTimer = 0;
  var trafficTimer = 0;
  var mapBound = false;
  var weatherBusy = false;
  var weatherTabsReady = false;
  var issBusy = false;
  var radioReady = false;
  var radioAudio = null;
  var currentStationId = RADIO_STATIONS[0].id;

   
  var leafletPromise = null;
  var issMap = null;
  var issMarker = null;
  var issTrack = null;
  var issLast = null;
  var issFollow = true;
  var issTrackBusy = false;
  var issTrackTimer = 0;
  var issResizeBound = false;

  var timeFormat = new Intl.DateTimeFormat('ru-RU', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Europe/Samara'
  });

  function byId(id) {
    return document.getElementById(id);
  }

  function setText(id, value) {
    var node = byId(id);
    if (node) node.textContent = value;
  }

  function number(value, digits) {
    var out = Number(value);
    if (!isFinite(out)) return '—';
    return out.toFixed(digits).replace('.', ',');
  }

   

  

  function loadMap() {
    var img = byId('online-map-image');
    if (!img) return;
    img.setAttribute('src',
      'https://static-maps.yandex.ru/1.x/?ll=' + encodeURIComponent(MAP_LL) +
      '&z=' + MAP_ZOOM + '&l=map,trf&size=450,450&ts=' + Date.now());
  }

  function syncMap(active) {
    var box = byId('online-map');
    if (!box) return;
    window.clearInterval(mapTimer);
    mapTimer = 0;
    if (!active) return;
    box.classList.remove('is-ready', 'is-error');
    loadMap();
    mapTimer = window.setInterval(loadMap, MAP_REFRESH_MS);
  }

  function setupMap() {
    if (mapBound) return;
    var box = byId('online-map');
    var img = byId('online-map-image');
    if (!box || !img) return;
    mapBound = true;

    img.addEventListener('load', function () {
      box.classList.remove('is-error');
      box.classList.add('is-ready');
    });
    img.addEventListener('error', function () {
      box.classList.remove('is-ready');
      box.classList.add('is-error');
      var note = box.querySelector('.online-map-placeholder');
      if (note) note.textContent = 'Карта недоступна — откройте Яндекс Карты';
    });

    box.addEventListener('click', function (event) {
      var button = event.target && event.target.closest ? event.target.closest('[data-map-zoom]') : null;
      if (!button) return;
      event.preventDefault();
      MAP_ZOOM = Math.max(MAP_ZOOM_MIN, Math.min(MAP_ZOOM_MAX,
        MAP_ZOOM + Number(button.getAttribute('data-map-zoom'))));
      loadMap();
    });
  }

   
  function trafficWord(score) {
    var tail = score % 100;
    if (tail >= 11 && tail <= 14) return 'баллов';
    var last = score % 10;
    if (last === 1) return 'балл';
    if (last >= 2 && last <= 4) return 'балла';
    return 'баллов';
  }

  function trafficTone(score, icon) {
    if (icon === 'green' || icon === 'yellow' || icon === 'red') return icon;
    if (score >= 7) return 'red';
    if (score >= 4) return 'yellow';
    return 'green';
  }

  function renderTraffic(data) {
    var badge = byId('online-traffic');
    if (!badge) return;
    var score = data ? Number(data.score) : NaN;
    if (!isFinite(score)) {
      badge.hidden = true;
      return;
    }
    score = Math.round(score);
    badge.hidden = false;
    badge.setAttribute('title', 'Пробки: ' + score + ' ' + trafficWord(score) +
      (data.hint ? ' · ' + data.hint : '') +
      (data.time ? ' · ' + data.time : ''));
    var dot = byId('online-traffic-dot');
    if (dot) dot.className = 'online-traffic-dot is-' + trafficTone(score, data.icon);
    setText('online-traffic-score', score + ' ' + trafficWord(score));
  }

  function loadTraffic() {
    fetch(TRAFFIC_URL, { cache: 'no-store' })
      .then(function (response) {
        if (!response.ok) throw new Error('traffic ' + response.status);
        return response.json();
      })
      .then(renderTraffic)
      .catch(function () {
        var badge = byId('online-traffic');
        if (badge) badge.hidden = true;
      });
  }

   

  

  function selectWeatherTab(name) {
    var tabs = document.querySelectorAll('[data-weather-tab]');
    var panels = document.querySelectorAll('[data-weather-panel]');
    var i;
    for (i = 0; i < tabs.length; i += 1) {
      var active = tabs[i].getAttribute('data-weather-tab') === name;
      tabs[i].classList.toggle('is-active', active);
      tabs[i].setAttribute('aria-selected', active ? 'true' : 'false');
      tabs[i].tabIndex = active ? 0 : -1;
    }
    for (i = 0; i < panels.length; i += 1) {
      panels[i].hidden = panels[i].getAttribute('data-weather-panel') !== name;
    }
    var card = document.querySelector('.online-card--weather');
    if (card) card.classList.toggle('is-map', name === 'map');
    var frame = byId('online-weather-map-frame');
    if (!frame) return;
    if (name === 'map') {
      if (frame.getAttribute('src') !== WEATHER_MAP_URL) frame.setAttribute('src', WEATHER_MAP_URL);
    } else if (frame.getAttribute('src') !== 'about:blank') {
      frame.setAttribute('src', 'about:blank');
    }
  }

  function initWeatherTabs() {
    if (weatherTabsReady) return;
    var tabs = document.querySelectorAll('[data-weather-tab]');
    if (!tabs.length) return;
    weatherTabsReady = true;
    for (var i = 0; i < tabs.length; i += 1) {
      (function (tab, index) {
        tab.addEventListener('click', function () {
          selectWeatherTab(tab.getAttribute('data-weather-tab'));
        });
        tab.addEventListener('keydown', function (event) {
          if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
          event.preventDefault();
          var next = event.key === 'ArrowRight'
            ? (index + 1) % tabs.length
            : (index - 1 + tabs.length) % tabs.length;
          tabs[next].focus();
          selectWeatherTab(tabs[next].getAttribute('data-weather-tab'));
        });
      }(tabs[i], i));
    }
    selectWeatherTab('map');
  }

  

  function unloadWeatherMap() {
    var frame = byId('online-weather-map-frame');
    if (frame && frame.getAttribute('src') !== 'about:blank') {
      frame.setAttribute('src', 'about:blank');
    }
  }

  function renderWeather(data) {
    var current = data && data.current;
    if (!current) throw new Error('empty weather');
    var code = Number(current.weather_code);
    var description = WEATHER_CODES[code] || 'Переменная облачность';
    setText('online-weather-temp', Math.round(Number(current.temperature_2m)) + '°');
    setText('online-weather-desc', description);
    setText('online-weather-feels', Math.round(Number(current.apparent_temperature)) + ' °C');
    setText('online-weather-wind', number(current.wind_speed_10m, 1) + ' м/с');
    setText('online-weather-humidity', Math.round(Number(current.relative_humidity_2m)) + ' %');
    var when = String(current.time || '').slice(11, 16);
    setText('online-weather-updated', when || 'только что');
  }

  function loadWeather() {
    if (weatherBusy) return;
    weatherBusy = true;
    fetch(WEATHER_URL)
      .then(function (response) {
        if (!response.ok) throw new Error('weather ' + response.status);
        return response.json();
      })
      .then(renderWeather)
      .catch(function () {
        setText('online-weather-desc', 'Погода недоступна');
        var desc = byId('online-weather-desc');
        if (desc) desc.classList.add('online-error');
      })
      .then(function () { weatherBusy = false; });
  }

   

  function direction(value, positive, negative) {
    return value >= 0 ? positive : negative;
  }

  function renderIss(data) {
    if (!data || data.latitude == null) throw new Error('empty iss');
    var lat = Number(data.latitude);
    var lon = Number(data.longitude);
    setText('online-iss-lat', number(Math.abs(lat), 2) + '° ' + direction(lat, 'с.ш.', 'ю.ш.'));
    setText('online-iss-lon', number(Math.abs(lon), 2) + '° ' + direction(lon, 'в.д.', 'з.д.'));
    setText('online-iss-alt', number(data.altitude, 1) + ' км');
    setText('online-iss-vel', Math.round(Number(data.velocity)).toLocaleString('ru-RU') + ' км/ч');
    var updated = new Date();
    var stamp = timeFormat.format(updated);
    setText('online-iss-note', 'Обновлено в ' + stamp);
    var note = byId('online-iss-note');
    if (note) note.classList.remove('online-error');
    placeIss(data);
  }

  function loadIss() {
    if (issBusy) return;
    issBusy = true;
    fetch(ISS_URL)
      .then(function (response) {
        if (!response.ok) throw new Error('iss ' + response.status);
        return response.json();
      })
      .then(renderIss)
      .catch(function () {
        setText('online-iss-note', 'Нет связи с сервисом');
        var note = byId('online-iss-note');
        if (note) note.classList.add('online-error');
      })
      .then(function () { issBusy = false; });
  }

   

  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (leafletPromise) return leafletPromise;
    leafletPromise = new Promise(function (resolve, reject) {
      var css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = 'vendor/leaflet/leaflet.css';
      document.head.appendChild(css);
      var script = document.createElement('script');
      script.src = 'vendor/leaflet/leaflet.js';
      script.onload = function () { resolve(window.L); };
      script.onerror = function () {
        leafletPromise = null;
        reject(new Error('leaflet'));
      };
      document.head.appendChild(script);
    });
    return leafletPromise;
  }

  

  function splitTrack(points) {
    var segments = [];
    var current = [];
    for (var i = 0; i < points.length; i += 1) {
      if (i > 0 && Math.abs(points[i][1] - points[i - 1][1]) > 180) {
        if (current.length) segments.push(current);
        current = [];
      }
      current.push(points[i]);
    }
    if (current.length) segments.push(current);
    return segments;
  }

  function loadIssTrack() {
    if (!issTrack || issTrackBusy) return;
    issTrackBusy = true;
    var now = Math.floor(Date.now() / 1000);
    var stamps = [];
    for (var i = -16; i <= 16; i += 1) stamps.push(now + i * 180);
    fetch(ISS_URL + '/positions?timestamps=' + stamps.join(','))
      .then(function (response) {
        if (!response.ok) throw new Error('iss track ' + response.status);
        return response.json();
      })
      .then(function (rows) {
        if (!Array.isArray(rows) || !issTrack) return;
        var points = [];
        for (var i = 0; i < rows.length; i += 1) {
          var lat = Number(rows[i].latitude);
          var lon = Number(rows[i].longitude);
          if (isFinite(lat) && isFinite(lon)) points.push([lat, lon]);
        }
        if (points.length > 1) issTrack.setLatLngs(splitTrack(points));
      })
      .catch(function () {   })
      .then(function () { issTrackBusy = false; });
  }

  function placeIss(data) {
    var lat = Number(data.latitude);
    var lon = Number(data.longitude);
    if (!isFinite(lat) || !isFinite(lon)) return;
    issLast = [lat, lon];
    if (!issMap || !issMarker) return;
    issMarker.setLatLng(issLast);
    if (issFollow) {
      issMap.setView(issLast, Math.max(issMap.getZoom(), 2), { animate: true });
    }
  }

  function initIssMap() {
    var box = byId('online-iss-map');
    if (!box || issMap) return;
    loadLeaflet().then(function (L) {
      if (!started || issMap) return;
      box.textContent = '';
      issMap = L.map(box, {
        zoomControl: false,
        attributionControl: true,
        worldCopyJump: true,
        minZoom: 1,
        maxZoom: 8,
        scrollWheelZoom: false,
        doubleClickZoom: true,
        dragging: true
      });
      issMap.attributionControl.setPrefix(false);
      

      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 8,
        attribution: 'Tiles &copy; Esri, Maxar, Earthstar Geographics'
      }).addTo(issMap);
      var icon = L.divIcon({
        className: 'iss-marker',
        html: '<span class="iss-marker-pulse"></span><span class="iss-marker-core"></span>',
        iconSize: [14, 14],
        iconAnchor: [7, 7]
      });
      issMarker = L.marker(issLast || [0, 0], {
        icon: icon,
        keyboard: false,
        title: 'МКС'
      }).addTo(issMap);
      issMarker.on('click', function () {
        issFollow = true;
        if (issLast) issMap.setView(issLast, Math.max(issMap.getZoom(), 2), { animate: true });
      });
      issTrack = L.polyline([], {
        color: '#ffb020',
        weight: 2,
        opacity: .8,
        dashArray: '4 6'
      }).addTo(issMap);
      issMap.on('dragstart', function () { issFollow = false; });
      if (!issResizeBound) {
        issResizeBound = true;
        window.addEventListener('resize', function () {
          if (issMap) issMap.invalidateSize();
        });
      }
      issMap.setView(issLast || [0, 0], 2);
      window.setTimeout(function () {
        if (issMap) issMap.invalidateSize();
      }, 160);
      if (issLast) placeIss({ latitude: issLast[0], longitude: issLast[1] });
      loadIssTrack();
      issTrackTimer = window.setInterval(loadIssTrack, 60 * 1000);
    }).catch(function () {
      var note = byId('online-iss-note');
      if (note) note.textContent = 'Карта недоступна';
    });
  }

  function destroyIssMap() {
    window.clearInterval(issTrackTimer);
    issTrackTimer = 0;
    if (issMap) {
      issMap.remove();
      issMap = null;
    }
    issMarker = null;
    issTrack = null;
    issFollow = true;
  }

   

  function stationById(id) {
    for (var i = 0; i < RADIO_STATIONS.length; i += 1) {
      if (RADIO_STATIONS[i].id === id) return RADIO_STATIONS[i];
    }
    return RADIO_STATIONS[0];
  }

  function currentStation() {
    return stationById(currentStationId);
  }

  function updateStationList() {
    var list = byId('online-radio-list');
    if (!list) return;
    var items = list.querySelectorAll('.online-radio-item');
    for (var i = 0; i < items.length; i += 1) {
      var active = items[i].getAttribute('data-station') === currentStationId;
      items[i].classList.toggle('is-active', active);
      items[i].setAttribute('aria-selected', active ? 'true' : 'false');
      if (active) {
        var top = items[i].offsetTop;
        var bottom = top + items[i].offsetHeight;
        if (top < list.scrollTop) list.scrollTop = top - 4;
        else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight + 4;
      }
    }
  }

  function selectStation(id) {
    var station = stationById(id);
    currentStationId = station.id;
    updateStationList();
    setText('online-radio-name', station.name);
    if (radioAudio && !radioAudio.paused) {
      loadStation(station, true);
    } else {
      loadStation(station, false);
      setRadioStatus('Нажмите «Слушать»', '');
    }
  }

  function setRadioStatus(text, state) {
    var status = byId('online-radio-status');
    if (!status) return;
    status.textContent = text;
    status.classList.toggle('is-live', state === 'live');
    status.classList.toggle('is-error', state === 'error');
  }

  function setRadioIcon(playing) {
    var button = byId('online-radio-toggle');
    if (!button) return;
    var icon = button.querySelector('use');
    if (icon) icon.setAttribute('href', playing ? '#i-pause' : '#i-play');
    button.setAttribute('aria-label', playing ? 'Пауза' : 'Слушать радио');
  }

  function loadStation(station, shouldPlay) {
    if (!radioAudio) return;
    setText('online-radio-name', station.name);
    if (radioAudio.getAttribute('data-url') !== station.url) {
      radioAudio.setAttribute('data-url', station.url);
      radioAudio.src = station.url;
      radioAudio.load();
    }
    if (shouldPlay) playRadio();
  }

  function playRadio() {
    if (!radioAudio) return;
    var station = currentStation();
    if (radioAudio.getAttribute('data-url') !== station.url) {
      radioAudio.setAttribute('data-url', station.url);
      radioAudio.src = station.url;
      radioAudio.load();
    }
    setText('online-radio-name', station.name);
    setRadioStatus('Подключаемся к «' + station.name + '»…', '');
    var promise = radioAudio.play();
    if (promise && typeof promise.catch === 'function') {
      promise.catch(function () {
        setRadioStatus('Браузер не разрешил звук — нажмите «Слушать» ещё раз.', 'error');
      });
    }
  }

  function pauseRadio() {
    if (radioAudio && !radioAudio.paused) radioAudio.pause();
  }

  function toggleRadio() {
    if (!radioAudio) return;
    if (radioAudio.paused) playRadio();
    else pauseRadio();
  }

  function setupRadio() {
    if (radioReady) return;
    radioReady = true;

    radioAudio = byId('online-radio-audio');
    var list = byId('online-radio-list');
    var toggle = byId('online-radio-toggle');
    var volume = byId('online-radio-volume');
    if (!radioAudio || !list) return;

    for (var i = 0; i < RADIO_STATIONS.length; i += 1) {
      var station = RADIO_STATIONS[i];
      var item = document.createElement('li');
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'online-radio-item';
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', 'false');
      button.setAttribute('data-station', station.id);
      var name = document.createElement('span');
      name.className = 'online-radio-item-name';
      name.textContent = station.name;
      var mark = document.createElement('span');
      mark.className = 'online-radio-item-mark';
      mark.setAttribute('aria-hidden', 'true');
      button.appendChild(name);
      button.appendChild(mark);
      item.appendChild(button);
      list.appendChild(item);
    }

    list.addEventListener('click', function (event) {
      var button = event.target.closest ? event.target.closest('.online-radio-item') : null;
      if (button) selectStation(button.getAttribute('data-station'));
    });

    if (toggle) toggle.addEventListener('click', toggleRadio);

    if (volume) {
      radioAudio.volume = Number(volume.value) / 100;
      volume.addEventListener('input', function () {
        radioAudio.volume = Number(volume.value) / 100;
      });
    }

    radioAudio.addEventListener('playing', function () {
      setRadioIcon(true);
      setRadioStatus('Играет: ' + currentStation().name, 'live');
    });
    radioAudio.addEventListener('pause', function () {
      setRadioIcon(false);
      setRadioStatus('Пауза', '');
    });
    radioAudio.addEventListener('waiting', function () {
      setRadioStatus('Буферизация…', '');
    });
    radioAudio.addEventListener('error', function () {
      setRadioIcon(false);
      setRadioStatus('Поток недоступен. Выберите другую станцию.', 'error');
    });

    loadStation(RADIO_STATIONS[0], false);
    updateStationList();
    setRadioIcon(false);
    setRadioStatus('Нажмите «Слушать»', '');
  }

   

  function start() {
    if (started) return;
    started = true;

    setupMap();
    syncMap(true);
    loadTraffic();
    trafficTimer = window.setInterval(loadTraffic, MAP_REFRESH_MS);
    setupRadio();
    initWeatherTabs();
    selectWeatherTab('map');

    loadWeather();
    weatherTimer = window.setInterval(loadWeather, 10 * 60 * 1000);

    loadIss();
    issTimer = window.setInterval(loadIss, 5000);
    initIssMap();
  }

  function stop() {
    if (!started) return;
    started = false;

    window.clearInterval(weatherTimer);
    window.clearInterval(issTimer);
    window.clearInterval(trafficTimer);
    weatherTimer = issTimer = trafficTimer = 0;

    syncMap(false);
    destroyIssMap();
    pauseRadio();
    unloadWeatherMap();
  }

  window.DivizionOnline = { start: start, stop: stop };

  


  if (document.documentElement.getAttribute('data-view') === 'online') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', start);
    } else {
      start();
    }
  }
}());
