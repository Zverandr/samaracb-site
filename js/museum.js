 
(function () {
  'use strict';

  const header = document.getElementById('site-header');
  const burger = document.getElementById('burger');
  const mobileNav = document.getElementById('mobile-nav');

  const catalog = document.getElementById('mu-catalog');
  const emptyState = document.getElementById('mu-empty');
  const searchInput = document.getElementById('mu-search-input');
  const searchCount = document.getElementById('mu-search-count');
  const indexNote = document.querySelector('.mu-index-note');

  const modal = document.getElementById('mu-modal');
  const modalContent = document.getElementById('mu-modal-content');
  const modalScroll = document.getElementById('mu-modal-scroll');
  const modalClose = document.getElementById('mu-modal-close');
  const modalBackdrop = document.getElementById('mu-modal-backdrop');
  const modalCount = document.getElementById('mu-modal-count');
  const modalLabel = document.getElementById('mu-modal-label');
  const prevButton = document.getElementById('mu-modal-prev');
  const nextButton = document.getElementById('mu-modal-next');
  const prevName = document.getElementById('mu-prev-name');
  const nextName = document.getElementById('mu-next-name');

  const lightbox = document.getElementById('mu-lightbox');
  const lightboxImage = document.getElementById('mu-lightbox-img');
  const lightboxClose = document.getElementById('mu-lightbox-close');

  const Content = window.DivizionContent || null;
  if (Content && typeof Content.init === 'function') Content.init();
  const Store = window.DivizionStore || null;
  const Media = window.DivizionMedia || null;

  const editorModal = document.getElementById('mu-editor');
  const editorForm = document.getElementById('mu-editor-form');
  const editorFields = document.getElementById('mu-editor-fields');
  const editorHeading = document.getElementById('mu-editor-heading');
  const editorEyebrow = document.getElementById('mu-editor-eyebrow');
  const editorIntro = document.getElementById('mu-editor-intro');
  const editorError = document.getElementById('mu-editor-error');
  const editorSubmit = document.getElementById('mu-editor-submit');
  const editorDelete = document.getElementById('mu-editor-delete');
  const toastStack = document.getElementById('mu-toast-stack');
  const videoGrid = document.querySelector('.mu-video-grid');
  const addButton = document.getElementById('mu-add-btn');

  const photoInput = document.getElementById('mu-photo-input');
  const photoGrid = document.getElementById('mu-photo-grid');
  const photoEmpty = document.getElementById('mu-photo-empty');
  const photoUpload = document.getElementById('mu-upload-photo');
  const fileInput = document.getElementById('mu-file-input');
  const mediaList = document.getElementById('mu-media-list');
  const mediaEmpty = document.getElementById('mu-media-empty');
  const fileUpload = document.getElementById('mu-upload-file');

  const BASE = window.DIVIZION_MUSEUM || {};
  const BASE_ITEMS = Array.isArray(BASE.items) ? BASE.items : [];
  const BASE_VIDEOS = Array.isArray(BASE.videos) ? BASE.videos : [];
  const VIDEO_COUNT = BASE_VIDEOS.length;
  const VIDEO_KEY = 'dvz.museum.videos.v1';

  let items = [];
  let currentSlug = '';
  let modalLastFocus = null;
  let isAdmin = false;
  let editorKind = '';
  let editorRecordId = '';
  let editorLastFocus = null;
  let editorPhotos = [];
  let editorMedia = [];
  let editorMediaOriginal = [];
  let editorSaved = false;

  const MAX_PHOTOS = 9;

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

  function pad2(value) {
    return String(value).padStart(2, '0');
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

   

  function readItems() {
    let list = BASE_ITEMS;
    if (Content && typeof Content.getMuseum === 'function') {
      const merged = Content.getMuseum();
      if (Array.isArray(merged)) list = merged;
    }
    return list.filter(function (item) { return item && (item.slug || item.id); })
      .map(function (item) {
        return Object.assign({}, item, { label: cleanLabel(item.label) });
      });
  }

  function slugOf(item) {
    return String(item.slug || item.id);
  }

   
  function cleanLabel(value) {
    const label = String(value || '').replace(/\s*№\s*\d+\s*$/u, '').trim();
    return /^экспонат$/iu.test(label) ? '' : label;
  }

  function photoCount(item) {
    if (Number.isFinite(item.photoCount)) return item.photoCount;
    return (item.cover ? 1 : 0) + (Array.isArray(item.gallery) ? item.gallery.length : 0);
  }

  function searchText(item) {
    return [item.name, item.alt, item.label, item.excerpt, item.text]
      .filter(Boolean).join(' ').replace(/<[^>]*>/g, ' ').toLowerCase();
  }

   

  function editButtonMarkup(attribute, value, name, className) {
    if (!isAdmin) return '';
    return '<button class="' + className + ' is-icon-only pencil-btn" type="button" ' + attribute + '="' + escapeHTML(value) + '"' +
      ' aria-label="Редактировать: ' + escapeHTML(name) + '" title="Редактировать">' +
      '<svg class="icon" aria-hidden="true"><use href="#i-edit"/></svg></button>';
  }

  function coverMarkup(item) {
    const alt = item.alt || item.name || '';
    const count = photoCount(item);
    const label = cleanLabel(item.label);
    const image = item.cover
      ? '<img class="card-photo" src="' + escapeHTML(item.cover) + '" alt="' + escapeHTML(alt) +
        '" loading="lazy" decoding="async">'
      : '';
    return '<div class="card-art' + (item.cover ? ' has-image' : '') + '">' +
      image +
      (label ? '<span class="card-cat">' + escapeHTML(label) + '</span>' : '') +
      '<span class="card-photo-count">' + count + ' ' + plural(count, ['фото', 'фото', 'фото']) + '</span>' +
    '</div>';
  }

  function cardMarkup(item, index) {
    const slug = slugOf(item);
    const count = photoCount(item);
    return '<article class="news-card mu-card" data-slug="' + escapeHTML(slug) + '" tabindex="0" role="link" aria-label="Открыть: ' + escapeHTML(item.name) + '">' +
      coverMarkup(item) +
      '<div class="card-body">' +
        '<div class="card-meta"><span>Музей</span><span>' + count + ' фото</span></div>' +
        '<h3 class="card-title">' + escapeHTML(item.name) + '</h3>' +
        '<p class="card-excerpt">' + escapeHTML(item.excerpt || '') + '</p>' +
        '<div class="card-foot">' +
          '<span class="read-link">Смотреть <svg class="icon" aria-hidden="true"><use href="#i-arrow"/></svg></span>' +
          editButtonMarkup('data-edit-exhibit', slug, item.name, 'mu-card-edit') +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function renderCatalog() {
    items = readItems();

    if (catalog) {
      catalog.innerHTML = items.map(function (item, index) {
        return cardMarkup(item, index);
      }).join('');
    }

    if (indexNote) {
      const photos = items.reduce(function (sum, item) { return sum + photoCount(item); }, 0);
      indexNote.textContent = items.length + ' в коллекции' +
        ' · ' + photos + ' ' + plural(photos, ['фотография', 'фотографии', 'фотографий']) +
        (VIDEO_COUNT ? ' · ' + VIDEO_COUNT + ' ' + plural(VIDEO_COUNT, ['видео', 'видео', 'видео']) : '');
    }

    filterCatalog();
  }

  function allCards() {
    if (!catalog) return [];
    return Array.from(catalog.querySelectorAll('[data-slug]'));
  }

  function filterCatalog() {
    const query = String(searchInput ? searchInput.value : '').trim().toLowerCase();
    const matcher = function (item) {
      return !query || searchText(item).indexOf(query) !== -1;
    };

    let visible = 0;
    if (catalog) {
      Array.from(catalog.children).forEach(function (card) {
        const slug = card.getAttribute('data-slug');
        const item = items.find(function (entry) { return slugOf(entry) === slug; });
        const show = Boolean(item) && matcher(item);
        card.hidden = !show;
        if (show) visible += 1;
      });
    }

    if (emptyState) emptyState.hidden = visible !== 0;
    if (searchCount) {
      searchCount.textContent = query
        ? 'Найдено: ' + visible
        : items.length + ' в коллекции';
    }
  }

  if (searchInput) {
    searchInput.addEventListener('input', filterCatalog);
  }

   

  function syncScrollLock() {
    const modalOpen = modal && !modal.hidden;
    const lightboxOpen = lightbox && !lightbox.hidden;
    const editorOpen = editorModal && !editorModal.hidden;
    document.body.classList.toggle('no-scroll', Boolean(modalOpen || lightboxOpen || editorOpen));
  }

   

  function hashSlug() {
    const match = String(window.location.hash || '').match(/^#museum\/([a-z0-9][a-z0-9-]*)$/i);
    if (!match) return '';
    const slug = match[1];
    return items.some(function (item) { return slugOf(item) === slug; }) ? slug : '';
  }

  function galleryMarkup(item) {
    const gallery = Array.isArray(item.gallery) ? item.gallery : [];
    if (!gallery.length) return '';
    return '<div class="exhibit-gallery">' +
      '<span class="exhibit-gallery-label">Фотографии</span>' +
      '<div class="exhibit-shots">' +
        gallery.map(function (source, index) {
          return '<figure class="exhibit-shot">' +
            '<img src="' + escapeHTML(source) + '" alt="' + escapeHTML(item.name + ' · ' + (index + 1)) +
            '" loading="lazy" decoding="async" data-zoom>' +
          '</figure>';
        }).join('') +
      '</div>' +
    '</div>';
  }

  function mediaMarkup(item) {
    const files = Array.isArray(item.media) ? item.media.filter(function (file) {
      return file && file.id && file.kind === 'pdf';
    }) : [];
    if (!files.length) return '';
    return '<div class="mu-detail-media">' +
      '<span class="exhibit-gallery-label">Документы</span>' +
      '<div class="article-media-list">' +
        files.map(function (file) {
          return '<div class="article-file-wrap">' +
            '<a class="article-file-card" data-media-src="' + escapeHTML(file.id) + '" target="_blank" rel="noopener noreferrer" aria-disabled="true">' +
              '<span class="article-media-icon article-media-icon--pdf">' +
                '<svg class="icon" aria-hidden="true"><use href="#i-file-text"/></svg>' +
              '</span>' +
              '<div class="article-media-info"><strong>' + escapeHTML(file.name || 'Документ.pdf') + '</strong>' +
                '<span>PDF · ' + formatBytes(file.size) + '</span></div>' +
              '<span class="article-file-open">Открыть PDF <svg class="icon" aria-hidden="true"><use href="#i-external"/></svg></span>' +
            '</a>' +
            '<p class="article-media-note" data-media-note hidden>Файл не найден в этом браузере.</p>' +
          '</div>';
        }).join('') +
      '</div>' +
    '</div>';
  }

  async function hydrateDetailMedia() {
    if (!Media || !modalContent) return;
    const nodes = modalContent.querySelectorAll('[data-media-src]');
    await Promise.all(Array.prototype.map.call(nodes, async function (node) {
      const id = node.getAttribute('data-media-src');
      if (!id) return;
      const url = await Media.getURL(id);
      if (!node.isConnected) return;
      if (!url) {
        const host = node.closest('.article-file-wrap');
        const note = host ? host.querySelector('[data-media-note]') : null;
        if (note) note.hidden = false;
        node.removeAttribute('href');
        return;
      }
      node.href = url;
      node.removeAttribute('aria-disabled');
    }));
  }

  function renderDetail(index) {
    const item = items[index];
    if (!item || !modalContent) return;
    const count = photoCount(item);
    const cover = item.cover
      ? '<figure class="mu-detail-cover">' +
          '<img src="' + escapeHTML(item.cover) + '" alt="' + escapeHTML(item.alt || item.name) +
          '" loading="lazy" decoding="async" data-zoom>' +
        '</figure>'
      : '';
    const text = item.text
      ? String(item.text)
      : '<p>' + escapeHTML(item.excerpt || '') + '</p>';

    const label = cleanLabel(item.label);
    modalContent.innerHTML = '<article class="mu-detail">' +
      cover +
      '<div class="mu-detail-body">' +
        (label ? '<span class="mu-detail-kicker">' + escapeHTML(label) + '</span>' : '') +
        '<h2 class="mu-detail-title">' + escapeHTML(item.name) + '</h2>' +
        '<div class="mu-detail-meta">' + count + ' ' + plural(count, ['фото', 'фото', 'фото']) + ' · Музей Дивизиона</div>' +
        '<div class="mu-detail-text">' + text + '</div>' +
        galleryMarkup(item) +
        mediaMarkup(item) +
        '<div class="mu-detail-actions">' +
          editButtonMarkup('data-edit-exhibit', slugOf(item), item.name, 'mu-detail-edit') +
        '</div>' +
      '</div>' +
    '</article>';

    hydrateDetailMedia();

    if (modalCount) modalCount.textContent = pad2(index + 1) + ' / ' + pad2(items.length);
    if (modalLabel) modalLabel.textContent = item.label || 'Музей';

    const total = items.length;
    const prev = items[(index - 1 + total) % total];
    const next = items[(index + 1) % total];
    if (prevName) prevName.textContent = prev ? prev.name : '—';
    if (nextName) nextName.textContent = next ? next.name : '—';
    if (prevButton) prevButton.disabled = total < 2;
    if (nextButton) nextButton.disabled = total < 2;

    if (modalScroll) modalScroll.scrollTop = 0;
  }

  function openDetail(slug, push) {
    const index = items.findIndex(function (item) { return slugOf(item) === slug; });
    if (index === -1 || !modal) return;
    const alreadyOpen = !modal.hidden;
    if (!alreadyOpen) modalLastFocus = document.activeElement;
    currentSlug = slug;
    renderDetail(index);
    modal.hidden = false;
    syncScrollLock();

    if (push) {
      try { window.history.pushState({ museum: slug }, '', '#museum/' + slug); } catch (error) {   }
    } else if (String(window.location.hash) !== '#museum/' + slug) {
      try { window.history.replaceState({ museum: slug }, '', '#museum/' + slug); } catch (error) {   }
    }

    if (!alreadyOpen) {
      window.setTimeout(function () {
        if (modalClose && document.contains(modalClose)) modalClose.focus({ preventScroll: true });
      }, 40);
    }
  }

  function closeDetail(skipHistory) {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    const slug = currentSlug;
    currentSlug = '';
    if (!skipHistory && slug && String(window.location.hash) === '#museum/' + slug) {
      try { window.history.replaceState(null, '', '#museum'); } catch (error) {   }
    }
    syncScrollLock();
    if (modalLastFocus && document.contains(modalLastFocus)) {
      window.setTimeout(function () { modalLastFocus.focus({ preventScroll: true }); }, 30);
    }
  }

  function navigateDetail(step) {
    if (!currentSlug || !items.length) return;
    const index = items.findIndex(function (item) { return slugOf(item) === currentSlug; });
    if (index === -1) return;
    const target = items[(index + step + items.length) % items.length];
    openDetail(slugOf(target), false);
  }

  function handleHash() {
    const slug = hashSlug();
    if (slug) {
      openDetail(slug, false);
      return;
    }
    if (currentSlug) closeDetail(true);
    scrollToHashTarget();
  }

  function scrollToHashTarget() {
    let id = String(window.location.hash || '').replace(/^#/, '');
    if (id.indexOf('museum/') === 0) id = id.slice('museum/'.length);
    if (!id || id === 'museum') return;
    const target = document.getElementById(id);
    if (!target) return;
    requestAnimationFrame(function () {
      target.scrollIntoView({ block: 'start' });
    });
  }

  if (modal) {
    if (modalClose) modalClose.addEventListener('click', function () { closeDetail(); });
    if (modalBackdrop) modalBackdrop.addEventListener('click', function () { closeDetail(); });
    if (prevButton) prevButton.addEventListener('click', function () { navigateDetail(-1); });
    if (nextButton) nextButton.addEventListener('click', function () { navigateDetail(1); });
  }

  if (catalog) {
    catalog.addEventListener('click', function (event) {
      if (event.target.closest('[data-edit-exhibit]')) return;
      const card = event.target.closest('[data-slug]');
      if (card) openDetail(card.getAttribute('data-slug'), true);
    });
  }

  document.addEventListener('keydown', function (event) {
    const target = event.target;
    if ((event.key === 'Enter' || event.key === ' ') && target.closest &&
        target.closest('.mu-card') && !target.closest('button, a')) {
      const card = target.closest('[data-slug]');
      if (card) {
        event.preventDefault();
        openDetail(card.getAttribute('data-slug'), true);
      }
    }
  });

  window.addEventListener('hashchange', handleHash);

   

  const EXHIBIT_FIELDS = [
    { name: 'name', label: 'Название', type: 'text', required: true, placeholder: 'ЛАМПИСТОР' },
    { name: 'label', label: 'Подпись', type: 'text', placeholder: 'Необязательно' },
    { name: 'alt', label: 'Описание для alt', type: 'text' },
    { name: 'excerpt', label: 'Краткое описание', type: 'textarea', rows: 2, wide: true },
    { name: 'text', label: 'Полное описание', type: 'textarea', rows: 8, wide: true, hint: 'Можно писать обычным текстом: абзацы разделяйте пустой строкой.' }
  ];

  const VIDEO_FIELDS = [
    { name: 'title', label: 'Название видео', type: 'text', required: true },
    { name: 'youtube', label: 'Код или ссылка YouTube', type: 'text', placeholder: '9ajrjXhE_cA', wide: true },
    { name: 'desc', label: 'Подпись', type: 'text', placeholder: 'Музей Дивизиона · 1947 год', wide: true }
  ];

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

  function fieldMarkup(field, value) {
    const id = 'mu-field-' + field.name;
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

  function plainTextToHTML(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    if (text.indexOf('<') !== -1) return text;
    return text.split(/\n{2,}/).map(function (block) {
      return '<p>' + escapeHTML(block.trim()).replace(/\n/g, '<br>') + '</p>';
    }).join('\n');
  }

  function formatBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value < 1024) return value + ' Б';
    if (value < 1024 * 1024) {
      const kb = value / 1024;
      return (kb < 10 ? kb.toFixed(1) : String(Math.round(kb))).replace('.', ',') + ' КБ';
    }
    const mb = value / (1024 * 1024);
    return (mb < 10 ? mb.toFixed(1) : String(Math.round(mb))).replace('.', ',') + ' МБ';
  }

  function renderEditorPhotos() {
    if (!photoGrid) return;
    photoGrid.innerHTML = editorPhotos.map(function (src, index) {
      return '<figure class="editor-photo">' +
        '<img src="' + escapeHTML(src) + '" alt="Фотография ' + (index + 1) + '">' +
        (index === 0
          ? '<span class="editor-photo-cover">Обложка</span>'
          : '<button class="editor-photo-cover-btn" type="button" data-mu-photo-cover="' + index + '" aria-label="Сделать фотографию ' + (index + 1) + ' обложкой">Сделать обложкой</button>') +
        '<button class="editor-photo-remove" type="button" data-mu-photo-remove="' + index + '" aria-label="Удалить фотографию ' + (index + 1) + '">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>' +
        '</button>' +
      '</figure>';
    }).join('');
    if (photoEmpty) photoEmpty.hidden = editorPhotos.length > 0;
    if (photoUpload) photoUpload.classList.toggle('is-full', editorPhotos.length >= MAX_PHOTOS);
    if (photoInput) photoInput.disabled = editorPhotos.length >= MAX_PHOTOS;
  }

  function renderEditorMedia() {
    if (!mediaList) return;
    mediaList.innerHTML = editorMedia.map(function (item, index) {
      return '<div class="editor-media-item">' +
        '<span class="editor-media-icon editor-media-icon--pdf">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-file-text"/></svg>' +
        '</span>' +
        '<div class="editor-media-info">' +
          '<strong>' + escapeHTML(item.name || 'Документ.pdf') + '</strong>' +
          '<span>PDF · ' + formatBytes(item.size) + '</span>' +
        '</div>' +
        '<button class="editor-media-remove" type="button" data-mu-media-remove="' + index + '" aria-label="Удалить файл ' + escapeHTML(item.name || '') + '">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>' +
        '</button>' +
      '</div>';
    }).join('');
    if (mediaEmpty) mediaEmpty.hidden = editorMedia.length > 0;
    if (fileUpload) fileUpload.classList.toggle('is-full', editorMedia.length >= (Media ? Media.MAX_FILES : 4));
    if (fileInput) fileInput.disabled = editorMedia.length >= (Media ? Media.MAX_FILES : 4);
  }

  async function addEditorPhotos(files) {
    const list = Array.from(files || []);
    if (!list.length || !Content || !Content.preparePhoto) return;
    setEditorError('');
    if (photoUpload) photoUpload.classList.add('is-busy');
    try {
      for (let index = 0; index < list.length; index += 1) {
        if (editorPhotos.length >= MAX_PHOTOS) {
          setEditorError('Можно добавить не больше ' + MAX_PHOTOS + ' фотографий.');
          break;
        }
        const photo = await Content.preparePhoto(list[index]);
        editorPhotos.push(photo);
        renderEditorPhotos();
      }
    } catch (error) {
      setEditorError(error && error.message ? error.message : 'Не удалось загрузить фотографию.');
    } finally {
      if (photoUpload) photoUpload.classList.remove('is-busy');
      if (photoInput) photoInput.value = '';
    }
  }

  async function addEditorMedia(files) {
    const list = Array.from(files || []);
    if (!list.length || !Media) return;
    setEditorError('');
    if (fileUpload) fileUpload.classList.add('is-busy');
    try {
      for (let index = 0; index < list.length; index += 1) {
        if (editorMedia.length >= Media.MAX_FILES) {
          setEditorError('Можно добавить не больше ' + Media.MAX_FILES + ' документов.');
          break;
        }
        const file = list[index];
        if (!/^application\/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name || '')) {
          setEditorError('Можно прикрепить только PDF-документ.');
          continue;
        }
        const meta = await Media.put(file);
        editorMedia.push(meta);
        renderEditorMedia();
      }
    } catch (error) {
      setEditorError(error && error.message ? error.message : 'Не удалось загрузить документ.');
    } finally {
      if (fileUpload) fileUpload.classList.remove('is-busy');
      if (fileInput) fileInput.value = '';
    }
  }

  function removeEditorPhoto(index) {
    if (index < 0 || index >= editorPhotos.length) return;
    editorPhotos.splice(index, 1);
    renderEditorPhotos();
  }

  function removeEditorMedia(index) {
    const item = editorMedia[index];
    if (!item) return;
    editorMedia.splice(index, 1);
    if (Media && editorMediaOriginal.indexOf(item.id) === -1) {
      Media.remove(item.id).catch(function () {   });
    }
    renderEditorMedia();
  }

  function cleanupEditorMedia() {
    if (!Media) return;
    const keep = new Set(editorMedia.map(function (item) { return item.id; }));
    editorMediaOriginal.forEach(function (id) {
      if (!keep.has(id)) Media.remove(id).catch(function () {   });
    });
  }

  function extractYouTubeId(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    if (/^[A-Za-z0-9_-]{11}$/.test(raw)) return raw;
    const patterns = [
      /\/embed\/([A-Za-z0-9_-]{11})/,
      /[?&]v=([A-Za-z0-9_-]{11})/,
      /youtu\.be\/([A-Za-z0-9_-]{11})/
    ];
    for (let i = 0; i < patterns.length; i += 1) {
      const match = raw.match(patterns[i]);
      if (match) return match[1];
    }
    return '';
  }

  function readVideoOverrides() {
    let stored = {};
    try {
      stored = JSON.parse(window.localStorage.getItem(VIDEO_KEY) || '{}');
    } catch (error) {
      stored = {};
    }
    return stored && typeof stored === 'object' ? stored : {};
  }

  function writeVideoOverrides(map) {
    try { window.localStorage.setItem(VIDEO_KEY, JSON.stringify(map)); } catch (error) {   }
  }

  function videoItems() {
    const overrides = readVideoOverrides();
    return BASE_VIDEOS.map(function (video) {
      return Object.assign({}, video, overrides[video.id] || {});
    });
  }

  function applyVideoCards() {
    if (!videoGrid) return;
    videoItems().forEach(function (video) {
      const card = document.getElementById(video.id);
      if (!card) return;
      const iframe = card.querySelector('iframe');
      if (iframe) {
        const src = 'https://www.youtube-nocookie.com/embed/' + video.youtube;
        if (iframe.getAttribute('src') !== src) iframe.setAttribute('src', src);
        iframe.setAttribute('title', video.title);
      }
      const heading = card.querySelector('h3');
      if (heading) heading.textContent = video.title;
      const caption = card.querySelector('p');
      if (caption) caption.textContent = video.desc || '';
    });
  }

  function ensureVideoEditButtons() {
    if (!videoGrid) return;
    videoItems().forEach(function (video) {
      const card = document.getElementById(video.id);
      if (!card) return;
      let button = card.querySelector('[data-edit-video]');
      if (isAdmin) {
        if (!button) {
          button = document.createElement('button');
          button.type = 'button';
          button.className = 'mu-video-edit is-icon-only pencil-btn';
          button.setAttribute('data-edit-video', video.id);
          button.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-edit"/></svg>';
          button.title = 'Редактировать';
          card.appendChild(button);
        }
        button.setAttribute('aria-label', 'Редактировать: ' + video.title);
      } else if (button) {
        button.remove();
      }
    });
  }

  function editorValues(kind, recordId) {
    if (kind === 'video') {
      const video = videoItems().find(function (entry) { return entry.id === recordId; });
      if (!video) return null;
      return { title: video.title, youtube: video.youtube, desc: video.desc || '' };
    }
    const item = recordId ? items.find(function (entry) { return slugOf(entry) === recordId; }) : null;
    if (recordId && !item) return null;
    return {
      name: item ? item.name || '' : '',
      label: item ? item.label || '' : '',
      alt: item ? item.alt || '' : '',
      cover: item ? item.cover || '' : '',
      gallery: item ? (item.gallery || []).join('\n') : '',
      excerpt: item ? item.excerpt || '' : '',
      text: item ? item.text || '' : ''
    };
  }

  function openEditor(kind, recordId) {
    if (!isAdmin || !editorModal || !Content) return;
    const values = editorValues(kind, recordId);
    if (!values) return;
    editorKind = kind;
    editorRecordId = recordId || '';
    editorLastFocus = document.activeElement;
    const isNew = kind === 'exhibit' && !editorRecordId;
    const item = editorRecordId
      ? items.find(function (entry) { return slugOf(entry) === editorRecordId; })
      : null;
    editorPhotos = item
      ? [item.cover].concat(Array.isArray(item.gallery) ? item.gallery : []).filter(Boolean)
      : [];
    editorMedia = item && Array.isArray(item.media)
      ? item.media.filter(function (file) { return file && file.id; }).slice()
      : [];
    editorMediaOriginal = editorMedia.map(function (file) { return file.id; });
    editorSaved = false;
    renderEditorPhotos();
    renderEditorMedia();
    editorHeading.textContent = kind === 'video'
      ? 'Редактировать видео'
      : (isNew ? 'Добавить запись' : 'Редактировать запись');
    if (editorEyebrow) editorEyebrow.textContent = 'Админ-панель';
    if (editorIntro) {
      editorIntro.textContent = kind === 'video'
        ? 'Название, подпись и ссылка обновятся на странице музея.'
        : (isNew
            ? 'Заполните карточку — новая запись сразу появится в каталоге музея.'
            : 'Изменения сохранятся в этом браузере и сразу появятся в каталоге музея.');
    }
    if (editorDelete) {
      editorDelete.textContent = kind === 'video' ? 'Сбросить' : 'Удалить';
      editorDelete.hidden = isNew;
    }
    if (editorSubmit) {
      delete editorSubmit.dataset.original;
      editorSubmit.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>' +
        (isNew ? ' Создать запись' : ' Сохранить');
    }
    editorFields.innerHTML = (kind === 'video' ? VIDEO_FIELDS : EXHIBIT_FIELDS).map(function (field) {
      return fieldMarkup(field, values[field.name]);
    }).join('');
    if (editorError) editorError.hidden = true;
    editorModal.hidden = false;
    syncScrollLock();
    window.setTimeout(function () {
      const first = editorFields.querySelector('input, textarea');
      if (first) first.focus({ preventScroll: true });
    }, 40);
  }

  function closeEditor() {
    if (!editorModal || editorModal.hidden) return;
    if (!editorSaved) cleanupEditorMedia();
    editorModal.hidden = true;
    editorKind = '';
    editorRecordId = '';
    editorPhotos = [];
    editorMedia = [];
    editorMediaOriginal = [];
    editorSaved = false;
    syncScrollLock();
    if (editorLastFocus && document.contains(editorLastFocus)) {
      window.setTimeout(function () { editorLastFocus.focus({ preventScroll: true }); }, 30);
    }
  }

  function setEditorError(message) {
    if (!editorError) return;
    editorError.textContent = message;
    editorError.hidden = !message;
  }

  function fieldValues() {
    const values = {};
    if (!editorFields) return values;
    Array.prototype.forEach.call(editorFields.querySelectorAll('[data-field]'), function (input) {
      values[input.getAttribute('data-field')] = input.value;
    });
    return values;
  }

  function buildExhibitPatch(read) {
    const name = String(read.name || '').trim();
    if (name.length < 2) throw new Error('Укажите название.');
    const cover = editorPhotos[0] || '';
    const gallery = editorPhotos.slice(1);
    const text = plainTextToHTML(read.text);
    let excerpt = String(read.excerpt || '').trim();
    if (!excerpt) {
      const flat = String(text).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      excerpt = flat.length > 180 ? flat.slice(0, 177).replace(/\s+\S*$/, '') + '…' : flat;
    }
    return {
      name: name,
      label: cleanLabel(read.label),
      alt: String(read.alt || '').trim() || name,
      cover: cover,
      gallery: gallery,
      media: editorMedia.map(function (file) {
        return {
          id: file.id,
          kind: 'pdf',
          name: file.name || 'Документ.pdf',
          size: Number(file.size) || 0,
          type: file.type || 'application/pdf'
        };
      }),
      excerpt: excerpt,
      text: text,
      photoCount: (cover ? 1 : 0) + gallery.length
    };
  }

  function buildVideoPatch(read) {
    const title = String(read.title || '').trim();
    if (title.length < 2) throw new Error('Укажите название видео.');
    const youtube = extractYouTubeId(read.youtube);
    if (!youtube) throw new Error('Укажите код или ссылку YouTube.');
    return { title: title, youtube: youtube, desc: String(read.desc || '').trim() };
  }

  function saveEditor(event) {
    event.preventDefault();
    if (!isAdmin || !editorKind || !Content) return;
    setEditorError('');
    const read = fieldValues();

    try {
      if (editorKind === 'video') {
        const patch = buildVideoPatch(read);
        const overrides = readVideoOverrides();
        overrides[editorRecordId] = patch;
        writeVideoOverrides(overrides);
        applyVideoCards();
        ensureVideoEditButtons();
        showToast('Видео обновлено', patch.title);
        closeEditor();
        return;
      }

      const patch = buildExhibitPatch(read);
      const item = editorRecordId ? items.find(function (entry) { return slugOf(entry) === editorRecordId; }) : null;
      if (editorRecordId && !item) throw new Error('Запись не найдена.');
      Content.saveMuseumItem(patch, item ? item.id : undefined);
      cleanupEditorMedia();
      editorSaved = true;
      renderCatalog();
      if (currentSlug) {
        const index = items.findIndex(function (entry) { return slugOf(entry) === currentSlug; });
        if (index !== -1) renderDetail(index);
      }
      showToast(item ? 'Запись обновлена' : 'Запись добавлена', patch.name);
      closeEditor();
    } catch (error) {
      setEditorError(error.message || 'Не удалось сохранить изменения.');
    }
  }

  function deleteEditorRecord() {
    if (!isAdmin || !editorKind || !Content) return;

    if (editorKind === 'video') {
      const overrides = readVideoOverrides();
      delete overrides[editorRecordId];
      writeVideoOverrides(overrides);
      applyVideoCards();
      ensureVideoEditButtons();
      closeEditor();
      showToast('Изменения видео сброшены');
      return;
    }

    const item = items.find(function (entry) { return slugOf(entry) === editorRecordId; });
    if (!item) return;
    if (!window.confirm('Удалить «' + item.name + '»? Запись исчезнет из музея в этом браузере.')) return;

    Content.removeMuseumItem(item.id);
    if (Media && Array.isArray(item.media)) {
      item.media.forEach(function (file) {
        if (file && file.id) Media.remove(file.id).catch(function () {   });
      });
    }
    editorSaved = true;
    if (currentSlug === editorRecordId) closeDetail();
    renderCatalog();
    closeEditor();
    showToast('Запись удалена', item.name);
  }

  if (editorForm) editorForm.addEventListener('submit', saveEditor);
  if (editorDelete) editorDelete.addEventListener('click', deleteEditorRecord);
  if (addButton) addButton.addEventListener('click', function () { openEditor('exhibit', ''); });

  if (photoInput) {
    photoInput.addEventListener('change', function () { addEditorPhotos(photoInput.files); });
  }
  if (fileInput) {
    fileInput.addEventListener('change', function () { addEditorMedia(fileInput.files); });
  }
  if (photoGrid) {
    photoGrid.addEventListener('click', function (event) {
      const cover = event.target.closest('[data-mu-photo-cover]');
      if (cover) {
        const index = Number(cover.getAttribute('data-mu-photo-cover'));
        if (index > 0 && index < editorPhotos.length) {
          const picked = editorPhotos.splice(index, 1)[0];
          editorPhotos.unshift(picked);
          renderEditorPhotos();
        }
        return;
      }
      const remove = event.target.closest('[data-mu-photo-remove]');
      if (remove) removeEditorPhoto(Number(remove.getAttribute('data-mu-photo-remove')));
    });
  }
  if (mediaList) {
    mediaList.addEventListener('click', function (event) {
      const remove = event.target.closest('[data-mu-media-remove]');
      if (remove) removeEditorMedia(Number(remove.getAttribute('data-mu-media-remove')));
    });
  }

  document.addEventListener('click', function (event) {
    const exhibitEdit = event.target.closest('[data-edit-exhibit]');
    if (exhibitEdit) {
      event.preventDefault();
      openEditor('exhibit', exhibitEdit.getAttribute('data-edit-exhibit'));
      return;
    }
    const videoEdit = event.target.closest('[data-edit-video]');
    if (videoEdit) {
      event.preventDefault();
      openEditor('video', videoEdit.getAttribute('data-edit-video'));
      return;
    }
    if (event.target.closest('[data-mu-close]')) {
      event.preventDefault();
      closeEditor();
    }
  });

  function refreshAdminUI() {
    if (addButton) addButton.hidden = !isAdmin;
    renderCatalog();
    if (currentSlug) {
      const index = items.findIndex(function (entry) { return slugOf(entry) === currentSlug; });
      if (index !== -1) renderDetail(index);
    }
    ensureVideoEditButtons();
  }

  function setAdmin(value) {
    const next = Boolean(value);
    if (next === isAdmin) {
      ensureVideoEditButtons();
      return;
    }
    isAdmin = next;
    refreshAdminUI();
  }

   

  function closeLightbox() {
    if (!lightbox || lightbox.hidden) return;
    lightbox.hidden = true;
    if (lightboxImage) {
      lightboxImage.src = '';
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

   

  function trapModalFocus(event) {
    if (!modal || modal.hidden) return;
    const panel = document.getElementById('mu-modal-panel');
    if (!panel) return;
    const focusable = Array.from(panel.querySelectorAll('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'))
      .filter(function (node) { return node.offsetParent !== null || node === document.activeElement; });
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function trapEditorFocus(event) {
    if (!editorModal || editorModal.hidden) return;
    const panel = editorModal.querySelector('.modal-shell');
    if (!panel) return;
    const focusable = Array.from(panel.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'))
      .filter(function (node) { return node.offsetParent !== null || node === document.activeElement; });
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  document.addEventListener('keydown', function (event) {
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
      return;
    }
    if (event.key === 'Tab') {
      if (editorModal && !editorModal.hidden) trapEditorFocus(event);
      else trapModalFocus(event);
    }
    if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && modal && !modal.hidden &&
        !(lightbox && !lightbox.hidden) && !(editorModal && !editorModal.hidden)) {
      if (event.target.closest('input, textarea, select')) return;
      event.preventDefault();
      navigateDetail(event.key === 'ArrowLeft' ? -1 : 1);
    }
  });

   

  renderCatalog();
  applyVideoCards();
  ensureVideoEditButtons();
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
      Store.onChange(function (user) {
        setAdmin(user && user.isAdmin);
      });
    }
  }

  const yearNode = document.getElementById('current-year');
  if (yearNode) yearNode.textContent = String(new Date().getFullYear());
}());
