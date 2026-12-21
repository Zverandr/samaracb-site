



(function () {
  'use strict';

  

  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);
  window.addEventListener('pageshow', function () { window.scrollTo(0, 0); });

  const Store = window.DivizionStore;
  const root = document.getElementById('cp-card');
  if (!Store || !root) return;

  

  function formatJoined(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return '';
    const full = raw.match(/^(\d{2})[.\-/](\d{2})[.\-/](\d{4})$/);
    if (full) return full[3] + '.' + full[2] + '.' + full[1];
    const iso = raw.match(/^(\d{4})[.\-/](\d{2})[.\-/](\d{2})$/);
    if (iso) return iso[1] + '.' + iso[2] + '.' + iso[3];
    return raw;
  }

  const config = window.DIVIZION_CARD || {};
  const slug = String(config.slug || root.dataset.slug || '');
  

  const preset = config.card && typeof config.card === 'object' ? config.card : null;

  function escapeHTML(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function cardMail(card) {
    if (!card) return '';
    const value = card.mail === undefined || card.mail === null ? card.email : card.mail;
    return String(value || '').trim();
  }

  


  function mergeAccountCard(card, account) {
    if (!card || !account) return card;
    const merged = Object.assign({}, card);
    if (!merged.mail) merged.mail = account.mail || account.email || '';
    if (!merged.bio) merged.bio = account.bio || '';
    if (!merged.radio) merged.radio = account.radio || '';
    if (!merged.position || String(merged.position).toLowerCase() === 'участник дивизиона') {
      merged.position = account.position || merged.position;
    }
    if (!merged.photo && account.photo) {
      merged.photo = account.photo;
      merged.photoUpdatedAt = account.updatedAt || account.registeredAt || 0;
    }
    return merged;
  }

  function callsignText(card) {
    return String((card && (card.radio || card.callsign)) || config.radio || config.callsign || 'RADIO').toUpperCase();
  }

  function civilText(card) {
    return String((card && card.callsign) || '').trim();
  }

  

  function nameText(card) {
    const raw = String((card && card.name) || '').replace(/\s+/g, ' ').trim();
    if (!raw) return '';
    return raw.replace(/(^|[\s-])(\p{L})/gu, function (match, before, letter) {
      return before + letter.toUpperCase();
    });
  }

  


  function ringsMarkup() {
    return '<span class="cp-rings" aria-hidden="true"><span></span><span></span><span></span><span></span></span>';
  }

  function logoMarkup(text, staff, forcedSize) {
    const chars = Array.from(String(text || 'RADIO')).filter(function (ch) {
      return ch.trim() !== '';
    });
    let size = typeof forcedSize === 'string' ? forcedSize : '';
    if (typeof forcedSize !== 'string') {
      if (chars.length > 8) size = ' is-xlong';
      else if (chars.length > 6) size = ' is-long';
    }

    const letters = chars.map(function (ch) {
      return '<span class="cp-letter" aria-hidden="true"><span class="cp-letter-inner">' +
        escapeHTML(ch) + '</span></span>';
    }).join('');

    return '<h1 class="cp-logo' + size + (staff ? ' is-staff' : '') + '" aria-label="' + escapeHTML(text) + '">' + letters + '</h1>';
  }

  function socialUrl(value, network) {
    let url = String(value || '').trim();
    if (!url) return '';
    if (network === 'telegram' && url.charAt(0) === '@') url = 'https://t.me/' + url.slice(1);
    else if (!/^https?:\/\//i.test(url)) url = 'https://' + url.replace(/^\/+/, '');
    try {
      const parsed = new window.URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
      return parsed.href;
    } catch (error) {
      return '';
    }
  }

   
  const EXAMPLE_PHOTO = 'assets/card-example.png';

  function photoMarkup(card) {
    const photo = String((card && card.photo) || '').trim();
    let image;
    if (!photo) {
      image = '<img class="cp-photo cp-photo--example" src="' + EXAMPLE_PHOTO + '" alt="Пример фото участника" width="200" height="200" loading="eager" decoding="async">';
    } else {
      const src = photo.indexOf('data:') === 0
        ? photo
        : photo.replace(/^\/+/, '') + (card && (card.photoUpdatedAt || card.updatedAt) ? '?v=' + encodeURIComponent(card.photoUpdatedAt || card.updatedAt) : '');
      image = '<img class="cp-photo" src="' + escapeHTML(src) + '" alt="' + escapeHTML((card && (card.name || card.radio || card.callsign)) || '') + '" width="200" height="200" loading="eager" decoding="async" fetchpriority="high" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src=\'' + EXAMPLE_PHOTO + '\';this.classList.add(\'cp-photo--example\');">';
    }
    return '<div class="cp-avatar">' + ringsMarkup() + image + '</div>';
  }

  function socialsMarkup(card) {
    const socials = (card && card.socials) || {};
    const items = [
      ['vk', 'ВКонтакте'],
      ['telegram', 'Telegram'],
      ['website', 'Сайт']
    ];
    const links = items.map(function (item) {
      const url = socialUrl(socials[item[0]], item[0]);
      if (!url) return '';
      return '<a class="cp-social" href="' + escapeHTML(url) + '" target="_blank" rel="noopener noreferrer">' + escapeHTML(item[1]) + '</a>';
    }).filter(Boolean).join('');
    return links ? '<p class="cp-socials">' + links + '</p>' : '';
  }

  function identityMarkup(card) {
    const name = String((card && card.name) || '').trim();
    const mail = cardMail(card);
    const positionRaw = String((card && card.position) || '').trim();
     
    const position = positionRaw && positionRaw.toLowerCase() !== 'участник дивизиона' ? positionRaw : '';
    const radio = String((card && card.radio) || '').trim().toUpperCase();
    const civil = civilText(card);
    const radioPrev = String((card && card.radioPrev) || '').trim().toUpperCase();
    const sk = card && card.isSk
      ? '<p class="cp-sk" title="Silent Key — память об участнике">SK</p>'
      : '';
    


    const headline = civil || radio;
     
    const staff = Boolean(card && (card.leader || card.isLeader
      || /Администратор|Руководитель/i.test(String(card.role || ''))));
    const radioChars = Array.from(radio).filter(function (ch) { return ch.trim() !== ''; }).length;
    const civilChars = Array.from(civil).filter(function (ch) { return ch.trim() !== ''; }).length;
    

    const longest = Math.max(civilChars, radioChars);
    const lineSize = longest > 8 ? ' is-xlong' : (longest > 6 ? ' is-long' : '');
    const radioLine = radio && radio !== headline
      ? '<p class="cp-radio' + lineSize + (staff ? ' is-staff' : '') + '">' + escapeHTML(radio) + '</p>'
      : '';
    const person = nameText(card);
    return '<header class="cp-identity' + (card && card.isSk ? ' cp-identity--sk' : '') + '">' +
      photoMarkup(card) +
      (headline ? logoMarkup(headline, staff, lineSize) : '') +
      (person ? '<p class="cp-name">' + escapeHTML(person) + '</p>' : '') +
      radioLine +
      sk +
      (radioPrev ? '<p class="cp-prev">Прошлый позывной: ' + escapeHTML(radioPrev) + '</p>' : '') +
      (mail ? '<p class="cp-contact"><a class="cp-mail" href="mailto:' + escapeHTML(mail) + '">' + escapeHTML(mail) + '</a></p>' : '') +
      (position ? '<p class="cp-position">' + escapeHTML(position) + '</p>' : '') +
      socialsMarkup(card) +
    '</header>';
  }

  function sceneMarkup(inner) {
    return '<div class="cp-scene"><div class="cp-grain" aria-hidden="true"></div>' + inner + '</div>';
  }

  

  function renderProfile(card) {
    root.innerHTML = sceneMarkup(identityMarkup(card));
    initScene();
    updateDocument(card);
  }

  function messageMarkup(title, text) {
    return '<div class="cp-message">' +
      '<p class="cp-message-title">' + escapeHTML(title) + '</p>' +
      '<p class="cp-message-text">' + escapeHTML(text) + '</p>' +
    '</div>';
  }

  function renderGate() {
    root.innerHTML = sceneMarkup(
      identityMarkup({ callsign: config.callsign || '', radio: config.radio || '', name: '' }) +
      messageMarkup('Карточка не найдена', 'Возможно, ссылка устарела или карточка участника удалена.')
    );
    initScene();
  }

  function renderError(message) {
    root.innerHTML = sceneMarkup(
      identityMarkup({ callsign: config.callsign || '', radio: config.radio || '', name: '' }) +
      messageMarkup('Не удалось открыть карточку', message || 'Попробуйте обновить страницу.')
    );
    initScene();
  }

  function updateDocument(card) {
    const radio = String(card.radio || '').trim();
    const civil = String(card.callsign || '').trim();
    const name = nameText(card);
     
    const title = [civil || radio, radio && civil ? radio : '', name].filter(Boolean).join(' — ');
    document.title = (title || 'Карточка участника') + ' · Дивизион';
    const description = document.querySelector('meta[name="description"]');
    if (description) {
      description.setAttribute('content', title
        ? 'Карточка участника клуба «Дивизион»: ' + title + '. Самара.'
        : 'Карточка участника клуба «Дивизион», Самара.');
    }
  }

   

  let sceneStarted = false;

  function makeGrain() {
    const layer = document.querySelector('.cp-grain');
    if (!layer) return;
    try {
      const size = 96;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d');
      if (!context) return;
      const image = context.createImageData(size, size);
      const data = image.data;
      for (let i = 0; i < data.length; i += 4) {
        const r = Math.random();
        data[i] = 20;
        data[i + 1] = 20;
        data[i + 2] = 24;
        data[i + 3] = r * r * 150;
      }
      context.putImageData(image, 0, 0);
      layer.style.backgroundImage = 'url("' + canvas.toDataURL('image/png') + '")';
    } catch (error) {
       
    }
  }

  function initScene() {
    makeGrain();
    if (sceneStarted) return;
    sceneStarted = true;

    const letters = Array.from(document.querySelectorAll('.cp-letter'));
    const logo = document.querySelector('.cp-logo');
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!letters.length || !logo || reduced) return;

    let centers = [];
    let maxPull = 14;
    let jsBreathing = false;
    let intervalId = 0;
    const pull = letters.map(function () { return { x: 0, y: 0 }; });

    function measure() {
      const base = logo.getBoundingClientRect();
      centers = letters.map(function (el) {
        return {
          x: base.left + el.offsetLeft + el.offsetWidth / 2,
          y: base.top + el.offsetTop + el.offsetHeight / 2
        };
      });
      maxPull = Math.max(5, Math.min(16, base.height * 0.12));
    }

    function scheduleMeasure() {
      measure();
      requestAnimationFrame(measure);
      window.setTimeout(measure, 250);
      window.setTimeout(measure, 800);
    }

    function currentScale(el) {
      const transform = window.getComputedStyle(el).transform;
      if (!transform || transform === 'none') return 1;
      const nums = transform.match(/-?[\d.]+/g);
      if (!nums || nums.length < 4) return 1;
      return parseFloat(nums[0]);
    }

    function startTimerBreathing() {
      if (intervalId) return;
      intervalId = window.setInterval(function () {
        pointer.x += (pointer.tx - pointer.x) * 0.2;
        pointer.y += (pointer.ty - pointer.y) * 0.2;
        pointer.active += (pointer.target - pointer.active) * 0.2;
        render(performance.now());
      }, 33);
    }

    function checkCssAnimation() {
      const inner = document.querySelector('.cp-letter-inner');
      if (!inner || jsBreathing) return;
      const before = currentScale(inner);
      window.setTimeout(function () {
        const after = currentScale(inner);
        if (Math.abs(before - after) < 0.002) {
          jsBreathing = true;
          startTimerBreathing();
        }
      }, 700);
    }

    window.setTimeout(checkCssAnimation, 350);
    window.setTimeout(checkCssAnimation, 1800);

    const pointer = {
      tx: window.innerWidth / 2,
      ty: window.innerHeight / 2,
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
      active: 0,
      target: 0
    };

    function movePointer(x, y) {
      pointer.tx = x;
      pointer.ty = y;
      pointer.target = 1;
    }

    if (window.PointerEvent) {
      window.addEventListener('pointermove', function (event) { movePointer(event.clientX, event.clientY); }, { passive: true });
      window.addEventListener('pointerdown', function (event) {
        movePointer(event.clientX, event.clientY);
        pointer.x = pointer.tx;
        pointer.y = pointer.ty;
      }, { passive: true });
      const release = function (event) {
        if (event && event.pointerType === 'mouse') return;
        pointer.target = 0;
      };
      window.addEventListener('pointerup', release, { passive: true });
      window.addEventListener('pointercancel', release, { passive: true });
      window.addEventListener('pointerleave', function () { pointer.target = 0; });
      document.addEventListener('mouseleave', function () { pointer.target = 0; });
    } else {
      window.addEventListener('touchstart', function (event) {
        const touch = event.touches[0];
        if (!touch) return;
        movePointer(touch.clientX, touch.clientY);
        pointer.x = pointer.tx;
        pointer.y = pointer.ty;
      }, { passive: true });
      window.addEventListener('touchmove', function (event) {
        const touch = event.touches[0];
        if (touch) movePointer(touch.clientX, touch.clientY);
      }, { passive: true });
      window.addEventListener('touchend', function () { pointer.target = 0; }, { passive: true });
      window.addEventListener('touchcancel', function () { pointer.target = 0; }, { passive: true });
      window.addEventListener('mousemove', function (event) { movePointer(event.clientX, event.clientY); }, { passive: true });
      document.addEventListener('mouseleave', function () { pointer.target = 0; });
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) pointer.target = 0;
    });

    function render(now) {
      const radius = Math.max(window.innerWidth, window.innerHeight) * 0.42;
      for (let i = 0; i < letters.length; i++) {
        const center = centers[i];
        let tx = 0;
        let ty = 0;
        if (center && pointer.active > 0.001) {
          const dx = pointer.x - center.x;
          const dy = pointer.y - center.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const influence = Math.max(0, 1 - dist / radius);
          const strength = influence * influence * maxPull * pointer.active;
          if (dist > 0.001) {
            tx = (dx / dist) * strength;
            ty = (dy / dist) * strength;
          }
        }
        const item = pull[i];
        item.x += (tx - item.x) * 0.16;
        item.y += (ty - item.y) * 0.16;
        const parts = [];
        if (Math.abs(item.x) > 0.05 || Math.abs(item.y) > 0.05) {
          parts.push('translate3d(' + item.x.toFixed(2) + 'px,' + item.y.toFixed(2) + 'px,0)');
        }
        if (jsBreathing) {
          const scale = 1 + 0.07 * Math.sin(now / 450 + i * 0.9);
          parts.push('scale(' + scale.toFixed(3) + ')');
        }
        letters[i].style.transform = parts.join(' ');
      }
    }

    let rafId = 0;
    let last = 0;
    let lastTick = 0;
    let running = false;

    function frame(now) {
      const dt = Math.min(now - last, 48);
      last = now;
      lastTick = now;
      const k = Math.min(1, dt / 240);
      pointer.x += (pointer.tx - pointer.x) * k;
      pointer.y += (pointer.ty - pointer.y) * k;
      pointer.active += (pointer.target - pointer.active) * Math.min(1, dt / 220);
      render(now);
      rafId = requestAnimationFrame(frame);
    }

    function start() {
      if (running) return;
      running = true;
      last = performance.now();
      rafId = requestAnimationFrame(frame);
    }

    scheduleMeasure();
    window.addEventListener('resize', scheduleMeasure);
    window.addEventListener('orientationchange', function () { window.setTimeout(scheduleMeasure, 300); });

    window.setInterval(function () {
      if (!running) return;
      const now = performance.now();
      if (now - lastTick > 400) {
        cancelAnimationFrame(rafId);
        startTimerBreathing();
        last = now;
        lastTick = now;
        rafId = requestAnimationFrame(frame);
      }
    }, 300);

    start();
    window.addEventListener('load', start);
    window.addEventListener('pageshow', start);
    window.setTimeout(start, 300);
    window.setTimeout(start, 1200);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) start();
    });
  }

  async function boot() {
    try {
      await Store.init();
    } catch (error) {
      renderError(error && error.message);
      return;
    }
    if (!slug) {
      renderGate();
      return;
    }
    try {
      let result = null;
      let liveChecked = false;
      


      if (config.key && Store.getMemberCard) {
        try {
          const card = await Store.getMemberCard(config.key);
          liveChecked = true;
          if (card) result = { card: card, locked: false };
        } catch (error) {
           
        }
      }
      if (!result && !liveChecked && preset) {
        result = { card: preset, locked: false };
      } else if (!result && !liveChecked && config.account && Store.getAccountCard) {
        result = await Store.getAccountCard(slug);
      } else if (!result && !liveChecked) {
        result = await Store.getCard(slug);
      }
      if (!result || !result.card) {
        renderGate();
        return;
      }
      if (Store.getAccountCard && slug) {
        try {
          const account = await Store.getAccountCard(slug);
          if (account && account.card) {
            result.card = mergeAccountCard(result.card, account.card);
          }
        } catch (error) {
           
        }
      }
      renderProfile(result.card);
    } catch (error) {
      renderError(error && error.message);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
