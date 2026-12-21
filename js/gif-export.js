




(function () {
  'use strict';

  var FONT = '"Manrope", "Segoe UI", system-ui, -apple-system, Arial, sans-serif';
  var DISPLAY = '"Unbounded", "Manrope", "Segoe UI", system-ui, sans-serif';
  var INK = '#111111';
  var SOFT = '#4b5563';
  var MUTED = '#8a93a6';
  var LINE = '#d7dde7';
  var NAVY = '#1d3f6e';
  var EXAMPLE = 'assets/card-example.png';

   

  function text(value) {
    return String(value == null ? '' : value).trim();
  }

  function hasOwnPhoto(card) {
    return Boolean(text(card && card.photo));
  }

  function photoSource(card) {
    var direct = text(card && card.photo);
    if (!direct) return new URL(EXAMPLE, window.location.href).href;
    if (direct.indexOf('data:') === 0) return direct;
    var src = direct.replace(/^\/+/, '');
    if (card && card.updatedAt) {
      src += (src.indexOf('?') === -1 ? '?' : '&') + 'v=' + encodeURIComponent(card.updatedAt);
    }
    return new URL(src, window.location.href).href;
  }

  function loadImage(src) {
    return new Promise(function (resolve) {
      if (!src) {
        resolve(null);
        return;
      }
      var img = new Image();
      try {
        var parsed = new URL(src, window.location.href);
        if (parsed.origin !== window.location.origin) img.crossOrigin = 'anonymous';
      } catch (error) {
         
      }
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = src;
    });
  }

  function fontsReady() {
    if (!document.fonts || !document.fonts.ready) return Promise.resolve();
    return document.fonts.ready.then(function () { return null; }, function () { return null; });
  }

  function pause() {
    return new Promise(function (resolve) { window.setTimeout(resolve, 0); });
  }

  function roundRect(ctx, x, y, width, height, radius) {
    var r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, width, height, r);
      return;
    }
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function setSpacing(ctx, value) {
    try {
      ctx.letterSpacing = value;
    } catch (error) {
       
    }
  }

  function fitSize(ctx, value, maxWidth, start, weight, family) {
    var size = start;
    while (size > 9) {
      ctx.font = weight + ' ' + size + 'px ' + family;
      if (ctx.measureText(value).width <= maxWidth) return size;
      size -= 1;
    }
    return size;
  }

  function truncate(ctx, value, maxWidth) {
    if (ctx.measureText(value).width <= maxWidth) return value;
    var cut = value;
    while (cut.length > 0 && ctx.measureText(cut + '…').width > maxWidth) {
      cut = cut.slice(0, -1);
    }
    return cut ? cut + '…' : '…';
  }

  function wrapLines(ctx, value, maxWidth, maxLines) {
    var words = String(value || '').split(/\s+/).filter(Boolean);
    var lines = [];
    var line = '';
    words.forEach(function (word) {
      var test = line ? line + ' ' + word : word;
      if (!line || ctx.measureText(test).width <= maxWidth) {
        line = test;
      } else {
        lines.push(line);
        line = word;
      }
    });
    if (line) lines.push(line);
    if (lines.length > maxLines) {
      lines.length = maxLines;
      lines[maxLines - 1] = truncate(ctx, lines[maxLines - 1] + ' …', maxWidth);
    }
    return lines.length ? lines : ['—'];
  }

  function drawCover(ctx, img, x, y, size) {
    var scale = Math.max(size / img.width, size / img.height);
    var width = img.width * scale;
    var height = img.height * scale;
    ctx.drawImage(img, x + (size - width) / 2, y + (size - height) / 2, width, height);
  }

  function drawContain(ctx, img, x, y, size, padding) {
    var inner = Math.max(1, size - padding * 2);
    var scale = Math.min(inner / img.width, inner / img.height);
    var width = img.width * scale;
    var height = img.height * scale;
    ctx.drawImage(img, x + (size - width) / 2, y + (size - height) / 2, width, height);
  }

  function cardBaseName(card) {
    var base = text(card && (card.slug || card.callsign || card.name)) || 'karta';
    base = base.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
    return base || 'karta';
  }

  function fadeToGray(imageData, pale) {
    var amount = pale == null ? 0.18 : pale;
    var data = imageData.data;
    for (var i = 0; i < data.length; i += 4) {
      var gray = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      var tone = Math.round(gray + (255 - gray) * amount);
      data[i] = tone;
      data[i + 1] = tone;
      data[i + 2] = tone;
    }
  }

  function socialList(card) {
    var socials = (card && card.socials) || {};
    return [
      ['ВКонтакте', text(socials.vk)],
      ['Telegram', text(socials.telegram)],
      ['Сайт', text(socials.website)]
    ].filter(function (row) { return row[1]; });
  }

   

   
  var A4_WIDTH = 2480;
  var A4_HEIGHT = 3508;

  function drawA4Fact(ctx, label, value, x, y, width) {
    ctx.textAlign = 'left';
    ctx.fillStyle = MUTED;
    ctx.font = '700 30px ' + FONT;
    setSpacing(ctx, '5px');
    var labelLines = wrapLines(ctx, String(label || '').toUpperCase(), width, 2);
    labelLines.forEach(function (line, index) {
      ctx.fillText(line, x, y + index * 38);
    });
    setSpacing(ctx, '0px');
    ctx.fillStyle = INK;
    var shown = value || '—';
    var size = fitSize(ctx, shown, width, 56, '600', FONT);
    ctx.font = '600 ' + size + 'px ' + FONT;
    ctx.fillText(truncate(ctx, shown, width), x, y + 98);
  }

  function drawA4Card(ctx, card, photo, emblem) {
    var source = card || {};
    var name = text(source.name).toUpperCase();
    var civil = text(source.callsign).toUpperCase();
    var radio = text(source.radio).toUpperCase();
    var primary = civil || radio || 'ПОЗЫВНОЙ';
    var prev = text(source.radioPrev).toUpperCase();
    var joined = text(source.joinedAt);
    var mail = text(source.mail || source.email);
    var position = text(source.position).toUpperCase();
     
    if (position === 'УЧАСТНИК ДИВИЗИОНА') position = '';
    var socials = socialList(source);
    var isSk = Boolean(source.isSk);
    var cx = A4_WIDTH / 2;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, A4_WIDTH, A4_HEIGHT);

     
    ctx.strokeStyle = 'rgba(29, 63, 110, 0.34)';
    ctx.lineWidth = 3;
    ctx.strokeRect(110, 110, A4_WIDTH - 220, A4_HEIGHT - 220);
    ctx.strokeStyle = 'rgba(29, 63, 110, 0.14)';
    ctx.lineWidth = 1;
    ctx.strokeRect(134, 134, A4_WIDTH - 268, A4_HEIGHT - 268);

     
    if (emblem) {
      ctx.save();
      ctx.globalAlpha = 0.96;
      drawContain(ctx, emblem, cx - 150, 280, 300, 0);
      ctx.restore();
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = NAVY;
    ctx.font = '700 54px ' + DISPLAY;
    setSpacing(ctx, '12px');
    ctx.fillText('ДИВИЗИОН', cx, 668);
    setSpacing(ctx, '0px');

    ctx.fillStyle = MUTED;
    ctx.font = '600 34px ' + FONT;
    setSpacing(ctx, '6px');
    var subtitle = 'КЛУБ ГРАЖДАНСКОЙ И ЛЮБИТЕЛЬСКОЙ РАДИОСВЯЗИ · САМАРА';
    var subtitleSize = Math.min(34, fitSize(ctx, subtitle, 1840, 34, '600', FONT));
    ctx.font = '600 ' + subtitleSize + 'px ' + FONT;
    ctx.fillText(truncate(ctx, subtitle, 1840), cx, 728);
    setSpacing(ctx, '0px');

    ctx.strokeStyle = 'rgba(29, 63, 110, 0.26)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(500, 792);
    ctx.lineTo(A4_WIDTH - 500, 792);
    ctx.stroke();

     
    var photoSize = 480;
    var photoX = cx - photoSize / 2;
    var photoY = 884;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, photoY + photoSize / 2, photoSize / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = '#f2f4f7';
    ctx.fill();
    ctx.clip();
    if (photo) {
      if (hasOwnPhoto(source)) drawCover(ctx, photo, photoX, photoY, photoSize);
      else drawContain(ctx, photo, photoX, photoY, photoSize, 28);
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(17, 17, 17, 0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, photoY + photoSize / 2, photoSize / 2, 0, Math.PI * 2);
    ctx.stroke();

    if (isSk) {
      ctx.fillStyle = '#7a1f2c';
      roundRect(ctx, cx + 150, photoY + photoSize - 62, 118, 58, 29);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = '800 24px ' + FONT;
      setSpacing(ctx, '4px');
      ctx.fillText('SK', cx + 209, photoY + photoSize - 22);
      setSpacing(ctx, '0px');
    }

     
    ctx.textAlign = 'center';
    ctx.fillStyle = NAVY;
    var callSize = fitSize(ctx, primary, 1960, 200, '700', DISPLAY);
    ctx.font = '700 ' + callSize + 'px ' + DISPLAY;
    ctx.fillText(truncate(ctx, primary, 1960), cx, 1540);

    if (name) {
      ctx.fillStyle = INK;
      ctx.font = '600 56px ' + FONT;
      setSpacing(ctx, '10px');
      var nameSize = Math.min(56, fitSize(ctx, name, 1780, 56, '600', FONT));
      ctx.font = '600 ' + nameSize + 'px ' + FONT;
      ctx.fillText(truncate(ctx, name, 1780), cx, 1628);
      setSpacing(ctx, '0px');
    }

    if (radio && radio !== primary) {
      ctx.fillStyle = '#2f2f2f';
      ctx.font = '700 52px ' + FONT;
      setSpacing(ctx, '12px');
      ctx.fillText(truncate(ctx, radio, 1700), cx, 1724);
      setSpacing(ctx, '0px');
    }

    ctx.fillStyle = SOFT;
    ctx.font = '500 42px ' + FONT;
    setSpacing(ctx, '6px');
    if (position) {
      var posSize = Math.min(42, fitSize(ctx, position, 1700, 42, '500', FONT));
      ctx.font = '500 ' + posSize + 'px ' + FONT;
      ctx.fillText(truncate(ctx, position, 1700), cx, 1808);
    }
    setSpacing(ctx, '0px');

    if (isSk) {
      var pillWidth = 470;
      var pillX = cx - pillWidth / 2;
      var pillY = 1846;
      ctx.strokeStyle = 'rgba(122, 31, 44, 0.6)';
      ctx.lineWidth = 2;
      roundRect(ctx, pillX, pillY, pillWidth, 62, 31);
      ctx.stroke();
      ctx.fillStyle = '#7a1f2c';
      ctx.font = '700 24px ' + FONT;
      setSpacing(ctx, '4px');
      ctx.fillText('SILENT KEY · ПАМЯТЬ ОБ УЧАСТНИКЕ', cx, pillY + 41);
      setSpacing(ctx, '0px');
    }

     
    var factsTop = isSk ? 2020 : 1930;
    ctx.strokeStyle = 'rgba(29, 63, 110, 0.24)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(320, factsTop);
    ctx.lineTo(A4_WIDTH - 320, factsTop);
    ctx.stroke();

    var rowOne = factsTop + 82;
    var rowGap = 178;
    var colLeft = 320;
    var colRight = 1330;
    var colWidth = 830;

    drawA4Fact(ctx, 'Гражданский позывной', civil, colLeft, rowOne, colWidth);
    drawA4Fact(ctx, 'Радиолюбительский основной позывной', radio, colRight, rowOne, colWidth);
    drawA4Fact(ctx, 'Предыдущий позывной', prev, colLeft, rowOne + rowGap, colWidth);
    drawA4Fact(ctx, joined ? 'В клубе с' : 'В клубе', joined || 'очень давно', colRight, rowOne + rowGap, colWidth);
    drawA4Fact(ctx, 'Почтовый ящик', mail, colLeft, rowOne + rowGap * 2, A4_WIDTH - 640);

    var factsBottom = rowOne + rowGap * 2 + 152;
    ctx.strokeStyle = 'rgba(29, 63, 110, 0.24)';
    ctx.beginPath();
    ctx.moveTo(320, factsBottom);
    ctx.lineTo(A4_WIDTH - 320, factsBottom);
    ctx.stroke();

    if (socials.length) {
      ctx.textAlign = 'center';
      ctx.fillStyle = SOFT;
      ctx.font = '500 32px ' + FONT;
      setSpacing(ctx, '3px');
      var socialLine = socials.map(function (row) { return row[0]; }).join(' · ');
      ctx.fillText(truncate(ctx, socialLine, 1700), cx, factsBottom + 74);
      setSpacing(ctx, '0px');
    }

    ctx.strokeStyle = 'rgba(29, 63, 110, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(500, 3160);
    ctx.lineTo(A4_WIDTH - 500, 3160);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = NAVY;
    ctx.font = '700 36px ' + DISPLAY;
    setSpacing(ctx, '12px');
    ctx.fillText('ДИВИЗИОН · САМАРА', cx, 3248);
    setSpacing(ctx, '0px');

    ctx.fillStyle = MUTED;
    ctx.font = '600 22px ' + FONT;
    setSpacing(ctx, '7px');
    ctx.fillText('КАРТОЧКА УЧАСТНИКА · A4 ДЛЯ ПЕЧАТИ', cx, 3300);
    setSpacing(ctx, '0px');
  }

  async function exportCardJpg(card) {
    await fontsReady();

    var canvas = document.createElement('canvas');
    canvas.width = A4_WIDTH;
    canvas.height = A4_HEIGHT;
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Браузер не поддерживает canvas.');

    var photo = await loadImage(photoSource(card));
    var emblem = await loadImage(new URL(EXAMPLE, window.location.href).href);

    drawA4Card(ctx, card || {}, photo, emblem);

    if (card && card.isSk) {
      var imageData = ctx.getImageData(0, 0, A4_WIDTH, A4_HEIGHT);
      fadeToGray(imageData, 0.16);
      ctx.putImageData(imageData, 0, 0);
    }

    var blob = await new Promise(function (resolve, reject) {
      canvas.toBlob(function (result) {
        if (result) resolve(result);
        else reject(new Error('Не удалось собрать JPG.'));
      }, 'image/jpeg', 0.92);
    });

    return {
      blob: blob,
      filename: 'divizion63-' + cardBaseName(card) + '-a4.jpg',
      width: A4_WIDTH,
      height: A4_HEIGHT
    };
  }

   

   
  var VISIT = {
    width: 360,
    height: 560,
    frames: 200,
    delay: 5
  };

  function drawVisitWaves(ctx, progress) {
    

    var waves = [
      { y: 48, amp: 16, len: 230, alpha: 0.06, width: 1.2, signal: 0.1 },
      { y: 330, amp: 26, len: 340, alpha: 0.045, width: 1.1, signal: 0 },
      { y: 440, amp: 26, len: 300, alpha: 0.07, width: 1.2, signal: 0.16 },
      { y: 496, amp: 20, len: 250, alpha: 0.055, width: 1.1, signal: 0 }
    ];
    var shift = progress * Math.PI * 4;

    waves.forEach(function (wave, index) {
      ctx.strokeStyle = 'rgba(17, 17, 17, ' + wave.alpha + ')';
      ctx.lineWidth = wave.width;
      ctx.beginPath();
      for (var x = 0; x <= VISIT.width; x += 6) {
        var y = wave.y + Math.sin((x / wave.len) * Math.PI * 2 + shift + index * 1.7) * wave.amp;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

       
      if (!wave.signal) return;
      var p = (progress * 2 + index * 0.33) % 1;
      var startX = -100 + p * (VISIT.width + 200);
      var alpha = wave.signal * Math.sin(Math.PI * p);
      ctx.strokeStyle = 'rgba(17, 17, 17, ' + alpha.toFixed(3) + ')';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      var first = true;
      for (var dx = 0; dx <= 96; dx += 6) {
        var px = startX + dx;
        var py = wave.y + Math.sin((px / wave.len) * Math.PI * 2 + shift + index * 1.7) * wave.amp;
        if (first) { ctx.moveTo(px, py); first = false; }
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    });
  }

  function drawVisitRings(ctx, cx, cy, radius, progress) {
    for (var k = 0; k < 3; k += 1) {
      var phase = (progress * 2 + k / 3) % 1;
      var ringRadius = radius + phase * 42;
      var alpha = 0.22 * (1 - phase);
      ctx.strokeStyle = 'rgba(29, 63, 110, ' + alpha.toFixed(3) + ')';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawCenteredText(ctx, value, y, size, weight, color, spacing, maxWidth) {
    if (!value) return;
    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    setSpacing(ctx, spacing || '0px');
    var measured = fitSize(ctx, value, maxWidth || VISIT.width - 56, size, weight, FONT);
    ctx.font = weight + ' ' + measured + 'px ' + FONT;
    ctx.fillText(truncate(ctx, value, maxWidth || VISIT.width - 56), VISIT.width / 2, y);
    setSpacing(ctx, '0px');
  }

  function drawVisitCallsign(ctx, value, cx, baseline, maxWidth, progress) {
    var chars = Array.from(String(value || 'R').toUpperCase()).filter(function (ch) {
      return ch.trim() !== '';
    });
    if (!chars.length) chars = ['R'];

    var size = 62;
    var widths = [];
    var total = 0;
    var gap = 0;
    while (size > 12) {
      ctx.font = '700 ' + size + 'px ' + DISPLAY;
      widths = chars.map(function (ch) { return ctx.measureText(ch).width; });
      gap = -size * 0.012;
      total = widths.reduce(function (sum, width) { return sum + width; }, 0) + gap * (chars.length - 1);
      if (total <= maxWidth) break;
      size -= 2;
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = INK;
    ctx.font = '700 ' + size + 'px ' + DISPLAY;

    var x = cx - total / 2;
    var originY = baseline - size * 0.34;
    chars.forEach(function (ch, index) {
       
      var scale = 1 + 0.055 * Math.sin(Math.PI * 2 * (progress * 4 + index * 0.12));
      ctx.save();
      ctx.translate(x + widths[index] / 2, originY);
      ctx.scale(scale, scale);
      ctx.fillText(ch, -widths[index] / 2, size * 0.34);
      ctx.restore();
      x += widths[index] + gap;
    });
  }

  function drawVisitFrame(ctx, card, photo, ownPhoto, progress) {
    var source = card || {};
    var width = VISIT.width;
    var cx = width / 2;
    var civil = text(source.callsign).toUpperCase();
    var radio = text(source.radio).toUpperCase();
    var primary = civil || radio || 'ПОЗЫВНОЙ';
    var name = text(source.name).toUpperCase();
    var position = text(source.position).toUpperCase();
    if (position === 'УЧАСТНИК ДИВИЗИОНА') position = '';
    var prev = text(source.radioPrev).toUpperCase();
    var joined = text(source.joinedAt);
    var mail = text(source.mail || source.email);
    var socials = socialList(source);
    var isSk = Boolean(source.isSk);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, VISIT.width, VISIT.height);

    drawVisitWaves(ctx, progress);

    var photoRadius = 46;
    var photoCy = 92;
    drawVisitRings(ctx, cx, photoCy, photoRadius, progress);

    var photoScale = 1 + 0.015 * Math.sin(Math.PI * 2 * progress * 2);
    ctx.save();
    ctx.translate(cx, photoCy);
    ctx.scale(photoScale, photoScale);
    ctx.beginPath();
    ctx.arc(0, 0, photoRadius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = '#f2f4f7';
    ctx.fill();
    ctx.save();
    ctx.clip();
    if (photo) {
      if (ownPhoto) drawCover(ctx, photo, -photoRadius, -photoRadius, photoRadius * 2);
      else drawContain(ctx, photo, -photoRadius + 5, -photoRadius + 5, photoRadius * 2 - 10, 0);
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(17, 17, 17, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, photoRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    if (isSk) {
      ctx.fillStyle = '#7a1f2c';
      roundRect(ctx, cx + 20, photoCy + 16, 40, 24, 12);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = '800 11px ' + FONT;
      setSpacing(ctx, '1.4px');
      ctx.fillText('SK', cx + 40, photoCy + 33);
      setSpacing(ctx, '0px');
    }

    drawVisitCallsign(ctx, primary, cx, 212, width - 56, progress);

    var y = 238;
    if (name) {
      drawCenteredText(ctx, name, y, 11, '600', '#3c3c3c', '2px', width - 64);
      y += 25;
    }
    if (radio && radio !== primary) {
      drawCenteredText(ctx, radio, y, 13, '700', '#2f2f2f', '2.4px', width - 64);
      y += 26;
    }
    if (prev) {
      drawCenteredText(ctx, 'Прошлый позывной: ' + prev, y, 10, '500', '#6f6f6f', '1.2px', width - 64);
      y += 21;
    }
    drawCenteredText(ctx, joined ? 'В клубе с ' + joined : 'В клубе очень давно', y, 10.5, '500', '#6f6f6f', '1.2px', width - 64);
    y += 21;
    if (mail) {
      drawCenteredText(ctx, mail, y, 10.5, '500', '#6f6f6f', '1.2px', width - 64);
      y += 21;
    }
    if (position) {
      drawCenteredText(ctx, position, y, 9.5, '500', '#6f6f6f', '1.4px', width - 64);
      y += 19;
    }
    if (socials.length) {
      drawCenteredText(ctx, socials.map(function (row) { return row[0]; }).join(' · '), y + 4, 9, '600', '#6f6f6f', '1.6px', width - 64);
    }

     
    ctx.strokeStyle = 'rgba(17, 17, 17, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - 34, 500);
    ctx.lineTo(cx + 34, 500);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#6f6f6f';
    ctx.font = '700 9px ' + FONT;
    setSpacing(ctx, '2.6px');
    ctx.fillText('ДИВИЗИОН · САМАРА', cx, 522);
    setSpacing(ctx, '0px');

    ctx.fillStyle = '#9aa0a8';
    ctx.font = '600 7px ' + FONT;
    setSpacing(ctx, '1.8px');
    ctx.fillText('ВИЗИТКА УЧАСТНИКА', cx, 538);
    setSpacing(ctx, '0px');
  }

   

  var paletteCache = null;
  var lutCache = null;

  

  function palette() {
    if (paletteCache) return paletteCache;
    var table = new Uint8Array(256 * 3);
    var i = 0;
    for (var r = 0; r < 6; r += 1) {
      for (var g = 0; g < 6; g += 1) {
        for (var b = 0; b < 6; b += 1) {
          table[i] = r * 51;
          table[i + 1] = g * 51;
          table[i + 2] = b * 51;
          i += 3;
        }
      }
    }
    for (var k = 0; k < 39; k += 1) {
      var gray = Math.round((k * 255) / 38);
      table[i] = gray;
      table[i + 1] = gray;
      table[i + 2] = gray;
      i += 3;
    }
    table[i] = 255;
    table[i + 1] = 255;
    table[i + 2] = 255;
    paletteCache = table;
    return table;
  }

  function lookupTable() {
    if (lutCache) return lutCache;
    var table = palette();
    var lut = new Uint8Array(32768);
    for (var key = 0; key < 32768; key += 1) {
      var r = ((key >> 10) & 31) * 255 / 31;
      var g = ((key >> 5) & 31) * 255 / 31;
      var b = (key & 31) * 255 / 31;
      var best = 0;
      var bestDistance = Infinity;
      for (var p = 0; p < 255; p += 1) {
        var dr = r - table[p * 3];
        var dg = g - table[p * 3 + 1];
        var db = b - table[p * 3 + 2];
        var distance = dr * dr + dg * dg + db * db;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = p;
          if (distance === 0) break;
        }
      }
      lut[key] = best;
    }
    lutCache = lut;
    return lut;
  }

  function quantize(imageData) {
    var lut = lookupTable();
    var data = imageData.data;
    var length = imageData.width * imageData.height;
    var indices = new Uint8Array(length);
    for (var p = 0, i = 0; p < length; p += 1, i += 4) {
      indices[p] = lut[((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3)];
    }
    return indices;
  }

  

  function diffFrame(previous, current) {
    var frame = new Uint8Array(current.length);
    if (!previous) {
      frame.set(current);
      return frame;
    }
    for (var i = 0; i < current.length; i += 1) {
      frame[i] = current[i] === previous[i] ? 255 : current[i];
    }
    return frame;
  }

  function lzwEncode(indices, minCodeSize) {
    var clearCode = 1 << minCodeSize;
    var endCode = clearCode + 1;
    var codeSize = minCodeSize + 1;
    var maxCode = (1 << codeSize) - 1;
    var nextCode = endCode + 1;
    var dictionary = new Map();
    var bytes = [];
    var bitBuffer = 0;
    var bitCount = 0;

    

    function write(code) {
      bitBuffer |= code << bitCount;
      bitCount += codeSize;
      while (bitCount >= 8) {
        bytes.push(bitBuffer & 255);
        bitBuffer >>= 8;
        bitCount -= 8;
      }
      if (nextCode > maxCode && codeSize < 12) {
        codeSize += 1;
        maxCode = codeSize === 12 ? 4096 : (1 << codeSize) - 1;
      }
    }

    write(clearCode);

    var prefix = indices[0];
    for (var i = 1; i < indices.length; i += 1) {
      var symbol = indices[i];
      var key = (prefix << 8) | symbol;
      var found = dictionary.get(key);
      if (found !== undefined) {
        prefix = found;
        continue;
      }
      write(prefix);
      if (nextCode < 4096) {
        dictionary.set(key, nextCode);
        nextCode += 1;
      } else {
        write(clearCode);
        dictionary = new Map();
        codeSize = minCodeSize + 1;
        maxCode = (1 << codeSize) - 1;
        nextCode = endCode + 1;
      }
      prefix = symbol;
    }

    write(prefix);
    write(endCode);
    if (bitCount > 0) bytes.push(bitBuffer & 255);
    return bytes;
  }

  function makeGif(width, height, table, frames, delay) {
    var bytes = [];
    function push() {
      for (var i = 0; i < arguments.length; i += 1) bytes.push(arguments[i] & 255);
    }

    push(0x47, 0x49, 0x46, 0x38, 0x39, 0x61);  
    push(width & 255, (width >> 8) & 255, height & 255, (height >> 8) & 255, 0xF7, 0, 0);
    for (var p = 0; p < table.length; p += 1) bytes.push(table[p]);

     
    push(0x21, 0xFF, 0x0B);
    for (var c = 0; c < 11; c += 1) bytes.push('NETSCAPE2.0'.charCodeAt(c));
    push(0x03, 0x01, 0x00, 0x00, 0x00);

    frames.forEach(function (indices) {
       
      push(0x21, 0xF9, 0x04, 0x05, delay & 255, (delay >> 8) & 255, 0xFF, 0x00);
      push(0x2C, 0, 0, 0, 0, width & 255, (width >> 8) & 255, height & 255, (height >> 8) & 255, 0x00);
      push(0x08);

      var packed = lzwEncode(indices, 8);
      for (var i = 0; i < packed.length; i += 255) {
        var chunk = Math.min(255, packed.length - i);
        push(chunk);
        for (var j = 0; j < chunk; j += 1) bytes.push(packed[i + j]);
      }
      push(0x00);
    });

    push(0x3B);
    return new Uint8Array(bytes);
  }

  async function exportVisitGif(card, onProgress) {
    await fontsReady();

    var canvas = document.createElement('canvas');
    canvas.width = VISIT.width;
    canvas.height = VISIT.height;
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Браузер не поддерживает canvas.');

    var photo = await loadImage(photoSource(card));
    var ownPhoto = hasOwnPhoto(card);
    var table = palette();
    var frames = [];
    var previous = null;
    var total = VISIT.frames;

    for (var index = 0; index < total; index += 1) {
      drawVisitFrame(ctx, card || {}, photo, ownPhoto, index / total);
      var imageData = ctx.getImageData(0, 0, VISIT.width, VISIT.height);
      if (card && card.isSk) fadeToGray(imageData, 0.2);
      var indices = quantize(imageData);
      frames.push(diffFrame(previous, indices));
      previous = indices;
      if (typeof onProgress === 'function') onProgress(index + 1, total);
       
      if (index % 2 === 1) await pause();
    }

    var bytes = makeGif(VISIT.width, VISIT.height, table, frames, VISIT.delay);
    var blob = new Blob([bytes], { type: 'image/gif' });
    return {
      blob: blob,
      filename: 'divizion63-' + cardBaseName(card) + '-vizitka.gif',
      width: VISIT.width,
      height: VISIT.height,
      frames: total,
      duration: (VISIT.delay * total) / 100
    };
  }

  function download(blob, filename) {
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = filename || 'divizion63-karta.jpg';
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
  }

  window.DivizionGif = {
    exportCardJpg: exportCardJpg,
    exportCard: exportCardJpg,
    exportVisitGif: exportVisitGif,
    download: download
  };
})();
