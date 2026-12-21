 
(function () {
  'use strict';

  const CITIES = [
    { name: 'Самара', lat: 53.1959, lon: 50.1002 },
    { name: 'Тольятти', lat: 53.5078, lon: 49.4204 },
    { name: 'Сызрань', lat: 53.1585, lon: 48.4681 },
    { name: 'Новокуйбышевск', lat: 53.0997, lon: 49.9470 }
  ];

  const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast' +
    '?latitude=' + CITIES.map(function (city) { return city.lat; }).join(',') +
    '&longitude=' + CITIES.map(function (city) { return city.lon; }).join(',') +
    '&current=temperature_2m,weather_code&timezone=Europe%2FSamara';

  const SOLAR_URL = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json';

  

  const PROPAGATION_URL = 'https://www.hamqsl.com/solarxml.php';
  const CORS_PROXY = 'https://api.allorigins.win/raw?url=';

  const REFRESH_MS = 10 * 60 * 1000;
  const PROP_REFRESH_MS = 60 * 60 * 1000;
  const PROP_CACHE_KEY = 'dvz.ticker.propagation.v1';
  const PROP_CACHE_MAX_AGE = 3 * 60 * 60 * 1000;
  const REQUEST_TIMEOUT = 12000;
  const PROXY_TIMEOUT = 20000;

  let lastPropagationFetch = 0;

  

  const vhfContext = { weatherCodes: [], kp: null };

  const VHF_LEVELS = [
    { min: 78, label: 'отличное' },
    { min: 62, label: 'хорошее' },
    { min: 46, label: 'умеренное' },
    { min: 32, label: 'слабое' },
    { min: 0, label: 'плохое' }
  ];

  const BANDS = [
    { key: '80m-40m', label: '40 м' },
    { key: '30m-20m', label: '20 м' },
    { key: '17m-15m', label: '15 м' },
    { key: '12m-10m', label: '10 м' }
  ];

  const BAND_QUALITY = {
    good: 'хорошо',
    fair: 'средне',
    poor: 'плохо',
    'band closed': 'закрыто'
  };

  const WEATHER_LABELS = {
    0: 'ясно',
    1: 'почти ясно',
    2: 'переменная облачность',
    3: 'облачно',
    45: 'туман',
    48: 'изморозь',
    51: 'слабая морось',
    53: 'морось',
    55: 'сильная морось',
    56: 'ледяная морось',
    57: 'ледяная морось',
    61: 'небольшой дождь',
    63: 'дождь',
    65: 'сильный дождь',
    66: 'ледяной дождь',
    67: 'ледяной дождь',
    71: 'небольшой снег',
    73: 'снег',
    75: 'сильный снег',
    77: 'снежная крупа',
    80: 'небольшой ливень',
    81: 'ливень',
    82: 'сильный ливень',
    85: 'снегопад',
    86: 'сильный снегопад',
    95: 'гроза',
    96: 'гроза с градом',
    99: 'сильная гроза с градом'
  };

  function request(url, timeout) {
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, timeout || REQUEST_TIMEOUT);
    return fetch(url, { signal: controller.signal, cache: 'no-store' })
      .then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response;
      })
      .finally(function () { clearTimeout(timer); });
  }

  function fetchJSON(url) {
    return request(url).then(function (response) { return response.json(); });
  }

  function fetchText(url, timeout) {
    return request(url, timeout).then(function (response) { return response.text(); });
  }

  function renderLive(name, text) {
    const nodes = document.querySelectorAll('[data-live-ticker="' + name + '"]');
    nodes.forEach(function (node) {
      

      if (!node.hidden && node.textContent.trim() === String(text).trim()) return;
      node.textContent = '';
      node.appendChild(document.createElement('i'));
      node.appendChild(document.createTextNode(text));
      node.hidden = false;
    });
    

    ensureTickerFits(document.querySelector('.ticker-track'));
  }

  function formatTemp(value) {
    const temp = Math.round(Number(value));
    if (!Number.isFinite(temp)) return '—';
    return (temp > 0 ? '+' : '') + temp + '°';
  }

  function formatKp(value) {
    return value.toFixed(1).replace('.0', '').replace('.', ',');
  }

  function weatherLabel(code) {
    return WEATHER_LABELS[code] || '';
  }

  function samaraNow() {
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Samara',
        hour: '2-digit',
        hour12: false,
        month: 'numeric'
      }).formatToParts(new Date());
      let hour = NaN;
      let month = NaN;
      parts.forEach(function (part) {
        if (part.type === 'hour') hour = parseInt(part.value, 10);
        if (part.type === 'month') month = parseInt(part.value, 10);
      });
      if (Number.isFinite(hour) && Number.isFinite(month)) {
        return { hour: hour % 24, month: month };
      }
    } catch (error) {
       
    }
    const now = new Date();
    return { hour: now.getHours(), month: now.getMonth() + 1 };
  }

  function samaraHour() {
    return samaraNow().hour;
  }

  function bandTimeOfDay() {
    const hour = samaraHour();
    return hour >= 6 && hour < 19 ? 'day' : 'night';
  }

  function qualityLabel(value) {
    return BAND_QUALITY[String(value || '').trim().toLowerCase()] || '';
  }

  function vhfLevel(score) {
    for (let i = 0; i < VHF_LEVELS.length; i += 1) {
      if (score >= VHF_LEVELS[i].min) return VHF_LEVELS[i].label;
    }
    return 'плохое';
  }

  



  function buildVhf() {
    const now = samaraNow();
    const hour = now.hour;
    const month = now.month;
    const morning = hour >= 4 && hour < 10;
    const evening = hour >= 16 && hour < 23;
    const night = hour >= 23 || hour < 4;
    const esSeason = month >= 5 && month <= 8;
    const shoulder = month === 4 || month === 9;

    let score = 32;

    if (esSeason) score += 22;
    else if (shoulder) score += 8;

    if (morning) score += 8;
    else if (evening) score += 7;
    else if (night) score += 4;
    else score -= 3;

    const codes = vhfContext.weatherCodes.filter(function (code) {
      return Number.isFinite(code);
    });
    const stormy = codes.some(function (code) {
      return code === 95 || code === 96 || code === 99;
    });
    const wet = codes.some(function (code) {
      return (code >= 51 && code <= 67) || (code >= 80 && code <= 82);
    });
    const clear = codes.length > 0 && codes.every(function (code) {
      return code === 0 || code === 1;
    });
    const cloudy = codes.some(function (code) {
      return code === 2 || code === 3 || code === 45 || code === 48;
    });

    if (clear) score += 10;
    else if (cloudy) score += 3;
    else if (wet) score -= 6;
    if (stormy) score += 4;

    const kp = vhfContext.kp;
    if (Number.isFinite(kp)) {
      if (kp >= 6) score -= 8;
      else if (kp >= 5) score -= 4;
    }

    score = Math.max(0, Math.min(100, Math.round(score)));

    let mode = 'тропо';
    if (Number.isFinite(kp) && kp >= 6) mode = 'возможна аврора';
    else if (stormy) mode = 'грозовое рассеяние';
    else if (esSeason && (morning || evening || night)) mode = 'сезон Es';

    return { score: score, label: vhfLevel(score), mode: mode };
  }

  function renderVhf() {
    const vhf = buildVhf();
    renderLive('vhf', 'Прохождение 2 м (УКВ): ' + vhf.label + ' · ' + vhf.mode);
  }

  function updateWeather() {
    return fetchJSON(WEATHER_URL).then(function (data) {
      const rows = Array.isArray(data) ? data : [data];
      const parts = rows.map(function (row, index) {
        const city = CITIES[index] ? CITIES[index].name : '';
        const current = row.current || {};
        const condition = weatherLabel(current.weather_code);
        return city + ' ' + formatTemp(current.temperature_2m) + (condition ? ', ' + condition : '');
      }).filter(Boolean);
      vhfContext.weatherCodes = rows.map(function (row) {
        return Number(row.current && row.current.weather_code);
      });
      renderVhf();
      if (parts.length) renderLive('weather', 'Погода: ' + parts.join(' · '));
    }).catch(function () {
       
    });
  }

  function updateSolar() {
    return fetchJSON(SOLAR_URL).then(function (rows) {
      if (!Array.isArray(rows) || !rows.length) return;
      const last = rows[rows.length - 1] || {};
      const kp = Number(last.Kp);
      if (!Number.isFinite(kp)) return;
      vhfContext.kp = kp;
      renderVhf();
      const level = kp >= 7 ? 'сильная магнитная буря'
        : kp >= 5 ? 'магнитная буря'
        : kp >= 4 ? 'возмущённо'
        : 'спокойно';
      renderLive('solar', 'Солнечная активность: Kp ' + formatKp(kp) + ' · ' + level);
    }).catch(function () {
       
    });
  }

  function buildPropagationText(xml) {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror')) return '';
    const time = bandTimeOfDay();
    const parts = [];
    BANDS.forEach(function (band) {
      const selector = 'calculatedconditions band[name="' + band.key + '"][time="' + time + '"]';
      const node = doc.querySelector(selector);
      const quality = node ? qualityLabel(node.textContent) : '';
      if (quality) parts.push(band.label + ' — ' + quality);
    });
    if (!parts.length) return '';
    return 'Прохождение радиоволн: ' + parts.join(' · ');
  }

  function readPropagationCache() {
    try {
      const raw = localStorage.getItem(PROP_CACHE_KEY);
      if (!raw) return '';
      const data = JSON.parse(raw);
      if (!data || typeof data.xml !== 'string' || !Number.isFinite(data.ts)) return '';
      if (Date.now() - data.ts > PROP_CACHE_MAX_AGE) return '';
      return data.xml;
    } catch (error) {
      return '';
    }
  }

  function writePropagationCache(xml) {
    try {
      localStorage.setItem(PROP_CACHE_KEY, JSON.stringify({ xml: xml, ts: Date.now() }));
    } catch (error) {
       
    }
  }

  function updatePropagationFromHamqsl() {
    return fetchText(CORS_PROXY + encodeURIComponent(PROPAGATION_URL), PROXY_TIMEOUT).then(function (xml) {
      const text = buildPropagationText(xml);
      if (!text) throw new Error('no bands');
      writePropagationCache(xml);
      renderLive('propagation', text);
    });
  }

  function updatePropagationFallback() {
    return fetchJSON(SOLAR_URL).then(function (rows) {
      if (!Array.isArray(rows) || !rows.length) return;
      const kp = Number((rows[rows.length - 1] || {}).Kp);
      if (!Number.isFinite(kp)) return;
      const quality = kp >= 5 ? 'плохое'
        : kp >= 4 ? 'неустойчивое'
        : kp >= 3 ? 'умеренное'
        : 'хорошее';
      renderLive('propagation', 'Прохождение радиоволн: ' + quality + ' (Kp ' + formatKp(kp) + ')');
    }).catch(function () {
       
    });
  }

  function updatePropagation() {
    if (Date.now() - lastPropagationFetch < PROP_REFRESH_MS) return;
    lastPropagationFetch = Date.now();
    const cached = readPropagationCache();
    if (cached) {
      const cachedText = buildPropagationText(cached);
      if (cachedText) {
        renderLive('propagation', cachedText);
         
        return;
      }
    }
    

    return updatePropagationFromHamqsl().catch(function () {
      return updatePropagationFallback();
    });
  }

  function updateAll() {
    updateWeather();
    updateSolar();
    updatePropagation();
    renderVhf();
  }

  

  let refreshTimer = 0;
  let onlineBound = false;

  





  const TICKER_READY_TIMEOUT = 3500;
  const TICKER_FONT_TIMEOUT = 1500;
   
  const LIVE_SLOT_ESTIMATE = { weather: 1050, solar: 430, propagation: 800, vhf: 420 };

  let tickerStarted = false;
  let tickerRefitBound = false;

  function tickerGroups(track) {
    return Array.prototype.slice.call(track.querySelectorAll('.ticker-group'));
  }

  function tickerWidth(track, pending) {
    let width = 0;
    tickerGroups(track).forEach(function (group) {
      width = Math.max(width, Math.ceil(group.getBoundingClientRect().width));
    });
    if (!width) return 0;
    

    Object.keys(LIVE_SLOT_ESTIMATE).forEach(function (name) {
      if (!pending || !pending[name]) return;
      const node = track.querySelector('[data-live-ticker="' + name + '"]');
      if (node && node.hidden) width += LIVE_SLOT_ESTIMATE[name];
    });
     
    return Math.ceil(width * 1.04) + 48;
  }

  function applyTickerWidth(track, width) {
    tickerGroups(track).forEach(function (group) {
      group.style.width = width + 'px';
    });
  }

  



  function ensureTickerFits(track) {
    if (!track || !track.classList.contains('is-ready')) return;
    const groups = tickerGroups(track);
    let need = 0;
    let current = 0;
    groups.forEach(function (group) {
      need = Math.max(need, Math.ceil(group.scrollWidth));
      current = Math.max(current, Math.ceil(group.getBoundingClientRect().width));
    });
    if (!need || need <= current) return;
    applyTickerWidth(track, Math.ceil(need * 1.02) + 48);
  }

  function freezeTickerWidth(track, pending) {
    if (!track || track.classList.contains('is-ready')) return;
    const width = tickerWidth(track, pending);
    if (!width) return;
    applyTickerWidth(track, width);
    track.classList.add('is-ready');
  }

  

  function refitTicker() {
    const track = document.querySelector('.ticker-track.is-ready');
    if (!track) return;
    tickerGroups(track).forEach(function (group) {
      group.style.width = '';
    });
    const width = tickerWidth(track);
    if (!width) return;
    applyTickerWidth(track, width);
  }

  function bindTickerRefit() {
    if (tickerRefitBound) return;
    tickerRefitBound = true;
    document.addEventListener('dvz:ticker-changed', refitTicker);
  }

  function startTicker(track, tasks) {
    if (tickerStarted) return;
    tickerStarted = true;
    const pending = {};
    const promises = tasks.map(function (task) {
      pending[task.name] = true;
      const promise = Promise.resolve(task.promise).catch(function () {}).then(function () {
        delete pending[task.name];
      });
      return promise;
    });
    const timeout = new Promise(function (resolve) {
      window.setTimeout(resolve, TICKER_READY_TIMEOUT);
    });
    const fonts = document.fonts && document.fonts.ready
      ? document.fonts.ready.catch(function () {})
      : Promise.resolve();
    const fontGate = Promise.race([fonts, new Promise(function (resolve) {
      window.setTimeout(resolve, TICKER_FONT_TIMEOUT);
    })]);

    Promise.race([Promise.all(promises), timeout]).then(function () {
      return fontGate;
    }).then(function () {
      freezeTickerWidth(track, pending);
    }, function () {
      freezeTickerWidth(track, pending);
    });
  }

  function startAutoRefresh() {
    const track = document.querySelector('.ticker-track');
    if (!track || !document.querySelector('[data-live-ticker]')) return;

    if (!tickerStarted) {
      renderVhf();
      startTicker(track, [
        { name: 'weather', promise: updateWeather() },
        { name: 'solar', promise: updateSolar() },
        { name: 'propagation', promise: updatePropagation() }
      ]);
    } else if (!track.classList.contains('is-ready')) {
      

      freezeTickerWidth(track);
    }

    if (refreshTimer) return;
    refreshTimer = window.setInterval(updateAll, REFRESH_MS);
    if (!onlineBound) {
      window.addEventListener('online', updateAll);
      onlineBound = true;
    }
  }

  function init() {
    bindTickerRefit();
    startAutoRefresh();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
