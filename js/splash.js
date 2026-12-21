 
(function () {
  'use strict';

  var splash = document.getElementById('splash');
  if (!splash) return;

   
  var ua = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS) splash.classList.add('is-ios');

  var done = false;

   
  splash.classList.add('is-emblem');

  function buildStars() {
    var host = splash.querySelector('.splash-stars');
    if (!host) return;
    var area = window.innerWidth * window.innerHeight;
    var count = Math.max(340, Math.min(900, Math.round(area / 2000)));
    /*  На слабом устройстве звёзд меньше, чтобы анимация шла плавно  */
    if (document.documentElement.classList.contains('low-perf')) {
      count = Math.max(220, Math.round(count * 0.5));
    }
    var colors = ['#eef6ff', '#dbe9ff', '#fff4e2', '#c7ddff'];
    var batchSize = 10;
    var batches = Math.ceil(count / batchSize);
    var half = Math.ceil(batches / 2);
    var fragment = document.createDocumentFragment();
    var group = null;

    for (var i = 0; i < count; i += 1) {
      

      if (i % batchSize === 0) {
        var batchIndex = i / batchSize;
        var delay = batchIndex < half
          ? (batchIndex / Math.max(1, half)) * 4.6
          : 5.2 + ((batchIndex - half) / Math.max(1, batches - half)) * 4.2;
        group = document.createElement('span');
        group.className = 'splash-batch';
        group.style.cssText = '--in:' + delay.toFixed(2) + 's;';
        fragment.appendChild(group);
      }

      var star = document.createElement('span');
      var size = (0.9 + Math.pow(Math.random(), 2.3) * 2.7).toFixed(2);
      star.className = 'splash-star' + (Math.random() < 0.08 ? ' splash-star--bright' : '');
      star.style.cssText =
        '--x:' + (Math.random() * 100).toFixed(2) + '%;' +
        '--y:' + (Math.random() * 100).toFixed(2) + '%;' +
        '--s:' + size + 'px;' +
        '--o:' + (0.38 + Math.random() * 0.62).toFixed(2) + ';' +
        '--c:' + colors[Math.floor(Math.random() * colors.length)] + ';' +
        '--d:' + (2.8 + Math.random() * 4.6).toFixed(2) + 's;' +
        '--dl:-' + (Math.random() * 9).toFixed(2) + 's;';
      group.appendChild(star);
    }

    host.appendChild(fragment);
  }

  


  

  window.addEventListener('dvz:lowperf', function () {
    if (!isOpen || !document.contains(splash)) return;
    /*  Открытая заставка должна продолжать анимироваться даже на слабом устройстве  */
    splash.classList.remove('is-anim-paused');
    if (!splash.querySelector('.splash-star')) buildStars();
  });

  

  var NAMED_STAR_FIRST = 30000;
  var NAMED_STAR_INTERVAL = 30000;
  var namedStarTimer = null;
  var namedStarDuration = 0;
  var skPool = [];
  var skRegistryNames = null;
  var skRegistryRequested = false;

   
  function staticSkNames() {
    var data = window.DIVIZION_CALLSIGNS;
    if (!data || !data.groups) return [];
    var names = [];
    for (var g = 0; g < data.groups.length; g += 1) {
      var items = data.groups[g].items || [];
      for (var i = 0; i < items.length; i += 1) {
        var call = String(items[i][0] || '').trim();
        var mark = String(items[i][2] || '');
        if (call && /^sk\b/i.test(mark)) names.push(call);
      }
    }
    return names;
  }

  function skNames() {
    return skRegistryNames !== null ? skRegistryNames : staticSkNames();
  }

  

  function loadRegistrySkNames() {
    if (skRegistryRequested) return;
    skRegistryRequested = true;
    if (typeof window.fetch !== 'function') return;
    window.fetch('api/member-cards.php?sk=1', { cache: 'no-store', credentials: 'same-origin' })
      .then(function (response) {
        return response.ok ? response.json() : null;
      })
      .then(function (data) {
        if (!data || !Array.isArray(data.names)) return;
        var names = [];
        for (var i = 0; i < data.names.length; i += 1) {
          var call = String(data.names[i] || '').trim();
          if (call) names.push(call);
        }
        skRegistryNames = names;
        skPool = [];
      })
      .catch(function () {   });
  }

  function nextSkName(names) {
    if (!skPool.length) {
      skPool = names.slice();
      for (var i = skPool.length - 1; i > 0; i -= 1) {
        var j = Math.floor(Math.random() * (i + 1));
        var swap = skPool[i];
        skPool[i] = skPool[j];
        skPool[j] = swap;
      }
    }
    return skPool.pop();
  }

   
  function conicPoint(phi, alpha, dir, p, e, cx, cy) {
    var r = p / (1 + e * Math.cos(phi));
    var ang = alpha + phi * dir;
    return { x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) };
  }

  function launchNamedStar() {
    if (done || !document.contains(splash)) return;
    var names = skNames();
    if (!names.length) return;

    var splashRect = splash.getBoundingClientRect();
    var width = splash.clientWidth || splashRect.width;
    var height = splash.clientHeight || splashRect.height;
    var emblem = splash.querySelector('.splash-intro-emblem');
    var cx = width / 2;
    var cy = height / 2;
    var coreR = Math.min(width, height) * 0.2;
    if (emblem) {
      var rect = emblem.getBoundingClientRect();
      cx = rect.left - splashRect.left + rect.width / 2;
      cy = rect.top - splashRect.top + rect.height / 2;
      coreR = Math.max(rect.width, rect.height) / 2;
    }

    


    var clearance = Math.max(20, Math.min(width, height) * 0.04);
    var rMin = coreR + clearance;
    var e = 1.3 + Math.random() * 0.7;
    var p = rMin * (1 + e);
    var rMax = Math.hypot(width, height) + rMin;
    var cosMax = (p / rMax - 1) / e;
    cosMax = Math.max(-0.999, Math.min(0.999, cosMax));
    var phiMax = Math.acos(cosMax);

    var margin = Math.max(width, height) * 0.06;
    var left = -margin;
    var right = width + margin;
    var top = -margin;
    var bottom = height + margin;

     
    var best = null;
    var samples = 90;
    for (var attempt = 0; attempt < 12; attempt += 1) {
      var alphaBase = Math.random() < 0.5 ? -Math.PI / 2 : Math.PI / 2;
      var alpha = alphaBase + (Math.random() - 0.5) * 1.9;
      var dir = Math.random() < 0.5 ? 1 : -1;
      var pts = [];
      for (var i = 0; i <= samples; i += 1) {
        var phi = -phiMax + 2 * phiMax * (i / samples);
        pts.push(conicPoint(phi, alpha, dir, p, e, cx, cy));
      }
      var first = -1;
      var last = -1;
      for (var j = 0; j < pts.length; j += 1) {
        if (pts[j].x >= left && pts[j].x <= right && pts[j].y >= top && pts[j].y <= bottom) {
          if (first < 0) first = j;
          last = j;
        }
      }
      if (first < 0 || last <= first) continue;
      var visible = 0;
      for (var k = first + 1; k <= last; k += 1) {
        visible += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y);
      }
      if (!best || visible > best.visible) {
        best = { alpha: alpha, dir: dir, first: first, last: last, visible: visible };
      }
    }
    if (!best) return;

    var phiStart = -phiMax + 2 * phiMax * (best.first / samples);
    var phiEnd = -phiMax + 2 * phiMax * (best.last / samples);

    

    var peri = conicPoint(0, best.alpha, best.dir, p, e, cx, cy);
    var reverse;
    if (peri.x < cx - rMin * 0.12) {
      reverse = true;
    } else if (peri.x > cx + rMin * 0.12) {
      reverse = false;
    } else {
      reverse = Math.random() < 0.5;
    }

    var star = document.createElement('span');
    star.className = 'splash-named-star' + (reverse ? ' is-reverse' : '');
    star.textContent = nextSkName(names);

    var tailWrap = document.createElement('span');
    tailWrap.className = 'splash-named-tail-wrap';
    var tail = document.createElement('span');
    tail.className = 'splash-named-tail';
    tailWrap.appendChild(tail);
    star.appendChild(tailWrap);

     
    var pulse = document.createElement('span');
    pulse.className = 'splash-named-pulse';
    star.appendChild(pulse);

    splash.appendChild(star);

    var boxW = star.offsetWidth;
    var boxH = star.offsetHeight || 20;
    var fontSize = parseFloat(window.getComputedStyle(star).fontSize) || 13;
    var dotInset = fontSize * 0.525;
    var dotX = reverse ? boxW - dotInset : dotInset;
    var dotY = boxH / 2;

    var steps = 18;
    var pathPts = [];
    for (var s = 0; s <= steps; s += 1) {
      pathPts.push(conicPoint(phiStart + (phiEnd - phiStart) * (s / steps), best.alpha, best.dir, p, e, cx, cy));
    }
    var lengths = [0];
    var total = 0;
    for (var m = 1; m < pathPts.length; m += 1) {
      total += Math.hypot(pathPts[m].x - pathPts[m - 1].x, pathPts[m].y - pathPts[m - 1].y);
      lengths.push(total);
    }
    if (!total) return;

    var tailBase = reverse ? 'translate(100%,-50%)' : 'translate(-100%,-50%)';
    var frames = [];
    var tailFrames = [];
    var prevAngle = null;
    for (var n = 0; n < pathPts.length; n += 1) {
      var pt = pathPts[n];
      


      var angle = Math.atan2(pt.y - cy, pt.x - cx) * 180 / Math.PI + (reverse ? 0 : -180);
      if (prevAngle !== null) {
        while (angle - prevAngle > 180) angle -= 360;
        while (angle - prevAngle < -180) angle += 360;
      }
      prevAngle = angle;
      var off = lengths[n] / total;
      frames.push({
        offset: off,
        transform: 'translate3d(' + (pt.x - dotX).toFixed(2) + 'px,' + (pt.y - dotY).toFixed(2) + 'px,0)'
      });
      tailFrames.push({
        offset: off,
        transform: tailBase + ' rotate(' + angle.toFixed(2) + 'deg)'
      });
    }

     
    var duration = 90000 + Math.random() * 45000;
    namedStarDuration = duration;

    if (typeof star.animate === 'function') {
      star.animate(frames, { duration: duration, easing: 'linear', fill: 'forwards' });
      if (typeof tailWrap.animate === 'function') {
        tailWrap.animate(tailFrames, { duration: duration, easing: 'linear', fill: 'forwards' });
      }
      star.animate([
        { offset: 0, opacity: 0 },
        { offset: 0.08, opacity: 1 },
        { offset: 0.88, opacity: 1 },
        { offset: 1, opacity: 0 }
      ], { duration: duration, easing: 'linear', fill: 'forwards' });
      star.style.transform = frames[0].transform;
    } else {
      star.style.opacity = '1';
    }

    window.setTimeout(function () {
      if (star.parentNode) star.parentNode.removeChild(star);
    }, duration + 1200);
  }

  function scheduleNamedStar(delay) {
    window.clearTimeout(namedStarTimer);
    namedStarTimer = window.setTimeout(function () {
      launchNamedStar();
      

      var gap = (namedStarDuration || 0) + NAMED_STAR_INTERVAL;
      scheduleNamedStar(gap);
    }, delay);
  }

  


  var NAMED_STARS_ENABLED = true;
  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var namedStarsOn = false;

  function startNamedStars() {
    if (reducedMotion || !NAMED_STARS_ENABLED || namedStarsOn) return;
    namedStarsOn = true;
    loadRegistrySkNames();
    scheduleNamedStar(NAMED_STAR_FIRST);
  }

  function stopNamedStars() {
    namedStarsOn = false;
    window.clearTimeout(namedStarTimer);
    namedStarTimer = null;
    var stars = splash.querySelectorAll('.splash-named-star');
    for (var i = 0; i < stars.length; i += 1) {
      if (stars[i].parentNode) stars[i].parentNode.removeChild(stars[i]);
    }
  }

  

  /*  Показ только по кнопке: в покое заставка не тратит процессор  */

  var splashScreen = document.getElementById('splash-screen');
  var splashPlaceholder = document.getElementById('splash-placeholder');
  var openButton = document.getElementById('splash-open');
  var playButton = document.getElementById('splash-play');
  var closeButton = document.getElementById('splash-close');
  var shareButton = document.getElementById('splash-share');
  var noteElement = document.getElementById('splash-note');

  var isOpen = false;
  var starsBuilt = false;
  var noteTimer = null;
  var lastFocused = null;

  /*  Радиошум заставки: звучит по кругу, пока заставка открыта  */
  var splashAudio = null;

  function ensureSplashAudio() {
    if (splashAudio) return splashAudio;
    try {
      splashAudio = new window.Audio('assets/radioshum.mp3');
      splashAudio.loop = true;
      splashAudio.preload = 'auto';
    } catch (error) {
      splashAudio = null;
    }
    return splashAudio;
  }

  function playSplashAudio() {
    var audio = ensureSplashAudio();
    if (!audio || !audio.paused) return;
    var promise;
    try {
      promise = audio.play();
    } catch (error) {
      return;
    }
    if (promise && typeof promise.catch === 'function') {
      promise.catch(function () {   });
    }
  }

  function stopSplashAudio() {
    if (!splashAudio) return;
    try {
      splashAudio.pause();
      splashAudio.currentTime = 0;
    } catch (error) {   }
  }

  function ensureStars() {
    if (starsBuilt) return;
    buildStars();
    starsBuilt = true;
  }

  function dropStars() {
    var host = splash.querySelector('.splash-stars');
    if (host) host.textContent = '';
    starsBuilt = false;
  }

  function showSplash() {
    splash.classList.remove('is-anim-paused');
    splash.classList.add('is-onscreen');
    ensureStars();
    startNamedStars();
    playSplashAudio();
  }

  function hideSplash(clearStars) {
    splash.classList.remove('is-onscreen');
    splash.classList.remove('is-anim-paused');
    stopNamedStars();
    stopSplashAudio();
    if (clearStars) dropStars();
  }

  function shareUrl() {
    try {
      var url = new URL(window.location.href);
      url.hash = '';
      url.searchParams.set('splash', '1');
      return url.toString();
    } catch (error) {
      return window.location.origin + window.location.pathname + '?splash=1';
    }
  }

  function showNote(text) {
    if (!noteElement) return;
    window.clearTimeout(noteTimer);
    noteElement.textContent = text;
    noteElement.hidden = false;
    window.setTimeout(function () { noteElement.classList.add('is-visible'); }, 20);
    noteTimer = window.setTimeout(function () {
      noteElement.classList.remove('is-visible');
      window.setTimeout(function () { noteElement.hidden = true; }, 280);
    }, 3800);
  }

  function copyShareUrl(url) {
    var done = function () {
      showNote('Ссылка скопирована — заставка откроется у всех, кому вы её отправите.');
    };
    var fallback = function () {
      var field = document.createElement('textarea');
      field.value = url;
      field.setAttribute('readonly', '');
      field.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0';
      document.body.appendChild(field);
      field.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (error) {   }
      document.body.removeChild(field);
      if (ok) done();
      else showNote('Скопируйте ссылку: ' + url);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, fallback);
    } else {
      fallback();
    }
  }

  function shareSplash() {
    var url = shareUrl();
    if (navigator.share) {
      navigator.share({
        title: 'Заставка Дивизиона',
        text: 'Заставка Дивизиона гражданской и любительской радиосвязи',
        url: url
      }).then(function () {}, function (error) {
        if (error && error.name === 'AbortError') return;
        copyShareUrl(url);
      });
      return;
    }
    copyShareUrl(url);
  }

  function openSplash(options) {
    if (isOpen || !splashScreen) return;
    isOpen = true;
    lastFocused = document.activeElement;
    splashScreen.hidden = false;
    splashScreen.appendChild(splash);
    document.body.classList.add('splash-open');
    if (openButton) openButton.setAttribute('aria-expanded', 'true');
    if (playButton) playButton.setAttribute('aria-expanded', 'true');
    showSplash();
    if (options && options.fullscreen) {
      try {
        var request = splashScreen.requestFullscreen();
        if (request && typeof request.catch === 'function') request.catch(function () {   });
      } catch (error) {   }
    }
    if (closeButton) {
      window.setTimeout(function () {
        try { closeButton.focus({ preventScroll: true }); } catch (error) { closeButton.focus(); }
      }, 60);
    }
  }

  function clearSplashLink() {
    try {
      var url = new URL(window.location.href);
      if (url.searchParams.get('splash') !== '1') return;
      url.searchParams.delete('splash');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch (error) {   }
  }

  function closeSplash() {
    if (!isOpen) return;
    isOpen = false;
    hideSplash(true);
    if (document.fullscreenElement) {
      try {
        var exit = document.exitFullscreen();
        if (exit && typeof exit.catch === 'function') exit.catch(function () {   });
      } catch (error) {   }
    }
    splashScreen.hidden = true;
    document.body.classList.remove('splash-open');
    if (splashPlaceholder) splashPlaceholder.appendChild(splash);
    if (openButton) openButton.setAttribute('aria-expanded', 'false');
    if (playButton) playButton.setAttribute('aria-expanded', 'false');
    var target = lastFocused && document.contains(lastFocused) ? lastFocused : openButton;
    if (target && typeof target.focus === 'function') {
      try { target.focus({ preventScroll: true }); } catch (error) { target.focus(); }
    }
    clearSplashLink();
    try {
      document.dispatchEvent(new CustomEvent('dvz:splashclose'));
    } catch (error) {   }
  }

  if (openButton) {
    openButton.addEventListener('click', function () {
      openSplash({ fullscreen: true });
    });
  }
  if (playButton) {
    playButton.addEventListener('click', function () {
      openSplash({ fullscreen: true });
    });
  }
  if (closeButton) closeButton.addEventListener('click', closeSplash);
  if (shareButton) shareButton.addEventListener('click', shareSplash);

  /*  Если браузер не дал включить звук сразу (переход по ссылке ?splash=1),
      включаем его после первого касания внутри заставки  */
  if (splashScreen) {
    splashScreen.addEventListener('pointerdown', function () {
      if (isOpen) playSplashAudio();
    }, true);
  }

  /*  Пока заставка на экране, нижняя стрелка не дублирует кнопку на ней  */
  if ('IntersectionObserver' in window && openButton && splashPlaceholder) {
    var firstRect = splashPlaceholder.getBoundingClientRect();
    if (firstRect.top < window.innerHeight && firstRect.bottom > 0) {
      document.body.classList.add('splash-in-view');
    }
    var fabObserver = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i += 1) {
        if (entries[i].target !== splashPlaceholder) continue;
        document.body.classList.toggle('splash-in-view', entries[i].isIntersecting);
      }
    }, { threshold: 0.06 });
    fabObserver.observe(splashPlaceholder);
  }

  document.addEventListener('keydown', function (event) {
    if (!isOpen) return;
    if (event.key === 'Escape' || event.key === 'Esc') {
      event.preventDefault();
      closeSplash();
      return;
    }
    if (event.key === 'Tab') {
      var focusables = [shareButton, closeButton].filter(Boolean);
      if (!focusables.length) return;
      var index = focusables.indexOf(document.activeElement);
      var next;
      if (event.shiftKey) {
        next = index <= 0 ? focusables[focusables.length - 1] : focusables[index - 1];
      } else {
        next = index === -1 || index === focusables.length - 1 ? focusables[0] : focusables[index + 1];
      }
      event.preventDefault();
      next.focus();
    }
  });

  document.addEventListener('fullscreenchange', function () {
    if (!document.fullscreenElement && isOpen) closeSplash();
  });

  document.addEventListener('visibilitychange', function () {
    if (!isOpen) return;
    if (document.hidden) {
      splash.classList.add('is-anim-paused');
      stopNamedStars();
      if (splashAudio) splashAudio.pause();
    } else {
      splash.classList.remove('is-anim-paused');
      startNamedStars();
      if (isOpen) playSplashAudio();
    }
  });

  /*  Ссылка вида ?splash=1 открывает заставку у всех  */
  var openByLink = false;
  try {
    openByLink = new URLSearchParams(window.location.search).get('splash') === '1';
  } catch (error) {
    openByLink = /[?&]splash=1(&|$)/.test(window.location.search);
  }
  if (openByLink) {
    openSplash({ fullscreen: false });
  }
}());
