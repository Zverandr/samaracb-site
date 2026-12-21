


(function () {
  'use strict';

  function escapeHTML(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  

  function formatJoined(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return '';
    const full = raw.match(/^(\d{2})[.\-/](\d{2})[.\-/](\d{4})$/);
    if (full) return full[3] + '.' + full[2] + '.' + full[1];
    const iso = raw.match(/^(\d{4})[.\-/](\d{2})[.\-/](\d{2})$/);
    if (iso) return iso[1] + '.' + iso[2] + '.' + iso[3];
    return raw;
  }

  

  const EXAMPLE_PHOTO = 'assets/card-example.png';

  function photoUrl(card) {
    const photo = String((card && card.photo) || '');
    if (!photo) return '';
    if (photo.indexOf('data:') === 0) return photo;
    const base = photo.replace(/^\/+/, '');
    return card && card.updatedAt ? base + '?v=' + encodeURIComponent(card.updatedAt) : base;
  }

  function initials(card) {
    const parts = String((card && card.name) || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length > 1) return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return String((card && (card.radio || card.callsign)) || 'Д6').slice(0, 2).toUpperCase();
  }

  function socialUrl(value, network) {
    let url = String(value || '').trim();
    if (!url) return '';
    if (network === 'telegram' && url.charAt(0) === '@') url = 'https://t.me/' + url.slice(1);
    else if (!/^https?:\/\//i.test(url)) url = 'https://' + url.replace(/^\/+/, '');
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
      return parsed.href;
    } catch (error) {
      return '';
    }
  }

  function socialsMarkup(card) {
    const socials = (card && card.socials) || {};
    const items = [
      ['vk', 'ВКонтакте', 'VK'],
      ['telegram', 'Telegram', 'Telegram'],
      ['website', 'Сайт', 'Сайт']
    ];
    const links = items.map(function (item) {
      const url = socialUrl(socials[item[0]], item[0]);
      if (!url) return '';
      return '<a class="mc-social mc-social--' + item[0] + '" href="' + escapeHTML(url) + '" target="_blank" rel="noopener noreferrer" title="' + escapeHTML(item[1]) + '">' + escapeHTML(item[2]) + '</a>';
    }).filter(Boolean).join('');
    return links ? '<div class="mc-socials" aria-label="Социальные сети">' + links + '</div>' : '';
  }

  function fact(label, value, extraClass) {
    return '<div class="mc-fact' + (extraClass ? ' ' + extraClass : '') + '">' +
      '<dt>' + escapeHTML(label) + '</dt>' +
      '<dd>' + (value || '—') + '</dd>' +
    '</div>';
  }

  function render(card, options) {
    const source = card || {};
    const opts = options || {};
    const photo = photoUrl(source);
    const radio = String(source.radio || '').trim();
    const civil = String(source.callsign || '').trim();
    const name = String(source.name || '').trim();
    

    const limited = Boolean(opts.limited);
    

    const primary = limited ? (civil || name || 'ПОЗЫВНОЙ') : (civil || radio || 'ПОЗЫВНОЙ');
    const positionRaw = String(source.position || '').trim();
     
    const position = positionRaw && positionRaw.toLowerCase() !== 'участник дивизиона'
      ? positionRaw
      : '';
    const joined = formatJoined(source.joinedAt);
    const joinedFact = joined
      ? fact('В клубе с', escapeHTML(joined))
      : fact('В клубе', 'очень давно');
    const mail = String(source.mail || source.email || '').trim();
     
    const staff = Boolean(source.leader || source.isLeader
      || /Администратор|Руководитель/i.test(String(source.role || '')));
    const staffClass = staff ? ' is-staff' : '';
    const classes = ['mc-card'];
    if (opts.site) classes.push('mc-card--site');
    if (opts.page) classes.push('mc-card--page');
    if (limited) classes.push('mc-card--limited');
    if (source.isSk) classes.push('mc-card--sk');
    const photoMarkup = photo
      ? '<img class="mc-photo" src="' + escapeHTML(photo) + '" alt="' + escapeHTML(name || primary) + '" width="200" height="200" onerror="this.onerror=null;this.src=\'' + EXAMPLE_PHOTO + '\';this.classList.add(\'mc-photo--example\');">'
      : '<img class="mc-photo mc-photo--example" src="' + EXAMPLE_PHOTO + '" alt="Пример фото участника" width="200" height="200">';
    const sk = source.isSk
      ? '<span class="mc-sk" title="Silent Key — память об участнике">SK</span>'
      : '';
    

    const close = opts.close
      ? '<button class="mc-close-btn" type="button" data-card-close aria-label="Закрыть карточку" title="Закрыть карточку">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>' +
        '</button>'
      : '';

    return '<article class="' + classes.join(' ') + '">' +
      close +
      '<div class="mc-photo-wrap">' + photoMarkup + sk + '</div>' +
      '<div class="mc-body">' +
        '<p class="mc-kicker">Дивизион · Самара</p>' +
        '<p class="mc-radio' + staffClass + '">' + escapeHTML(primary) + '</p>' +
        (name ? '<p class="mc-name">' + escapeHTML(name) + '</p>' : '') +
        (!limited && radio && radio !== primary ? '<p class="mc-civil' + staffClass + '">' + escapeHTML(radio) + '</p>' : '') +
        (!limited && position ? '<p class="mc-position">' + escapeHTML(position) + '</p>' : '') +
        '<dl class="mc-facts">' +
          (limited
            ? joinedFact
            : fact('Гражданский позывной', escapeHTML(civil)) +
              fact('Радиолюбительский основной позывной', escapeHTML(radio)) +
              fact('Предыдущий позывной', escapeHTML(String(source.radioPrev || '').trim())) +
              joinedFact +
              fact('Почтовый ящик', escapeHTML(mail))) +
        '</dl>' +
        (limited ? '' : socialsMarkup(source)) +
      '</div>' +
    '</article>';
  }

  window.DivizionMemberCard = {
    render: render,
    photoUrl: photoUrl,
    initials: initials,
    escapeHTML: escapeHTML
  };
})();
