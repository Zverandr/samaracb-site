




(function () {
  'use strict';

  var root = document.documentElement;
  var FLAG = 'low-perf';
  var MEASURE_DELAY = 1200;
  var MEASURE_WINDOW = 1600;
  var RECHECK_GAP = 700;
  var JANK_MS = 50;
  var MAX_JANK_SHARE = 0.35;
  var MIN_FPS = 28;
  var MIN_JANK_WITH_LOW_FPS = 0.2;

  if (!root || root.classList.contains(FLAG)) return;
  if (typeof window.requestAnimationFrame !== 'function') return;

  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function mark(reason) {
    if (root.classList.contains(FLAG)) return;
    root.classList.add(FLAG);
    root.setAttribute('data-perf', 'low');
    root.setAttribute('data-perf-reason', String(reason || ''));
    try {
      window.dispatchEvent(new CustomEvent('dvz:lowperf', { detail: { reason: String(reason || '') } }));
    } catch (error) {
       
    }
  }

  function staticReason() {
    var nav = window.navigator || {};
    var connection = nav.connection || nav.mozConnection || nav.webkitConnection;
    if (connection && connection.saveData) return 'save-data';
    if (typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0 && nav.deviceMemory <= 2) return 'low-memory';
    if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 2) return 'low-cores';
    return '';
  }

  



  function measure(done) {
    var frames = 0;
    var jank = 0;
    var start = 0;
    var last = 0;
    var stopped = false;

    function stop(result) {
      if (stopped) return;
      stopped = true;
      done(result);
    }

    function frame(time) {
      if (stopped) return;
      if (document.visibilityState === 'hidden') {
        stop(null);
        return;
      }
      if (!start) {
        start = time;
        last = time;
        window.requestAnimationFrame(frame);
        return;
      }
      var delta = time - last;
      last = time;
      frames += 1;
      if (delta > JANK_MS) jank += 1;
      if (time - start < MEASURE_WINDOW) {
        window.requestAnimationFrame(frame);
        return;
      }
      var elapsed = last - start;
      if (elapsed <= 0) {
        stop(null);
        return;
      }
      stop({ fps: frames / (elapsed / 1000), jankShare: frames ? jank / frames : 1 });
    }

    window.requestAnimationFrame(frame);
  }

  function isJanky(result) {
    if (!result) return false;
    return result.jankShare > MAX_JANK_SHARE
      || (result.fps < MIN_FPS && result.jankShare > MIN_JANK_WITH_LOW_FPS);
  }

  

  function afterSplash(callback) {
    if (!document.body || !document.body.classList.contains('splash-open')) {
      callback();
      return;
    }
    /*  Открытая заставка сама по себе тяжёлая — не судим об устройстве, пока она на экране  */
    document.addEventListener('dvz:splashclose', function () {
      window.setTimeout(callback, MEASURE_DELAY);
    }, { once: true });
  }

  function splashOpen() {
    return !!(document.body && document.body.classList.contains('splash-open'));
  }

  


  var ANIM_TARGETS = 'main > section, .site-header, .site-footer, ' +
    '.live-dot, .signature-breathe, .signature-word, .signature-sub, ' +
    '.sig-arcs, .sig-ping, .hero-orbit, .hero-signal, .onair-ring, ' +
    '.hero-chip, .hero-live, .equalizer, .freq-visual';

  function pauseOffscreenAnimations() {
    if (!('IntersectionObserver' in window)) return;

    var observer = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i += 1) {
        var entry = entries[i];
        if (entry.isIntersecting) entry.target.classList.remove('is-anim-paused');
        else entry.target.classList.add('is-anim-paused');
      }
    }, { rootMargin: '80px 0px' });

    var targets = document.querySelectorAll(ANIM_TARGETS);
    for (var j = 0; j < targets.length; j += 1) observer.observe(targets[j]);

     
    document.addEventListener('visibilitychange', function () {
      root.classList.toggle('is-anim-paused', document.visibilityState === 'hidden');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', pauseOffscreenAnimations, { once: true });
  } else {
    pauseOffscreenAnimations();
  }

  function run() {
    if (root.classList.contains(FLAG)) return;
    if (reducedMotion()) return;

    var reason = staticReason();
    if (reason) {
      mark(reason);
      return;
    }

    if (document.visibilityState === 'hidden') {
      document.addEventListener('visibilitychange', function onVisible() {
        if (document.visibilityState === 'hidden') return;
        document.removeEventListener('visibilitychange', onVisible);
        window.setTimeout(run, MEASURE_DELAY);
      });
      return;
    }

    afterSplash(function () {
      window.setTimeout(function () {
        if (root.classList.contains(FLAG) || reducedMotion()) return;
        if (document.visibilityState === 'hidden' || splashOpen()) return;
        measure(function (first) {
          if (root.classList.contains(FLAG) || !isJanky(first)) return;
           

          window.setTimeout(function () {
            if (root.classList.contains(FLAG) || reducedMotion()) return;
            if (splashOpen()) return;
            measure(function (second) {
              if (isJanky(second)) mark('slow-frames');
            });
          }, RECHECK_GAP);
        });
      }, MEASURE_DELAY);
    });
  }

  if (document.readyState === 'complete') {
    run();
  } else {
    window.addEventListener('load', run, { once: true });
  }
})();
