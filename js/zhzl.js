 
(function () {
  'use strict';

  const header = document.getElementById('site-header');
  const burger = document.getElementById('burger');
  const mobileNav = document.getElementById('mobile-nav');

  const grid = document.getElementById('zhzl-grid');
  const emptyState = document.getElementById('zhzl-empty');
  const countNode = document.getElementById('zhzl-count');
  const searchInput = document.getElementById('zhzl-search');
  const addButton = document.getElementById('zhzl-add-btn');

  const modal = document.getElementById('zhzl-modal');
  const modalHero = document.getElementById('zj-modal-hero');
  const modalMeta = document.getElementById('zj-modal-meta');
  const modalTitle = document.getElementById('zj-modal-title');
  const modalLead = document.getElementById('zj-modal-lead');
  const modalFacts = document.getElementById('zj-modal-facts');
  const modalBody = document.getElementById('zj-modal-body');
  const modalQuote = document.getElementById('zj-modal-quote');
  const modalGallery = document.getElementById('zj-modal-gallery');
  const modalActions = document.getElementById('zj-modal-actions');

  const editorModal = document.getElementById('zhzl-editor');
  const editorForm = document.getElementById('zhzl-editor-form');
  const editorFields = document.getElementById('zhzl-editor-fields');
  const editorHeading = document.getElementById('zhzl-editor-heading');
  const editorIntro = document.getElementById('zhzl-editor-intro');
  const editorError = document.getElementById('zhzl-editor-error');
  const editorDelete = document.getElementById('zhzl-editor-delete');
  const editorSubmit = document.getElementById('zhzl-editor-submit');
  const toastStack = document.getElementById('zhzl-toast-stack');

  const portraitInput = document.getElementById('zhzl-photo-input');
  const portraitGrid = document.getElementById('zhzl-photo-grid');
  const portraitEmpty = document.getElementById('zhzl-photo-empty');
  const portraitUpload = document.getElementById('zhzl-upload-photo');
  const galleryInput = document.getElementById('zhzl-gallery-input');
  const galleryGrid = document.getElementById('zhzl-gallery-grid');
  const galleryEmpty = document.getElementById('zhzl-gallery-empty');
  const galleryUpload = document.getElementById('zhzl-upload-gallery');

  const lightbox = document.getElementById('mu-lightbox');
  const lightboxImage = document.getElementById('mu-lightbox-img');
  const lightboxClose = document.getElementById('mu-lightbox-close');

  const Content = window.DivizionContent || null;
  const Store = window.DivizionStore || null;
  if (Content && typeof Content.init === 'function') Content.init();

  let isAdmin = false;
  let currentId = '';
  let editorId = '';
  let modalLastFocus = null;
  let editorLastFocus = null;
  let editorPhoto = '';
  let editorGallery = [];

  const MAX_GALLERY = 8;

  function escapeHTML(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char];
    });
  }

  function plural(count, forms) {
    const n = Math.abs(count) % 100;
    const n1 = n % 10;
    if (n > 10 && n < 20) return forms[2];
    if (n1 > 1 && n1 < 5) return forms[1];
    if (n1 === 1) return forms[0];
    return forms[2];
  }

   

  function closeMobileNav() {
    if (!header || !burger || !mobileNav) return;
    header.classList.remove('is-open');
    burger.setAttribute('aria-expanded', 'false');
    burger.setAttribute('aria-label', 'Открыть меню');
    mobileNav.hidden = true;
  }

  if (burger && mobileNav) {
    burger.addEventListener('click', function () {
      const open = !header.classList.contains('is-open');
      header.classList.toggle('is-open', open);
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
      burger.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
      mobileNav.hidden = !open;
    });

    mobileNav.addEventListener('click', function (event) {
      if (event.target.closest('a')) closeMobileNav();
    });
  }

  function updateScrollUI() {
    if (!header) return;
    header.classList.toggle('is-scrolled', window.scrollY > 8);
  }
  window.addEventListener('scroll', updateScrollUI, { passive: true });
  updateScrollUI();

   

  function people() {
    if (Content && typeof Content.getZhzl === 'function') {
      const list = Content.getZhzl();
      if (Array.isArray(list)) return list;
    }
    return Array.isArray(window.DIVIZION_ZHZL) ? window.DIVIZION_ZHZL : [];
  }

  function factsOf(person) {
    return Array.isArray(person.facts) ? person.facts.filter(function (fact) {
      return fact && (fact.label || fact.value);
    }) : [];
  }

  function galleryOf(person) {
    return (Array.isArray(person.gallery) ? person.gallery : []).map(function (image) {
      if (typeof image === 'string') return { src: image, alt: '' };
      return image || {};
    }).filter(function (image) { return image && image.src; });
  }

  function htmlOf(person) {
    return String(person.textHtml || '');
  }

  function plainText(html) {
    return String(html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function excerptOf(person, limit) {
    const text = plainText(htmlOf(person)).replace(/^С уважением,[^.]*\.?/i, '').trim();
    const max = limit || 150;
    if (text.length <= max) return text;
    return text.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
  }

  function searchText(person) {
    return [person.name, person.role, person.kicker, person.sign, plainText(htmlOf(person))]
      .filter(Boolean).join(' ').toLowerCase();
  }

  function personById(id) {
    return people().find(function (person) { return person.id === id; }) || null;
  }

   

  function cardMarkup(person) {
    const hasPhoto = Boolean(person.photo);
    return '<article class="news-card zj-card" data-person="' + escapeHTML(person.id) + '" tabindex="0" role="link" aria-label="Читать историю: ' + escapeHTML(person.name) + '">' +
      '<div class="card-art zj-card-art' + (hasPhoto ? ' has-image' : '') + '">' +
        (hasPhoto ? '<img class="card-photo" src="' + escapeHTML(person.photo) + '" alt="' + escapeHTML(person.photoAlt || person.name) + '" loading="lazy" decoding="async">' : '') +
        '<span class="card-cat">' + escapeHTML(person.role || 'Участник') + '</span>' +
      '</div>' +
      '<div class="card-body">' +
        '<div class="card-meta"><span class="card-section">ЖЗЛ</span><span>' + escapeHTML(person.kicker || 'История') + '</span></div>' +
        '<h3 class="card-title">' + escapeHTML(person.name) + '</h3>' +
        '<p class="card-excerpt">' + escapeHTML(excerptOf(person)) + '</p>' +
        '<div class="card-foot">' +
          '<span class="zj-card-sign">' + escapeHTML(person.sign || '') + '</span>' +
          '<span class="read-link">Читать <svg class="icon" aria-hidden="true"><use href="#i-arrow"/></svg></span>' +
          (isAdmin
            ? '<button class="zj-edit-btn is-icon-only pencil-btn" type="button" data-edit-person="' + escapeHTML(person.id) + '" aria-label="Редактировать: ' + escapeHTML(person.name) + '" title="Редактировать">' +
                '<svg class="icon" aria-hidden="true"><use href="#i-edit"/></svg>' +
              '</button>'
            : '') +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function filteredPeople() {
    const query = String(searchInput ? searchInput.value : '').trim().toLowerCase();
    const data = people().filter(function (person) { return person && person.id && person.name; });
    if (!query) return data;
    return data.filter(function (person) { return searchText(person).indexOf(query) !== -1; });
  }

  function renderCards() {
    if (!grid) return;
    const all = people().filter(function (person) { return person && person.id && person.name; });
    const list = filteredPeople();
    grid.innerHTML = list.map(cardMarkup).join('');
    grid.hidden = list.length === 0;
    if (emptyState) emptyState.hidden = list.length > 0;

    if (countNode) {
      const query = String(searchInput ? searchInput.value : '').trim();
      countNode.textContent = query
        ? list.length + ' из ' + all.length
        : all.length + ' ' + plural(all.length, ['история', 'истории', 'историй']);
    }
    if (addButton) addButton.hidden = !isAdmin;
  }

  if (searchInput) searchInput.addEventListener('input', renderCards);

   

  function heroMarkup(person) {
    const hasPhoto = Boolean(person.photo);
    return (hasPhoto ? '<img class="article-hero-photo" src="' + escapeHTML(person.photo) + '" alt="' + escapeHTML(person.photoAlt || person.name) + '">' : '') +
      '<span class="card-cat">' + escapeHTML(person.role || 'Участник') + '</span>';
  }

  function galleryMarkup(person) {
    const gallery = galleryOf(person);
    if (!gallery.length) return '';
    return '<span class="exhibit-gallery-label">Фотографии</span>' +
      '<div class="exhibit-shots">' +
        gallery.map(function (image, index) {
          return '<figure class="exhibit-shot">' +
            '<img src="' + escapeHTML(image.src) + '" alt="' + escapeHTML(image.alt || (person.name + ' · ' + (index + 1))) +
            '" loading="lazy" decoding="async" data-zoom>' +
          '</figure>';
        }).join('') +
      '</div>';
  }

  function renderDetail(person) {
    if (!person) return;

    if (modalHero) {
      modalHero.className = 'article-hero card-art' + (person.photo ? ' has-image' : '');
      modalHero.innerHTML = heroMarkup(person);
    }

    if (modalMeta) {
      modalMeta.innerHTML = '<span class="news-tag">ЖЗЛ</span>' +
        '<span class="news-tag news-tag--muted">' + escapeHTML(person.kicker || 'История') + '</span>' +
        (person.sign ? '<span>' + escapeHTML(person.sign) + '</span>' : '');
    }

    if (modalTitle) modalTitle.textContent = person.name || '';
    if (modalLead) {
      modalLead.textContent = person.role || '';
      modalLead.hidden = !person.role;
    }

    const facts = factsOf(person);
    if (modalFacts) {
      modalFacts.innerHTML = facts.map(function (fact) {
        return '<div><dt>' + escapeHTML(fact.label || '') + '</dt><dd>' + escapeHTML(fact.value || '') + '</dd></div>';
      }).join('');
      modalFacts.hidden = facts.length === 0;
    }

    if (modalBody) {
      const text = htmlOf(person).trim();
      modalBody.innerHTML = text || '<p>' + escapeHTML(excerptOf(person, 400)) + '</p>';
    }

    if (modalQuote) {
      const quote = String(person.quote || '').trim();
      modalQuote.textContent = quote
        ? (/^[«"„]/.test(quote) ? quote : '«' + quote + '»')
        : '';
      modalQuote.hidden = !quote;
    }

    if (modalGallery) {
      const markup = galleryMarkup(person);
      modalGallery.innerHTML = markup;
      modalGallery.hidden = !markup;
    }

    if (modalActions) {
      modalActions.innerHTML = isAdmin
        ? '<button class="btn btn-ghost btn-sm zj-edit-btn zj-edit-btn--detail is-icon-only pencil-btn" type="button" data-edit-person="' + escapeHTML(person.id) + '" aria-label="Редактировать: ' + escapeHTML(person.name) + '" title="Редактировать">' +
            '<svg class="icon" aria-hidden="true"><use href="#i-edit"/></svg>' +
          '</button>'
        : '';
    }
  }

  function syncScrollLock() {
    const modalOpen = modal && !modal.hidden;
    const lightboxOpen = lightbox && !lightbox.hidden;
    const editorOpen = editorModal && !editorModal.hidden;
    document.body.classList.toggle('no-scroll', Boolean(modalOpen || lightboxOpen || editorOpen));
  }

  function hashPersonId() {
    const match = String(window.location.hash || '').match(/^#zhzl\/([a-z0-9][a-z0-9-]*)$/i);
    if (!match) return '';
    const id = match[1];
    return personById(id) ? id : '';
  }

  function openDetail(id, push) {
    const person = personById(id);
    if (!person || !modal) return;
    const alreadyOpen = !modal.hidden;
    if (!alreadyOpen) modalLastFocus = document.activeElement;
    currentId = id;
    renderDetail(person);
    modal.hidden = false;
    syncScrollLock();

    if (push) {
      try { window.history.pushState({ zhzl: id }, '', '#zhzl/' + id); } catch (error) {   }
    } else if (String(window.location.hash) !== '#zhzl/' + id) {
      try { window.history.replaceState({ zhzl: id }, '', '#zhzl/' + id); } catch (error) {   }
    }

    if (!alreadyOpen) {
      window.setTimeout(function () {
        const shell = modal.querySelector('.article-shell');
        if (shell) shell.scrollTop = 0;
        const close = modal.querySelector('.modal-close');
        if (close && document.contains(close)) close.focus({ preventScroll: true });
      }, 40);
    }
  }

  function closeDetail(skipHistory) {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    const id = currentId;
    currentId = '';
    if (!skipHistory && id && String(window.location.hash) === '#zhzl/' + id) {
      try { window.history.replaceState(null, '', '#zhzl'); } catch (error) {   }
    }
    syncScrollLock();
    if (modalLastFocus && document.contains(modalLastFocus)) {
      window.setTimeout(function () { modalLastFocus.focus({ preventScroll: true }); }, 30);
    }
  }

  function handleHash() {
    const id = hashPersonId();
    if (id) openDetail(id, false);
    else if (currentId) closeDetail(true);
  }

   

  function closeLightbox() {
    if (!lightbox || lightbox.hidden) return;
    lightbox.hidden = true;
    if (lightboxImage) {
      lightboxImage.removeAttribute('src');
      lightboxImage.alt = '';
    }
    syncScrollLock();
  }

  function openLightbox(source, alt) {
    if (!lightbox || !lightboxImage || !source) return;
    lightboxImage.src = source;
    lightboxImage.alt = alt || '';
    lightbox.hidden = false;
    syncScrollLock();
    if (lightboxClose) lightboxClose.focus();
  }

  document.addEventListener('click', function (event) {
    const zoom = event.target.closest('[data-zoom]');
    if (!zoom) return;
    openLightbox(zoom.getAttribute('src'), zoom.getAttribute('alt'));
  });

  if (lightbox) {
    lightbox.addEventListener('click', function (event) {
      if (event.target === lightbox) closeLightbox();
    });
  }
  if (lightboxClose) lightboxClose.addEventListener('click', closeLightbox);

   

  const EDITOR_FIELDS = [
    { name: 'name', label: 'Имя', type: 'text', required: true, placeholder: 'Иван «Пример»' },
    { name: 'role', label: 'Роль', type: 'text', placeholder: 'Председатель' },
    { name: 'kicker', label: 'Надзаголовок', type: 'text', placeholder: 'История первая' },
    { name: 'sign', label: 'Подпись / позывной', type: 'text', placeholder: 'R4HXX · сейчас не активен' },
    { name: 'photoAlt', label: 'Описание портрета', type: 'text', wide: true },
    { name: 'facts', label: 'Факты', type: 'textarea', rows: 4, wide: true, hint: 'По одному на строку в формате «Название | Значение».' },
    { name: 'textHtml', label: 'Текст истории', type: 'textarea', rows: 10, wide: true, hint: 'Можно писать обычным текстом: абзацы разделяйте пустой строкой.' },
    { name: 'quote', label: 'Цитата', type: 'textarea', rows: 2, wide: true }
  ];

  function fieldMarkup(field, value) {
    const id = 'zj-field-' + field.name;
    const wide = field.wide ? ' field--wide' : '';
    const required = field.required ? ' required' : '';
    const placeholder = field.placeholder ? ' placeholder="' + escapeHTML(field.placeholder) + '"' : '';
    let control = '';
    if (field.type === 'textarea') {
      control = '<textarea id="' + id + '" data-field="' + field.name + '" rows="' + (field.rows || 4) + '"' + placeholder + '>' +
        escapeHTML(value) + '</textarea>';
    } else {
      control = '<input type="text" id="' + id + '" data-field="' + field.name + '" value="' +
        escapeHTML(value) + '"' + placeholder + required + '>';
    }
    return '<label class="field' + wide + '" for="' + id + '">' +
      '<span>' + escapeHTML(field.label) + (field.required ? ' <em>*</em>' : '') + '</span>' +
      control +
      (field.hint ? '<small class="field-hint">' + escapeHTML(field.hint) + '</small>' : '') +
    '</label>';
  }

  function renderEditorPhoto() {
    if (!portraitGrid) return;
    portraitGrid.innerHTML = editorPhoto
      ? '<figure class="editor-photo">' +
          '<img src="' + escapeHTML(editorPhoto) + '" alt="Портрет">' +
          '<span class="editor-photo-cover">Портрет</span>' +
          '<button class="editor-photo-remove" type="button" data-zj-photo-remove aria-label="Удалить портрет">' +
            '<svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>' +
          '</button>' +
        '</figure>'
      : '';
    if (portraitEmpty) portraitEmpty.hidden = Boolean(editorPhoto);
    if (portraitUpload) portraitUpload.classList.toggle('is-full', Boolean(editorPhoto));
    if (portraitInput) portraitInput.disabled = Boolean(editorPhoto);
  }

  function renderEditorGallery() {
    if (!galleryGrid) return;
    galleryGrid.innerHTML = editorGallery.map(function (image, index) {
      return '<figure class="editor-photo">' +
        '<img src="' + escapeHTML(image.src) + '" alt="' + escapeHTML(image.alt || ('Фотография ' + (index + 1))) + '">' +
        '<button class="editor-photo-remove" type="button" data-zj-gallery-remove="' + index + '" aria-label="Удалить фотографию ' + (index + 1) + '">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>' +
        '</button>' +
      '</figure>';
    }).join('');
    if (galleryEmpty) galleryEmpty.hidden = editorGallery.length > 0;
    if (galleryUpload) galleryUpload.classList.toggle('is-full', editorGallery.length >= MAX_GALLERY);
    if (galleryInput) galleryInput.disabled = editorGallery.length >= MAX_GALLERY;
  }

  async function addPortrait(files) {
    const file = files && files[0];
    if (!file || !Content || !Content.preparePhoto) return;
    setEditorError('');
    if (portraitUpload) portraitUpload.classList.add('is-busy');
    try {
      editorPhoto = await Content.preparePhoto(file);
      renderEditorPhoto();
    } catch (error) {
      setEditorError(error && error.message ? error.message : 'Не удалось загрузить портрет.');
    } finally {
      if (portraitUpload) portraitUpload.classList.remove('is-busy');
      if (portraitInput) portraitInput.value = '';
    }
  }

  async function addGallery(files) {
    const list = Array.from(files || []);
    if (!list.length || !Content || !Content.preparePhoto) return;
    setEditorError('');
    if (galleryUpload) galleryUpload.classList.add('is-busy');
    try {
      for (let index = 0; index < list.length; index += 1) {
        if (editorGallery.length >= MAX_GALLERY) {
          setEditorError('Можно добавить не больше ' + MAX_GALLERY + ' фотографий.');
          break;
        }
        const src = await Content.preparePhoto(list[index]);
        editorGallery.push({ src: src, alt: '' });
        renderEditorGallery();
      }
    } catch (error) {
      setEditorError(error && error.message ? error.message : 'Не удалось загрузить фотографию.');
    } finally {
      if (galleryUpload) galleryUpload.classList.remove('is-busy');
      if (galleryInput) galleryInput.value = '';
    }
  }

  function editorValues(person) {
    return {
      name: person ? person.name || '' : '',
      role: person ? person.role || '' : '',
      kicker: person ? person.kicker || '' : '',
      sign: person ? person.sign || '' : '',
      photoAlt: person ? person.photoAlt || '' : '',
      facts: person ? factsOf(person).map(function (fact) {
        return [fact.label, fact.value].filter(Boolean).join(' | ');
      }).join('\n') : '',
      textHtml: person ? (person.textHtml || '').replace(/<p>/g, '\n').replace(/<\/p>/g, '\n').replace(/<br\s*\/?>/g, '\n').replace(/<[^>]*>/g, '').replace(/\n{2,}/g, '\n\n').trim() : '',
      quote: person ? person.quote || '' : ''
    };
  }

  function setEditorError(message) {
    if (!editorError) return;
    editorError.textContent = message || '';
    editorError.hidden = !message;
  }

  function openEditor(id) {
    if (!isAdmin || !editorModal || !Content) return;
    const person = id ? personById(id) : null;
    if (id && !person) return;

    editorId = person ? person.id : '';
    editorLastFocus = document.activeElement;
    const isNew = !person;

    if (editorHeading) editorHeading.textContent = isNew ? 'Добавить запись' : 'Редактировать историю';
    if (editorIntro) {
      editorIntro.textContent = isNew
        ? 'Заполните карточку — новая история сразу появится в разделе ЖЗЛ.'
        : 'Изменения сохранятся в этом браузере и сразу появятся на странице ЖЗЛ.';
    }
    if (editorDelete) editorDelete.hidden = isNew;
    if (editorSubmit) {
      editorSubmit.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>' +
        (isNew ? ' Создать запись' : ' Сохранить');
    }

    const values = editorValues(person);
    editorPhoto = person ? person.photo || '' : '';
    editorGallery = person ? galleryOf(person).slice() : [];
    renderEditorPhoto();
    renderEditorGallery();
    editorFields.innerHTML = EDITOR_FIELDS.map(function (field) {
      return fieldMarkup(field, values[field.name]);
    }).join('');
    setEditorError('');

    editorModal.hidden = false;
    syncScrollLock();
    window.setTimeout(function () {
      const first = editorFields.querySelector('input, textarea');
      if (first) first.focus({ preventScroll: true });
    }, 40);
  }

  function closeEditor() {
    if (!editorModal || editorModal.hidden) return;
    editorModal.hidden = true;
    editorId = '';
    editorPhoto = '';
    editorGallery = [];
    syncScrollLock();
    if (editorLastFocus && document.contains(editorLastFocus)) {
      window.setTimeout(function () { editorLastFocus.focus({ preventScroll: true }); }, 30);
    }
  }

  function plainTextToHTML(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    if (text.indexOf('<') !== -1) return text;
    return text.split(/\n{2,}/).map(function (block) {
      return '<p>' + escapeHTML(block.trim()).replace(/\n/g, '<br>') + '</p>';
    }).join('\n');
  }

  function readFields() {
    const values = {};
    if (!editorFields) return values;
    Array.prototype.forEach.call(editorFields.querySelectorAll('[data-field]'), function (input) {
      values[input.getAttribute('data-field')] = input.value;
    });
    return values;
  }

  function parseFacts(value) {
    return String(value || '').split(/\r?\n/).map(function (line) {
      const text = line.trim();
      if (!text) return null;
      const cut = text.indexOf('|');
      if (cut === -1) return { label: text, value: '' };
      return {
        label: text.slice(0, cut).trim(),
        value: text.slice(cut + 1).trim()
      };
    }).filter(Boolean);
  }

  function parseGallery(value) {
    return String(value || '').split(/\r?\n/).map(function (line) {
      const text = line.trim();
      if (!text) return null;
      const cut = text.indexOf('|');
      if (cut === -1) return { src: text, alt: '' };
      return {
        src: text.slice(0, cut).trim(),
        alt: text.slice(cut + 1).trim()
      };
    }).filter(function (image) { return image && image.src; });
  }

  function saveEditor(event) {
    event.preventDefault();
    if (!isAdmin || !Content) return;
    setEditorError('');
    const read = readFields();
    const name = String(read.name || '').trim();
    if (name.length < 2) {
      setEditorError('Укажите имя героя.');
      const field = editorFields.querySelector('[data-field="name"]');
      if (field) field.focus();
      return;
    }

    const patch = {
      name: name,
      role: String(read.role || '').trim(),
      kicker: String(read.kicker || '').trim(),
      sign: String(read.sign || '').trim(),
      photo: editorPhoto,
      photoAlt: String(read.photoAlt || '').trim() || name,
      facts: parseFacts(read.facts),
      textHtml: plainTextToHTML(read.textHtml),
      quote: String(read.quote || '').trim(),
      gallery: editorGallery.map(function (image) {
        return { src: image.src, alt: image.alt || name };
      })
    };

    const person = editorId ? personById(editorId) : null;
    if (editorId && !person) {
      setEditorError('История не найдена.');
      return;
    }

    try {
      Content.saveZhzlPerson(patch, person ? person.id : undefined);
      renderCards();
      if (currentId && (!person || currentId === person.id)) {
        const updated = personById(currentId);
        if (updated) renderDetail(updated);
      }
      showToast(person ? 'История обновлена' : 'История добавлена', name);
      closeEditor();
    } catch (error) {
      setEditorError(error && error.message ? error.message : 'Не удалось сохранить историю.');
    }
  }

  function deletePerson() {
    if (!isAdmin || !editorId || !Content) return;
    const person = personById(editorId);
    if (!person) return;
    if (!window.confirm('Удалить историю «' + person.name + '»? Запись исчезнет из ЖЗЛ в этом браузере.')) return;

    Content.removeZhzlPerson(person.id);
    if (currentId === person.id) closeDetail();
    renderCards();
    closeEditor();
    showToast('История удалена', person.name);
  }

  function showToast(title, text) {
    if (!toastStack) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML = '<span class="toast-icon"><svg class="icon" aria-hidden="true"><use href="#i-check"/></svg></span>' +
      '<div><strong>' + escapeHTML(title) + '</strong>' +
      (text ? '<span>' + escapeHTML(text) + '</span>' : '') + '</div>';
    toastStack.appendChild(toast);
    window.setTimeout(function () {
      toast.classList.add('is-leaving');
      window.setTimeout(function () { toast.remove(); }, 260);
    }, 3200);
  }

  if (editorForm) editorForm.addEventListener('submit', saveEditor);
  if (editorDelete) editorDelete.addEventListener('click', deletePerson);
  if (addButton) addButton.addEventListener('click', function () { openEditor(''); });

  if (portraitInput) {
    portraitInput.addEventListener('change', function () { addPortrait(portraitInput.files); });
  }
  if (galleryInput) {
    galleryInput.addEventListener('change', function () { addGallery(galleryInput.files); });
  }
  if (portraitGrid) {
    portraitGrid.addEventListener('click', function (event) {
      if (event.target.closest('[data-zj-photo-remove]')) {
        editorPhoto = '';
        renderEditorPhoto();
      }
    });
  }
  if (galleryGrid) {
    galleryGrid.addEventListener('click', function (event) {
      const remove = event.target.closest('[data-zj-gallery-remove]');
      if (!remove) return;
      const index = Number(remove.getAttribute('data-zj-gallery-remove'));
      if (index >= 0 && index < editorGallery.length) {
        editorGallery.splice(index, 1);
        renderEditorGallery();
      }
    });
  }

   

  if (modal) {
    const backdrop = modal.querySelector('[data-zj-close]');
    if (backdrop) backdrop.addEventListener('click', function () { closeDetail(); });
  }

  document.addEventListener('click', function (event) {
    const editButton = event.target.closest('[data-edit-person]');
    if (editButton) {
      event.preventDefault();
      event.stopPropagation();
      openEditor(editButton.getAttribute('data-edit-person'));
      return;
    }

    if (event.target.closest('[data-zj-close]')) {
      event.preventDefault();
      if (editorModal && !editorModal.hidden) closeEditor();
      else closeDetail();
      return;
    }

    const card = event.target.closest('.zj-card');
    if (card) openDetail(card.getAttribute('data-person'), true);
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Enter' || event.key === ' ') {
      const target = event.target;
      if (target && target.closest && target.closest('.zj-card') && !target.closest('button, a')) {
        event.preventDefault();
        openDetail(target.closest('.zj-card').getAttribute('data-person'), true);
        return;
      }
    }

    if (event.key === 'Escape') {
      if (lightbox && !lightbox.hidden) {
        event.preventDefault();
        closeLightbox();
        return;
      }
      if (editorModal && !editorModal.hidden) {
        event.preventDefault();
        closeEditor();
        return;
      }
      if (modal && !modal.hidden) {
        event.preventDefault();
        closeDetail();
        return;
      }
      if (header && header.classList.contains('is-open')) closeMobileNav();
    }
  });

  window.addEventListener('hashchange', handleHash);

   

  function setAdmin(value) {
    const next = Boolean(value);
    if (next === isAdmin) return;
    isAdmin = next;
    renderCards();
    if (currentId) {
      const person = personById(currentId);
      if (person) renderDetail(person);
    }
  }

   

  renderCards();
  handleHash();

  if (Store) {
    const current = typeof Store.getUser === 'function' ? Store.getUser() : null;
    if (current) setAdmin(current.isAdmin);
    if (typeof Store.init === 'function') {
      Store.init().then(function (user) {
        setAdmin(user && user.isAdmin);
      }).catch(function () {   });
    }
    if (typeof Store.onChange === 'function') {
      Store.onChange(function (user) { setAdmin(user && user.isAdmin); });
    }
  }

   

  const revealItems = Array.from(document.querySelectorAll('.reveal'));
  if (revealItems.length) {
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      }, { threshold: 0.08, rootMargin: '0px 0px -36px 0px' });
      revealItems.forEach(function (item) { observer.observe(item); });
    } else {
      revealItems.forEach(function (item) { item.classList.add('is-visible'); });
    }
  }

  const yearNode = document.getElementById('current-year');
  if (yearNode) yearNode.textContent = String(new Date().getFullYear());
}());
