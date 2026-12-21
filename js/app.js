(function () {
  'use strict';

  const Store = window.DivizionStore;
  const DATA = window.DIVIZION;
  const Content = window.DivizionContent || null;
  const Media = window.DivizionMedia || null;
  if (!Store || !DATA) return;

  const $ = function (selector, root) { return (root || document).querySelector(selector); };
  const $$ = function (selector, root) { return Array.from((root || document).querySelectorAll(selector)); };

  const state = {
    filter: 'all',
    query: '',
    user: null,
    activeArticle: null,
    authTab: 'login',
    pendingAction: null,
    callsignTab: 'all',
    callsignQuery: '',
    callsignSortKey: 'siteDate',
    callsignSortDir: 'desc',
    callsignEditMode: false,
    recordsTab: 'news',
    recordsQuery: '',
    registeredQuery: '',
    recordEditorKind: null,
    recordEditorId: null,
    userEditorEmail: null,
    editorArticleId: null,
    editorPhotos: [],
    editorMedia: [],
    editorFolder: '',
    editorMediaNew: [],
    editorMediaRemoved: [],
    editorMediaUploads: [],
    editorUploadToken: 0,
    editorSaving: false,
    cardEditorEmail: null,
    

    cardEditorAccount: '',
    cardEditorKey: '',
    cardEditorCard: null,
    cardPhotoBlob: null,
    cardPhotoRemoved: false,
    cardEditorBusy: false,
    cardQuery: '',
    cardAccountOnly: false,
    profilePhoto: ''
  };

  let cardSearchTimer = 0;

  let overlayStack = [];
  let lastFocusedOutside = null;

  const els = {};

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

  function categoryLabel(key) {
    return (DATA.categories[key] && DATA.categories[key].label) || key;
  }

   
  const NEWS_SECTION_LABELS = {
    news: 'Новости',
    home: 'Главная',
    about: 'О клубе',
    museum: 'Музей',
    zhzl: 'ЖЗЛ',
    frequencies: 'Частоты',
    callsigns: 'Позывные',
    join: 'Вступить'
  };

  function sectionLabel(key) {
    return NEWS_SECTION_LABELS[key] || NEWS_SECTION_LABELS.news;
  }

  function articleSection(article) {
    return sectionLabel(article && article.section);
  }

  function isAdmin() {
    return Boolean(state.user && state.user.isAdmin);
  }

  function isLeader() {
    return Boolean(state.user && state.user.isLeader);
  }

  function isEditor() {
    return Boolean(state.user && state.user.isEditor);
  }

   
  function canEditNews() {
    return isAdmin() || isLeader() || isEditor();
  }

   
  function isCallsignsEditor() {
    return Boolean(state.user && (state.user.isAdmin || state.user.isCallsignsEditor));
  }

  function canManageRegistry() {
    return isCallsignsEditor();
  }

   
  function canCreateContent() {
    return canEditNews();
  }

  function roleLabelFor(user) {
    if (!user) return '';
    if (user.isAdmin) return 'Администратор';
    if (user.isLeader) return 'Руководитель клуба';
    if (user.isEditor) return 'Редактор новостей';
    if (user.isCallsignsEditor) return 'Редактор базы позывных';
    if (user.role === 'site') return 'Пользователь сайта';
    return '';
  }

  function findArticle(id) {
    return DATA.news.find(function (item) { return item.id === id; });
  }

  function findEvent(id) {
    return DATA.events.find(function (item) { return item.id === id; });
  }

  function archivePath() {
    return window.location.pathname + window.location.search;
  }

  function setHash(id) {
    if (!window.history || !window.history.replaceState) return;
    try { window.history.replaceState(null, '', '#article-' + id); } catch (error) {   }
  }

  function clearHash() {
    if (!window.history || !window.history.replaceState) return;
    if (String(window.location.hash).indexOf('#article-') === 0) {
      try { window.history.replaceState(null, '', archivePath()); } catch (error) {   }
    }
  }

   

  function showOverlay(element, focusSelector) {
    if (!element) return;
    element.__lastFocus = document.activeElement;
    element.hidden = false;
    if (overlayStack.indexOf(element) === -1) overlayStack.push(element);
    document.body.classList.add('no-scroll');
    const focusTarget = focusSelector ? element.querySelector(focusSelector) : element.querySelector('button, input, textarea, [href]');
    window.setTimeout(function () {
      if (focusTarget && document.contains(focusTarget)) focusTarget.focus({ preventScroll: true });
    }, 50);
  }

  function hideOverlay(element) {
    if (!element || element.hidden) return;
    element.hidden = true;
    overlayStack = overlayStack.filter(function (item) { return item !== element; });
    if (!overlayStack.length) document.body.classList.remove('no-scroll');

    if (element === els.authModal) {
      state.pendingAction = null;
      els.authContext.hidden = true;
      clearFormError(els.loginError);
    }
    if (element === els.articleModal) {
      if (els.photoLightbox && !els.photoLightbox.hidden) hideOverlay(els.photoLightbox);
      state.activeArticle = null;
      clearHash();
    }
    if (element === els.photoLightbox) {
      photoLightboxState.list = [];
      photoLightboxState.index = 0;
      if (els.photoLightboxImg) {
        els.photoLightboxImg.removeAttribute('src');
        els.photoLightboxImg.alt = '';
      }
    }
    if (element === els.newsEditorModal && !state.editorSaving) {
      cleanupEditorMedia();
    }
    if (element === els.visitModal && els.visitFrame) {
      els.visitFrame.src = 'about:blank';
      if (els.visitShare) els.visitShare.hidden = true;
      

      if (cardSlugFromHash()) window.location.hash = 'users';
    }
    const back = element.__lastFocus;
    if (back && document.contains(back) && !back.closest('[hidden]')) {
      window.setTimeout(function () { back.focus({ preventScroll: true }); }, 30);
    }
  }

  function closeTopOverlay() {
    const top = overlayStack[overlayStack.length - 1];
    if (top) hideOverlay(top);
  }

   
  function openVisitModal(url, label, card) {
    const avatar = String(label || '').trim();
    if (!url) return;
    if (!els.visitModal || !els.visitFrame) {
      window.open(url, '_blank', 'noopener');
      return;
    }
    if (els.visitTitle) {
      els.visitTitle.textContent = avatar ? 'Визитка: ' + avatar : 'Визитка участника';
    }
    els.visitFrame.title = avatar ? 'Визитка ' + avatar : 'Визитка участника';
    els.visitFrame.src = url;
    

    if (els.visitShare) {
      els.visitShare.hidden = !(card && state.user && cardBelongsToUser(card));
    }
    showOverlay(els.visitModal, '[data-visit-close]');
  }

  function closeVisitModal() {
    hideOverlay(els.visitModal);
  }

  function trapFocus(event) {
    const top = overlayStack[overlayStack.length - 1];
    if (!top) return;
    const focusable = $$('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', top)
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

   

  function showToast(title, text, type) {
    const stack = els.toastStack;
    if (!stack) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    const icon = type === 'info' ? 'i-wave' : 'i-check';
    toast.innerHTML =
      '<span class="toast-icon"><svg class="icon" aria-hidden="true"><use href="#' + icon + '"/></svg></span>' +
      '<div><strong>' + escapeHTML(title) + '</strong>' +
      (text ? '<span>' + escapeHTML(text) + '</span>' : '') + '</div>';
    stack.appendChild(toast);
    while (stack.children.length > 3) stack.removeChild(stack.firstElementChild);
    window.setTimeout(function () {
      toast.classList.add('is-leaving');
      window.setTimeout(function () { toast.remove(); }, 280);
    }, 4300);
  }

   

  function showFormError(element, message) {
    if (!element) return;
    element.textContent = message;
    element.hidden = false;
  }

  function clearFormError(element) {
    if (!element) return;
    element.textContent = '';
    element.hidden = true;
  }

  function setBusy(button, busy, label) {
    if (!button) return;
    if (busy) {
      if (!button.dataset.original) button.dataset.original = button.innerHTML;
      button.disabled = true;
      button.textContent = label || 'Подождите…';
    } else {
      button.disabled = false;
      if (button.dataset.original) button.innerHTML = button.dataset.original;
    }
  }

  function validEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

   
  function validLogin(value) {
    const text = String(value || '').trim();
    if (!text) return false;
    if (text.indexOf('@') !== -1) return validEmail(text);
    return /^[A-Za-z0-9._+-]{2,64}$/.test(text);
  }

   

  function openAuth(tab, context, pendingAction) {
    if (state.user) {
      if (canManageRegistry()) openOwnMemberCard();
      else openProfile();
      return;
    }
    state.pendingAction = typeof pendingAction === 'function' ? pendingAction : null;
    if (context) {
      els.authContext.textContent = context;
      els.authContext.hidden = false;
    } else {
      els.authContext.hidden = true;
    }
    setAuthTab(tab || 'login');
    showOverlay(els.authModal, '#login-email');
  }

  function setAuthTab(tab) {
    state.authTab = tab;
    $$('[data-pane]').forEach(function (pane) {
      pane.hidden = pane.dataset.pane !== tab;
    });
    clearFormError(els.loginError);
  }

  function finishAuth(user) {
    /* Служебные модалки приходят с сервера только вошедшим. Если вход
       выполнен на странице, открытой гостем, перезагружаем её, иначе
       редакторы останутся без разметки. */
    if (!document.getElementById('user-editor-modal') &&
        (user.isAdmin || user.isLeader || user.isEditor || user.isCallsignsEditor || user.role === 'site')) {
      try { window.location.reload(); } catch (error) { }
      return;
    }
    const pending = state.pendingAction;
    state.pendingAction = null;
    hideOverlay(els.authModal);
    els.loginForm.reset();
    showToast('Вы на связи', 'Добро пожаловать, ' + user.name + '!');
    if (pending) window.setTimeout(pending, 260);
  }

  async function handleLoginSubmit(event) {
    event.preventDefault();
    clearFormError(els.loginError);
    const identifier = els.loginEmail.value.trim();
    const password = els.loginPassword.value;
    if (!validLogin(identifier)) {
      showFormError(els.loginError, 'Введите логин, позывной или email.');
      els.loginEmail.focus();
      return;
    }
    if (!password) {
      showFormError(els.loginError, 'Введите пароль.');
      els.loginPassword.focus();
      return;
    }
    setBusy(els.loginSubmit, true, 'Входим…');
    try {
      const user = await Store.login(identifier, password, els.loginRemember.checked);
      finishAuth(user);
    } catch (error) {
      showFormError(els.loginError, error.message || 'Не удалось войти. Попробуйте ещё раз.');
    } finally {
      setBusy(els.loginSubmit, false);
    }
  }

  function requireAuth(message, action) {
    if (state.user) {
      action(state.user);
      return;
    }
    openAuth('login', message, function () {
      const user = Store.getUser();
      if (user) action(user);
    });
  }

  function renderAuthState() {
    const user = state.user;
    if (els.loginBtn) els.loginBtn.hidden = Boolean(user);
    if (els.userChip) {
      els.userChip.hidden = !user;
      els.userChip.classList.toggle('user-chip--admin', Boolean(user && user.isAdmin));
    }
    if (els.mobileAuthBtn) {
      els.mobileAuthBtn.textContent = user ? 'Личный кабинет' : 'Войти в клуб';
    }
    if (els.dropdownRole) {
      const roleLabel = roleLabelFor(user);
      els.dropdownRole.hidden = !roleLabel;
      els.dropdownRole.textContent = roleLabel;
    }
    if (!user) {
      els.userDropdown.hidden = true;
      return;
    }
    paintHeaderAvatar(user);
    els.headerAvatar.hidden = Boolean(user.isAdmin);
    els.headerName.textContent = user.isAdmin ? 'Администратор' : user.name.split(' ')[0];
    els.dropdownName.textContent = user.name;
    els.dropdownCall.textContent = user.callsign || 'Позывной не указан';
    els.dropdownCall.classList.toggle('is-staff', Boolean(user.isAdmin || user.isLeader));
  }

  function handleAuthChange(user) {
    state.user = user;
    if (!user) state.profilePhoto = '';
    syncThemeForUser(user);
    applyRadioPrefs(user);
    if (state.activeArticle) {
      const active = findArticle(state.activeArticle);
      const lostAccess = active && (
        (!user && (active.membersOnly || active.leadersOnly)) ||
        (active.leadersOnly && user && !user.isLeader)
      );
      if (lostAccess) hideOverlay(els.articleModal);
    }
    if (!isAdmin()) {
      if (els.newsEditorModal && !els.newsEditorModal.hidden) hideOverlay(els.newsEditorModal);
      if (els.callsignEditorModal && !els.callsignEditorModal.hidden) hideOverlay(els.callsignEditorModal);
      if (els.recordEditorModal && !els.recordEditorModal.hidden) hideOverlay(els.recordEditorModal);
      if (els.userEditorModal && !els.userEditorModal.hidden) hideOverlay(els.userEditorModal);
      if (els.recordsModal && !els.recordsModal.hidden) hideOverlay(els.recordsModal);
    }
    renderAuthState();
    renderAdminUI();
    scheduleHeaderFit();
    renderNews();
    renderEvents();
    loadCallsignCards(true);
    initCallsigns();
     
    if (!user && currentView() === 'callsigns') applyView();
    if (currentView() === 'users') renderCards();
    if (state.activeArticle) refreshArticle(state.activeArticle);
    if (user) {
      renderProfile();
      

      refreshProfilePhoto();
    } else if (!els.profileDrawer.hidden) {
      hideOverlay(els.profileDrawer);
    }
  }

   

  function openProfile() {
    if (!state.user) {
      openAuth('login');
      return;
    }
    renderProfile();
    refreshProfilePhoto();
    showOverlay(els.profileDrawer, '.drawer-top .icon-btn');
  }

   
  function paintHeaderAvatar(user) {
    const el = els.headerAvatar;
    if (!el) return;
    const photo = state.profilePhoto || '';
    el.style.setProperty('--av', user.color);
    el.classList.toggle('avatar--photo', Boolean(photo));
    el.textContent = '';
    if (!photo) {
      el.textContent = user.initials;
      return;
    }
    const img = document.createElement('img');
    img.className = 'avatar-img';
    img.alt = '';
    img.src = photo;
    img.addEventListener('error', function () {
      img.remove();
      el.classList.remove('avatar--photo');
      el.textContent = user.initials;
    });
    el.appendChild(img);
  }

   
  function paintProfileAvatar(user) {
    const el = els.profileAvatar;
    if (!el) return;
    const photo = state.profilePhoto || '';
    el.style.setProperty('--av', user.color);
    el.classList.toggle('avatar--photo', Boolean(photo));
    el.textContent = '';
    if (!photo) {
      el.textContent = user.initials;
      return;
    }
    const img = document.createElement('img');
    img.className = 'avatar-img';
    img.alt = '';
    img.src = photo;
    img.addEventListener('error', function () {
      img.remove();
      el.classList.remove('avatar--photo');
      el.textContent = user.initials;
    });
    el.appendChild(img);
  }

  async function refreshProfilePhoto() {
    const user = state.user;
    if (!user || !user.email || !Store || !Store.getCard) {
      state.profilePhoto = '';
      return;
    }
    try {
      const result = await Store.getCard(user.email);
      const card = result && result.card;
      state.profilePhoto = card ? cardPhotoSource(card) : '';
    } catch (error) {
      state.profilePhoto = '';
    }
    if (state.user === user) renderProfile();
  }

  function renderProfile() {
    const user = state.user;
    if (!user) return;
    paintProfileAvatar(user);
     
    paintHeaderAvatar(user);
    els.profileName.textContent = user.name;
    els.profileCall.textContent = user.callsign || 'Позывной не указан';
    els.profileCall.classList.toggle('is-staff', Boolean(user.isAdmin || user.isLeader));
    els.profileEmail.textContent = user.email;
    if (els.profilePhotoLabel) {
      els.profilePhotoLabel.textContent = state.profilePhoto ? 'Сменить аватарку' : 'Загрузить аватарку';
    }
    if (els.profilePhotoRemove) els.profilePhotoRemove.hidden = !state.profilePhoto;
    if (els.profileCardBtn) els.profileCardBtn.hidden = !canManageRegistry();
    if (els.profileAuth) els.profileAuth.hidden = !(Store && Store.isRemote && Store.isRemote());
    if (els.profileRole) {
      const roleLabel = roleLabelFor(user);
      els.profileRole.hidden = !roleLabel;
      els.profileRole.textContent = roleLabel;
    }

  }

  

  function handleProfilePhotoPick() {
    if (!els.profilePhotoInput) return;
    els.profilePhotoInput.value = '';
    els.profilePhotoInput.click();
  }

  async function handleProfilePhotoChange() {
    const file = els.profilePhotoInput && els.profilePhotoInput.files
      ? els.profilePhotoInput.files[0]
      : null;
    if (!file || !state.user) return;
    clearFormError(els.profilePhotoError);
    if (els.profilePhotoUpload) els.profilePhotoUpload.disabled = true;
    try {
      const prepared = await Store.prepareCardPhoto(file);
      const card = await Store.uploadCardPhoto(state.user.email, prepared.blob);
      state.profilePhoto = card ? cardPhotoSource(card) : '';
      renderProfile();
      showToast('Аватарка обновлена', 'Фото 200×200, ' + Math.max(1, Math.round(prepared.size / 1024)) + ' КБ.', 'info');
    } catch (error) {
      showFormError(els.profilePhotoError, error.message || 'Не удалось загрузить аватарку.');
    } finally {
      if (els.profilePhotoUpload) els.profilePhotoUpload.disabled = false;
      if (els.profilePhotoInput) els.profilePhotoInput.value = '';
    }
  }

  async function handleProfilePhotoRemove() {
    if (!state.user) return;
    if (!window.confirm('Убрать аватарку? Вместо фото останутся инициалы.')) return;
    clearFormError(els.profilePhotoError);
    if (els.profilePhotoRemove) els.profilePhotoRemove.disabled = true;
    try {
      await Store.removeCardPhoto(state.user.email);
      state.profilePhoto = '';
      renderProfile();
      showToast('Аватарка убрана', 'Вернулись инициалы.', 'info');
    } catch (error) {
      showFormError(els.profilePhotoError, error.message || 'Не удалось убрать аватарку.');
    } finally {
      if (els.profilePhotoRemove) els.profilePhotoRemove.disabled = false;
    }
  }

  

  async function handleProfileEmailSubmit(event) {
    event.preventDefault();
    if (!els.profileEmailForm || !Store) return;
    clearFormError(els.profileEmailError);
    const email = els.profileNewEmail.value.trim();
    const password = els.profileEmailPassword.value;
    if (!email) {
      showFormError(els.profileEmailError, 'Укажите новый почтовый ящик.');
      return;
    }
    if (!password) {
      showFormError(els.profileEmailError, 'Введите текущий пароль.');
      return;
    }
    setBusy(els.profileEmailSubmit, true, 'Меняем…');
    try {
      const result = await Store.changeOwnEmail(password, email);
      els.profileEmailForm.reset();
      renderProfile();
      showToast('Почта изменена', 'Теперь вход по адресу ' + ((result && result.email) || email) + '.', 'info');
    } catch (error) {
      showFormError(els.profileEmailError, error.message || 'Не удалось сменить почту.');
    } finally {
      setBusy(els.profileEmailSubmit, false);
    }
  }

   
  async function handleProfilePasswordSubmit(event) {
    event.preventDefault();
    if (!els.profilePasswordForm || !Store) return;
    clearFormError(els.profilePasswordError);
    const current = els.profilePasswordCurrent.value;
    const next = els.profilePasswordNew.value;
    const repeat = els.profilePasswordRepeat.value;
    if (!current) {
      showFormError(els.profilePasswordError, 'Введите текущий пароль.');
      return;
    }
    if (!next) {
      showFormError(els.profilePasswordError, 'Придумайте новый пароль.');
      return;
    }
    const names = window.DivizionNames;
    const issue = names && typeof names.passwordProblem === 'function'
      ? names.passwordProblem(next, {
        login: state.user.login,
        email: state.user.email,
        callsign: state.user.callsign,
        name: state.user.name
      })
      : '';
    if (issue) {
      showFormError(els.profilePasswordError, issue);
      return;
    }
    if (next !== repeat) {
      showFormError(els.profilePasswordError, 'Пароли не совпадают.');
      return;
    }
    if (next === current) {
      showFormError(els.profilePasswordError, 'Новый пароль совпадает с текущим. Придумайте другой.');
      return;
    }
    setBusy(els.profilePasswordSubmit, true, 'Сохраняем…');
    try {
      await Store.changeOwnPassword(current, next);
      els.profilePasswordForm.reset();
      showToast('Пароль изменён', 'Запомните новый пароль — он понадобится при следующем входе.', 'info');
    } catch (error) {
      showFormError(els.profilePasswordError, error.message || 'Не удалось сменить пароль.');
    } finally {
      setBusy(els.profilePasswordSubmit, false);
    }
  }

   

  function articleNumber(article) {
    const index = DATA.news.findIndex(function (item) { return item.id === article.id; });
    return String(index + 1).padStart(3, '0');
  }

  function likeCount(article) {
    return (Number(article.likes) || 0) + Store.getLikeUsers(article.id).length;
  }

  function isLiked(article) {
    return Boolean(state.user) && Store.isLikedBy(state.user, article.id);
  }

  function isSaved(article) {
    return Boolean(state.user) && Store.isSaved(state.user.email, article.id);
  }

  function likeButton(article, variant) {
    const liked = isLiked(article);
    if (variant === 'action') {
      return '<button class="action-btn' + (liked ? ' is-active' : '') + '" type="button" data-like="' + article.id + '" aria-pressed="' + liked + '" aria-label="Отметить материал как понравившийся">' +
        '<svg class="icon" aria-hidden="true"><use href="#i-heart"/></svg>' +
        '<span data-like-count>' + likeCount(article) + '</span>' +
      '</button>';
    }
    return '<button class="art-btn' + (liked ? ' is-active' : '') + '" type="button" data-like="' + article.id + '" aria-pressed="' + liked + '" aria-label="Нравится">' +
      '<svg class="icon" aria-hidden="true"><use href="#i-heart"/></svg>' +
      '<span data-like-count>' + likeCount(article) + '</span>' +
    '</button>';
  }

  function saveButton(article, variant) {
    const saved = isSaved(article);
    if (variant === 'action') {
      return '<button class="action-btn' + (saved ? ' is-active' : '') + '" type="button" data-save="' + article.id + '" aria-pressed="' + saved + '" aria-label="Сохранить материал">' +
        '<svg class="icon" aria-hidden="true"><use href="#i-bookmark"/></svg>' +
        '<span class="save-label">' + (saved ? 'Сохранено' : 'Сохранить') + '</span>' +
      '</button>';
    }
    return '<button class="art-btn' + (saved ? ' is-active' : '') + '" type="button" data-save="' + article.id + '" aria-pressed="' + saved + '" aria-label="Сохранить материал">' +
      '<svg class="icon" aria-hidden="true"><use href="#i-bookmark"/></svg>' +
    '</button>';
  }

  function cardArt(article, extraClass) {
    const hasImage = Boolean(article.image);
    const hasVideo = Boolean(article.video) || articleMedia(article).some(function (item) { return item.kind === 'video'; });
    const classes = 'card-art' + (extraClass ? ' ' + extraClass : '') +
      (hasImage ? ' has-image' : '') + (hasVideo ? ' has-video' : '');
    const photoCount = article.images && article.images.length > 1
      ? '<span class="card-photo-count">' + article.images.length + ' фото</span>'
      : '';
    return '<div class="' + classes + '" style="--art:' + article.color + ';--art-2:' + article.color2 + '">' +
      (hasImage ? '<img class="card-photo" src="' + escapeHTML(article.image) + '" alt="" loading="lazy">' : '') +
      '<span class="art-code">LOG / ' + articleNumber(article) + '</span>' +
      '<span class="art-freq">DIVIZION</span>' +
      (hasImage || hasVideo ? '' : '<svg class="art-icon" aria-hidden="true"><use href="#' + article.art + '"/></svg>') +
      (hasVideo ? '<span class="card-play" aria-hidden="true"><svg class="icon"><use href="#i-play"/></svg></span>' : '') +
      '<span class="card-cat">' + categoryLabel(article.category) + '</span>' +
      photoCount +
      '<div class="card-art-actions">' +
        likeButton(article, 'art') +
        saveButton(article, 'art') +
      '</div>' +
    '</div>';
  }

  function editNewsButton(article, variant) {
    if (!canEditNews()) return '';
    const action = variant === 'action' ? ' action-btn admin-edit-btn--action' : '';
    return '<button class="admin-edit-btn is-icon-only pencil-btn' + action + '" type="button" data-edit-news="' + escapeHTML(article.id) + '" aria-label="Редактировать: ' + escapeHTML(article.title) + '" title="Редактировать">' +
      '<svg class="icon" aria-hidden="true"><use href="#i-edit"/></svg>' +
    '</button>';
  }

  function adminNewsBar(article) {
    return editNewsButton(article);
  }

  function articleCard(article) {
    const restricted = article.membersOnly || article.leadersOnly;
    let accessLabel = '';
    if (article.leadersOnly) {
      accessLabel = !state.user ? 'Только после входа' : state.user.isLeader ? 'Руководителям клуба' : 'Только для руководства';
    } else if (article.membersOnly) {
      accessLabel = state.user ? 'Для участников' : 'Только после входа';
    }
    const accessNote = restricted
      ? '<span class="card-access"><svg class="icon" aria-hidden="true"><use href="#i-lock"/></svg>' + accessLabel + '</span>'
      : '';
    let readLabel = 'Читать';
    if (article.leadersOnly && (!state.user || !state.user.isLeader)) {
      readLabel = state.user ? 'Закрыто' : 'Войти и читать';
    } else if (article.membersOnly && !state.user) {
      readLabel = 'Войти и читать';
    }
    return '<article class="news-card' + (restricted ? ' is-restricted' : '') + '" data-article-id="' + article.id + '" tabindex="0" role="link" aria-label="' + escapeHTML(article.title) + '">' +
      cardArt(article) +
      '<div class="card-body">' +
        '<div class="card-meta"><span class="card-section">' + escapeHTML(articleSection(article)) + '</span><time datetime="' + article.date + '">' + escapeHTML(article.dateLabel) + '</time></div>' +
        '<h3 class="card-title">' + escapeHTML(article.title) + '</h3>' +
        '<p class="card-excerpt">' + escapeHTML(article.excerpt) + '</p>' +
        '<div class="card-foot">' +
          accessNote +
          '<span class="read-link">' + readLabel + ' <svg class="icon" aria-hidden="true"><use href="#i-arrow"/></svg></span>' +
          adminNewsBar(article) +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function plainText(html) {
    return String(html || '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#0?39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }

  function filteredNews() {
    const query = state.query.trim().toLowerCase();
    return DATA.news.filter(function (article) {
      const categoryOk = state.filter === 'all' || article.category === state.filter;
      if (!categoryOk) return false;
      if (!query) return true;
      const bodyText = (article.body || []).map(function (block) {
        return block.text || (block.items ? block.items.join(' ') : '');
      }).join(' ');
      const haystack = [
        article.title,
        article.excerpt,
        bodyText,
        article.html ? plainText(article.html) : '',
        article.dateLabel,
        articleSection(article),
        categoryLabel(article.category),
        (article.media || []).map(function (item) { return item.name || ''; }).join(' ')
      ].join(' ').toLowerCase();
      return haystack.indexOf(query) !== -1;
    });
  }

  


  const NEWS_BATCH = 30;
  let newsMatches = [];
  let newsShown = 0;
  let newsMoreObserver = null;

  function syncNewsMore() {
    if (!els.newsMore) return;
    const left = newsMatches.length - newsShown;
    els.newsMore.hidden = left <= 0;
    els.newsMoreCount.textContent = left > 0 ? 'Показано ' + newsShown + ' из ' + newsMatches.length : '';
  }

  function appendNewsBatch(size) {
    if (newsShown >= newsMatches.length) return false;
    const next = Math.min(newsMatches.length, newsShown + size);
    let html = '';
    for (let i = newsShown; i < next; i += 1) html += articleCard(newsMatches[i]);
    els.newsGrid.insertAdjacentHTML('beforeend', html);
    newsShown = next;
    syncNewsMore();
    return true;
  }

  function renderNews() {
    newsMatches = filteredNews();
    newsShown = 0;
    els.newsGrid.innerHTML = '';
    els.newsEmpty.hidden = newsMatches.length > 0;
    els.newsGrid.hidden = newsMatches.length === 0;
    els.newsCount.textContent = newsMatches.length + ' ' + plural(newsMatches.length, ['материал', 'материала', 'материалов']);
    if (newsMatches.length) appendNewsBatch(NEWS_BATCH);
    else syncNewsMore();
  }

  function setupNewsMore() {
    if (!els.newsMore || !('IntersectionObserver' in window)) return;
    if (newsMoreObserver) return;
    newsMoreObserver = new IntersectionObserver(function (entries) {
      for (let i = 0; i < entries.length; i += 1) {
        if (entries[i].isIntersecting) {
          appendNewsBatch(NEWS_BATCH);
          break;
        }
      }
    }, { rootMargin: '600px 0px' });
    newsMoreObserver.observe(els.newsMore);
  }

  function updateLikeUI(articleId) {
    const article = findArticle(articleId);
    if (!article) return;
    const liked = isLiked(article);
    const count = likeCount(article);
    $$('[data-like]').filter(function (button) { return button.dataset.like === articleId; }).forEach(function (button) {
      button.classList.toggle('is-active', liked);
      button.setAttribute('aria-pressed', liked ? 'true' : 'false');
      const counter = button.querySelector('[data-like-count]');
      if (counter) counter.textContent = count;
    });
  }

  function updateSaveUI(articleId) {
    const article = findArticle(articleId);
    if (!article) return;
    const saved = isSaved(article);
    $$('[data-save]').filter(function (button) { return button.dataset.save === articleId; }).forEach(function (button) {
      button.classList.toggle('is-active', saved);
      button.setAttribute('aria-pressed', saved ? 'true' : 'false');
      const label = button.querySelector('.save-label');
      if (label) label.textContent = saved ? 'Сохранено' : 'Сохранить';
    });
  }

  function handleLike(articleId) {
    const article = findArticle(articleId);
    if (!article) return;
    requireAuth('Войдите, чтобы отметить материал. Это займёт пару секунд.', async function (user) {
      try {
        const result = await Store.toggleLikeAsync(user, articleId);
        updateLikeUI(articleId);
        refreshArticleLikes(article, result ? result.liked : isLiked(article));
        if (!els.profileDrawer.hidden) renderProfile();
      } catch (error) {
        showToast('Не удалось поставить отметку', error && error.message ? error.message : 'Попробуйте ещё раз.');
      }
    });
  }

  function handleSave(articleId) {
    const article = findArticle(articleId);
    if (!article) return;
    requireAuth('Войдите, чтобы сохранить материал в личный кабинет.', function (user) {
      const saved = Store.toggleSaved(user.email, articleId);
      updateSaveUI(articleId);
      if (!els.profileDrawer.hidden) renderProfile();
      showToast(saved ? 'Сохранено' : 'Удалено из сохранённого', saved ? 'Материал отмечен закладкой.' : article.title, 'info');
    });
  }

   

  function linkify(value) {
    const raw = String(value == null ? '' : value);
    const pattern = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|\b(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s<>"']*)?)/gi;
    let out = '';
    let last = 0;
    let match;
    while ((match = pattern.exec(raw)) !== null) {
      const token = match[0];
      let cut = token.length;
      while (cut > 0 && /[.,;:!?)]/.test(token.charAt(cut - 1))) cut -= 1;
      const link = token.slice(0, cut);
      const tail = token.slice(cut);
      out += escapeHTML(raw.slice(last, match.index));
      if (link) {
        const isEmail = link.indexOf('@') !== -1 && !/^https?:\/\//i.test(link) && !/^www\./i.test(link);
        const href = isEmail ? 'mailto:' + link : (/^https?:\/\//i.test(link) ? link : 'https://' + link);
        const external = isEmail ? '' : ' target="_blank" rel="noopener noreferrer"';
        out += '<a class="news-link" href="' + escapeHTML(href) + '"' + external + '>' + escapeHTML(link) + '</a>';
      }
      out += escapeHTML(tail);
      last = match.index + token.length;
    }
    out += escapeHTML(raw.slice(last));
    return out;
  }

  /*  Переносы строк в тексте новости превращаем в <br>, иначе HTML их схлопывает  */
  function linkifyLines(value) {
    return linkify(value).replace(/\r\n|\r|\n/g, '<br>');
  }

  function renderBlocks(blocks) {
    return blocks.map(function (block) {
      if (block.type === 'h3') return '<h3>' + linkifyLines(block.text) + '</h3>';
      if (block.type === 'ul') return '<ul>' + block.items.map(function (item) { return '<li>' + linkifyLines(item) + '</li>'; }).join('') + '</ul>';
      if (block.type === 'quote') {
        return '<blockquote><p>«' + linkifyLines(block.text) + '»</p>' + (block.author ? '<cite>' + escapeHTML(block.author) + '</cite>' : '') + '</blockquote>';
      }
      return '<p>' + linkifyLines(block.text) + '</p>';
    }).join('');
  }

  function vkEmbedUrl(url) {
    const match = String(url || '').match(/video(-?\d+)_(\d+)/);
    if (!match) return '';
    return 'https://vk.com/video_ext.php?oid=' + match[1] + '&id=' + match[2] + '&hd=2';
  }

  function videoMarkup(article) {
    if (!article.video) return '';
    const embed = vkEmbedUrl(article.video);
    const poster = article.poster || article.image || '';
    const play = embed
      ? '<button class="article-video-play" type="button" data-play-video="' + escapeHTML(article.id) + '">' +
          '<span class="play-circle"><svg class="icon" aria-hidden="true"><use href="#i-play"/></svg></span>' +
          '<span>Смотреть видео</span>' +
        '</button>'
      : '<a class="article-video-play" href="' + escapeHTML(article.video) + '" target="_blank" rel="noopener noreferrer">' +
          '<span class="play-circle"><svg class="icon" aria-hidden="true"><use href="#i-play"/></svg></span>' +
          '<span>Смотреть во ВКонтакте</span>' +
        '</a>';
    return '<div class="article-video' + (poster ? ' has-poster' : '') + '" data-video-src="' + escapeHTML(embed) + '">' +
      (poster ? '<img class="article-video-poster" src="' + escapeHTML(poster) + '" alt="" loading="lazy">' : '') +
      play +
      '<a class="article-video-link" href="' + escapeHTML(article.video) + '" target="_blank" rel="noopener noreferrer">' +
        'ВКонтакте <svg class="icon" aria-hidden="true"><use href="#i-external"/></svg>' +
      '</a>' +
    '</div>';
  }

  function galleryMarkup(article) {
    const images = Array.isArray(article.images) ? article.images.slice() : [];
    if (article.image && images[0] === article.image) images.shift();
    if (!images.length) return '';
    return '<div class="article-gallery">' + images.map(function (src, index) {
      return '<a class="gallery-item" href="' + escapeHTML(src) + '" data-gallery-src="' + escapeHTML(src) + '" data-gallery-index="' + index + '" aria-label="Открыть фотографию ' + (index + 1) + '">' +
        '<img src="' + escapeHTML(src) + '" alt="" loading="lazy">' +
      '</a>';
    }).join('') + '</div>';
  }

   

  const photoLightboxState = { list: [], index: 0 };

  function gallerySources() {
    if (!els.articleBody) return [];
    return $$('.gallery-item', els.articleBody).map(function (item) {
      const img = item.querySelector('img');
      return {
        src: item.getAttribute('data-gallery-src') || item.getAttribute('href') || '',
        alt: (img && img.getAttribute('alt')) || ''
      };
    }).filter(function (item) { return Boolean(item.src); });
  }

  function paintPhotoLightbox() {
    const list = photoLightboxState.list;
    const item = list[photoLightboxState.index];
    if (!item) return;
    if (els.photoLightboxImg) {
      els.photoLightboxImg.src = item.src;
      els.photoLightboxImg.alt = item.alt || ('Фотография ' + (photoLightboxState.index + 1) + ' из ' + list.length);
    }
    const multiple = list.length > 1;
    if (els.photoLightboxPrev) els.photoLightboxPrev.hidden = !multiple;
    if (els.photoLightboxNext) els.photoLightboxNext.hidden = !multiple;
    if (els.photoLightboxCount) {
      els.photoLightboxCount.hidden = !multiple;
      els.photoLightboxCount.textContent = (photoLightboxState.index + 1) + ' / ' + list.length;
    }
  }

  function openPhotoLightbox(source, index) {
    if (!els.photoLightbox || !els.photoLightboxImg) return;
    const list = gallerySources();
    if (!list.length) {
      if (!source) return;
      list.push({ src: source, alt: '' });
    }
    let target = Number(index);
    if (!isFinite(target) || target < 0 || target >= list.length) {
      target = 0;
      if (source) {
        for (let i = 0; i < list.length; i += 1) {
          if (list[i].src === source) { target = i; break; }
        }
      }
    }
    photoLightboxState.list = list;
    photoLightboxState.index = target;
    paintPhotoLightbox();
    showOverlay(els.photoLightbox, '.photo-lightbox-close');
  }

  function stepPhotoLightbox(delta) {
    const list = photoLightboxState.list;
    if (list.length < 2) return;
    photoLightboxState.index = (photoLightboxState.index + delta + list.length) % list.length;
    paintPhotoLightbox();
  }

  const MEDIA_LABELS = { audio: 'Аудио', video: 'Видео', pdf: 'PDF' };
  const MEDIA_ICONS = { audio: '#i-headphones', video: '#i-video', pdf: '#i-file-text' };

  function articleMedia(article) {
    if (!article || !Array.isArray(article.media)) return [];
    return article.media.filter(function (item) {
      return item && item.id && MEDIA_LABELS[item.kind];
    });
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

  function mediaIcon(kind) {
    return '<span class="article-media-icon article-media-icon--' + kind + '">' +
      '<svg class="icon" aria-hidden="true"><use href="' + (MEDIA_ICONS[kind] || '#i-paperclip') + '"/></svg>' +
    '</span>';
  }

  function mediaMarkup(article) {
    const items = articleMedia(article);
    if (!items.length) return '';
    return '<div class="article-media-list">' + items.map(function (item) {
      const kind = MEDIA_LABELS[item.kind] ? item.kind : 'audio';
      const name = escapeHTML(item.name || 'Файл');
      const id = escapeHTML(item.id);
      const meta = MEDIA_LABELS[kind] + ' · ' + formatBytes(item.size);
      const urlAttr = item.url ? ' data-media-url="' + escapeHTML(item.url) + '"' : '';
      const download = '<a class="article-media-download" data-media-src="' + id + '"' + urlAttr + ' download="' + name + '" aria-disabled="true">' +
        '<svg class="icon" aria-hidden="true"><use href="#i-download"/></svg><span>Скачать</span>' +
      '</a>';
      const note = '<p class="article-media-note" data-media-note hidden>Файл не найден в этом браузере.</p>';

      if (kind === 'video') {
        return '<div class="article-media-card article-video-card">' +
          '<video class="article-video-player" controls preload="metadata" playsinline data-media-src="' + id + '"' + urlAttr + '></video>' +
          '<div class="article-media-head">' + mediaIcon(kind) +
            '<div class="article-media-info"><strong>' + name + '</strong><span>' + meta + '</span></div>' +
            download +
          '</div>' + note +
        '</div>';
      }

      if (kind === 'pdf') {
        return '<div class="article-file-wrap">' +
          '<a class="article-file-card" data-media-src="' + id + '"' + urlAttr + ' target="_blank" rel="noopener noreferrer" aria-disabled="true">' +
            mediaIcon(kind) +
            '<div class="article-media-info"><strong>' + name + '</strong><span>' + meta + '</span></div>' +
            '<span class="article-file-open">Открыть PDF <svg class="icon" aria-hidden="true"><use href="#i-external"/></svg></span>' +
          '</a>' + note +
        '</div>';
      }

      return '<div class="article-media-card article-audio-card">' +
        '<div class="article-media-head">' + mediaIcon(kind) +
          '<div class="article-media-info"><strong>' + name + '</strong><span>' + meta + '</span></div>' +
          '<button class="article-audio-open" type="button" data-audio-open data-audio-name="' + escapeHTML(item.name || 'Аудио') + '" data-audio-size="' + (Number(item.size) || 0) + '" data-media-src="' + id + '"' + urlAttr + ' aria-disabled="true">' +
            '<svg class="icon" aria-hidden="true"><use href="#i-play"/></svg><span>Слушать</span>' +
          '</button>' +
          download +
        '</div>' + note +
      '</div>';
    }).join('') + '</div>';
  }

  async function hydrateArticleMedia(root) {
    if (!root) return;
    const nodes = $$('[data-media-src]', root);
    await Promise.all(nodes.map(async function (node) {
      const id = node.getAttribute('data-media-src');
      if (!id) return;
      const direct = node.getAttribute('data-media-url');
      const url = direct || (Media ? await Media.getURL(id) : '');
      if (!node.isConnected) return;
      if (!url) {
        node.classList.add('is-media-missing');
        const host = node.closest('.article-media-card, .article-file-wrap');
        const note = host ? host.querySelector('[data-media-note]') : null;
        if (note) note.hidden = false;
        if (node.tagName === 'AUDIO' || node.tagName === 'VIDEO') {
          node.hidden = true;
        } else if (node.tagName === 'A') {
          node.removeAttribute('href');
        }
        return;
      }
      if (node.tagName === 'A') {
        node.setAttribute('href', url);
        node.removeAttribute('aria-disabled');
      } else if (node.tagName === 'BUTTON') {
        node.setAttribute('data-media-resolved', url);
        node.removeAttribute('aria-disabled');
      } else {
        node.setAttribute('src', url);
        if (typeof node.load === 'function') node.load();
      }
    }));
  }

   

  function formatAudioTime(value) {
    const total = Math.max(0, Math.floor(Number(value) || 0));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return minutes + ':' + String(seconds).padStart(2, '0');
  }

  function setAudioMiniPlaying(playing) {
    if (!els.audioMiniToggle) return;
    const use = els.audioMiniToggle.querySelector('use');
    if (use) use.setAttribute('href', playing ? '#i-pause' : '#i-play');
    els.audioMiniToggle.setAttribute('aria-label', playing ? 'Пауза' : 'Воспроизвести');
    els.audioMiniToggle.setAttribute('title', playing ? 'Пауза' : 'Воспроизвести');
    els.audioMiniToggle.classList.toggle('is-playing', playing);
  }

  function syncAudioMiniTime() {
    const player = els.audioMiniPlayer;
    if (!player) return;
    const duration = Number(player.duration);
    const known = isFinite(duration) && duration > 0;
    const current = Math.max(0, Number(player.currentTime) || 0);
    if (els.audioMiniCurrent) els.audioMiniCurrent.textContent = formatAudioTime(current);
    if (els.audioMiniDuration) els.audioMiniDuration.textContent = formatAudioTime(known ? duration : 0);
    if (els.audioMiniSeek) {
      els.audioMiniSeek.value = known ? String(Math.round((current / duration) * 1000)) : '0';
    }
  }

  function openAudioMini(track, autoplay) {
    if (!track || !track.url || !els.audioMini || !els.audioMiniPlayer) return;
    els.audioMiniPlayer.pause();
    els.audioMiniPlayer.src = track.url;
    els.audioMiniPlayer.load();
    els.audioMiniTitle.textContent = track.name || 'Аудио';
    els.audioMiniMeta.textContent = 'Аудио' + (track.size ? ' · ' + formatBytes(track.size) : '');
    els.audioMini.hidden = false;
    setAudioMiniPlaying(false);
    syncAudioMiniTime();
    if (autoplay) {
      const started = els.audioMiniPlayer.play();
      if (started && typeof started.catch === 'function') started.catch(function () {});
    }
  }

  function closeAudioMini() {
    if (!els.audioMini || !els.audioMiniPlayer) return;
    els.audioMiniPlayer.pause();
    els.audioMiniPlayer.removeAttribute('src');
    els.audioMiniPlayer.load();
    els.audioMini.hidden = true;
    setAudioMiniPlaying(false);
    syncAudioMiniTime();
  }

  async function openArticleAudio(article, autoplay) {
    const item = articleMedia(article).filter(function (media) { return media.kind === 'audio'; })[0];
    if (!item) return;
    const url = item.url || (Media ? await Media.getURL(item.id) : '');
    if (!url) return;
    openAudioMini({ name: item.name || 'Аудио', size: item.size, url: url }, Boolean(autoplay));
  }

  function sourceMarkup(article) {
    if (!article.source) return '';
    return '<a class="action-btn action-btn--source" href="' + escapeHTML(article.source) + '" target="_blank" rel="noopener noreferrer">' +
      '<svg class="icon" aria-hidden="true"><use href="#i-external"/></svg><span>Источник</span>' +
    '</a>';
  }

   
  function likePersonMarkup(user) {
    const callsign = String((user && user.callsign) || '').trim();
    const name = String((user && (user.name || user.email)) || 'Участник').trim();
    const parts = [];
    if (callsign) parts.push('<span class="article-likes-callsign' + (user && user.staff ? ' is-staff' : '') + '">' + escapeHTML(callsign) + '</span>');
    if (name && name !== callsign) parts.push('<span class="article-likes-name">' + escapeHTML(name) + '</span>');
    return '<li class="article-likes-item">' + parts.join('') + '</li>';
  }

  function articleLikesInner(article) {
    const users = Store.getLikeUsers(article.id);
    if (!users.length) return '';
    return '<p class="article-likes-title">' +
        '<svg class="icon" aria-hidden="true"><use href="#i-heart"/></svg>' +
        '<span>Нравится: ' + likeCount(article) + '</span>' +
      '</p>' +
      '<ul class="article-likes-list">' + users.map(likePersonMarkup).join('') + '</ul>';
  }

  function refreshArticleLikes(article) {
    if (!article || !els.articleBody) return;
    const box = $('[data-article-likes="' + article.id + '"]', els.articleBody);
    if (box) box.innerHTML = articleLikesInner(article);
  }

  function renderArticle(article) {
    const hasImage = Boolean(article.image);
    const hasVideo = Boolean(article.video) || articleMedia(article).some(function (item) { return item.kind === 'video'; });
    els.articleHero.className = 'article-hero card-art' +
      (hasImage ? ' has-image' : '') + (hasVideo ? ' has-video' : '');
    els.articleHero.style.setProperty('--art', article.color);
    els.articleHero.style.setProperty('--art-2', article.color2);
    els.articleHero.innerHTML =
      (hasImage ? '<img class="article-hero-photo" src="' + escapeHTML(article.image) + '" alt="">' : '') +
      '<span class="art-code">LOG / ' + articleNumber(article) + '</span>' +
      '<span class="art-freq">DIVIZION</span>' +
      (hasImage || hasVideo ? '' : '<svg class="art-icon" aria-hidden="true"><use href="#' + article.art + '"/></svg>') +
      (article.video ? '<a class="article-hero-play" href="' + escapeHTML(article.video) + '" target="_blank" rel="noopener noreferrer" aria-label="Смотреть видео во ВКонтакте"><svg class="icon" aria-hidden="true"><use href="#i-play"/></svg></a>' : '') +
      '<span class="card-cat">' + categoryLabel(article.category) + '</span>';

    els.articleMeta.innerHTML = '<span class="news-tag">' + escapeHTML(articleSection(article)) + '</span>' +
      '<span class="news-tag news-tag--muted">' + categoryLabel(article.category) + '</span>' +
      (article.leadersOnly
        ? '<span class="article-access"><svg class="icon" aria-hidden="true"><use href="#i-lock"/></svg> Только для руководителей</span>'
        : article.membersOnly
          ? '<span class="article-access"><svg class="icon" aria-hidden="true"><use href="#i-lock"/></svg> Только для участников</span>'
          : '') +
      '<time datetime="' + article.date + '">' + escapeHTML(article.dateLabel) + '</time>';
    els.articleTitle.textContent = article.title;
    els.articleLead.hidden = Boolean(article.html);
    els.articleLead.innerHTML = linkify(article.excerpt);
    const content = article.html
      ? '<div class="article-html">' + article.html + '</div>'
      : renderBlocks(article.body || []);
    els.articleBody.innerHTML = content + videoMarkup(article) + galleryMarkup(article) + mediaMarkup(article) +
      '<div class="article-likes" data-article-likes="' + escapeHTML(article.id) + '">' + articleLikesInner(article) + '</div>';
    hydrateArticleMedia(els.articleBody);

    els.articleActions.innerHTML =
      likeButton(article, 'action') +
      '<button class="action-btn" type="button" data-share="' + article.id + '">' +
        '<svg class="icon" aria-hidden="true"><use href="#i-send"/></svg><span>Поделиться</span>' +
      '</button>' +
      editNewsButton(article, 'action');
  }

  function openArticle(id, updateOnly) {
    const article = findArticle(id);
    if (!article) return;
    if ((article.membersOnly || article.leadersOnly) && !state.user) {
      clearHash();
      requireAuth(article.leadersOnly
        ? 'Эта новость доступна только руководителям клуба. Войдите под своей учётной записью.'
        : 'Эта новость доступна только авторизованным участникам. Войдите, чтобы прочитать материал.', function () {
        openArticle(id);
      });
      return;
    }
    if (article.leadersOnly && !state.user.isLeader) {
      clearHash();
      showToast('Доступ закрыт', 'Эта новость доступна только руководителям клуба.');
      return;
    }
    const wasOpen = !els.articleModal.hidden && state.activeArticle === id;
    state.activeArticle = id;
    renderArticle(article);
    if (!wasOpen) {
      setHash(id);
      showOverlay(els.articleModal, '.modal-close');
       
      window.setTimeout(function () {
        const shell = $('.article-shell', els.articleModal);
        if (shell) shell.scrollTop = 0;
      }, 20);
    }
    if (!updateOnly) {
      const shell = $('.article-shell', els.articleModal);
      if (shell) shell.scrollTop = 0;
    }
    

    Store.loadLikes(true).then(function () {
      if (state.activeArticle !== id) return;
      refreshArticleLikes(article);
      updateLikeUI(id);
    }).catch(function () {});
  }

  function refreshArticle(id) {
    const article = findArticle(id);
    if (!article) return;
    const shell = $('.article-shell', els.articleModal);
    const scroll = shell ? shell.scrollTop : 0;
    renderArticle(article);
    if (shell) {
      window.requestAnimationFrame(function () { shell.scrollTop = scroll; });
    }
  }

  async function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try { await navigator.clipboard.writeText(text); return true; } catch (error) {   }
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (error) { ok = false; }
    area.remove();
    return ok;
  }

  function handleShare(articleId) {
    const article = findArticle(articleId);
    if (!article) return;
    const url = window.location.href.split('#')[0] + '#article-' + articleId;
    copyText(url).then(function (ok) {
      showToast(ok ? 'Ссылка скопирована' : 'Ссылка на материал', ok ? 'Можно отправлять в чат или коллегам.' : url, 'info');
    });
  }

   

  const MONTHS_GENITIVE = [
    'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'
  ];
  const NEWS_ART_BY_CATEGORY = {
    efir: 'a-mic',
    events: 'a-people',
    club: 'a-book',
    reports: 'a-award'
  };
  const NEWS_COLORS = [
    { color: '#57e6c1', color2: '#ffc46b' },
    { color: '#74a9ff', color2: '#57e6c1' },
    { color: '#ffc46b', color2: '#ff8f8f' },
    { color: '#c3a6ff', color2: '#74a9ff' }
  ];

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function todayValue() {
    const now = new Date();
    return now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
  }

  function formatNewsDate(value) {
    const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return String(value || '');
    const month = MONTHS_GENITIVE[Number(match[2]) - 1];
    if (!month) return String(value || '');
    return Number(match[3]) + ' ' + month + ' ' + match[1];
  }

  function htmlToText(html) {
    const chunks = String(html || '')
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|h[1-6]|li|blockquote|tr)>/gi, '\n\n')
      .split(/\n{2,}/);
    return chunks.map(function (chunk) {
      return plainText(chunk.replace(/<li[^>]*>/gi, '— '));
    }).filter(Boolean).join('\n\n');
  }

  function articleBodyText(article) {
    if (Array.isArray(article.body) && article.body.length) {
      return article.body.map(function (block) {
        if (block.type === 'ul' && Array.isArray(block.items)) return block.items.join('\n');
        return block.text || '';
      }).filter(Boolean).join('\n\n');
    }
    if (article.html) return htmlToText(article.html);
    return '';
  }

  function articleImages(article) {
    const images = Array.isArray(article.images) ? article.images.slice() : [];
    if (article.image && images[0] !== article.image) images.unshift(article.image);
    return images.filter(Boolean);
  }

  function estimateReadTime(text) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.round(words / 180)) + ' мин';
  }

  function renderEditorPhotos() {
    if (!els.newsEditorPhotos) return;
    const max = Content ? Content.MAX_PHOTOS : 4;
    els.newsEditorPhotos.innerHTML = state.editorPhotos.map(function (src, index) {
      return '<figure class="editor-photo" data-photo-index="' + index + '" title="Перетащите, чтобы изменить порядок">' +
        '<img src="' + escapeHTML(src) + '" alt="Фотография ' + (index + 1) + '" draggable="false">' +
        '<span class="editor-photo-drag" aria-hidden="true">' +
          '<svg viewBox="0 0 10 16" fill="currentColor"><circle cx="3" cy="3" r="1.2"/><circle cx="7" cy="3" r="1.2"/><circle cx="3" cy="8" r="1.2"/><circle cx="7" cy="8" r="1.2"/><circle cx="3" cy="13" r="1.2"/><circle cx="7" cy="13" r="1.2"/></svg>' +
        '</span>' +
        (index === 0 ? '<span class="editor-photo-cover">Обложка</span>' : '') +
        '<button class="editor-photo-remove" type="button" data-photo-remove="' + index + '" aria-label="Удалить фотографию ' + (index + 1) + '">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>' +
        '</button>' +
      '</figure>';
    }).join('');
    if (els.newsEditorPhotosEmpty) els.newsEditorPhotosEmpty.hidden = state.editorPhotos.length > 0;
    if (els.newsEditorUpload) els.newsEditorUpload.classList.toggle('is-full', state.editorPhotos.length >= max);
    if (els.newsEditorFiles) els.newsEditorFiles.disabled = state.editorPhotos.length >= max;
  }

  function setEditorPhotos(photos) {
    const max = Content ? Content.MAX_PHOTOS : 4;
    state.editorPhotos = (Array.isArray(photos) ? photos : []).filter(Boolean).slice(0, max);
    renderEditorPhotos();
  }

   

  function mediaLimit() {
    return Content && Content.isRemote() ? 4 : (Media ? Media.MAX_FILES : 4);
  }

  function mediaKindOfFile(file) {
    if (Media && Media.kindOf) {
      const kind = Media.kindOf(file);
      if (MEDIA_LABELS[kind]) return kind;
    }
    const type = String((file && file.type) || '').toLowerCase();
    if (type === 'application/pdf') return 'pdf';
    if (type.indexOf('video/') === 0) return 'video';
    return 'audio';
  }

  function mediaUploadPercent(item) {
    return Math.max(0, Math.min(100, Math.round(Number(item && item.progress) || 0)));
  }

  function mediaUploadStatus(item) {
    const pct = mediaUploadPercent(item);
    if (item.status === 'saving') return 'Сохранение…';
    if (item.status === 'processing' || pct >= 100) return 'Обработка на сервере…';
    return 'Загрузка ' + pct + '%';
  }

  function setMediaUploadLabel(text) {
    if (!els.newsEditorMediaUpload) return;
    const label = els.newsEditorMediaUpload.querySelector('span');
    if (label) label.textContent = text;
  }

  function renderEditorFolder() {
    if (!els.newsEditorFolder) return;
    if (state.editorFolder) {
      els.newsEditorFolder.hidden = false;
      els.newsEditorFolder.innerHTML = 'Папка новости: <code>/content/' + escapeHTML(state.editorFolder) + '/</code>';
    } else {
      els.newsEditorFolder.hidden = true;
      els.newsEditorFolder.textContent = '';
    }
  }

  

  function adoptEditorFolder(result) {
    const folder = result && result.folder ? String(result.folder) : '';
    if (!folder || folder === state.editorFolder) return;
    state.editorFolder = folder;
    renderEditorFolder();
  }

  function editorUploadRow(item) {
    const pct = mediaUploadPercent(item);
    return '<div class="editor-media-item editor-media-item--uploading" data-upload-key="' + escapeHTML(item.key) + '">' +
      '<span class="editor-media-icon editor-media-icon--' + item.kind + '">' +
        '<svg class="icon" aria-hidden="true"><use href="' + (MEDIA_ICONS[item.kind] || '#i-paperclip') + '"/></svg>' +
      '</span>' +
      '<div class="editor-media-info">' +
        '<strong>' + escapeHTML(item.name || 'Файл') + '</strong>' +
        '<span data-upload-status>' + MEDIA_LABELS[item.kind] + ' · ' + formatBytes(item.size) + ' · ' + mediaUploadStatus(item) + '</span>' +
        '<span class="editor-media-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '">' +
          '<span data-upload-bar style="width:' + pct + '%"></span>' +
        '</span>' +
      '</div>' +
      '<span class="editor-media-percent" data-upload-percent>' + (item.status === 'processing' ? '…' : pct + '%') + '</span>' +
    '</div>';
  }

  function updateEditorUploadProgress(item) {
    if (!item || !els.newsEditorMediaList) return;
    const row = els.newsEditorMediaList.querySelector('[data-upload-key="' + item.key + '"]');
    if (!row) return;
    const pct = mediaUploadPercent(item);
    const bar = row.querySelector('[data-upload-bar]');
    const percent = row.querySelector('[data-upload-percent]');
    const status = row.querySelector('[data-upload-status]');
    const track = row.querySelector('.editor-media-progress');
    if (bar) bar.style.width = pct + '%';
    if (percent) percent.textContent = item.status === 'processing' ? '…' : pct + '%';
    if (status) status.textContent = MEDIA_LABELS[item.kind] + ' · ' + formatBytes(item.size) + ' · ' + mediaUploadStatus(item);
    if (track) track.setAttribute('aria-valuenow', String(pct));
  }

  function renderEditorMedia() {
    if (!els.newsEditorMediaList) return;
    const max = mediaLimit();
    const used = state.editorMedia.length + state.editorMediaUploads.length;
    const uploads = state.editorMediaUploads.map(editorUploadRow).join('');
    els.newsEditorMediaList.innerHTML = uploads + state.editorMedia.map(function (item, index) {
      const kind = MEDIA_LABELS[item.kind] ? item.kind : 'audio';
      return '<div class="editor-media-item">' +
        '<span class="editor-media-icon editor-media-icon--' + kind + '">' +
          '<svg class="icon" aria-hidden="true"><use href="' + (MEDIA_ICONS[kind] || '#i-paperclip') + '"/></svg>' +
        '</span>' +
        '<div class="editor-media-info">' +
          '<strong>' + escapeHTML(item.name || 'Файл') + '</strong>' +
          '<span>' + MEDIA_LABELS[kind] + ' · ' + formatBytes(item.size) + '</span>' +
        '</div>' +
        '<button class="editor-media-remove" type="button" data-media-remove="' + index + '" aria-label="Удалить файл ' + escapeHTML(item.name || '') + '">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>' +
        '</button>' +
      '</div>';
    }).join('');
    if (els.newsEditorMediaEmpty) els.newsEditorMediaEmpty.hidden = used > 0;
    if (els.newsEditorMediaUpload) els.newsEditorMediaUpload.classList.toggle('is-full', used >= max);
    if (els.newsEditorMediaFiles) els.newsEditorMediaFiles.disabled = used >= max;
  }

  function setEditorMedia(items) {
    const max = mediaLimit();
    state.editorMedia = (Array.isArray(items) ? items : []).filter(function (item) {
      return item && item.id && MEDIA_LABELS[item.kind];
    }).slice(0, max).map(function (item) {
      return {
        id: item.id,
        name: item.name || 'Файл',
        type: item.type || '',
        size: Number(item.size) || 0,
        kind: item.kind,
        url: item.url || ''
      };
    });
    renderEditorMedia();
  }

  function cleanupEditorMedia() {
    state.editorUploadToken += 1;
    if (Media) {
      state.editorMediaNew.forEach(function (id) {
        if (id.indexOf('file-') !== 0) Media.remove(id);
      });
    }
    state.editorMedia = [];
    state.editorMediaNew = [];
    state.editorMediaRemoved = [];
    state.editorMediaUploads = [];
    state.editorFolder = '';
    setMediaUploadLabel('Добавить файл');
    renderEditorFolder();
  }

  async function addEditorMedia(files) {
    const list = Array.from(files || []);
    if (!list.length || !canEditNews()) return;
    const remote = Boolean(Content && Content.isRemote());
    if (!remote && !Media) return;
    const max = remote ? 4 : Media.MAX_FILES;
    clearFormError(els.newsEditorError);
    if (state.editorMedia.length + state.editorMediaUploads.length >= max) {
      showFormError(els.newsEditorError, 'Можно добавить не больше ' + max + ' файлов.');
      return;
    }
    const token = state.editorUploadToken;
    if (els.newsEditorMediaUpload) els.newsEditorMediaUpload.classList.add('is-busy');
    setMediaUploadLabel('Загрузка… 0%');
    try {
      for (let index = 0; index < list.length; index += 1) {
        if (state.editorUploadToken !== token) return;
        if (state.editorMedia.length + state.editorMediaUploads.length >= max) {
          showFormError(els.newsEditorError, 'Можно добавить не больше ' + max + ' файлов.');
          break;
        }
        const file = list[index];
        const upload = {
          key: 'upload-' + Date.now().toString(36) + '-' + index + '-' + Math.random().toString(36).slice(2, 6),
          name: file.name || 'Файл',
          size: Number(file.size) || 0,
          kind: mediaKindOfFile(file),
          progress: 0,
          status: 'uploading',
          lastPercent: -1
        };
        state.editorMediaUploads.push(upload);
        renderEditorMedia();
        try {
          let meta;
          if (remote) {
            const uploaded = await Content.uploadMedia(file, function (percent) {
              if (state.editorUploadToken !== token) return;
              const pct = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
              if (pct === upload.lastPercent) return;
              upload.lastPercent = pct;
              upload.progress = pct;
              if (pct >= 100) upload.status = 'processing';
              updateEditorUploadProgress(upload);
              setMediaUploadLabel(pct >= 100 ? 'Обработка…' : 'Загрузка… ' + pct + '%');
            }, {
              folder: state.editorFolder,
              title: els.newsEditorTitle ? els.newsEditorTitle.value.trim() : ''
            });
            adoptEditorFolder(uploaded);
            meta = {
              id: uploaded.id,
              name: uploaded.name,
              type: uploaded.type,
              size: uploaded.size,
              kind: uploaded.kind,
              url: uploaded.url || ''
            };
          } else {
            upload.status = 'saving';
            upload.progress = 100;
            updateEditorUploadProgress(upload);
            meta = await Media.put(file);
          }
          if (state.editorUploadToken !== token) return;
          state.editorMediaUploads = state.editorMediaUploads.filter(function (item) { return item.key !== upload.key; });
          state.editorMedia.push(meta);
          state.editorMediaNew.push(meta.id);
          renderEditorMedia();
        } catch (error) {
          if (state.editorUploadToken !== token) return;
          state.editorMediaUploads = state.editorMediaUploads.filter(function (item) { return item.key !== upload.key; });
          renderEditorMedia();
          showFormError(els.newsEditorError, error.message || 'Не удалось загрузить файл.');
          break;
        }
      }
    } finally {
      if (state.editorUploadToken === token) {
        if (els.newsEditorMediaUpload) els.newsEditorMediaUpload.classList.remove('is-busy');
        if (els.newsEditorMediaFiles) els.newsEditorMediaFiles.value = '';
        setMediaUploadLabel('Добавить файл');
        renderEditorMedia();
      }
    }
  }

  function mediaUrlIsValid(value) {
    const raw = String(value || '').trim();
    if (!raw) return true;
    return /^(https?:)?\/\/[^\s]+$/i.test(raw);
  }

  function posterUrlIsValid(value) {
    const raw = String(value || '').trim();
    if (!raw) return true;
    if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(raw)) return true;
    if (/^(https?:)?\/\/[^\s]+$/i.test(raw)) return true;
    return /^[a-z0-9._~\-\/]+$/i.test(raw) && raw.indexOf('//') === -1;
  }

  function openNewsEditor(id) {
    if (!canEditNews() || !els.newsEditorModal) return;
    const article = id ? findArticle(id) : null;
    state.editorArticleId = article ? article.id : null;
    state.editorSaving = false;
    state.editorUploadToken += 1;
    state.editorMediaNew = [];
    state.editorMediaRemoved = [];
    state.editorMediaUploads = [];
    state.editorFolder = article && article.folder ? String(article.folder) : '';
    if (els.newsEditorMediaUpload) els.newsEditorMediaUpload.classList.remove('is-busy');
    setMediaUploadLabel('Добавить файл');
    renderEditorFolder();
    els.newsEditorForm.reset();
    clearFormError(els.newsEditorError);

    if (article) {
      els.newsEditorId.value = article.id;
      els.newsEditorTitle.value = article.title || '';
      els.newsEditorDate.value = /^\d{4}-\d{2}-\d{2}$/.test(article.date || '') ? article.date : '';
      els.newsEditorSection.value = NEWS_SECTION_LABELS[article.section] ? article.section : 'news';
      els.newsEditorCategory.value = article.category || 'club';
      els.newsEditorMembers.checked = Boolean(article.membersOnly);
      els.newsEditorLeaders.checked = Boolean(article.leadersOnly);
      els.newsEditorExcerpt.value = article.excerpt || '';
      els.newsEditorBody.value = articleBodyText(article);
      els.newsEditorVideo.value = article.video || '';
      els.newsEditorPoster.value = article.poster || '';
      els.newsEditorSource.value = article.source || '';
      setEditorPhotos(articleImages(article));
      setEditorMedia(articleMedia(article));
    } else {
      els.newsEditorId.value = '';
      els.newsEditorDate.value = todayValue();
      els.newsEditorSection.value = 'news';
      els.newsEditorCategory.value = 'club';
      els.newsEditorMembers.checked = false;
      els.newsEditorLeaders.checked = false;
      els.newsEditorVideo.value = '';
      els.newsEditorPoster.value = '';
      els.newsEditorSource.value = '';
      setEditorPhotos([]);
      setEditorMedia([]);
    }

    els.newsEditorHeading.textContent = article ? 'Редактировать новость' : 'Новая новость';
    els.newsEditorIntro.textContent = article
      ? 'Изменения сразу появятся в ленте. Фото и файлы этой новости лежат в отдельной папке в корне сайта.'
      : 'Материал сразу появится в ленте. Фото и вложения сохраняются в отдельную папку с названием новости.';
    delete els.newsEditorSubmit.dataset.original;
    els.newsEditorSubmit.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>' +
      (article ? ' Сохранить изменения' : ' Сохранить новость');
    if (els.newsEditorDelete) els.newsEditorDelete.hidden = !article || !isAdmin();
    showOverlay(els.newsEditorModal, '#news-editor-title');
  }

  async function addEditorPhotos(files) {
    const list = Array.from(files || []);
    if (!list.length || !Content) return;
    const max = Content.MAX_PHOTOS;
    clearFormError(els.newsEditorError);
    if (state.editorPhotos.length >= max) {
      showFormError(els.newsEditorError, 'Можно добавить не больше ' + max + ' фотографий.');
      return;
    }
    const token = state.editorUploadToken;
    if (els.newsEditorUpload) els.newsEditorUpload.classList.add('is-busy');
    try {
      for (let index = 0; index < list.length; index += 1) {
        if (state.editorUploadToken !== token) return;
        if (state.editorPhotos.length >= max) {
          showFormError(els.newsEditorError, 'Можно добавить не больше ' + max + ' фотографий.');
          break;
        }
        const uploaded = Content.prepareNewsPhoto
          ? await Content.prepareNewsPhoto(list[index], {
              folder: state.editorFolder,
              title: els.newsEditorTitle ? els.newsEditorTitle.value.trim() : ''
            })
          : { url: await Content.preparePhoto(list[index]), folder: '' };
        if (state.editorUploadToken !== token) return;
        adoptEditorFolder(uploaded);
        state.editorPhotos.push(uploaded.url);
        renderEditorPhotos();
        renderEditorFolder();
      }
    } catch (error) {
      if (state.editorUploadToken !== token) return;
      showFormError(els.newsEditorError, error.message || 'Не удалось загрузить фотографию.');
    } finally {
      if (els.newsEditorUpload) els.newsEditorUpload.classList.remove('is-busy');
      if (els.newsEditorFiles) els.newsEditorFiles.value = '';
    }
  }

  async function handleNewsEditorSubmit(event) {
    event.preventDefault();
    if (!canEditNews() || !Content) return;
    clearFormError(els.newsEditorError);
    if (state.editorMediaUploads.length) {
      showFormError(els.newsEditorError, 'Дождитесь окончания загрузки файлов. Пока идёт загрузка, новость сохранять нельзя — иначе вложение потеряется.');
      return;
    }

    const title = els.newsEditorTitle.value.trim();
    const date = els.newsEditorDate.value;
    const section = els.newsEditorSection.value;
    const category = els.newsEditorCategory.value;
    const bodyText = els.newsEditorBody.value.trim();
    const video = els.newsEditorVideo.value.trim();
    const poster = els.newsEditorPoster.value.trim();
    const source = els.newsEditorSource.value.trim();
    if (title.length < 3) {
      showFormError(els.newsEditorError, 'Укажите заголовок новости.');
      els.newsEditorTitle.focus();
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      showFormError(els.newsEditorError, 'Выберите дату публикации.');
      els.newsEditorDate.focus();
      return;
    }
    if (!NEWS_SECTION_LABELS[section]) {
      showFormError(els.newsEditorError, 'Выберите раздел сайта для новости.');
      els.newsEditorSection.focus();
      return;
    }
    if (!mediaUrlIsValid(video)) {
      showFormError(els.newsEditorError, 'Ссылка на видео должна начинаться с https:// или http://.');
      els.newsEditorVideo.focus();
      return;
    }
    if (!posterUrlIsValid(poster)) {
      showFormError(els.newsEditorError, 'Обложка видео должна быть ссылкой или путём вида content/news/<id>/photos/файл.jpg.');
      els.newsEditorPoster.focus();
      return;
    }
    if (!mediaUrlIsValid(source)) {
      showFormError(els.newsEditorError, 'Ссылка на источник должна начинаться с https:// или http://.');
      els.newsEditorSource.focus();
      return;
    }

    const existing = state.editorArticleId ? findArticle(state.editorArticleId) : null;
    const paragraphs = bodyText.split(/\n{2,}/).map(function (text) { return text.trim(); }).filter(Boolean);
    const body = paragraphs.map(function (text) { return { type: 'p', text: text }; });
    let excerpt = els.newsEditorExcerpt.value.trim();
    if (!excerpt) {
      const flat = paragraphs.join(' ').replace(/\s+/g, ' ').trim();
      excerpt = flat.length > 180 ? flat.slice(0, 177).replace(/\s+\S*$/, '') + '…' : flat;
    }

    const patch = {
      title: title,
      date: date,
      dateLabel: formatNewsDate(date),
      section: section,
      category: category,
      membersOnly: Boolean(els.newsEditorMembers && els.newsEditorMembers.checked),
      leadersOnly: Boolean(els.newsEditorLeaders && els.newsEditorLeaders.checked),
      excerpt: excerpt,
      body: body,
      html: '',
      readTime: estimateReadTime(bodyText),
      folder: state.editorFolder || '',
      image: state.editorPhotos[0] || '',
      images: state.editorPhotos.slice(),
      media: state.editorMedia.map(function (item) {
        return {
          id: item.id,
          name: item.name,
          type: item.type,
          size: item.size,
          kind: item.kind,
          url: item.url || ''
        };
      }),
      video: video,
      poster: poster,
      source: source
    };

    if (!existing) {
      const palette = NEWS_COLORS[Math.floor(Math.random() * NEWS_COLORS.length)];
      patch.art = NEWS_ART_BY_CATEGORY[category] || 'a-mic';
      patch.color = palette.color;
      patch.color2 = palette.color2;
      patch.likes = 0;
    }

    setBusy(els.newsEditorSubmit, true, 'Сохраняем…');
    try {
      const removedMedia = state.editorMediaRemoved.slice();
      const savedId = await Content.saveNews(patch, existing ? existing.id : null);
      state.editorSaving = true;
      state.editorMedia = [];
      state.editorMediaNew = [];
      state.editorMediaRemoved = [];
      state.editorFolder = '';
      if (Media) removedMedia.forEach(function (id) { if (id.indexOf('file-') !== 0) Media.remove(id); });
      hideOverlay(els.newsEditorModal);
      renderNews();
      renderRecords();
      if (state.activeArticle === savedId) refreshArticle(savedId);
      showToast(existing ? 'Новость обновлена' : 'Новость добавлена', title);
    } catch (error) {
      showFormError(els.newsEditorError, error.message || 'Не удалось сохранить новость.');
    } finally {
      state.editorSaving = false;
      setBusy(els.newsEditorSubmit, false);
      els.newsEditorSubmit.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>' +
        (existing ? ' Сохранить изменения' : ' Сохранить новость');
    }
  }

   

   
  const EVENT_MONTHS = {
    '1': 0, '2': 1, '3': 2, '4': 3, '5': 4, '6': 5,
    '7': 6, '8': 7, '9': 8, '10': 9, '11': 10, '12': 11,
    'янв': 0, 'январь': 0, 'января': 0,
    'фев': 1, 'февр': 1, 'февраль': 1, 'февраля': 1,
    'мар': 2, 'март': 2, 'марта': 2,
    'апр': 3, 'апрель': 3, 'апреля': 3,
    'май': 4, 'мая': 4,
    'июн': 5, 'июнь': 5, 'июня': 5,
    'июл': 6, 'июль': 6, 'июля': 6,
    'авг': 7, 'август': 7, 'августа': 7,
    'сен': 8, 'сент': 8, 'сентябрь': 8, 'сентября': 8,
    'окт': 9, 'октябрь': 9, 'октября': 9,
    'ноя': 10, 'нояб': 10, 'ноябрь': 10, 'ноября': 10,
    'дек': 11, 'декабрь': 11, 'декабря': 11
  };
   
  const EVENT_NEXT_YEAR_MS = 183 * 24 * 60 * 60 * 1000;

  function eventTimeParts(event) {
    const match = String(event.time || '').match(/(\d{1,2})\s*[:.\s]\s*(\d{2})/);
    if (!match) return { hours: 23, minutes: 59 };
    return {
      hours: Math.min(23, Number(match[1])),
      minutes: Math.min(59, Number(match[2]))
    };
  }

  function eventStartTime(event) {
    const time = eventTimeParts(event);
    const iso = String(event.date || event.iso || event.startsAt || '')
      .match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{1,2}):(\d{2}))?/);

    if (iso) {
      const isoDate = new Date(
        Number(iso[1]),
        Number(iso[2]) - 1,
        Number(iso[3]),
        iso[4] ? Number(iso[4]) : time.hours,
        iso[5] ? Number(iso[5]) : time.minutes
      );
      return isNaN(isoDate.getTime()) ? null : isoDate;
    }

    const day = parseInt(String(event.day || '').trim(), 10);
    const monthKey = String(event.month || '').toLowerCase().replace(/[.\s]/g, '');
    const month = Object.prototype.hasOwnProperty.call(EVENT_MONTHS, monthKey) ? EVENT_MONTHS[monthKey] : null;
    if (!day || month === null) return null;

    const now = new Date();
    let start = new Date(now.getFullYear(), month, day, time.hours, time.minutes);
    if (start.getMonth() !== month || start.getDate() !== day) return null;

    if (start.getTime() < now.getTime() - EVENT_NEXT_YEAR_MS) {
      start = new Date(now.getFullYear() + 1, month, day, time.hours, time.minutes);
      if (start.getMonth() !== month || start.getDate() !== day) return null;
    }

    return start;
  }

  function upcomingEvents() {
    const now = Date.now();
    return DATA.events.filter(function (event) {
      const start = eventStartTime(event);
       
      return !start || start.getTime() >= now;
    });
  }

  function isRsvped(eventId) {
    return Boolean(state.user) && Store.isRsvped(state.user.email, eventId);
  }

  function eventCard(event) {
    const typeClass = event.type === 'online' ? 'event-type--online' : 'event-type--offline';
    return '<article class="event-card">' +
      '<div class="event-top">' +
        '<div class="event-date"><strong>' + escapeHTML(event.day) + '</strong><span>' + escapeHTML(event.month) + '</span></div>' +
        '<span class="event-type ' + typeClass + '">' + escapeHTML(event.typeLabel) + '</span>' +
      '</div>' +
      '<h3 class="event-title">' + escapeHTML(event.title) + '</h3>' +
      '<p class="event-desc">' + escapeHTML(event.description) + '</p>' +
      '<div class="event-details">' +
        '<span><svg class="icon" aria-hidden="true"><use href="#i-clock"/></svg>' + escapeHTML(event.weekday.charAt(0).toUpperCase() + event.weekday.slice(1) + ' · ' + event.time) + '</span>' +
        '<span><svg class="icon" aria-hidden="true"><use href="' + (event.type === 'online' ? '#i-radio' : '#i-pin') + '"/></svg>' + escapeHTML(event.place) + '</span>' +
      '</div>' +
      '<div class="event-foot">' +
        '<span class="event-seats">' + escapeHTML(event.note) + '</span>' +
        (isAdmin()
          ? '<button class="pencil-btn is-icon-only" type="button" data-edit-event="' + escapeHTML(event.id) + '"' +
            ' aria-label="Редактировать событие: ' + escapeHTML(event.title) + '" title="Редактировать">' +
            '<svg class="icon" aria-hidden="true"><use href="#i-edit"/></svg>' +
            '</button>'
          : '') +
      '</div>' +
    '</article>';
  }

  function updateEventsVisibility() {
    if (!els.eventsGrid) return;
    const hasEvents = els.eventsGrid.children.length > 0;
    const section = document.getElementById('events');
    if (section) section.hidden = !hasEvents && !isAdmin();
    $$('[data-events-link]').forEach(function (link) { link.hidden = !hasEvents; });
  }

  function renderEvents() {
    els.eventsGrid.innerHTML = upcomingEvents().map(eventCard).join('');
    updateEventsVisibility();
  }

  function updateRsvpUI(eventId) {
    const active = isRsvped(eventId);
    $$('[data-rsvp]').filter(function (button) { return button.dataset.rsvp === eventId; }).forEach(function (button) {
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
      const label = button.querySelector('span');
      if (label) label.textContent = active ? 'Вы записаны' : 'Записаться';
    });
  }

  function handleRsvp(eventId) {
    const event = findEvent(eventId);
    if (!event) return;
    requireAuth('Войдите, чтобы записаться на встречу клуба.', function (user) {
      const active = Store.toggleRsvp(user.email, eventId);
      updateRsvpUI(eventId);
      if (!els.profileDrawer.hidden) renderProfile();
      showToast(active ? 'Вы записаны' : 'Запись отменена', active ? event.title + ' · ' + event.day + ' ' + event.month : event.title, 'info');
    });
  }

   

  function museumPreviewSlug(card) {
    const link = card.querySelector('.museum-card-media');
    const match = String(link ? link.getAttribute('href') : '').match(/#(.+)$/);
    return match ? match[1] : '';
  }

  function museumPreviewChanged(base, item) {
    if (!base) return true;
    return ['name', 'cover', 'alt', 'num', 'excerpt'].some(function (key) {
      return String(base[key] == null ? '' : base[key]) !== String(item[key] == null ? '' : item[key]);
    });
  }

  function museumPreviewCard(item) {
    const slug = item.slug || item.id;
    const href = '#museum/' + slug;
    const num = String(item.num == null ? '' : item.num).trim();
    return '<article class="museum-card reveal is-visible">' +
      '<a class="museum-card-media" href="' + escapeHTML(href) + '" tabindex="-1" aria-hidden="true">' +
        (item.cover ? '<img src="' + escapeHTML(item.cover) + '" alt="' + escapeHTML(item.alt || item.name) +
          '" loading="lazy" decoding="async">' : '') +
        (num ? '<span class="museum-num">№' + escapeHTML(num) + '</span>' : '') +
      '</a>' +
      '<div class="museum-card-body">' +
        '<h3 class="museum-card-title"><a href="' + escapeHTML(href) + '">' + escapeHTML(item.name) + '</a></h3>' +
        '<p>' + escapeHTML(item.excerpt || '') + '</p>' +
        '<a class="museum-card-link" href="' + escapeHTML(href) + '" aria-label="Подробнее: ' + escapeHTML(item.name) + '">Подробнее ' +
          '<svg class="icon" aria-hidden="true"><use href="#i-arrow"/></svg></a>' +
      '</div>' +
    '</article>';
  }

  function renderMuseumPreview() {
    if (!Content || !els.museumGrid) return;
    const items = Content.getMuseum();
    if (!items.length) return;

    const baseItems = (window.DIVIZION_MUSEUM && Array.isArray(window.DIVIZION_MUSEUM.items))
      ? window.DIVIZION_MUSEUM.items
      : [];
    const bySlug = {};
    items.forEach(function (item) { bySlug[item.slug || item.id] = item; });
    const baseBySlug = {};
    baseItems.forEach(function (item) { baseBySlug[item.slug || item.id] = item; });

    const featured = items.find(function (item) { return /главн/i.test(String(item.label || '')); }) || items[0];
    const featuredSlug = featured ? (featured.slug || featured.id) : '';
    const cards = $$('.museum-card', els.museumGrid);

    cards.forEach(function (card) {
      const slug = museumPreviewSlug(card);
      const item = bySlug[slug];
      if (!item) {
        card.remove();
        return;
      }
      const href = '#museum/' + slug;
      $$('a[href*="#museum/"]', card).forEach(function (link) { link.setAttribute('href', href); });

      const image = $('.museum-card-media img', card);
      if (image) {
        if (item.cover) {
          image.src = item.cover;
          image.alt = item.alt || item.name;
        } else {
          image.remove();
        }
      }
      const num = $('.museum-num', card);
      const numValue = String(item.num == null ? '' : item.num).trim();
      if (num) {
        num.textContent = numValue ? '№' + numValue : '';
        num.hidden = !numValue;
      }
      const title = $('.museum-card-title a', card);
      if (title) title.textContent = item.name;
      const description = $('.museum-card-body > p', card);
      if (description && museumPreviewChanged(baseBySlug[slug], item)) {
        description.textContent = item.excerpt || '';
      }
      const more = $('.museum-card-link', card);
      if (more) more.setAttribute('aria-label', 'Подробнее: ' + item.name);
    });

    const existing = {};
    $$('.museum-card', els.museumGrid).forEach(function (card) {
      existing[museumPreviewSlug(card)] = true;
    });
    items.forEach(function (item) {
      const slug = item.slug || item.id;
      if (slug === featuredSlug || existing[slug]) return;
      const holder = document.createElement('div');
      holder.innerHTML = museumPreviewCard(item);
      els.museumGrid.appendChild(holder.firstElementChild);
    });

    if (els.museumFeature && featured) {
      const href = '#museum/' + featuredSlug;
      $$('a[href*="#museum/"]', els.museumFeature).forEach(function (link) { link.setAttribute('href', href); });
      const image = $('.museum-feature-media img', els.museumFeature);
      if (image && featured.cover) {
        image.src = featured.cover;
        image.alt = featured.alt || featured.name;
      }
      const kicker = $('.museum-kicker', els.museumFeature);
      if (kicker) kicker.textContent = featured.label || 'Музей';
      const title = $('.museum-feature-body h3', els.museumFeature);
      if (title) title.textContent = featured.name;
      const description = $('.museum-feature-body > p', els.museumFeature);
      if (description && museumPreviewChanged(baseBySlug[featuredSlug], featured)) {
        description.textContent = featured.excerpt || '';
      }
      const badge = $('.museum-badge', els.museumFeature);
      const specs = $('.museum-specs', els.museumFeature);
      const isOriginal = featuredSlug === 'lampistor';
      if (badge) badge.hidden = !isOriginal;
      if (specs) specs.hidden = !isOriginal;
    }

    if (els.museumPulse) {
      els.museumPulse.innerHTML = '<span class="live-dot" aria-hidden="true"></span> ' +
        items.length + ' в коллекции · 2 видео';
    }
  }

   

  const CALLSIGNS = window.DIVIZION_CALLSIGNS || { groups: [], total: 0, source: '' };

  function callsignGroups() {
    return Array.isArray(CALLSIGNS.groups) ? CALLSIGNS.groups : [];
  }

  function callsignItems() {
    const items = [];
    




    const seen = {};
    callsignGroups().forEach(function (group) {
      (group.items || []).forEach(function (row, index) {
        const sign = row[0] || '';
        const name = row[1] || '';
        const date = row[2] || '';
        const duplicateKey = sign + '|' + name + '|' + date;
        if (sign && seen[duplicateKey]) return;
        if (sign) seen[duplicateKey] = true;
        items.push({
          id: 'base-' + group.id + '-' + index,
          sign: sign,
          name: name,
          date: date,
          email: row[3] || '',
          radio: row[4] || '',
          leader: row[5] === true || row[5] === 1 || row[5] === '1',
          position: row[6] || '',
          active: row[7] === true || row[7] === 1 || row[7] === '1',
          group: group.id,
          source: true
        });
      });
    });
    const list = Content ? Content.mergeCallsigns(items) : items;
    applyMemberCardRows(list);
    appendAccountCallsigns(list);
    return list;
  }

  


  function applyMemberCardRows(list) {
    if (!Store || typeof Store.isRemote !== 'function' || !Store.isRemote()) return list;
    if (!Array.isArray(list) || !Array.isArray(callsignCardList) || !callsignCardList.length) return list;
    

    const removedSources = typeof Store.removedMemberSources === 'function'
      ? Store.removedMemberSources()
      : [];
    if (removedSources.length || Object.keys(callsignRemovedIds).length) {
      for (let index = list.length - 1; index >= 0; index -= 1) {
        const id = String(list[index].id || '');
        if (!id) continue;
        if (removedSources.indexOf(id) !== -1 || callsignRemovedIds[id]) list.splice(index, 1);
      }
    }
    const cards = callsignCardList.filter(function (card) {
      return card && card.kind !== 'account';
    });
    if (!cards.length) return list;
    const bySource = {};
    const byKey = {};
    cards.forEach(function (card) {
      const sourceId = String(card.sourceId || '').trim();
      if (sourceId && !bySource[sourceId]) bySource[sourceId] = card;
      const key = normalizeCallsignKey(card.callsign);
      if (key && !byKey[key]) byKey[key] = card;
    });
    const used = {};
    list.forEach(function (item) {
      const sourceId = String(item.id || '').trim();
      let card = sourceId && bySource[sourceId] ? bySource[sourceId] : null;
      if (!card) {
        const key = normalizeCallsignKey(item.sign);
        card = key && byKey[key] ? byKey[key] : null;
      }
      if (!card) return;
      used[String(card.key || card.slug || card.callsign)] = true;
      overlayMemberCard(item, card);
    });
    cards.forEach(function (card) {
      const cardKey = String(card.key || card.slug || card.callsign);
      if (used[cardKey]) return;
      used[cardKey] = true;
      list.push(memberCardAsCallsignItem(card));
    });
    return list;
  }

  function memberCardDate(card) {
    const joined = String(card.joinedAt || '').trim();
    const value = joined ? (card.isSk ? 'SK - ' + joined : joined) : (card.isSk ? 'SK' : '');
    return value ? formatCallDate(value) : '';
  }

  

  function callsignJoinedDate(value) {
    return String(value || '').trim().replace(/^SK\s*[-–—:]?\s*/i, '').trim();
  }

  function overlayMemberCard(item, card) {
    if (card.callsign) item.sign = String(card.callsign);
    if (card.name) item.name = String(card.name);
    const date = memberCardDate(card);
    if (date) item.date = date;
    item.email = String(card.mail || card.email || '');
    item.radio = String(card.radio || '');
    item.radioPrev = String(card.radioPrev || '');
    item.position = String(card.position || '');
    item.leader = Boolean(card.leader);
    item.active = Boolean(card.active);
    item.roundtable = String(card.roundtable || '');
    item.bio = String(card.bio || '');
    item.photo = String(card.photo || '');
    item.cardKey = String(card.key || '');
    item.sourceId = String(card.sourceId || '');
    item.card = card;
  }

  function memberCardAsCallsignItem(card) {
    const key = String(card.key || normalizeCallsignKey(card.callsign));
    const item = {
      id: String(card.sourceId || '') || ('card-' + key),
      sign: String(card.callsign || ''),
      name: String(card.name || ''),
      date: memberCardDate(card),
      email: String(card.mail || card.email || ''),
      radio: String(card.radio || ''),
      radioPrev: String(card.radioPrev || ''),
      leader: Boolean(card.leader),
      position: String(card.position || ''),
      active: Boolean(card.active),
      roundtable: String(card.roundtable || ''),
      bio: String(card.bio || ''),
      photo: String(card.photo || ''),
      group: '',
      cardKey: key,
      sourceId: String(card.sourceId || ''),
      card: card,
      source: false
    };
    return item;
  }

  

  function appendAccountCallsigns(list) {
    if (!Array.isArray(callsignCardList) || !callsignCardList.length) return;
    const known = {};
    const knownEmail = {};
    const knownRadio = {};
    list.forEach(function (item) {
      const key = normalizeCallsignKey(item.sign);
      if (key) known[key] = true;
      const email = String(item.email || '').trim().toLowerCase();
      if (email) knownEmail[email] = true;
      const radio = String(item.radio || '').trim().toUpperCase();
      if (radio) knownRadio[radio] = true;
    });
    callsignCardList.forEach(function (card) {
      if (!card || String(card.kind || '') !== 'account') return;
      const sign = String(card.callsign || '').trim();
      const key = normalizeCallsignKey(sign);
      if (!key || known[key]) return;
      const email = String(card.mail || card.email || '').trim().toLowerCase();
      const radio = String(card.radio || '').trim().toUpperCase();
      


      if ((email && knownEmail[email]) || (radio && knownRadio[radio])) return;
      known[key] = true;
      if (email) knownEmail[email] = true;
      if (radio) knownRadio[radio] = true;
      const role = String(card.role || '');
      list.push({
        id: 'account-' + key,
        sign: sign,
        name: String(card.name || '').trim(),
        date: formatCallDate(card.joinedAt || ''),
        email: email,
        radio: radio,
        leader: /Руководитель|Администратор/i.test(role),
        position: String(card.position || '').trim(),
        roundtable: '',
        active: false,
        account: String(card.email || '').trim(),
        source: false
      });
    });
  }

  function findCallsign(id) {
    return callsignItems().find(function (item) { return item.id === id; });
  }

  function canEditCallsignRow(item) {
    return canManageRegistry();
  }

  function normalizeCallText(value) {
    return String(value == null ? '' : value)
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/\s+/g, ' ')
      .trim();
  }

  


  const CALLSIGN_PAGES = {
    'фотон': { url: 'users/Foton/', title: 'Личная страница Фотона' }
  };
  let callsignCardMap = {};
  let callsignCardById = {};
  let callsignCardByName = {};
  let callsignCardList = [];
  let callsignRemovedIds = {};
  let callsignCardsLoaded = false;
  let callsignCardsLoading = false;
  let callsignCardsToken = 0;

  


  const CALLSIGN_TRANSLIT = {
    'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'e',
    'ж': 'zh', 'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm',
    'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u',
    'ф': 'f', 'х': 'h', 'ц': 'c', 'ч': 'ch', 'ш': 'sh', 'щ': 'shch', 'ъ': '',
    'ы': 'y', 'ь': '', 'э': 'e', 'ю': 'yu', 'я': 'ya'
  };

  function normalizeCallsignKey(value) {
    const text = String(value == null ? '' : value).toLowerCase().replace(/ё/g, 'е');
    let latin = '';
    for (const char of text) {
      latin += Object.prototype.hasOwnProperty.call(CALLSIGN_TRANSLIT, char) ? CALLSIGN_TRANSLIT[char] : char;
    }
    return latin.toUpperCase().replace(/[^A-Z0-9/]/g, '');
  }

  function callsignCardFor(item) {
    const source = item && typeof item === 'object' ? item : { sign: item };
    const sign = source.sign;
    const id = String(source.id || '').trim();
    if (id && callsignCardById[id]) return callsignCardById[id];
    const name = String(source.name || '').trim();
    if (name) {
      const combo = normalizeCallText(sign) + '|' + normalizeCallText(name);
      if (callsignCardByName[combo]) return callsignCardByName[combo];
    }
    const key = normalizeCallsignKey(sign);
    return key ? (callsignCardMap[key] || null) : null;
  }

  function callsignPageFor(sign) {
    const key = normalizeCallText(sign);
    return key ? (CALLSIGN_PAGES[key] || null) : null;
  }

  


  function cardVisitLink(card, page) {
    const direct = String((card && card.page) || '').trim();
    if (direct) return direct;
    if (page && page.url) return page.url;
    const slug = String((card && card.slug) || '').trim();
    return slug ? 'users/preview.html?slug=' + encodeURIComponent(slug) : '';
  }

  function callsignHasCard(item) {
    const sign = item && typeof item === 'object' ? item.sign : item;
    return Boolean(callsignCardFor(item) || callsignPageFor(sign));
  }

  function callsignCardCount() {
    const seen = {};
    let count = 0;
    callsignItems().forEach(function (item) {
      if (!callsignHasCard(item)) return;
      const card = callsignCardFor(item);
      const page = callsignPageFor(item.sign);
      const key = card
        ? 'card:' + (card.key || card.slug || card.callsign || '')
        : (page ? 'page:' + page.url : '');
      if (!key || seen[key]) return;
      seen[key] = true;
      count++;
    });
    return count;
  }

  function updateCallsignCardCount() {
    const node = document.querySelector('[data-call-count="cards"]');
    if (node) node.textContent = String(callsignCardCount());
  }

  async function loadCallsignCards(force) {
    if (!Store || (typeof Store.listAllCards !== 'function' && typeof Store.listCards !== 'function')) return;
    if (callsignCardsLoading) return;
    if (callsignCardsLoaded && !force) return;
    const token = ++callsignCardsToken;
    callsignCardsLoading = true;
    try {
       
      const cards = typeof Store.listAllCards === 'function'
        ? await Store.listAllCards()
        : await Store.listCards();
      if (token !== callsignCardsToken) return;
      const map = {};
      const byId = {};
      const byName = {};
      const list = [];
      (Array.isArray(cards) ? cards : []).forEach(function (card) {
        const key = normalizeCallsignKey(card && card.callsign);
        if (!key) return;
        if (!map[key]) map[key] = card;
        const sourceId = String((card && card.sourceId) || '').trim();
        if (sourceId && !byId[sourceId]) byId[sourceId] = card;
        const name = String((card && card.name) || '').trim();
        if (name) {
          const combo = normalizeCallText(card.callsign) + '|' + normalizeCallText(name);
          if (!byName[combo]) byName[combo] = card;
        }
        list.push(card);
      });
      callsignCardMap = map;
      callsignCardById = byId;
      callsignCardByName = byName;
      callsignCardList = list;
      callsignCardsLoaded = true;
      

      reconcileCallsignRows(list);
    } catch (error) {
      callsignCardMap = {};
      callsignCardById = {};
      callsignCardByName = {};
      callsignCardList = [];
      callsignCardsLoaded = false;
    } finally {
      callsignCardsLoading = false;
      updateCallsignCounts(callsignItems());
      updateCallsignCardCount();
      renderCallsigns();
      if (els.callsignEditorModal && !els.callsignEditorModal.hidden) refreshCallsignEditorAccess();
    }
  }

  

  function rememberCallsignCard(card) {
    if (!card || !String(card.callsign || '').trim()) return;
    const key = String(card.key || '');
    if (key) {
      callsignCardList = callsignCardList.filter(function (item) {
        return String(item.key || '') !== key;
      });
    }
    callsignCardList.push(card);
    const signKey = normalizeCallsignKey(card.callsign);
    if (signKey) callsignCardMap[signKey] = card;
    const sourceId = String(card.sourceId || '');
    if (sourceId) callsignCardById[sourceId] = card;
    const name = String(card.name || '').trim();
    if (name) {
      callsignCardByName[normalizeCallText(card.callsign) + '|' + normalizeCallText(name)] = card;
    }
  }

  


  const CALLSIGN_MIGRATION_FLAG = 'dvz.callsigns.migrated.v2';
  let callsignMigrationRunning = false;

  async function migrateLocalCallsigns() {
    if (callsignMigrationRunning) return false;
    if (!Content || typeof Content.getCallsignOverrides !== 'function') return false;
    if (!Store || typeof Store.isRemote !== 'function' || !Store.isRemote()) return false;
    if (!canManageRegistry() || typeof Store.saveMemberCard !== 'function') return false;
    try {
      if (window.localStorage.getItem(CALLSIGN_MIGRATION_FLAG) === '1') return false;
    } catch (error) {
      return false;
    }
    const overrides = Content.getCallsignOverrides() || {};
    const edits = overrides.edits && typeof overrides.edits === 'object' ? overrides.edits : {};
    const added = Array.isArray(overrides.added) ? overrides.added : [];
    const removed = Array.isArray(overrides.removed) ? overrides.removed : [];
    const editIds = Object.keys(edits);
    if (!editIds.length && !added.length && !removed.length) {
      markCallsignMigration();
      return false;
    }
    callsignMigrationRunning = true;
    let changed = 0;
    try {
      if (!callsignCardsLoaded) await loadCallsignCards();
      const rows = Content.getCallsigns();
      const byId = {};
      const addedIds = {};
      rows.forEach(function (row) { if (row && row.id) byId[row.id] = row; });
      added.forEach(function (row) { if (row && row.id) addedIds[row.id] = true; });

      async function pushRow(row) {
        if (!row || !String(row.sign || '').trim()) return;
        const card = callsignCardFor(row);
        try {
          const saved = await Store.saveMemberCard(card ? String(card.key || '') : '', {
            name: String(row.name || ''),
            callsign: String(row.sign || ''),
            radio: String(row.radio || ''),
            radioPrev: card ? String(card.radioPrev || '') : '',
            joinedAt: callsignJoinedDate(row.date),
            position: String(row.position || ''),
            mail: String(row.email || ''),
            bio: card ? String(card.bio || '') : String(row.bio || ''),
            socials: card && card.socials ? card.socials : {},
            isSk: /^SK(?:\s*-\s*)?/i.test(String(row.date || '')),
            active: Boolean(row.active),
            roundtable: String(row.roundtable || ''),
            leader: Boolean(row.leader),
            sourceId: card ? String(card.sourceId || row.id || '') : String(row.id || '')
          });
          rememberCallsignCard(saved);
          changed += 1;
        } catch (error) {
           
          if (!error || !error.status || error.status >= 500) throw error;
        }
      }

      for (const id of editIds) {
        if (removed.indexOf(id) !== -1 || addedIds[id]) continue;
        await pushRow(byId[id]);
      }
      for (const row of added) {
        if (!row || removed.indexOf(row.id) !== -1) continue;
        await pushRow(row);
      }
      for (const id of removed) {
        const card = callsignCardById[String(id)] || null;
        if (!card || !card.key) continue;
        try {
          await Store.removeMemberCard(card.key);
        } catch (error) {
          if (!error || !error.status || error.status >= 500) throw error;
          continue;
        }
        callsignCardList = callsignCardList.filter(function (item) {
          return String(item.key || '') !== String(card.key);
        });
        changed += 1;
      }
      markCallsignMigration();
      if (changed) {
         
        Content.clearCallsignOverrides();
        initCallsigns();
        renderRecords();
        showToast('Реестр перенесён на сервер', 'Правки теперь видны на всех устройствах.');
      }
      return changed > 0;
    } catch (error) {
       
      return false;
    } finally {
      callsignMigrationRunning = false;
    }
  }

  function markCallsignMigration() {
    try {
      window.localStorage.setItem(CALLSIGN_MIGRATION_FLAG, '1');
    } catch (error) {   }
  }

   
  function formatCallDate(value) {
    const raw = String(value == null ? '' : value).trim();
    const match = raw.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
    if (match) return match[3] + '.' + match[2] + '.' + match[1];
    const iso = raw.match(/^(\d{4})[.\-/](\d{2})[.\-/](\d{2})$/);
    if (iso) return iso[1] + '.' + iso[2] + '.' + iso[3];
    return raw;
  }

  

  function callsignSiteStamp(item) {
    const card = callsignCardFor(item);
    if (!card) return 0;
    const stamp = Number(card.accountCreatedAt || card.registeredAt ||
      (String(card.kind || '') === 'account' ? card.createdAt : 0)) || 0;
    return stamp > 0 ? stamp : 0;
  }

  function formatSiteStamp(value) {
    const stamp = Number(value) || 0;
    if (!stamp) return '';
    const date = new Date(stamp);
    if (isNaN(date.getTime())) return '';
    return date.getFullYear() + '.' + pad2(date.getMonth() + 1) + '.' + pad2(date.getDate());
  }

   
  function todayCallDate() {
    const now = new Date();
    return now.getFullYear() + '.' + pad2(now.getMonth() + 1) + '.' + pad2(now.getDate());
  }

  const callsignCollator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });

  function callsignDateValue(value) {
    const raw = String(value == null ? '' : value).trim().replace(/^SK(?:\s*-\s*)?/i, '');
    const full = raw.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
    if (full) return Number(full[3] + full[2] + full[1]);
    const iso = raw.match(/^(\d{4})[.\-/](\d{2})[.\-/](\d{2})$/);
    if (iso) return Number(iso[1] + iso[2] + iso[3]);
    if (/^\d{4}$/.test(raw)) return Number(raw + '0000');
    return 0;
  }

  


  function callsignGroupRank(item) {
    const sign = String((item && item.sign) || '').trim();
    if (!sign) return 3;
    if (/^\d/.test(sign)) return 0;
    if (/^[A-Za-z]/.test(sign)) return 1;
    return 2;
  }

  function sortCallsignItems(items) {
    let key = state.callsignSortKey;
    const direction = state.callsignSortDir === 'desc' ? -1 : 1;
    

    if (key === 'siteDate' && !items.some(function (item) { return Number(item.siteDate) > 0; })) {
      key = 'date';
    }

    return items.map(function (item, index) {
      return { item: item, index: index };
    }).sort(function (a, b) {
      let result = 0;
      if (key === 'siteDate') {
        const aValue = Number(a.item.siteDate) || 0;
        const bValue = Number(b.item.siteDate) || 0;
        if (!aValue || !bValue) {
          if (!aValue && !bValue) {
            

            const aEmpty = !String(a.item.date || '').trim().replace(/^SK(?:\s*-\s*)?/i, '');
            const bEmpty = !String(b.item.date || '').trim().replace(/^SK(?:\s*-\s*)?/i, '');
            if (aEmpty || bEmpty) {
              if (aEmpty && bEmpty) result = 0;
              else return aEmpty ? 1 : -1;
            } else {
              result = callsignDateValue(a.item.date) - callsignDateValue(b.item.date);
            }
          } else {
            return aValue ? -1 : 1;
          }
        } else {
          result = aValue - bValue;
        }
      } else if (key === 'date') {
        const aEmpty = !String(a.item.date || '').trim().replace(/^SK(?:\s*-\s*)?/i, '');
        const bEmpty = !String(b.item.date || '').trim().replace(/^SK(?:\s*-\s*)?/i, '');
        if (aEmpty || bEmpty) {
          if (aEmpty && bEmpty) result = 0;
          else return aEmpty ? 1 : -1;
        } else {
          result = callsignDateValue(a.item.date) - callsignDateValue(b.item.date);
        }
      } else if (key === 'name') {
        const aValue = a.item.name;
        const bValue = b.item.name;
        if (!aValue || !bValue) {
          if (!aValue && !bValue) result = 0;
          else return !aValue ? 1 : -1;
        } else {
          result = callsignCollator.compare(aValue, bValue);
        }
      } else {
         
        result = callsignGroupRank(a.item) - callsignGroupRank(b.item);
        if (result === 0) {
          const aValue = String(a.item.sign || '').trim();
          const bValue = String(b.item.sign || '').trim();
          if (!aValue || !bValue) {
            if (!aValue && !bValue) result = 0;
            else return !aValue ? 1 : -1;
          } else {
            result = callsignCollator.compare(aValue, bValue);
          }
        }
      }
      if (result === 0) result = a.index - b.index;
      return result * direction;
    }).map(function (entry) { return entry.item; });
  }

  function updateCallsignSortUI() {
    const key = state.callsignSortKey;
    const direction = state.callsignSortDir;
    $$('.callsign-sort-btn').forEach(function (button) {
      const active = button.dataset.sort === key;
      const th = button.closest('th');
      if (th) th.setAttribute('aria-sort', active ? (direction === 'asc' ? 'ascending' : 'descending') : 'none');
      button.classList.toggle('is-active', active);
    });
    if (els.callsignSort) els.callsignSort.value = key ? key + '-' + direction : 'source';
  }

  function setCallsignSort(key, direction) {
    const fields = ['sign', 'name', 'date', 'siteDate'];
    if (fields.indexOf(key) === -1) {
      state.callsignSortKey = '';
      state.callsignSortDir = 'asc';
    } else if (key === state.callsignSortKey && !direction) {
      state.callsignSortDir = state.callsignSortDir === 'asc' ? 'desc' : 'asc';
    } else {
      state.callsignSortKey = key;
      state.callsignSortDir = direction === 'desc' ? 'desc' : direction === 'asc' ? 'asc' : (key === 'date' || key === 'siteDate' ? 'desc' : 'asc');
    }
    updateCallsignSortUI();
    renderCallsigns();
  }

  

  function callsignInlineInput(field, value, options) {
    const opts = options || {};
    return '<input class="call-inline-input' + (opts.className ? ' ' + opts.className : '') +
      '" type="' + (opts.type || 'text') + '" data-inline-field="' + field + '" value="' +
      escapeHTML(value == null ? '' : value) + '"' +
      (opts.placeholder ? ' placeholder="' + escapeHTML(opts.placeholder) + '"' : '') +
      ' autocomplete="off" spellcheck="false" aria-label="' + escapeHTML(opts.label || field) + '">';
  }

  function callsignInlineCheck(field, checked, label) {
    return '<label class="call-inline-check"><input type="checkbox" data-inline-field="' + field + '"' +
      (checked ? ' checked' : '') + '><span>' + escapeHTML(label) + '</span></label>';
  }

   
  const CALLSIGN_ROUNDTABLE = {
    yes: 'Да',
    rare: 'Редко',
    no: 'Нет'
  };

  function callsignRoundtableText(value) {
    return CALLSIGN_ROUNDTABLE[String(value || '').toLowerCase()] || '';
  }

  function callsignInlineSelect(field, value, options) {
    const opts = options || {};
    const current = String(value || '');
    return '<select class="call-inline-input call-inline-select" data-inline-field="' + escapeHTML(field) +
      '" aria-label="' + escapeHTML(opts.label || field) + '">' +
      (opts.items || []).map(function (entry) {
        return '<option value="' + escapeHTML(entry.value) + '"' +
          (entry.value === current ? ' selected' : '') + '>' + escapeHTML(entry.label) + '</option>';
      }).join('') +
      '</select>';
  }

   
  const CALLSIGN_RIGHTS = [
    { key: 'isAdmin', short: 'Адм', title: 'Администратор', cls: 'admin' },
    { key: 'isLeader', short: 'Рук', title: 'Руководитель клуба', cls: 'leader' },
    { key: 'isEditor', short: 'Нов', title: 'Редактор новостей', cls: 'news' },
    { key: 'isCallsignsEditor', short: 'Реестр', title: 'Редактор реестра', cls: 'registry' },
    { key: 'isExtended', short: 'Инфо', title: 'Расширенная информация', cls: 'extended' }
  ];

  function callsignRightChip(right) {
    return '<span class="call-right call-right--' + right.cls + '" title="' + escapeHTML(right.title) + '">' +
      '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>' +
      '<span>' + escapeHTML(right.short) + '</span></span>';
  }

  function callsignRightsMarkup(account, empty) {
    if (!account) return empty;
     
    const marks = account.isAdmin
      ? [CALLSIGN_RIGHTS[0]]
      : CALLSIGN_RIGHTS.slice(1).filter(function (right) {
        return Boolean(account[right.key]);
      });
    if (!marks.length) return empty;
    return '<span class="call-rights">' + marks.map(callsignRightChip).join('') + '</span>';
  }

  

  function callsignRightsCell(item, account, empty, admin) {
    if (!account) {
      if (!admin) return empty;
      return '<button class="call-rights-add" type="button" data-rights-create="' + escapeHTML(item.id) + '"' +
        ' title="Создать учётную запись и назначить права">' +
        '<svg class="icon" aria-hidden="true"><use href="#i-plus"/></svg><span>Учётка</span></button>';
    }
    if (account.isAdmin) {
      return '<span class="call-rights">' + callsignRightChip(CALLSIGN_RIGHTS[0]) + '</span>';
    }
    if (!admin) return callsignRightsMarkup(account, empty);
    return '<span class="call-rights call-rights--edit">' +
      CALLSIGN_RIGHTS.slice(1).map(function (right) {
        const on = Boolean(account[right.key]);
        return '<label class="call-right-check call-right-check--' + right.cls + (on ? ' is-on' : '') + '"' +
          ' title="' + escapeHTML(right.title) + '">' +
          '<input type="checkbox" data-right-toggle="' + right.key + '"' +
          ' data-right-email="' + escapeHTML(account.email) + '"' +
          ' aria-label="' + escapeHTML(right.title) + '"' +
          (on ? ' checked' : '') + '>' +
          '<span>' + escapeHTML(right.short) + '</span></label>';
      }).join('') + '</span>';
  }

  function callsignRow(item, editMode) {
    const admin = isAdmin();
    const manager = canManageRegistry();
    const inline = Boolean(editMode) && canEditCallsignRow(item) && !(item.account && manager);
    const unknown = '<span class="call-empty" aria-label="не указано">—</span>';
    const name = item.name ? escapeHTML(item.name) : unknown;
    const card = callsignCardFor(item);
    const page = callsignPageFor(item.sign);
    const accountInfo = callsignAccountFor(item);
    const staff = Boolean(item.leader
      || (accountInfo && (accountInfo.isAdmin || accountInfo.isLeader))
      || /Администратор|Руководитель/i.test(String((card && card.role) || item.role || '')));
    

    const sign = '<span class="call-sign' + (staff ? ' call-sign--staff' : '') + '">' +
      escapeHTML(item.sign) + '</span>';
     
    const visitUrl = cardVisitLink(card, page);
    const visitTitle = 'Открыть визитку ' + item.sign + ' в небольшом окне';
    const visitLink = state.user && visitUrl
      ? '<a class="call-card call-visit" href="' + escapeHTML(visitUrl) + '" data-visit-link data-visit-label="' + escapeHTML(item.sign) + '" title="' + escapeHTML(visitTitle) + '" aria-label="' + escapeHTML(visitTitle) + '">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-user"/></svg><span>Визитка</span></a>'
      : (state.user ? unknown : '');
     
    const email = state.user
      ? (item.email
        ? '<a class="call-email" href="mailto:' + escapeHTML(item.email) + '">' + escapeHTML(item.email).replace(/@/g, '@<wbr>') + '</a>'
        : unknown)
      : '';
    const radio = item.radio
      ? '<span class="call-radio">' + escapeHTML(item.radio) + '</span>'
      : unknown;
     
    const silentKey = String(item.date || '').match(/^SK(?:\s*-\s*(.*))?$/i);
    const isSk = Boolean(silentKey);
     
    let date = '<span class="call-date call-date--unknown">Не известно</span>';
    const dateSource = silentKey ? (silentKey[1] || '') : item.date;
    if (dateSource) {
      const stamp = formatCallDate(dateSource);
      if (stamp) date = '<span class="call-date">' + escapeHTML(stamp) + '</span>';
    }
     
    const siteStampText = formatSiteStamp(Number(item.siteDate) || callsignSiteStamp(item));
    const siteDate = siteStampText
      ? '<span class="call-date">' + escapeHTML(siteStampText) + '</span>'
      : unknown;
    const sk = isSk ? '<span class="call-sk">SK</span>' : unknown;
    const positionText = visiblePosition(item.position);
    const position = positionText
      ? '<span class="call-position">' + escapeHTML(positionText) + '</span>'
      : unknown;
     
    const bioText = String((card && card.bio) || '').trim();
    const bio = bioText
      ? '<span class="call-bio" title="' + escapeHTML(bioText) + '">' + escapeHTML(bioText) + '</span>'
      : unknown;
    const roundtableValue = String(item.roundtable || '');
    const roundtableText = callsignRoundtableText(roundtableValue);
    const roundtable = roundtableText
      ? '<span class="call-roundtable call-roundtable--' + escapeHTML(roundtableValue) + '">' + escapeHTML(roundtableText) + '</span>'
      : unknown;
     
    const avatarPhoto = cardPhotoSource(card);
    const avatar = avatarPhoto
      ? '<span class="call-avatar-yes" title="Аватарка загружена" aria-label="Аватарка загружена">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>' +
        '</span>'
      : unknown;
    const leader = item.leader ? 'Да' : unknown;

    

    const memberAcc = manager ? accountInfo : null;
    const rights = manager ? callsignRightsCell(item, memberAcc, unknown, admin) : '';
    const rightsCellFilled = Boolean(manager && (memberAcc || admin));
    const memberAccount = String((memberAcc && memberAcc.email) || item.account || '').trim();
    


    const memberLabel = 'Редактировать участника';
    const memberBtn = manager && !inline
      ? '<button class="pencil-btn call-member-btn" type="button" data-member-edit="' + escapeHTML(item.id) + '"' +
          (memberAccount ? ' data-member-account="1"' : '') +
          ' aria-label="' + memberLabel + '" title="' + memberLabel + '">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-edit"/></svg>' +
        '</button>'
      : '';

    


    let signCell = '<span class="call-sign-wrap">' +
        '<span class="call-member-slot">' + memberBtn + '</span>' +
        sign +
      '</span>';
    let nameCell = name;
    let dateCell = date;
    let emailCell = email;
    let radioCell = radio;
    let positionCell = position;
    let roundtableCell = roundtable;
    let leaderCell = leader;
    let skCell = sk;
    let actions = '';

    if (inline) {
      nameCell = callsignInlineInput('name', item.name, { label: 'Имя', placeholder: 'Имя' });
      radioCell = callsignInlineInput('radio', item.radio, { label: 'Радиолюбительский позывной', placeholder: 'R4HXX' });
      positionCell = callsignInlineInput('position', item.position, { label: 'Должность', placeholder: 'Должность в клубе' });
      roundtableCell = callsignInlineSelect('roundtable', roundtableValue, {
        label: 'Участие в круглых столах',
        items: [
          { value: '', label: 'Не указано' },
          { value: 'yes', label: 'Да' },
          { value: 'rare', label: 'Редко' },
          { value: 'no', label: 'Нет' }
        ]
      });
      if (admin) {
        leaderCell = callsignInlineCheck('leader', item.leader, 'Да');
      }
      if (manager) {
        signCell = callsignInlineInput('sign', item.sign, { label: 'Гражданский позывной', placeholder: 'Позывной' });
        dateCell = callsignInlineInput('date', callsignDateInputValue(item), {
          className: 'call-inline-input--date',
          label: 'Дата регистрации в клубе',
          placeholder: 'ГГГГ.ММ.ДД'
        });
        emailCell = callsignInlineInput('email', item.email, {
          type: 'email',
          label: 'Почтовый ящик',
          placeholder: 'mail@example.ru'
        });
        skCell = callsignInlineCheck('sk', isSk, 'SK');
      }
      actions = '<td class="call-admin-cell call-inline-actions" data-label="Действия">' +
        '<button class="call-edit-btn is-icon-only pencil-btn call-inline-save" type="button" data-inline-save="' + escapeHTML(item.id) + '" aria-label="Сохранить изменения" title="Сохранить">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>' +
        '</button>' +
        '<button class="call-edit-btn is-icon-only pencil-btn call-inline-cancel" type="button" data-inline-cancel="' + escapeHTML(item.id) + '" aria-label="Отменить изменения" title="Отмена">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>' +
        '</button>' +
      '</td>';
    }

    

    const rowClickable = manager && !inline;
    const rowAttrs = rowClickable
      ? ' data-member-row="' + escapeHTML(item.id) + '" tabindex="0"' +
        (memberAccount ? ' data-member-account="1"' : '')
      : '';

    return '<tr data-call-id="' + escapeHTML(item.id) + '"' + rowAttrs + ' class="' +
        (inline ? 'call-row--editing ' : '') +
        (rowClickable ? 'call-row--clickable ' : '') +
        (item.source === false ? 'call-row--local ' : '') +
        (card || page ? 'call-row--has-card ' : '') +
        (item.leader ? 'call-row--leader' : '') + '">' +
      '<td class="call-sign-cell" data-label="Гражданский позывной">' + signCell + '</td>' +
      '<td class="call-name-cell" data-label="Имя">' + nameCell + '</td>' +
      '<td class="call-date-cell" data-label="Дата регистрации в клубе">' + dateCell + '</td>' +
      '<td class="call-sitedate-cell' + (inline || item.siteDate ? '' : ' is-empty') + '" data-label="Дата регистрации на сайте">' + siteDate + '</td>' +
      '<td class="call-email-cell' + (inline || item.email ? '' : ' is-empty') + '" data-label="Почтовый ящик">' + emailCell + '</td>' +
      '<td class="call-radio-cell' + (inline || item.radio ? '' : ' is-empty') + '" data-label="Радиолюбительский позывной">' + radioCell + '</td>' +
      '<td class="call-position-cell' + (inline || item.position ? '' : ' is-empty') + '" data-label="Должность">' + positionCell + '</td>' +
      '<td class="call-bio-cell' + (bioText ? '' : ' is-empty') + '" data-label="Дополнительная информация">' + bio + '</td>' +
      '<td class="call-roundtable-cell' + (inline || roundtableText ? '' : ' is-empty') + '" data-label="Участие в круглых столах">' + roundtableCell + '</td>' +
      '<td class="call-avatar-cell' + (avatarPhoto ? '' : ' is-empty') + '" data-label="Аватарка">' + avatar + '</td>' +
      '<td class="call-rights-cell' + (rightsCellFilled ? '' : ' is-empty') + '" data-label="Права">' + rights + '</td>' +
      '<td class="call-leader-cell' + (inline || item.leader ? '' : ' is-empty') + '" data-label="Руководство клуба">' + leaderCell + '</td>' +
      '<td class="call-visit-cell' + (visitUrl ? '' : ' is-empty') + '" data-label="Визитка">' + visitLink + '</td>' +
      '<td class="call-sk-cell' + (inline || isSk ? '' : ' is-empty') + '" data-label="SK">' + skCell + '</td>' +
      actions +
      '</tr>';
  }

  const FIT_CALL_MIN = 8.5;

  



  function fitCardCalls(scope) {
    const root = scope || document;
    const nodes = $$('.vc-card-call-text', root).filter(function (el) {
      return el.getClientRects().length > 0;
    });
    if (!nodes.length) return;
    const plan = [];
    nodes.forEach(function (el) {
      el.style.fontSize = '';
      const parent = el.parentElement;
      if (!parent) return;
      let available = parent.clientWidth;
      const marks = parent.querySelector('.call-tile-marks');
      if (marks) {
        const styles = window.getComputedStyle(parent);
        const gap = parseFloat(styles.columnGap) || parseFloat(styles.gap) || 0;
        available -= marks.getBoundingClientRect().width + gap;
      }
      if (available <= 0) return;
      const base = parseFloat(window.getComputedStyle(el).fontSize) || 18;
      const needed = el.scrollWidth;
      if (needed <= available + 0.5) return;
      let size = Math.floor((base * available / needed) * 10) / 10;
      size = Math.max(FIT_CALL_MIN, Math.min(base, size));
      plan.push({ el: el, size: size, available: available });
    });
    plan.forEach(function (item) {
      item.el.style.fontSize = item.size + 'px';
    });
     
    plan.forEach(function (item) {
      let guard = 0;
      while (item.el.scrollWidth > item.available + 0.5 && item.size > FIT_CALL_MIN && guard < 12) {
        item.size = Math.round((item.size - 0.4) * 10) / 10;
        item.el.style.fontSize = item.size + 'px';
        guard += 1;
      }
    });
  }

  let cardCallFitTimer = 0;
  function scheduleCardCallFit() {
    window.clearTimeout(cardCallFitTimer);
    cardCallFitTimer = window.setTimeout(function () { fitCardCalls(document); }, 120);
  }

  

  function renderCallsignAccess() {
    const guest = !state.user;
    const limited = guest || !hasExtendedAccess();
    if (els.callsignGate) els.callsignGate.hidden = true;
    if (els.callsignApp) {
      els.callsignApp.hidden = false;
      

      els.callsignApp.classList.toggle('callsigns--guest', guest);
      els.callsignApp.classList.toggle('callsigns--limited', limited);
    }
    if (els.callsignAside) els.callsignAside.hidden = false;
     
    const accessTab = document.getElementById('call-tab-access');
    const canSeeAccess = canManageRegistry();
    if (accessTab) accessTab.hidden = !canSeeAccess;
    if (!canSeeAccess && state.callsignTab === 'access') state.callsignTab = 'all';
    if (limited) {
      state.callsignTab = 'all';
      state.callsignSortKey = 'siteDate';
      state.callsignSortDir = 'desc';
    }
    if (els.callsignApp) {
      $$('.reveal', els.callsignApp).forEach(function (node) { node.classList.add('is-visible'); });
      if (els.callsignAside) els.callsignAside.classList.add('is-visible');
    }
    return true;
  }

  function renderCallsigns() {
    if (!els.callsignBody) return;
    const all = callsignItems();
    

    all.forEach(function (item) {
      item.siteDate = callsignSiteStamp(item);
    });
    const fullInfo = hasExtendedAccess();
    const tab = fullInfo ? (state.callsignTab || 'all') : 'all';
    const query = normalizeCallText(state.callsignQuery);
    

    const accessUsers = canManageRegistry() && Store && typeof Store.listUsers === 'function'
      ? Store.listUsers()
      : [];
    const matches = all.filter(function (item) {
      if (tab === 'cards') {
        if (!callsignHasCard(item)) return false;
      } else if (tab === 'leaders') {
        if (!item.leader) return false;
      } else if (tab === 'access') {
        if (!callsignAccountFor(item, accessUsers)) return false;
      }
      if (!query) return true;
      

      const card = callsignCardFor(item);
      const silentKey = Boolean(card && card.isSk) || /^SK\b/i.test(String(item.date || '').trim());
      const text = (fullInfo
        ? item.sign + ' ' + item.name + ' ' + (item.email || '') + ' ' + (item.radio || '') +
          ' ' + (item.position || '') + ' ' + (card && card.bio ? card.bio : '')
        : item.sign + ' ' + item.name) + (silentKey ? ' sk silent key' : '');
      return normalizeCallText(text).indexOf(query) !== -1;
    });
     
    const sorted = sortCallsignItems(matches);
    const editing = canManageRegistry() && Boolean(state.user) && state.callsignEditMode;
    const hasMatches = matches.length > 0;

    if (els.callsignTable) {
      els.callsignTable.classList.toggle('is-editing', editing);
       
      els.callsignTable.classList.toggle('callsign-table--guest', !state.user);
       
      els.callsignTable.classList.toggle('callsign-table--manager', canManageRegistry());
      els.callsignTable.hidden = !hasMatches;
    }
    if (els.callsignAdminTh) els.callsignAdminTh.hidden = !editing;
    if (els.callsignBody) {
      els.callsignBody.innerHTML = sorted.map(function (item) {
        return callsignRow(item, editing);
      }).join('');
    }
    if (els.callsignTablewrap) els.callsignTablewrap.hidden = false;
    if (els.callsignEmpty) els.callsignEmpty.hidden = hasMatches;
    if (els.callsignCount) {
      const noun = plural(matches.length, ['позывной', 'позывных', 'позывных']);
      els.callsignCount.textContent = query
        ? 'Найдено ' + matches.length + ' ' + noun + ' из ' + all.length
        : (tab === 'cards'
          ? 'С карточкой: ' + matches.length + ' ' + noun
          : (tab === 'leaders'
            ? 'В руководстве клуба: ' + matches.length + ' ' + noun
            : (tab === 'access'
              ? 'С доступом на сайт: ' + matches.length + ' ' + noun
              : 'Показано ' + matches.length + ' ' + noun)));
    }
  }

  function setCallsignTab(tabId, moveFocus) {
     
    const tabs = $$('[data-call-tab]').filter(function (tab) { return !tab.hidden; });
    if (!tabs.length) return;
    const exists = tabs.some(function (tab) { return tab.dataset.callTab === tabId; });
    state.callsignTab = exists ? tabId : 'all';

    tabs.forEach(function (tab) {
      const active = tab.dataset.callTab === state.callsignTab;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.tabIndex = active ? 0 : -1;
      if (active) {
        const panel = document.getElementById(tab.getAttribute('aria-controls'));
        if (panel) panel.setAttribute('aria-labelledby', tab.id);
        if (moveFocus) tab.focus();
      }
    });

    renderCallsigns();
  }

  function handleCallsignTabKey(event) {
    const tabs = $$('[data-call-tab]').filter(function (tab) { return !tab.hidden; });
    const index = tabs.indexOf(event.currentTarget);
    if (index === -1) return;
    let next = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    setCallsignTab(tabs[next].dataset.callTab, true);
  }

  function initCallsigns() {
    if (!els.callsignBody) return;
    if (!renderCallsignAccess()) {
      els.callsignBody.innerHTML = '';
      return;
    }
    const all = callsignItems();
    updateCallsignCounts(all);

    $$('[data-call-tab]').forEach(function (tab) {
      tab.tabIndex = tab.dataset.callTab === 'all' ? 0 : -1;
    });

    updateCallsignCardCount();
    updateCallsignSortUI();
    renderCallsigns();
    Promise.resolve(loadCallsignCards()).then(function () {
      return migrateLocalCallsigns();
    }).catch(function () {});
    

    if (canManageRegistry() && Store && typeof Store.isRemote === 'function' && Store.isRemote() &&
        typeof Store.refreshUsers === 'function' &&
        !(typeof Store.listUsers === 'function' && Store.listUsers().length)) {
      Store.refreshUsers().then(function () {
        if (!els.callsignBody) return;
        updateCallsignCounts(callsignItems());
        renderCallsigns();
      }).catch(function () {});
    }
  }

   
  function updateCallsignCounts(all) {
    const list = Array.isArray(all) ? all : callsignItems();
    const accessUsers = canManageRegistry() && Store && typeof Store.listUsers === 'function'
      ? Store.listUsers()
      : [];
    let leaderCount = 0;
    let accessCount = 0;
    list.forEach(function (item) {
      if (item.leader) leaderCount += 1;
      if (accessUsers.length && callsignAccountFor(item, accessUsers)) accessCount += 1;
    });
    $$('[data-call-count]').forEach(function (node) {
      const key = node.dataset.callCount;
      node.textContent = key === 'all'
        ? list.length
        : (key === 'leaders' ? leaderCount : (key === 'access' ? accessCount : 0));
    });
    if (els.callsignTotal) {
      els.callsignTotal.textContent = list.length + ' ' + plural(list.length, ['позывной', 'позывных', 'позывных']);
    }
    const emptyNote = $('#callsign-empty p');
    if (emptyNote) {
      emptyNote.textContent = 'Проверьте написание или попробуйте другое имя. В реестре — ' + list.length + ' ' + plural(list.length, ['запись', 'записи', 'записей']) + '.';
    }
  }

   

  

  let xlsxCrcTable = null;

  function xlsxCrc32(bytes) {
    if (!xlsxCrcTable) {
      xlsxCrcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n += 1) {
        let c = n;
        for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
        xlsxCrcTable[n] = c >>> 0;
      }
    }
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i += 1) {
      crc = xlsxCrcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function zipStore(files) {
    const encoder = new TextEncoder();
    const parts = [];
    const central = [];
    const now = new Date();
    const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2)) & 0xFFFF;
    const dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;
    let offset = 0;

    files.forEach(function (file) {
      const nameBytes = encoder.encode(file.name);
      const dataBytes = typeof file.data === 'string' ? encoder.encode(file.data) : file.data;
      const crc = xlsxCrc32(dataBytes);

      const header = new Uint8Array(30 + nameBytes.length);
      const hv = new DataView(header.buffer);
      hv.setUint32(0, 0x04034b50, true);
      hv.setUint16(4, 20, true);
      hv.setUint16(6, 0x0800, true);
      hv.setUint16(8, 0, true);
      hv.setUint16(10, dosTime, true);
      hv.setUint16(12, dosDate, true);
      hv.setUint32(14, crc, true);
      hv.setUint32(18, dataBytes.length, true);
      hv.setUint32(22, dataBytes.length, true);
      hv.setUint16(26, nameBytes.length, true);
      hv.setUint16(28, 0, true);
      header.set(nameBytes, 30);
      parts.push(header, dataBytes);

      const entry = new Uint8Array(46 + nameBytes.length);
      const ev = new DataView(entry.buffer);
      ev.setUint32(0, 0x02014b50, true);
      ev.setUint16(4, 20, true);
      ev.setUint16(6, 20, true);
      ev.setUint16(8, 0x0800, true);
      ev.setUint16(10, 0, true);
      ev.setUint16(12, dosTime, true);
      ev.setUint16(14, dosDate, true);
      ev.setUint32(16, crc, true);
      ev.setUint32(20, dataBytes.length, true);
      ev.setUint32(24, dataBytes.length, true);
      ev.setUint16(28, nameBytes.length, true);
      ev.setUint16(30, 0, true);
      ev.setUint16(32, 0, true);
      ev.setUint16(34, 0, true);
      ev.setUint16(36, 0, true);
      ev.setUint32(38, 0, true);
      ev.setUint32(42, offset, true);
      entry.set(nameBytes, 46);
      central.push(entry);
      offset += header.length + dataBytes.length;
    });

    const centralSize = central.reduce(function (sum, entry) { return sum + entry.length; }, 0);
    const end = new Uint8Array(22);
    const ev2 = new DataView(end.buffer);
    ev2.setUint32(0, 0x06054b50, true);
    ev2.setUint16(8, files.length, true);
    ev2.setUint16(10, files.length, true);
    ev2.setUint32(12, centralSize, true);
    ev2.setUint32(16, offset, true);

    return new Blob(parts.concat(central, [end]), {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  }

  function xlsxText(value) {
    return String(value == null ? '' : value)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function xlsxColumn(index) {
    let n = index + 1;
    let out = '';
    while (n > 0) {
      out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  }

  function xlsxCell(value, ref, style) {
    return '<c r="' + ref + '" t="inlineStr"' + (style ? ' s="' + style + '"' : '') +
      '><is><t xml:space="preserve">' + xlsxText(value) + '</t></is></c>';
  }

  function buildCallsignsWorkbook(items) {
    const columns = [
      { title: 'Гражданский позывной', width: 22, value: function (item) { return item.sign; } },
      { title: 'Имя', width: 24, value: function (item) { return item.name; } },
      { title: 'Дата регистрации в клубе', width: 20, value: function (item) {
        return formatCallDate(String(item.date || '').replace(/^SK(?:\s*-\s*)?/i, ''));
      } },
      { title: 'Дата регистрации на сайте', width: 20, value: function (item) {
        return formatSiteStamp(callsignSiteStamp(item));
      } },
      { title: 'SK', width: 6, value: function (item) {
        return /^SK(?:\s*-\s*)?/i.test(String(item.date || '').trim()) ? 'Да' : 'Нет';
      } },
      { title: 'Почтовый ящик', width: 28, value: function (item) { return item.email; } },
      { title: 'Радиолюбительский позывной', width: 24, value: function (item) { return item.radio; } },
      { title: 'Должность', width: 28, value: function (item) { return item.position; } },
      { title: 'Круглые столы', width: 16, value: function (item) { return callsignRoundtableText(item.roundtable) || '—'; } },
      { title: 'Руководство клуба', width: 17, value: function (item) { return item.leader ? 'Да' : 'Нет'; } },
      { title: 'Активный участник', width: 17, value: function (item) { return item.active ? 'Да' : 'Нет'; } }
    ];

    const rows = [];
    rows.push('<row r="1">' + columns.map(function (column, index) {
      return xlsxCell(column.title, xlsxColumn(index) + '1', 1);
    }).join('') + '</row>');
    items.forEach(function (item, rowIndex) {
      const rowNumber = rowIndex + 2;
      rows.push('<row r="' + rowNumber + '">' + columns.map(function (column, index) {
        return xlsxCell(column.value(item), xlsxColumn(index) + rowNumber, 0);
      }).join('') + '</row>');
    });

    const lastColumn = xlsxColumn(columns.length - 1);
    const lastRow = items.length + 1;
    const cols = columns.map(function (column, index) {
      const n = index + 1;
      return '<col min="' + n + '" max="' + n + '" width="' + column.width + '" customWidth="1"/>';
    }).join('');

    const sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<dimension ref="A1:' + lastColumn + lastRow + '"/>' +
        '<sheetViews><sheetView workbookViewId="0">' +
          '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
        '</sheetView></sheetViews>' +
        '<sheetFormatPr defaultRowHeight="15"/>' +
        '<cols>' + cols + '</cols>' +
        '<sheetData>' + rows.join('') + '</sheetData>' +
        '<autoFilter ref="A1:' + lastColumn + lastRow + '"/>' +
      '</worksheet>';

    const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '</Types>';

    const rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>';

    const workbook = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets><sheet name="Позывные" sheetId="1" r:id="rId1"/></sheets>' +
      '</workbook>';

    const workbookRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>';

    const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="2">' +
          '<font><sz val="11"/><name val="Calibri"/></font>' +
          '<font><b/><sz val="11"/><name val="Calibri"/></font>' +
        '</fonts>' +
        '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="2">' +
          '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
          '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
        '</cellXfs>' +
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>';

    return zipStore([
      { name: '[Content_Types].xml', data: contentTypes },
      { name: '_rels/.rels', data: rootRels },
      { name: 'xl/workbook.xml', data: workbook },
      { name: 'xl/_rels/workbook.xml.rels', data: workbookRels },
      { name: 'xl/styles.xml', data: styles },
      { name: 'xl/worksheets/sheet1.xml', data: sheet }
    ]);
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
  }

   
  function callsignExportRows(items) {
    return items.map(function (item) {
      const rawDate = String(item.date || '').trim();
      return {
        sign: item.sign,
        name: item.name,
        date: formatCallDate(rawDate.replace(/^SK(?:\s*-\s*)?/i, '')),
        siteDate: formatSiteStamp(callsignSiteStamp(item)) || '',
        sk: /^SK(?:\s*-\s*)?/i.test(rawDate),
        email: item.email,
        radio: item.radio,
        position: item.position,
        roundtable: item.roundtable || '',
        leader: !!item.leader,
        active: !!item.active
      };
    });
  }

  function callsignExportStamp() {
    const today = new Date();
    return today.getFullYear() + '-' + pad2(today.getMonth() + 1) + '-' + pad2(today.getDate());
  }

  function exportCallsignsXlsx() {
    if (!isAdmin()) return;
    try {
      const items = callsignItems();
      if (!items.length) {
        showToast('Реестр пуст', 'Выгружать пока нечего.');
        return;
      }
      const blob = buildCallsignsWorkbook(items);
      downloadBlob(blob, 'divizion-pozyvnye-' + callsignExportStamp() + '.xlsx');
      showToast('Реестр выгружен', items.length + ' ' + plural(items.length, ['позывной', 'позывных', 'позывных']) + ' — файл Excel на компьютере.');
    } catch (error) {
      showToast('Не удалось выгрузить', error.message || 'Попробуйте ещё раз.');
    }
  }

  function exportCallsignsJson() {
    if (!isAdmin()) return;
    try {
      const items = callsignItems();
      if (!items.length) {
        showToast('Реестр пуст', 'Выгружать пока нечего.');
        return;
      }
      const payload = {
        source: 'divizion63',
        title: 'Клубный реестр позывных',
        exportedAt: new Date().toISOString(),
        total: items.length,
        callsigns: callsignExportRows(items)
      };
      const blob = new Blob([JSON.stringify(payload, null, 2) + '\n'], { type: 'application/json;charset=utf-8' });
      downloadBlob(blob, 'divizion-pozyvnye-' + callsignExportStamp() + '.json');
      showToast('Реестр выгружен', items.length + ' ' + plural(items.length, ['позывной', 'позывных', 'позывных']) + ' — файл JSON на компьютере.');
    } catch (error) {
      showToast('Не удалось выгрузить', error.message || 'Попробуйте ещё раз.');
    }
  }

   
  function yamlScalar(value) {
    if (typeof value === 'boolean') return value ? 'true' : 'false';
    if (typeof value === 'number') return String(value);
    const text = String(value == null ? '' : value).replace(/[\u0000-\u001F\u007F]+/g, ' ').trim();
    if (!text) return "''";
    if (/^[A-Za-z_][A-Za-z0-9_.\/@+-]*$/.test(text) &&
        !/^(true|false|yes|no|on|off|null|~)$/i.test(text)) {
      return text;
    }
    return "'" + text.replace(/'/g, "''") + "'";
  }

  function buildCallsignsYaml(items) {
    const rows = callsignExportRows(items);
    const lines = [
      '# Клубный реестр позывных «Дивизион»',
      'source: divizion63',
      'title: ' + yamlScalar('Клубный реестр позывных'),
      'exportedAt: ' + yamlScalar(new Date().toISOString()),
      'total: ' + rows.length,
      'callsigns:'
    ];
    rows.forEach(function (row) {
      lines.push('  - sign: ' + yamlScalar(row.sign));
      lines.push('    name: ' + yamlScalar(row.name));
      lines.push('    date: ' + yamlScalar(row.date));
      lines.push('    siteDate: ' + yamlScalar(row.siteDate));
      lines.push('    sk: ' + yamlScalar(row.sk));
      lines.push('    email: ' + yamlScalar(row.email));
      lines.push('    radio: ' + yamlScalar(row.radio));
      lines.push('    position: ' + yamlScalar(row.position));
      lines.push('    roundtable: ' + yamlScalar(row.roundtable));
      lines.push('    leader: ' + yamlScalar(row.leader));
      lines.push('    active: ' + yamlScalar(row.active));
    });
    return lines.join('\n') + '\n';
  }

  function exportCallsignsYaml() {
    if (!isAdmin()) return;
    try {
      const items = callsignItems();
      if (!items.length) {
        showToast('Реестр пуст', 'Выгружать пока нечего.');
        return;
      }
      const blob = new Blob([buildCallsignsYaml(items)], { type: 'text/yaml;charset=utf-8' });
      downloadBlob(blob, 'divizion-pozyvnye-' + callsignExportStamp() + '.yaml');
      showToast('Реестр выгружен', items.length + ' ' + plural(items.length, ['позывной', 'позывных', 'позывных']) + ' — файл YAML на компьютере.');
    } catch (error) {
      showToast('Не удалось выгрузить', error.message || 'Попробуйте ещё раз.');
    }
  }

   

  function buildCallDate(year, month, day) {
    const y = Number(year);
    const m = Number(month);
    const d = Number(day);
    if (!y || y < 1900 || y > 2100 || !m || !d || m < 1 || m > 12 || d < 1 || d > 31) return null;
    const date = new Date(y, m - 1, d);
    if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
    return y + '.' + pad2(m) + '.' + pad2(d);
  }

  


  function parseCallDateInput(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return { ok: true, value: '' };
    let match = raw.match(/^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})$/);
    if (match) {
      const canonical = buildCallDate(match[3], match[2], match[1]);
      return { ok: true, value: canonical || raw };
    }
    match = raw.match(/^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})$/);
    if (match) {
      const canonical = buildCallDate(match[1], match[2], match[3]);
      return { ok: true, value: canonical || raw };
    }
    match = raw.match(/^(\d{4})$/);
    if (match) return { ok: true, value: match[1] };
    return { ok: true, value: raw };
  }

  function callsignDateInputValue(item) {
    const raw = String(item.date || '').trim().replace(/^SK(?:\s*-\s*)?/i, '');
    if (!raw) return '';
    const full = raw.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
    if (full) return full[3] + '.' + full[2] + '.' + full[1];
    return raw;
  }

  

  function openCallsignCardEditor(id) {
    if (!isAdmin()) return false;
    const item = id ? findCallsign(id) : null;
    const card = item ? callsignCardFor(item) : null;
    const slug = card ? String(card.slug || '') : '';
    if (!slug) return false;
    if (cardSlugFromHash() === slug) {
      renderCards();
    } else {
      window.location.hash = cardPageLink(slug);
    }
    return true;
  }

  function openCallsignEditor(id) {
    if (!els.callsignEditorModal) return;
    


    if (!id && canManageRegistry()) {
      openMemberNew();
      return;
    }
    const item = id ? findCallsign(id) : null;
    

    if (item && item.account && canManageRegistry() && item.account.indexOf('@') !== -1) {
      if (els.callsignEditorModal && !els.callsignEditorModal.hidden) hideOverlay(els.callsignEditorModal);
      openUserEditor(item.account);
      return;
    }
    if (id && !canManageRegistry()) return;
    if (!id && !canManageRegistry()) return;
    els.callsignEditorForm.reset();
    clearFormError(els.callsignEditorError);

    if (item) {
      els.callsignEditorId.value = item.id;
      els.callsignEditorSign.value = item.sign || '';
      els.callsignEditorName.value = item.name || '';
      els.callsignEditorEmail.value = item.email || '';
      els.callsignEditorRadio.value = item.radio || '';
      els.callsignEditorPosition.value = item.position || '';
      if (els.callsignEditorRoundtable) els.callsignEditorRoundtable.value = String(item.roundtable || '');
      els.callsignEditorDate.value = callsignDateInputValue(item);
      els.callsignEditorLeader.checked = callsignLeaderState(item);
      els.callsignEditorActive.checked = Boolean(item.active);
      els.callsignEditorSk.checked = /^SK(?:\s*-\s*)?/i.test(String(item.date || '').trim());
      if (els.callsignEditorSkRow) els.callsignEditorSkRow.hidden = false;
    } else {
      els.callsignEditorId.value = '';
      els.callsignEditorDate.value = todayCallDate();
      els.callsignEditorPosition.value = '';
      if (els.callsignEditorRoundtable) els.callsignEditorRoundtable.value = '';
      els.callsignEditorLeader.checked = false;
      els.callsignEditorActive.checked = false;
      els.callsignEditorSk.checked = false;
      if (els.callsignEditorSkRow) els.callsignEditorSkRow.hidden = true;
    }

    

    const manager = canManageRegistry();
    if (els.callsignEditorSign) els.callsignEditorSign.readOnly = Boolean(item) && !manager;
    if (els.callsignEditorEmail) els.callsignEditorEmail.readOnly = Boolean(item) && !manager;
    if (els.callsignEditorAdminFields) els.callsignEditorAdminFields.hidden = !manager;
    if (els.callsignEditorLeaderRow) els.callsignEditorLeaderRow.hidden = !isAdmin();
    if (els.callsignEditorActiveRow) els.callsignEditorActiveRow.hidden = !manager;
    if (els.callsignEditorPositionField) els.callsignEditorPositionField.hidden = false;

    els.callsignEditorHeading.textContent = item ? 'Редактировать позывной' : 'Новый позывной';
    delete els.callsignEditorSubmit.dataset.original;
    els.callsignEditorSubmit.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>' +
      (item ? ' Сохранить изменения' : ' Добавить позывной');
    refreshCallsignEditorAccess();
    showOverlay(els.callsignEditorModal, '#callsign-editor-sign');
    loadCallsignCards(true);
  }

   

  

  function callsignAccountFor(item, users) {
    if (!Store || typeof Store.listUsers !== 'function' || !item) return null;
    const list = Array.isArray(users) ? users : Store.listUsers();
    if (!list.length) return null;
    const email = String(item.email || '').trim().toLowerCase();
    if (email) {
      const byEmail = list.find(function (user) {
        return String(user.email || '').trim().toLowerCase() === email;
      });
      if (byEmail) return byEmail;
    }
    const keys = [item.sign, item.radio].map(normalizeCallsignKey).filter(Boolean);
    if (!keys.length) return null;
    return list.find(function (user) {
      return [user.login, user.callsign].map(normalizeCallsignKey).some(function (key) {
        return key && keys.indexOf(key) !== -1;
      });
    }) || null;
  }

   
  function callsignMatchesAccount(item, account) {
    if (!item || !account) return false;
    const email = String(item.email || '').trim().toLowerCase();
    if (email && email === String(account.email || '').trim().toLowerCase()) return true;
    const keys = [account.login, account.callsign].map(normalizeCallsignKey).filter(Boolean);
    if (!keys.length) return false;
    return [item.sign, item.radio].map(normalizeCallsignKey).some(function (key) {
      return key && keys.indexOf(key) !== -1;
    });
  }

  



  function syncCallsignRowsForAccount(account, position) {
    if (!Content || !account) return;
    

    if (Store && typeof Store.isRemote === 'function' && Store.isRemote()) {
      Promise.resolve(loadCallsignCards(true)).catch(function () {});
      return;
    }
    const leader = Boolean(account.isLeaderFlag !== undefined
      ? account.isLeaderFlag
      : (account.isAdmin || account.isLeader));
    const nextPosition = position === undefined ? null : String(position || '').trim().replace(/\s+/g, ' ');
    const accountSign = String(account.callsign || '').trim();
    const accountName = String(account.name || '').trim();
    const accountEmail = String(account.email || account.mail || '').trim().toLowerCase();
    const accountRadio = String(account.radio || '').trim().toUpperCase();
    callsignItems().forEach(function (item) {
      if (item.account) return;
      if (!callsignMatchesAccount(item, account)) return;
      const sameSign = normalizeCallText(item.sign) === normalizeCallText(accountSign);
      const sameName = normalizeCallText(item.name) === normalizeCallText(accountName);
      const sameEmail = Boolean(accountEmail) && String(item.email || '').trim().toLowerCase() === accountEmail;
      const sameRadio = Boolean(accountRadio) && String(item.radio || '').trim().toUpperCase() === accountRadio;
      

      const renameSafe = sameName || sameEmail || sameRadio || !String(item.name || '').trim();
      const patch = { leader };
      let changed = Boolean(item.leader) !== leader;
      if (nextPosition !== null && String(item.position || '') !== nextPosition) {
        patch.position = nextPosition;
        changed = true;
      }
      if (renameSafe && accountSign && !sameSign) {
        patch.sign = accountSign;
        changed = true;
      }
      if (renameSafe && accountName && !sameName) {
        patch.name = accountName;
        changed = true;
      }
      if (renameSafe && accountEmail && !sameEmail) {
        patch.email = accountEmail;
        changed = true;
      }
      if (renameSafe && accountRadio && !sameRadio) {
        patch.radio = accountRadio;
        changed = true;
      }
      if (!changed) return;
      Content.saveCallsign(Object.assign({}, item, patch), false);
    });
  }

   
  function callsignRowForAccount(account) {
    if (!account) return null;
    return callsignItems().find(function (item) {
      return item && !item.account && callsignMatchesAccount(item, account);
    }) || null;
  }

  


  function reconcileCallsignRows(cards) {
    if (!Content || !Array.isArray(cards) || !cards.length) return;
    

    if (Store && typeof Store.isRemote === 'function' && Store.isRemote()) return;
    const byMail = {};
    const byRadio = {};
    cards.forEach(function (card) {
      if (!card) return;
      const mail = String(card.mail || card.email || '').trim().toLowerCase();
      if (mail && !byMail[mail]) byMail[mail] = card;
      const radio = String(card.radio || '').trim().toUpperCase();
      if (radio && !byRadio[radio]) byRadio[radio] = card;
    });
    const groups = {};
    callsignItems().forEach(function (item) {
      if (!item || !item.id) return;
      const mail = String(item.email || '').trim().toLowerCase();
      const radio = String(item.radio || '').trim().toUpperCase();
      const card = (mail && byMail[mail]) || (radio && byRadio[radio]);
      if (!card || !String(card.callsign || '').trim()) return;
      const key = normalizeCallText(card.callsign) + '|' + normalizeCallText(card.name);
      if (!groups[key]) groups[key] = { card: card, items: [] };
      groups[key].items.push(item);
    });
    Object.keys(groups).forEach(function (key) {
      const group = groups[key];
      const card = group.card;
      const sign = String(card.callsign || '').trim();
      const name = String(card.name || '').trim();
      const target = group.items.find(function (item) {
        return normalizeCallText(item.sign) === normalizeCallText(sign) &&
          normalizeCallText(item.name) === normalizeCallText(name);
      }) || group.items.find(function (item) {
        return String(item.id || '').indexOf('base-') === 0;
      }) || group.items[0];
      if (!target) return;
      const patch = {};
      if (normalizeCallText(target.sign) !== normalizeCallText(sign)) patch.sign = sign;
      if (name && normalizeCallText(target.name) !== normalizeCallText(name)) patch.name = name;
      if (!target.email && card.mail) patch.email = String(card.mail).trim().toLowerCase();
      if (!target.radio && card.radio) patch.radio = String(card.radio).trim().toUpperCase();
      if (Object.keys(patch).length) {
        Content.saveCallsign(Object.assign({}, target, patch), false);
      }
      

      group.items.forEach(function (item) {
        if (item === target) return;
        if (String(item.id || '').indexOf('local-call-') === 0) {
          Content.removeCallsign(item.id);
        }
      });
    });
  }

  

  function ownsCallsignRow(item) {
    return callsignMatchesAccount(item, state.user || (Store && Store.getUser && Store.getUser()));
  }

  

  function callsignLeaderState(item) {
    if (!item) return false;
    if (item.leader) return true;
    if (!isAdmin()) return false;
    const account = callsignAccountFor(item);
    if (!account) return false;
    return Boolean(account.isLeaderFlag !== undefined
      ? account.isLeaderFlag
      : (account.isLeader || account.isAdmin));
  }

   
  function accountRoleLabel(user) {
    if (!user) return 'Участник клуба — без особых прав';
    if (user.isAdmin) return 'Администратор — полный доступ';
    const parts = [];
    if (user.isLeader) parts.push('Руководитель клуба');
    if (user.isEditor) parts.push('Редактор новостей');
    if (user.isCallsignsEditor) parts.push('Редактор базы позывных');
    if (parts.length) return parts.join(', ');
    if (user.role === 'site') return 'Пользователь сайта';
    return 'Участник клуба — без особых прав';
  }

  function refreshCallsignEditorAccess() {
    const access = els.callsignEditorAccess;
    if (!access) return;
    const editing = Boolean(els.callsignEditorId.value) && isAdmin();
    access.hidden = !editing;
    if (!editing) return;

    const sign = els.callsignEditorSign.value.trim();
    const account = callsignEditorAccount();
    const card = sign ? callsignCardFor({
      sign: sign,
      name: els.callsignEditorName ? els.callsignEditorName.value : '',
      id: els.callsignEditorId ? els.callsignEditorId.value : ''
    }) : null;
    const page = sign ? callsignPageFor(sign) : null;
    const cardLink = card ? cardOpenLink(card) : (page ? page.url : '');

    if (els.callsignEditorAccessState) {
      els.callsignEditorAccessState.textContent = account ? accountRoleLabel(account) : 'Нет учётной записи';
      els.callsignEditorAccessState.classList.toggle('is-active', Boolean(account));
    }
    if (els.callsignEditorAccessSaveLabel) {
      els.callsignEditorAccessSaveLabel.textContent = account ? 'Открыть учётную запись' : 'Зарегистрировать участника';
    }
    if (els.callsignEditorCardOpen) {
      els.callsignEditorCardOpen.hidden = !cardLink;
      if (cardLink) els.callsignEditorCardOpen.href = cardLink;
    }
    if (els.callsignEditorAccessHint) {
      els.callsignEditorAccessHint.textContent = account
        ? 'Вход уже есть: ' + (account.login || account.email) +
          '. Логин, пароль, права и данные меняются в разделе «Зарегистрированные на сайте».'
        : 'Одна форма создаст учётную запись, визитку и строку реестра. Имя, позывные и должность перенесутся автоматически.';
    }
  }

  function handleCallsignAccessSave() {
    if (!isAdmin() || !Store) return;
    clearFormError(els.callsignEditorError);
    const id = els.callsignEditorId.value;
    const sign = els.callsignEditorSign.value.trim().replace(/\s+/g, ' ');
    const name = els.callsignEditorName.value.trim().replace(/\s+/g, ' ');
    const account = callsignEditorAccount();

    if (!id) {
      showFormError(els.callsignEditorError, 'Сначала сохраните строку реестра, затем откройте карточку участника.');
      return;
    }
    if (!sign) {
      showFormError(els.callsignEditorError, 'Укажите позывной.');
      els.callsignEditorSign.focus();
      return;
    }
    if (!account && name.length < 2) {
      showFormError(els.callsignEditorError, 'Укажите имя — как к вам обращаться в клубе.');
      els.callsignEditorName.focus();
      return;
    }

    hideOverlay(els.callsignEditorModal);
    if (account) {
      openUserEditor(account.email);
      return;
    }
    

    openMemberNew({
      callsign: sign,
      name: name,
      email: els.callsignEditorEmail.value.trim(),
      radio: els.callsignEditorRadio.value.trim(),
      position: els.callsignEditorPosition.value.trim(),
      date: els.callsignEditorDate.value.trim(),
      leader: els.callsignEditorLeader.checked,
      active: els.callsignEditorActive.checked
    });
  }

  function callsignRowFromEditor(overrides) {
    const id = els.callsignEditorId.value;
    const item = id ? findCallsign(id) : null;
    const parsed = parseCallDateInput(els.callsignEditorDate.value);
    const silentKey = Boolean(id) && els.callsignEditorSk.checked;
    let date = item ? String(item.date || '') : '';
    if (parsed.ok) {
      date = parsed.value
        ? (silentKey ? 'SK - ' + parsed.value : parsed.value)
        : (silentKey ? 'SK' : '');
    }
    return Object.assign({
      id: id || null,
      sign: els.callsignEditorSign.value.trim().replace(/\s+/g, ' '),
      name: els.callsignEditorName.value.trim().replace(/\s+/g, ' '),
      email: els.callsignEditorEmail.value.trim().toLowerCase(),
      radio: els.callsignEditorRadio.value.trim().toUpperCase().replace(/\s+/g, ''),
      date: date,
      leader: Boolean(els.callsignEditorLeader.checked),
      active: Boolean(els.callsignEditorActive.checked),
      position: els.callsignEditorPosition.value.trim().replace(/\s+/g, ' ')
    }, overrides || {});
  }

  function callsignEditorAccount() {
    return callsignAccountFor({
      sign: els.callsignEditorSign.value.trim(),
      email: els.callsignEditorEmail.value.trim().toLowerCase(),
      radio: els.callsignEditorRadio.value.trim().toUpperCase().replace(/\s+/g, '')
    });
  }

  

  async function syncCallsignAccount(account, changes) {
    if (!account || !Store || typeof Store.updateUser !== 'function') return;
    if (Store.isPrimaryAdmin && Store.isPrimaryAdmin(account.email)) return;
    let card = null;
    try {
      const result = await Store.getCard(account.email);
      card = result && result.card ? result.card : null;
    } catch (error) {
      card = null;
    }
    const patch = changes || {};
    await Store.updateUser(account.email, {
      name: patch.name !== undefined ? patch.name : account.name,
      callsign: account.callsign,
      email: account.email,
      login: account.login,
      radio: patch.radio !== undefined ? patch.radio : (card ? card.radio : ''),
      mail: card ? card.mail : account.email,
      bio: card ? card.bio : '',
      position: patch.position !== undefined ? patch.position : (card ? card.position : ''),
      password: '',
      isLeader: patch.leader !== undefined
        ? Boolean(patch.leader)
        : Boolean(account.isLeaderFlag !== undefined ? account.isLeaderFlag : account.isLeader),
      isEditor: Boolean(account.isEditor),
      isCallsignsEditor: Boolean(account.isCallsignsEditor),
      isExtended: Boolean(account.isExtended),
      isSite: account.role === 'site',
      isAdmin: Boolean(account.isAdmin)
    });
  }

  

  async function toggleCallsignRight(input) {
    if (!state.user || !isAdmin() || !input || input.disabled) return;
    const email = String(input.dataset.rightEmail || '').trim().toLowerCase();
    const key = String(input.dataset.rightToggle || '');
    const method = {
      isLeader: 'setLeader',
      isEditor: 'setEditor',
      isCallsignsEditor: 'setCallsignsEditor',
      isExtended: 'setExtended'
    }[key];
    if (!email || !method || !Store || typeof Store[method] !== 'function') return;
    const right = CALLSIGN_RIGHTS.find(function (entry) { return entry.key === key; });
    const next = Boolean(input.checked);
    const label = input.closest('.call-right-check');
    input.disabled = true;
    try {
      const user = await Store[method](email, next);
      if (label) label.classList.toggle('is-on', next);
      if (key === 'isLeader' && user) {
        try { syncCallsignRowsForAccount(user); } catch (error) {   }
      }
      await loadCallsignCards(true);
      showToast(
        next ? 'Право выдано' : 'Право снято',
        (right ? right.title : 'Права') + (user && user.name ? ' — ' + user.name : '') + '.'
      );
      renderCallsigns();
    } catch (error) {
      input.checked = !next;
      showToast('Не удалось изменить права', error.message || 'Попробуйте ещё раз.');
    } finally {
      input.disabled = false;
    }
  }

  async function handleCallsignEditorSubmit(event) {
    event.preventDefault();
    if (!state.user || !Content) return;
    const id = els.callsignEditorId.value;
    const existing = id ? findCallsign(id) : null;
    const admin = isAdmin();
    const manager = canManageRegistry();
    if (id && !manager) return;
    if (!id && !manager) return;
    clearFormError(els.callsignEditorError);

    const sign = manager || !existing
      ? els.callsignEditorSign.value.trim().replace(/\s+/g, ' ')
      : String(existing.sign || '');
    const name = els.callsignEditorName.value.trim().replace(/\s+/g, ' ');
    const email = manager || !existing
      ? els.callsignEditorEmail.value.trim().toLowerCase()
      : String(existing.email || '').toLowerCase();
    const radio = els.callsignEditorRadio.value.trim().toUpperCase().replace(/\s+/g, '');
    const position = els.callsignEditorPosition.value.trim().replace(/\s+/g, ' ');
    const roundtable = manager && els.callsignEditorRoundtable
      ? String(els.callsignEditorRoundtable.value || '')
      : String((existing && existing.roundtable) || '');
    const leader = admin ? Boolean(els.callsignEditorLeader.checked) : Boolean(existing && existing.leader);
    const activeMember = manager ? Boolean(els.callsignEditorActive.checked) : Boolean(existing && existing.active);
    if (sign.length < 1) {
      showFormError(els.callsignEditorError, 'Укажите позывной.');
      els.callsignEditorSign.focus();
      return;
    }
    if (name.length < 2) {
      showFormError(els.callsignEditorError, 'Укажите имя — как к вам обращаться в клубе.');
      els.callsignEditorName.focus();
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showFormError(els.callsignEditorError, 'Проверьте адрес почтового ящика.');
      els.callsignEditorEmail.focus();
      return;
    }
    if (radio && !/^[A-Z0-9/.-]{2,24}$/.test(radio)) {
      showFormError(els.callsignEditorError, 'Радиолюбительский позывной — латиница, цифры, дефис или дробь.');
      els.callsignEditorRadio.focus();
      return;
    }
    if (position.length > 80) {
      showFormError(els.callsignEditorError, 'Должность в клубе — не больше 80 символов.');
      els.callsignEditorPosition.focus();
      return;
    }

    const parsed = parseCallDateInput(els.callsignEditorDate.value);
    if ((manager || !existing) && !parsed.ok) {
      showFormError(els.callsignEditorError, 'Дата должна быть в формате ГГГГ.ММ.ДД.');
      els.callsignEditorDate.focus();
      return;
    }

    const duplicate = callsignItems().some(function (item) {
      return item.id !== id && normalizeCallText(item.sign) === normalizeCallText(sign);
    });
    if (duplicate) {
      showFormError(els.callsignEditorError, 'Позывной «' + sign + '» уже есть в реестре.');
      els.callsignEditorSign.focus();
      return;
    }

    let date = existing ? String(existing.date || '') : '';
    if (manager || !existing) {
      const silentKey = Boolean(id) && els.callsignEditorSk.checked;
      

      const previousDate = existing ? String(existing.date || '') : '';
      const previousSk = /^SK(?:\s*-\s*)?/i.test(previousDate);
      const sameDate = Boolean(existing) &&
        els.callsignEditorDate.value.trim() === callsignDateInputValue(existing) &&
        silentKey === previousSk;
      date = sameDate
        ? previousDate
        : (parsed.value
          ? (silentKey ? 'SK - ' + parsed.value : parsed.value)
          : (silentKey ? 'SK' : ''));
    }

    const account = manager ? callsignAccountFor({ sign: sign, email: email, radio: radio }) : null;
    setBusy(els.callsignEditorSubmit, true, 'Сохраняем…');
    try {
      

      if (existing && existing.account) {
        if (manager) {
          hideOverlay(els.callsignEditorModal);
          openUserEditor(existing.account);
          return;
        }
        await Store.updateOwnRecord({ name: name, radio: radio, position: position });
        hideOverlay(els.callsignEditorModal);
        await loadCallsignCards(true);
        initCallsigns();
        renderRecords();
        showToast('Данные участника обновлены', sign);
        return;
      }
      const foundCard = existing ? callsignCardFor(existing) : null;
      

      const targetCard = foundCard && foundCard.kind !== 'account' ? foundCard : null;
      const remoteRegistry = Store && typeof Store.isRemote === 'function' && Store.isRemote() &&
        typeof Store.saveMemberCard === 'function' && (manager || Boolean(targetCard));
      if (remoteRegistry) {
        

        const saved = await Store.saveMemberCard(targetCard ? String(targetCard.key || '') : '', {
          name: name,
          callsign: sign,
          radio: radio,
          radioPrev: targetCard ? String(targetCard.radioPrev || '') : '',
          joinedAt: callsignJoinedDate(date),
          position: position,
          mail: email,
          bio: targetCard ? String(targetCard.bio || '') : '',
          socials: targetCard && targetCard.socials ? targetCard.socials : {},
          isSk: /^SK(?:\s*-\s*)?/i.test(String(date || '')),
          active: activeMember,
          roundtable: roundtable,
          leader: leader,
          sourceId: targetCard ? String(targetCard.sourceId || '') : String(id || '')
        });
        rememberCallsignCard(saved);
      } else {
        Content.saveCallsign({
          id: id || null,
          sign: sign,
          name: name,
          email: email,
          radio: radio,
          date: date,
          leader: leader,
          active: activeMember,
          position: position,
          roundtable: roundtable
        }, !id);
      }
      if (!manager && existing && Store && typeof Store.updateOwnRecord === 'function') {
        try {
          await Store.updateOwnRecord({ name: name, radio: radio, position: position });
        } catch (error) {
          showToast('Строка сохранена', error.message || 'Визитку обновить не удалось.');
        }
      }
      if (account) {
        try {
          await syncCallsignAccount(account, { leader: leader, position: position, radio: radio, name: name });
        } catch (error) {
          showToast('Строка сохранена', error.message || 'Учётную запись обновить не удалось.');
        }
      }
      hideOverlay(els.callsignEditorModal);
      if (remoteRegistry) await loadCallsignCards(true);
      initCallsigns();
      renderRecords();
      showToast(id ? 'Позывной обновлён' : 'Позывной добавлен', sign);
    } catch (error) {
      showFormError(els.callsignEditorError, error.message || 'Не удалось сохранить позывной.');
    } finally {
      setBusy(els.callsignEditorSubmit, false);
      els.callsignEditorSubmit.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>' +
        (id ? ' Сохранить изменения' : ' Добавить позывной');
    }
  }

   
  async function saveCallsignInline(id, row) {
    if (!state.user || !Content || !row) return;
    const item = findCallsign(id);
    if (!item || !canEditCallsignRow(item)) return;
    const admin = isAdmin();

    function field(name) {
      const el = row.querySelector('[data-inline-field="' + name + '"]');
      return el ? String(el.value == null ? '' : el.value) : '';
    }
    function flag(name) {
      const el = row.querySelector('[data-inline-field="' + name + '"]');
      return Boolean(el && el.checked);
    }
    function fail(message, name) {
      showToast('Не удалось сохранить', message);
      const el = name ? row.querySelector('[data-inline-field="' + name + '"]') : null;
      if (el && typeof el.focus === 'function') el.focus();
    }

    const sign = admin ? field('sign').trim().replace(/\s+/g, ' ') : String(item.sign || '');
    const name = field('name').trim().replace(/\s+/g, ' ');
    const email = admin ? field('email').trim().toLowerCase() : String(item.email || '');
    const radio = field('radio').trim().toUpperCase().replace(/\s+/g, '');
    const position = field('position').trim().replace(/\s+/g, ' ');
    const roundtableEl = row.querySelector('[data-inline-field="roundtable"]');
    const roundtable = roundtableEl ? String(roundtableEl.value || '') : String(item.roundtable || '');
    const leader = admin ? flag('leader') : Boolean(item.leader);
    const activeMember = admin ? flag('active') : Boolean(item.active);
    const silentKey = admin
      ? flag('sk')
      : Boolean(String(item.date || '').match(/^SK(?:\s*-\s*(.*))?$/i));

    if (sign.length < 1) { fail('Укажите позывной.', 'sign'); return; }
    if (name.length < 2) { fail('Укажите имя — как к вам обращаться в клубе.', 'name'); return; }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { fail('Проверьте адрес почтового ящика.', 'email'); return; }
    if (radio && !/^[A-Z0-9/.-]{2,24}$/.test(radio)) { fail('Радиолюбительский позывной — латиница, цифры, дефис или дробь.', 'radio'); return; }
    if (position.length > 80) { fail('Должность в клубе — не больше 80 символов.', 'position'); return; }

    const duplicate = callsignItems().some(function (entry) {
      return entry.id !== id && normalizeCallText(entry.sign) === normalizeCallText(sign);
    });
    if (duplicate) { fail('Позывной «' + sign + '» уже есть в реестре.', 'sign'); return; }

     
    if (item.account) {
      if (admin) { renderCallsigns(); return; }
      try {
        await Store.updateOwnRecord({ name: name, radio: radio, position: position });
        await loadCallsignCards(true);
        initCallsigns();
        renderRecords();
        showToast('Данные участника обновлены', sign);
      } catch (error) {
        fail(error.message || 'Не удалось сохранить данные участника.');
      }
      return;
    }

    let date = String(item.date || '');
    if (admin) {
      const rawDate = field('date').trim();
      const parsed = parseCallDateInput(rawDate);
      if (!parsed.ok) {
        fail('Дата должна быть в формате ГГГГ.ММ.ДД.', 'date');
        return;
      }
      

      const previousDate = String(item.date || '');
      const previousSk = /^SK(?:\s*-\s*)?/i.test(previousDate);
      const sameDate = rawDate === callsignDateInputValue(item) && silentKey === previousSk;
      date = sameDate
        ? previousDate
        : (parsed.value
          ? (silentKey ? 'SK - ' + parsed.value : parsed.value)
          : (silentKey ? 'SK' : ''));
    }

    const account = admin ? callsignAccountFor({ sign: sign, email: email, radio: radio }) : null;
    const foundCard = callsignCardFor(item);
    const targetCard = foundCard && foundCard.kind !== 'account' ? foundCard : null;
    const remoteRegistry = Store && typeof Store.isRemote === 'function' && Store.isRemote() &&
      typeof Store.saveMemberCard === 'function';
    try {
      if (remoteRegistry) {
        const saved = await Store.saveMemberCard(targetCard ? String(targetCard.key || '') : '', {
          name: name,
          callsign: sign,
          radio: radio,
          radioPrev: targetCard ? String(targetCard.radioPrev || '') : '',
          joinedAt: callsignJoinedDate(date),
          position: position,
          mail: email,
          bio: targetCard ? String(targetCard.bio || '') : '',
          socials: targetCard && targetCard.socials ? targetCard.socials : {},
          isSk: /^SK(?:\s*-\s*)?/i.test(String(date || '')),
          active: activeMember,
          roundtable: roundtable,
          leader: leader,
          sourceId: targetCard ? String(targetCard.sourceId || '') : String(id || '')
        });
        rememberCallsignCard(saved);
      } else {
        Content.saveCallsign({
          id: id,
          sign: sign,
          name: name,
          email: email,
          radio: radio,
          date: date,
          leader: leader,
          active: activeMember,
          position: position,
          roundtable: roundtable
        }, false);
      }
      if (!admin && Store && typeof Store.updateOwnRecord === 'function') {
        try {
          await Store.updateOwnRecord({ name: name, radio: radio, position: position });
        } catch (error) {
          showToast('Строка сохранена', error.message || 'Визитку обновить не удалось.');
        }
      }
      if (account) {
        try {
          await syncCallsignAccount(account, { leader: leader, position: position, radio: radio, name: name });
        } catch (error) {
          showToast('Строка сохранена', error.message || 'Учётную запись обновить не удалось.');
        }
      }
      if (remoteRegistry) await loadCallsignCards(true);
      initCallsigns();
      renderRecords();
      showToast('Позывной обновлён', sign);
    } catch (error) {
      fail(error.message || 'Не удалось сохранить позывной.');
    }
  }

  function setCallsignEditMode(active) {
    state.callsignEditMode = Boolean(active) && canManageRegistry();
    if (els.callsignEditToggle) {
      els.callsignEditToggle.classList.toggle('is-active', state.callsignEditMode);
      els.callsignEditToggle.setAttribute('aria-pressed', state.callsignEditMode ? 'true' : 'false');
      const label = els.callsignEditToggle.querySelector('span');
      if (label) label.textContent = state.callsignEditMode ? 'Готово' : 'Редактировать';
    }
    renderCallsigns();
  }

   

  const RECORD_KINDS = {
    news: { title: 'Новости', noun: 'новость', accusative: 'новость', where: 'Новости показываются в разделе «Новости».' },
    events: { title: 'События', noun: 'событие', accusative: 'событие', where: 'События показываются в «Ближайших встречах» на главной и в «Новостях».' },
    museum: { title: 'Музей', noun: 'материал музея', accusative: 'материал музея', where: 'Материалы музея показываются в разделе «Музей».' },
    callsigns: { title: 'Позывные', noun: 'позывной', accusative: 'позывной', where: 'Позывные показываются в разделе «Позывные».' },
    users: { title: 'Пользователи', noun: 'пользователь', accusative: 'пользователя', where: 'Отметьте руководителей клуба для доступа к закрытым новостям и назначьте редакторов, которые смогут добавлять новости и позывные.' },
    zhzl: { title: 'ЖЗЛ', noun: 'история', accusative: 'историю', where: 'Истории показываются в разделе «ЖЗЛ».' }
  };

  function recordsItems(kind) {
    if (!Content) return [];
    switch (kind) {
      case 'news': return Content.getNews();
      case 'events': return Content.getEvents();
      case 'museum': return Content.getMuseum();
      case 'callsigns': return callsignItems();
      case 'users': return Store ? Store.listUsers() : [];
      case 'zhzl': return Content.getZhzl();
      default: return [];
    }
  }

  function recordTitle(kind, item) {
    if (!item) return '';
    if (kind === 'news') return item.title || 'Без заголовка';
    if (kind === 'events') return item.title || 'Без названия';
    if (kind === 'museum') return item.name || 'Без названия';
    if (kind === 'callsigns') return item.sign || 'Без позывного';
    if (kind === 'users') return item.name || item.email || 'Пользователь';
    if (kind === 'zhzl') return item.name || 'Без имени';
    return '';
  }

  function recordMeta(kind, item) {
    if (!item) return '';
    if (kind === 'news') {
      return [articleSection(item), item.dateLabel || item.date, categoryLabel(item.category)].filter(Boolean).join(' · ');
    }
    if (kind === 'events') {
      return [
        item.day && item.month ? item.day + ' ' + item.month : '',
        item.weekday,
        item.time,
        item.typeLabel
      ].filter(Boolean).join(' · ');
    }
    if (kind === 'museum') {
      return [
        item.label || 'Музей',
        item.photoCount ? item.photoCount + ' фото' : ''
      ].filter(Boolean).join(' · ');
    }
    if (kind === 'callsigns') {
      const callDate = formatCallDate(String(item.date || '').replace(/^SK(?:\s*-\s*)?/i, ''));
      return [item.name || 'Имя не указано', callDate || 'дата не указана'].filter(Boolean).join(' · ');
    }
    if (kind === 'users') {
      const roles = [
        item.isAdmin ? 'администратор' : '',
        item.isLeader ? 'руководитель клуба' : '',
        item.isEditor ? 'редактор' : ''
      ].filter(Boolean);
      return [
        item.login ? 'логин: ' + item.login : '',
        item.email,
        item.callsign || 'позывной не указан',
        roles.join(' · ') || 'участник'
      ].filter(Boolean).join(' · ');
    }
    if (kind === 'zhzl') {
      return [item.role || 'ЖЗЛ', item.kicker].filter(Boolean).join(' · ');
    }
    return '';
  }

  

  function userListMeta(user) {
    const roles = [
      user.isAdmin ? 'администратор' : '',
      user.isLeader ? 'руководитель клуба' : '',
      user.isEditor ? 'редактор' : ''
    ].filter(Boolean);
    return [
      user.login ? 'логин: ' + user.login : '',
      user.email,
      roles.join(' · ') || 'участник'
    ].filter(Boolean).join(' · ');
  }

  function recordSearchText(kind, item) {
    return [recordTitle(kind, item), recordMeta(kind, item), item && (item.excerpt || item.description || item.alt || item.sign || item.role)]
      .filter(Boolean).join(' ').toLowerCase();
  }

  function renderRecords() {
    if (!els.recordsList) return;
    const kind = RECORD_KINDS[state.recordsTab] ? state.recordsTab : 'news';
    const query = state.recordsQuery.trim().toLowerCase();

    $$('[data-records-tab]').forEach(function (button) {
      const active = button.dataset.recordsTab === kind;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    $$('[data-records-count]').forEach(function (badge) {
      badge.textContent = recordsItems(badge.dataset.recordsCount).length;
    });
    if (els.recordsAdd) {
      els.recordsAdd.hidden = false;
      els.recordsAdd.setAttribute('aria-label', kind === 'users'
        ? 'Показать карточки с учётной записью'
        : 'Добавить: ' + RECORD_KINDS[kind].noun);
      const addLabel = els.recordsAdd.querySelector('span');
      if (addLabel) addLabel.textContent = kind === 'users' ? 'Карточки с доступом' : 'Добавить';
    }
    if (els.recordsSearch) {
      els.recordsSearch.placeholder = kind === 'users' ? 'Поиск по имени или email' : 'Поиск по записям';
    }
    if (els.recordsWhere) els.recordsWhere.textContent = RECORD_KINDS[kind].where || '';

    const items = recordsItems(kind).filter(function (item) {
      return !query || recordSearchText(kind, item).indexOf(query) !== -1;
    });

    if (kind === 'users') {
      if (!items.length) {
        els.recordsList.innerHTML = '<div class="records-empty">' +
          '<svg class="icon" aria-hidden="true"><use href="' + (query ? '#i-search' : '#i-user') + '"/></svg>' +
          '<strong>' + (query ? 'Ничего не найдено' : 'Пока нет пользователей') + '</strong>' +
          '<span>' + (query
            ? 'Попробуйте изменить запрос.'
            : 'Здесь появятся зарегистрированные участники. Новый участник создаётся одной формой — кнопка «Новый участник».') + '</span>' +
        '</div>';
        return;
      }
      els.recordsList.innerHTML = items.map(function (user) {
        const email = escapeHTML(user.email);
        const adminChip = user.isAdmin ? '<span class="user-admin-chip">Админ</span>' : '';
        const primary = Boolean(Store.isPrimaryAdmin && Store.isPrimaryAdmin(user.email));
        const action = user.isAdmin
          ? '<span class="user-leader-note">Полный доступ</span>'
          : '<div class="user-role-toggles">' +
              '<label class="user-leader-toggle' + (user.isLeader ? ' is-leader' : '') + '">' +
                '<input type="checkbox" data-user-leader="' + email + '"' + (user.isLeader ? ' checked' : '') + '>' +
                'Руководитель клуба' +
              '</label>' +
              '<label class="user-leader-toggle user-editor-toggle' + (user.isEditor ? ' is-editor' : '') + '">' +
                '<input type="checkbox" data-user-editor="' + email + '"' + (user.isEditor ? ' checked' : '') + '>' +
                'Редактор' +
              '</label>' +
            '</div>';
        const edit = primary ? '' :
          '<button class="record-row-btn record-row-btn--icon is-icon-only" type="button" data-user-edit="' + email + '" aria-label="Изменить пользователя" title="Изменить">' +
            '<svg class="icon" aria-hidden="true"><use href="#i-edit"/></svg>' +
          '</button>';
        const cardButton =
          '<button class="record-row-btn record-row-btn--icon is-icon-only" type="button" data-user-card="' + email + '" aria-label="Визитка" title="Визитка">' +
            '<svg class="icon" aria-hidden="true"><use href="#i-user"/></svg>' +
          '</button>';
        return '<div class="record-row record-row--user">' +
          '<div class="record-row-main">' +
            '<strong>' + escapeHTML(user.name || user.email) +
              (user.callsign ? ' <span class="record-row-callsign' + (user.isAdmin || user.isLeader ? ' is-staff' : '') + '">' + escapeHTML(user.callsign) + '</span>' : '') +
              adminChip +
            '</strong>' +
            '<span>' + escapeHTML(userListMeta(user)) + '</span>' +
          '</div>' +
          '<div class="record-row-actions">' + action + cardButton + edit + '</div>' +
        '</div>';
      }).join('');
      return;
    }

    if (!items.length) {
      els.recordsList.innerHTML = '<div class="records-empty">' +
        '<svg class="icon" aria-hidden="true"><use href="' + (query ? '#i-search' : '#i-bookmark') + '"/></svg>' +
        '<strong>' + (query ? 'Ничего не найдено' : 'Пока пусто') + '</strong>' +
        '<span>' + (query
          ? 'Попробуйте изменить запрос или выбрать другой раздел.'
          : 'Нажмите «Добавить», чтобы создать первую запись.') + '</span>' +
      '</div>';
      return;
    }

    els.recordsList.innerHTML = items.map(function (item) {
      const id = escapeHTML(item.id);
      return '<div class="record-row">' +
        '<div class="record-row-main">' +
          '<strong>' + escapeHTML(recordTitle(kind, item)) + '</strong>' +
          '<span>' + escapeHTML(recordMeta(kind, item)) + '</span>' +
        '</div>' +
        '<div class="record-row-actions">' +
          '<button class="record-row-btn" type="button" data-record-edit="' + id + '">' +
            '<svg class="icon" aria-hidden="true"><use href="#i-edit"/></svg> Изменить' +
          '</button>' +
          '<button class="record-row-btn record-row-btn--danger" type="button" data-record-delete="' + id + '">' +
            '<svg class="icon" aria-hidden="true"><use href="#i-trash"/></svg> Удалить' +
          '</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  async function openRecords(tab) {
    if (!isAdmin() || !els.recordsModal) return;
    if (tab && RECORD_KINDS[tab]) state.recordsTab = tab;
    state.recordsQuery = '';
    if (els.recordsSearch) els.recordsSearch.value = '';
    closeUserDropdown();
    renderRecords();
    showOverlay(els.recordsModal, '.records-tab.is-active');
    if (Store && Store.isRemote()) {
      try {
        await Store.refreshUsers();
        renderRecords();
      } catch (error) {
        showToast('Не удалось загрузить пользователей', error.message || 'Попробуйте ещё раз.');
      }
    }
  }

   

  function renderRegistered() {
    if (!els.registeredList) return;
    if (!canManageRegistry()) {
      els.registeredList.innerHTML = '';
      return;
    }
    const admin = isAdmin();
    const query = state.registeredQuery.trim().toLowerCase();
    const items = recordsItems('users').filter(function (user) {
      if (!query) return true;
      return [user.name, user.email, user.login, user.callsign, user.radio, recordMeta('users', user)]
        .filter(Boolean).join(' ').toLowerCase().indexOf(query) !== -1;
    });

    if (!items.length) {
      els.registeredList.innerHTML = '<div class="records-empty">' +
        '<svg class="icon" aria-hidden="true"><use href="' + (query ? '#i-search' : '#i-user') + '"/></svg>' +
        '<strong>' + (query ? 'Ничего не найдено' : 'Пока нет учётных записей') + '</strong>' +
        '<span>' + (query
          ? 'Попробуйте изменить запрос.'
          : 'Новый участник регистрируется одной формой — кнопка «Новый участник»: строка реестра, учётная запись и визитка создаются сразу.') + '</span>' +
      '</div>';
      return;
    }

    els.registeredList.innerHTML = items.map(function (user) {
      const email = escapeHTML(user.email);
      const primary = Boolean(Store && Store.isPrimaryAdmin && Store.isPrimaryAdmin(user.email));
      const self = Boolean(state.user && state.user.email === user.email);
      const adminChip = user.isAdmin ? '<span class="user-admin-chip">Админ</span>' : '';
      const action = !admin
        ? '<span class="user-leader-note">' + escapeHTML(accountRoleLabel(user)) + '</span>'
        : user.isAdmin
        ? '<span class="user-leader-note">Полный доступ</span>'
        : '<div class="user-role-toggles">' +
            '<label class="user-leader-toggle' + (user.isLeader ? ' is-leader' : '') + '">' +
              '<input type="checkbox" data-registered-leader="' + email + '"' + (user.isLeader ? ' checked' : '') + '>' +
              'Руководитель клуба' +
            '</label>' +
            '<label class="user-leader-toggle user-editor-toggle' + (user.isEditor ? ' is-editor' : '') + '">' +
              '<input type="checkbox" data-registered-editor="' + email + '"' + (user.isEditor ? ' checked' : '') + '>' +
              'Редактор новостей' +
            '</label>' +
            '<label class="user-leader-toggle user-callsigns-toggle' + (user.isCallsignsEditor ? ' is-callsigns' : '') + '">' +
              '<input type="checkbox" data-registered-callsigns="' + email + '"' + (user.isCallsignsEditor ? ' checked' : '') + '>' +
              'Редактор базы' +
            '</label>' +
            '<label class="user-leader-toggle user-extended-toggle' + (user.isExtended ? ' is-extended' : '') + '" title="Доступ к расширенной информации о позывных">' +
              '<input type="checkbox" data-registered-extended="' + email + '"' + (user.isExtended ? ' checked' : '') + '>' +
              'Расширенный доступ' +
            '</label>' +
          '</div>';
      const edit = !admin || primary ? '' :
        '<button class="record-row-btn record-row-btn--icon is-icon-only" type="button" data-registered-edit="' + email + '" aria-label="Изменить пользователя" title="Изменить">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-edit"/></svg>' +
        '</button>';
      const cardButton =
        '<button class="record-row-btn record-row-btn--icon is-icon-only" type="button" data-registered-card="' + email + '" aria-label="Визитка" title="Визитка">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-user"/></svg>' +
        '</button>';
      const remove = !admin || primary || self ? '' :
        '<button class="record-row-btn record-row-btn--icon record-row-btn--danger is-icon-only" type="button" data-registered-delete="' + email + '" aria-label="Удалить пользователя" title="Удалить">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-trash"/></svg>' +
        '</button>';
      return '<div class="record-row record-row--user">' +
        '<div class="record-row-main">' +
          '<strong>' + escapeHTML(user.name || user.email) +
            (user.callsign ? ' <span class="record-row-callsign' + (user.isAdmin || user.isLeader ? ' is-staff' : '') + '">' + escapeHTML(user.callsign) + '</span>' : '') +
            adminChip +
          '</strong>' +
          '<span>' + escapeHTML(userListMeta(user)) + '</span>' +
        '</div>' +
        '<div class="record-row-actions">' + action + cardButton + edit + remove + '</div>' +
      '</div>';
    }).join('');
  }

  async function openRegistered() {
    if (!canManageRegistry() || !els.registeredModal) return;
    state.registeredQuery = '';
    if (els.registeredSearch) els.registeredSearch.value = '';
    closeUserDropdown();
    renderRegistered();
    showOverlay(els.registeredModal, '#registered-search');
    if (Store && Store.isRemote()) {
      try {
        await Store.refreshUsers();
        renderRegistered();
      } catch (error) {
        showToast('Не удалось загрузить пользователей', error.message || 'Попробуйте ещё раз.');
      }
    }
  }

  

  function openCardsWithAccounts() {
    if (!isAdmin()) return;
    state.cardAccountOnly = true;
    state.cardQuery = '';
    if (els.usersSearch) els.usersSearch.value = '';
    if (els.usersSearchReset) els.usersSearchReset.hidden = true;
    closeUserDropdown();
    if (els.registeredModal && !els.registeredModal.hidden) hideOverlay(els.registeredModal);
    if (els.recordsModal && !els.recordsModal.hidden) hideOverlay(els.recordsModal);
    if (currentView() === 'users' && !cardSlugFromHash()) {
      renderCardCatalog();
    } else {
      window.location.hash = 'users';
    }
  }

   
  async function deleteRegistered(email) {
    if (!isAdmin() || !Store || !email) return;
    const user = recordsItems('users').find(function (item) { return item.email === email; });
    if (Store.isPrimaryAdmin && Store.isPrimaryAdmin(email)) {
      showToast('Основная учётная запись', 'Её нельзя удалить.');
      return;
    }
    if (state.user && state.user.email === email) {
      showToast('Своя учётная запись', 'Нельзя удалить аккаунт, под которым вы вошли.');
      return;
    }
    const title = user ? (user.name || user.email) : email;
    if (!window.confirm('Удалить пользователя «' + title + '»? Он больше не сможет войти на сайт. Строка реестра позывных останется.')) return;
    try {
      await Store.removeUser(email);
      renderRegistered();
      renderRecords();
      if (currentView() === 'users') renderCards();
      if (currentView() === 'callsigns') initCallsigns();
      showToast('Пользователь удалён', title);
    } catch (error) {
      showToast('Не удалось удалить', error.message || 'Попробуйте ещё раз.');
    }
  }

  async function handleRegisteredToggle(event) {
    const leaderToggle = event.target.closest('[data-registered-leader]');
    const editorToggle = event.target.closest('[data-registered-editor]');
    const callsignsToggle = event.target.closest('[data-registered-callsigns]');
    const extendedToggle = event.target.closest('[data-registered-extended]');
    const toggle = leaderToggle || editorToggle || callsignsToggle || extendedToggle;
    if (!toggle) return;
    const kind = leaderToggle ? 'leader' : (editorToggle ? 'editor' : (callsignsToggle ? 'callsigns' : 'extended'));
    const email = kind === 'leader'
      ? leaderToggle.dataset.registeredLeader
      : (kind === 'editor'
        ? editorToggle.dataset.registeredEditor
        : (kind === 'callsigns'
          ? callsignsToggle.dataset.registeredCallsigns
          : extendedToggle.dataset.registeredExtended));
    try {
      const user = kind === 'leader'
        ? await Store.setLeader(email, toggle.checked)
        : kind === 'editor'
          ? await Store.setEditor(email, toggle.checked)
          : kind === 'callsigns'
            ? await Store.setCallsignsEditor(email, toggle.checked)
            : await Store.setExtended(email, toggle.checked);
      if (kind === 'leader') {
        syncCallsignRowsForAccount(user);
        if (currentView() === 'callsigns') initCallsigns();
      }
      if ((kind === 'extended' || kind === 'callsigns') && currentView() === 'callsigns') initCallsigns();
      if ((kind === 'extended' || kind === 'callsigns') && currentView() === 'users') renderCards();
      const messages = {
        leader: toggle.checked ? 'Руководитель назначен' : 'Руководитель снят',
        editor: toggle.checked ? 'Редактор новостей назначен' : 'Редактор новостей снят',
        callsigns: toggle.checked ? 'Редактор базы назначен' : 'Редактор базы снят',
        extended: toggle.checked ? 'Расширенный доступ выдан' : 'Расширенный доступ снят'
      };
      const notes = {
        leader: toggle.checked ? ' теперь в руководстве клуба.' : ' больше не в руководстве клуба.',
        editor: toggle.checked ? ' теперь пишет и правит новости.' : ' больше не редактирует новости.',
        callsigns: toggle.checked ? ' теперь ведёт реестр и учётные записи.' : ' больше не ведёт реестр.',
        extended: toggle.checked
          ? ' теперь видит радиопозывные, почту и полные карточки.'
          : ' видит только фото, гражданский позывной, имя и дату регистрации.'
      };
      showToast(messages[kind], (user.name || user.email) + notes[kind]);
      renderRegistered();
      renderRecords();
    } catch (error) {
      toggle.checked = !toggle.checked;
      showToast('Не удалось изменить права', error.message || 'Попробуйте ещё раз.');
    }
  }

  function refreshAfterRecords(kind) {
    if (kind === 'news') {
      renderNews();
      if (state.user) renderProfile();
    } else if (kind === 'events') {
      renderEvents();
    } else if (kind === 'museum') {
      renderMuseumPreview();
    } else if (kind === 'callsigns') {
      initCallsigns();
    }
    renderRecords();
  }

  async function deleteRecord(kind, id) {
    if (!Content || !id) return false;
    const item = recordsItems(kind).find(function (entry) { return entry.id === id; });
    if (!item) return false;
    const title = recordTitle(kind, item);
    const note = Content.isRemote() ? '' : ' Запись исчезнет с сайта в этом браузере.';
    if (!window.confirm('Удалить «' + title + '»?' + note)) return false;

    if (kind === 'news') {
      try {
        await Content.removeNews(id);
      } catch (error) {
        showToast('Не удалось удалить', error.message || 'Попробуйте ещё раз.');
        return false;
      }
      if (state.activeArticle === id && els.articleModal && !els.articleModal.hidden) hideOverlay(els.articleModal);
    } else if (kind === 'events') {
      Content.removeEvent(id);
    } else if (kind === 'museum') {
      Content.removeMuseumItem(id);
    } else if (kind === 'callsigns') {
      const remoteRegistry = Store && typeof Store.isRemote === 'function' && Store.isRemote() &&
        typeof Store.removeMemberCard === 'function';
      const card = item ? callsignCardFor(item) : null;
      if (remoteRegistry && card && card.key && card.kind !== 'account') {
        try {
          await Store.removeMemberCard(card.key);
        } catch (error) {
          showToast('Не удалось удалить', error.message || 'Попробуйте ещё раз.');
          return false;
        }
        callsignCardList = callsignCardList.filter(function (entry) {
          return String(entry.key || '') !== String(card.key);
        });
        if (item.id) callsignRemovedIds[String(item.id)] = true;
      } else {
        Content.removeCallsign(id);
      }
    } else if (kind === 'zhzl') {
      Content.removeZhzlPerson(id);
    } else {
      return false;
    }

    refreshAfterRecords(kind);
    showToast('Запись удалена', title);
    return true;
  }

  function recordEditorConfig(kind) {
    if (kind === 'events') {
      return [
        { name: 'title', label: 'Название', type: 'text', required: true, placeholder: 'Круглый стол на R3 или R6' },
        { name: 'weekday', label: 'День недели', type: 'text', placeholder: 'вторник' },
        { name: 'time', label: 'Время', type: 'text', placeholder: '20:00' },
        { name: 'place', label: 'Место', type: 'text', placeholder: 'В эфире · R3 или R6' },
        { name: 'type', label: 'Формат', type: 'select', options: [['online', 'Онлайн'], ['offline', 'Офлайн']] },
        { name: 'day', label: 'День', type: 'text', placeholder: '24' },
        { name: 'month', label: 'Месяц', type: 'text', placeholder: 'ноя' },
        { name: 'note', label: 'Примечание', type: 'text', placeholder: 'Свободный доступ' },
        { name: 'description', label: 'Описание', type: 'textarea', rows: 3, wide: true }
      ];
    }
    if (kind === 'museum') {
      return [
        { name: 'name', label: 'Название', type: 'text', required: true, placeholder: 'ЛАМПИСТОР' },
        { name: 'label', label: 'Подпись', type: 'text', placeholder: 'Необязательно' },
        { name: 'alt', label: 'Описание для alt', type: 'text' },
        { name: 'cover', label: 'Обложка', type: 'text', placeholder: 'content/museum/<slug>/photos/файл.jpg', wide: true },
        { name: 'gallery', label: 'Галерея', type: 'textarea', rows: 3, wide: true, hint: 'По одной ссылке на строку.' },
        { name: 'excerpt', label: 'Краткое описание', type: 'textarea', rows: 2, wide: true },
        { name: 'text', label: 'Полное описание', type: 'textarea', rows: 8, wide: true, hint: 'Можно писать обычным текстом: абзацы разделяйте пустой строкой.' }
      ];
    }
    return [
      { name: 'name', label: 'Имя', type: 'text', required: true, placeholder: 'Иван «Пример»' },
      { name: 'role', label: 'Роль', type: 'text', placeholder: 'Председатель' },
      { name: 'kicker', label: 'Надзаголовок', type: 'text', placeholder: 'История первая' },
      { name: 'sign', label: 'Подпись под фото', type: 'text', placeholder: 'R4HXX · сейчас не активен' },
      { name: 'photo', label: 'Портрет', type: 'text', placeholder: 'content/zhzl/<id>/photos/файл.jpg', wide: true },
      { name: 'photoAlt', label: 'Описание портрета', type: 'text', wide: true },
      { name: 'facts', label: 'Факты', type: 'textarea', rows: 4, wide: true, hint: 'По одному на строку в формате «Название | Значение».' },
      { name: 'textHtml', label: 'Текст истории', type: 'textarea', rows: 9, wide: true, hint: 'Можно писать обычным текстом: абзацы разделяйте пустой строкой.' },
      { name: 'quote', label: 'Цитата', type: 'textarea', rows: 2, wide: true },
      { name: 'gallery', label: 'Галерея', type: 'textarea', rows: 3, wide: true, hint: 'По одной строке «ссылка | подпись».' },
      { name: 'reverse', label: 'Фото справа', type: 'checkbox', wide: true },
      { name: 'hasVideo', label: 'Есть видео', type: 'checkbox', wide: true }
    ];
  }

  function recordFieldValue(kind, item, name) {
    if (!item) return name === 'reverse' || name === 'hasVideo' ? false : '';
    if (kind === 'zhzl' && name === 'facts') {
      return (item.facts || []).map(function (fact) {
        return [fact.label, fact.value].filter(Boolean).join(' | ');
      }).join('\n');
    }
    if (kind === 'zhzl' && name === 'gallery') {
      return (item.gallery || []).map(function (image) {
        return [image.src, image.alt].filter(Boolean).join(' | ');
      }).join('\n');
    }
    if (kind === 'museum' && name === 'gallery') {
      return (item.gallery || []).join('\n');
    }
    const value = item[name];
    return value == null ? '' : value;
  }

  function recordFieldMarkup(field, value) {
    const id = 'record-field-' + field.name;
    const wide = field.wide ? ' field--wide' : '';

    if (field.type === 'checkbox') {
      return '<label class="check-row field--wide" for="' + id + '">' +
        '<input type="checkbox" id="' + id + '" data-field="' + field.name + '"' + (value ? ' checked' : '') + '>' +
        '<span>' + escapeHTML(field.label) + '</span>' +
      '</label>';
    }

    let control = '';
    if (field.type === 'select') {
      control = '<select id="' + id + '" data-field="' + field.name + '">' +
        field.options.map(function (option) {
          return '<option value="' + escapeHTML(option[0]) + '"' +
            (String(value) === option[0] ? ' selected' : '') + '>' + escapeHTML(option[1]) + '</option>';
        }).join('') + '</select>';
    } else if (field.type === 'textarea') {
      control = '<textarea id="' + id + '" data-field="' + field.name + '" rows="' + (field.rows || 4) + '"' +
        (field.placeholder ? ' placeholder="' + escapeHTML(field.placeholder) + '"' : '') + '>' +
        escapeHTML(value) + '</textarea>';
    } else {
      control = '<input type="text" id="' + id + '" data-field="' + field.name + '" value="' +
        escapeHTML(value) + '"' + (field.placeholder ? ' placeholder="' + escapeHTML(field.placeholder) + '"' : '') + '>';
    }

    return '<label class="field' + wide + '" for="' + id + '">' +
      '<span>' + escapeHTML(field.label) + (field.required ? ' <em>*</em>' : '') + '</span>' +
      control +
      (field.hint ? '<span class="field-hint">' + escapeHTML(field.hint) + '</span>' : '') +
    '</label>';
  }

  function openRecordEditor(kind, id) {
    if (!isAdmin() || !Content || !els.recordEditorModal) return;
    const item = id ? recordsItems(kind).find(function (entry) { return entry.id === id; }) : null;
    if (id && !item) return;

    state.recordEditorKind = kind;
    state.recordEditorId = item ? item.id : null;
    els.recordEditorForm.reset();
    clearFormError(els.recordEditorError);

    const meta = RECORD_KINDS[kind];
    els.recordEditorEyebrow.textContent = meta.title;
    els.recordEditorHeading.textContent = item
      ? 'Редактировать ' + meta.accusative
      : 'Новая запись: ' + meta.noun;
    els.recordEditorIntro.textContent = 'Изменения сразу появятся на сайте и сохранятся в этом браузере.';
    els.recordEditorFields.innerHTML = recordEditorConfig(kind).map(function (field) {
      return recordFieldMarkup(field, recordFieldValue(kind, item, field.name));
    }).join('');
    if (els.recordEditorDelete) els.recordEditorDelete.hidden = !item;
    delete els.recordEditorSubmit.dataset.original;
    els.recordEditorSubmit.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>' +
      (item ? ' Сохранить изменения' : ' Создать запись');

    const firstField = els.recordEditorFields.querySelector('[data-field]');
    showOverlay(els.recordEditorModal, firstField ? firstField.id : null);
    if (firstField) window.setTimeout(function () { firstField.focus({ preventScroll: true }); }, 60);
  }

  function openRecordByKind(kind, id) {
    if (kind === 'news') return openNewsEditor(id);
    if (kind === 'callsigns') return openCallsignEditor(id);
    if (kind === 'users') return;
    return openRecordEditor(kind, id);
  }

   

  async function openUserEditor(email, draft) {
    if (!canManageRegistry() || !Store || !els.userEditorModal) return;
     
    if (!email) {
      openMemberNew(draft);
      return;
    }
    const user = email
      ? recordsItems('users').find(function (item) { return item.email === email; })
      : null;
    if (email && !user) return;
    if (user && Store.isPrimaryAdmin && Store.isPrimaryAdmin(user.email)) return;
     
    if (user) {
      await openMemberEditorByEmail(user.email);
      return;
    }
     
    const seed = !user && draft ? draft : null;

    let card = null;
    if (user) {
      try {
        const result = await Store.getCard(user.email);
        card = result.card || null;
      } catch (error) {
        card = null;
      }
    }

    state.userEditorEmail = user ? user.email : null;
    const isNew = !user;
    els.userEditorForm.reset();
    clearFormError(els.userEditorError);

    if (seed) {
      els.userEditorHeading.textContent = 'Визитка: ' + (seed.callsign || seed.name || 'новый участник');
      els.userEditorIntro.textContent = 'Данные взяты из реестра позывных. Проверьте имя и позывные, укажите почтовый ящик и пароль — после сохранения появятся учётная запись, визитка и папка users/<ПОЗЫВНОЙ>/.';
    } else {
      els.userEditorHeading.textContent = isNew ? 'Новый пользователь' : 'Изменить пользователя';
      els.userEditorIntro.textContent = isNew
        ? 'Заполните данные участника: на их основе создастся личная визитка в папке users/. Логин можно не указывать — подойдёт гражданский позывной.'
        : 'Можно изменить все данные участника и задать новый пароль. Пустое поле пароля оставит текущий пароль.';
    }
    els.userEditorName.value = user ? user.name : (seed ? (seed.name || '') : '');
    els.userEditorCallsign.value = user ? user.callsign : (seed ? (seed.callsign || '') : '');
    els.userEditorRadio.value = user ? (card ? (card.radio || '') : '') : (seed ? (seed.radio || '') : '');
    els.userEditorPosition.value = user ? (card ? (card.position || '') : '') : (seed ? (seed.position || '') : '');
    els.userEditorEmail.value = user ? user.email : (seed ? (seed.email || '') : '');
    els.userEditorBio.value = card ? (card.bio || '') : '';
    const loginValue = user ? (user.login || user.callsign || '') : (seed && Store.normalizeLogin ? Store.normalizeLogin(seed.callsign) : '');
    els.userEditorLogin.value = loginValue;
     
    els.userEditorLogin.dataset.auto = (seed || (user && Store.normalizeLogin &&
      Store.normalizeLogin(loginValue) === Store.normalizeLogin(user.callsign))) ? '1' : '0';
    els.userEditorPassword.value = '';
    els.userEditorLeader.checked = user ? Boolean(user.isLeader) : (seed ? Boolean(seed.leader) : false);
    els.userEditorEditor.checked = user ? Boolean(user.isEditor) : false;
    els.userEditorExtended.checked = user ? Boolean(user.isExtended) : false;
    els.userEditorAdmin.checked = user ? Boolean(user.isAdmin) : false;
    updateUserBioCounter();
    updateUserRoleMode();

    const self = Boolean(user && state.user && state.user.email === user.email);
    els.userEditorAdmin.disabled = self;
    if (els.userEditorAdminHint) els.userEditorAdminHint.hidden = !self;
    if (els.userEditorPasswordLabel) {
      els.userEditorPasswordLabel.innerHTML = isNew ? 'Пароль <em>*</em>' : 'Новый пароль';
    }

    if (els.userEditorDelete) {
      const removable = Boolean(user) && !self && !(Store.isPrimaryAdmin && Store.isPrimaryAdmin(user.email));
      els.userEditorDelete.hidden = !removable;
    }
    if (els.userEditorCard) els.userEditorCard.hidden = isNew;
    delete els.userEditorSubmit.dataset.original;
    els.userEditorSubmit.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>' +
      (isNew ? ' Создать пользователя' : ' Сохранить изменения');

    const focusSelector = seed
      ? (seed.email ? '#user-editor-password' : '#user-editor-email')
      : '#user-editor-name';
    showOverlay(els.userEditorModal, focusSelector);
    window.setTimeout(function () {
      const node = document.querySelector(focusSelector);
      if (node) node.focus({ preventScroll: true });
    }, 60);
  }

  function updateUserBioCounter() {
    if (!els.userEditorBioCount || !els.userEditorBio) return;
    els.userEditorBioCount.textContent = String(els.userEditorBio.value.length);
  }

   
  function updateUserRoleMode() {
    const node = els.userEditorRoleMode;
    if (!node || !els.userEditorLeader) return;
    const leader = els.userEditorLeader.checked;
    const editor = els.userEditorEditor.checked;
    const admin = els.userEditorAdmin.checked;
    const member = !leader && !editor && !admin;
    node.textContent = accountRoleLabel(member ? null : {
      isAdmin: admin,
      isLeader: leader,
      isEditor: editor
    });
    node.classList.toggle('is-member', member);
  }

   
  function suggestUserLogin() {
    if (!els.userEditorLogin) return;
    if (els.userEditorLogin.value.trim() && els.userEditorLogin.dataset.auto !== '1') return;
    const callsign = els.userEditorCallsign.value.trim().toUpperCase();
    const email = els.userEditorEmail.value.trim().toLowerCase();
    const value = els.userEditorAdmin.checked ? email : callsign;
    els.userEditorLogin.value = value;
    els.userEditorLogin.dataset.auto = '1';
  }

  async function handleUserEditorSubmit(event) {
    event.preventDefault();
    if (!isAdmin() || !Store) return;
    clearFormError(els.userEditorError);

    const data = {
      name: els.userEditorName.value,
      callsign: els.userEditorCallsign.value,
      login: els.userEditorLogin.value,
      radio: els.userEditorRadio.value,
      mail: els.userEditorEmail.value,
      bio: els.userEditorBio.value,
      position: els.userEditorPosition.value,
      email: els.userEditorEmail.value,
      password: els.userEditorPassword.value,
      isLeader: els.userEditorLeader.checked,
      isEditor: els.userEditorEditor.checked,
      isExtended: els.userEditorExtended.checked,
      isAdmin: els.userEditorAdmin.checked
    };
    const email = state.userEditorEmail;
    setBusy(els.userEditorSubmit, true, 'Сохраняем…');
    try {
      const saved = email ? await Store.updateUser(email, data) : await Store.createUser(data);
      hideOverlay(els.userEditorModal);
      renderRecords();
      renderRegistered();
      if (currentView() === 'users') renderCards();
      loadCallsignCards(true);
      syncCallsignRowsForAccount(saved, data.position);
      if (currentView() === 'callsigns') initCallsigns();
      const folderWarning = saved.cardPage === false
        ? ' · папку визитки создать не удалось: проверьте права на запись в users/'
        : '';
      showToast(
        email ? 'Пользователь обновлён' : 'Пользователь создан',
        (saved.name || saved.email) + (email ? '' : ' · логин: ' + (saved.login || saved.callsign || saved.email)) + folderWarning
      );
    } catch (error) {
      showFormError(els.userEditorError, error.message || 'Не удалось сохранить пользователя.');
    } finally {
      setBusy(els.userEditorSubmit, false);
      els.userEditorSubmit.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>' +
        (email ? ' Сохранить изменения' : ' Создать пользователя');
    }
  }

   

  

  let memberNewEdit = null;
  let memberNewPhotoBlob = null;
  let memberNewPhotoRemoved = false;

  function memberNewSetPhoto(url) {
    const src = String(url || '').trim() || 'assets/card-example.png';
    if (els.memberNewPhotoPreview) {
      els.memberNewPhotoPreview.src = src;
      els.memberNewPhotoPreview.classList.toggle('is-example', !String(url || '').trim());
    }
    if (els.memberNewPhotoRemove) els.memberNewPhotoRemove.hidden = !String(url || '').trim();
  }

  

  const MEMBER_NEW_PASSWORD_MASK = '••••••••';

  function memberNewMaskPassword(on) {
    const input = els.memberNewPassword;
    if (!input) return;
    if (on) {
      if (!input.dataset.masked && !input.value) {
        input.value = MEMBER_NEW_PASSWORD_MASK;
        input.dataset.masked = '1';
        input.classList.add('is-masked');
      }
    } else if (input.dataset.masked === '1') {
      input.value = '';
      delete input.dataset.masked;
      input.classList.remove('is-masked');
    }
  }

   
  function memberNewSetAccountBadge(hasAccount, editing) {
    const badge = els.memberNewAccountBadge;
    if (!badge) return;
    badge.hidden = !editing;
    if (!editing) return;
    badge.textContent = hasAccount ? 'Вход есть' : 'Входа нет';
    badge.classList.toggle('is-on', Boolean(hasAccount));
    badge.classList.toggle('is-off', !hasAccount);
  }

   
  function memberNewSetFullscreen(on) {
    if (!els.memberNewModal) return;
    const active = Boolean(on);
    els.memberNewModal.classList.toggle('is-fullscreen', active);
    if (!els.memberNewExpand) return;
    els.memberNewExpand.setAttribute('aria-pressed', active ? 'true' : 'false');
    els.memberNewExpand.setAttribute('aria-label', active ? 'Вернуть обычный размер' : 'Развернуть на весь экран');
    els.memberNewExpand.setAttribute('title', active ? 'Вернуть обычный размер' : 'Развернуть на весь экран');
  }

  function memberNewSocials(data) {
    const socials = data && data.socials && typeof data.socials === 'object' ? data.socials : {};
    return socials;
  }

  function memberNewApplyReset(target, accounts) {
    if (!els.memberNewReset) return;
    const email = String(target || '').trim();
    const list = Array.isArray(accounts) ? accounts : [];
    const account = email ? list.find(function (user) {
      return String(user.email || '').trim().toLowerCase() === email.toLowerCase();
    }) : null;
    const locked = Boolean(email && Store.isPrimaryAdmin && Store.isPrimaryAdmin(email));
    const canReset = Boolean(account && email && !locked);
     
    memberNewMaskPassword(canReset);
    memberNewSetAccountBadge(Boolean(account), Boolean(memberNewEdit));
    els.memberNewReset.hidden = !canReset;
    els.memberNewReset.dataset.email = canReset ? email : '';
    

    if (els.memberNewPasswordRequired) els.memberNewPasswordRequired.hidden = canReset;
    if (els.memberNewPasswordHint && memberNewEdit) {
      els.memberNewPasswordHint.textContent = canReset
        ? 'Пароль уже задан: звёздочки означают «не менять». Новый пароль можно отправить на почту кнопкой рядом.'
        : 'Учётной записи на сайте ещё нет: задайте пароль, чтобы её создать. Логин — почтовый ящик участника.';
    }
    if (els.memberNewResetText) {
      els.memberNewResetText.textContent = canReset
        ? 'Новый пароль придёт на ' + email + '. Логин — этот же адрес.'
        : '';
    }
    if (els.memberNewResetStatus) {
      els.memberNewResetStatus.textContent = '';
      els.memberNewResetStatus.classList.remove('is-error');
    }
  }

  function memberNewCheckReset(target) {
    if (!els.memberNewReset) return;
    const email = String(target || '').trim();
    const cached = email && typeof Store.listUsers === 'function' ? Store.listUsers() : [];
    const hasAccount = email ? cached.some(function (user) {
      return String(user.email || '').trim().toLowerCase() === email.toLowerCase();
    }) : false;
    if (!email || hasAccount || !(Store.isRemote && Store.isRemote()) || typeof Store.refreshUsers !== 'function') {
      memberNewApplyReset(email, cached);
      return;
    }
    

    els.memberNewReset.hidden = true;
    els.memberNewReset.dataset.email = '';
    if (els.memberNewResetText) els.memberNewResetText.textContent = '';
    if (els.memberNewResetStatus) {
      els.memberNewResetStatus.textContent = '';
      els.memberNewResetStatus.classList.remove('is-error');
    }
    Store.refreshUsers().then(function (list) {
      if (!memberNewEdit || String(memberNewEdit.email || '').trim().toLowerCase() !== email.toLowerCase()) return;
      memberNewApplyReset(email, list);
    }).catch(function () {});
  }

   

  function memberChatRooms() {
    return Store && typeof Store.chatRooms === 'function' ? Store.chatRooms() : [];
  }

  

  function renderMemberNewChatAccess(data, force) {
    const box = els.memberNewChatRooms;
    if (!box) return;
    const previous = {};
    if (!force) {
      box.querySelectorAll('[data-chat-room]').forEach(function (input) {
        previous[input.dataset.chatRoom] = input.checked;
      });
    }
    const rooms = memberChatRooms();
    if (!rooms.length) {
      box.innerHTML = '<p class="field-hint">Список чатов загружается…</p>';
      return;
    }
    const denied = new Set(Array.isArray(data && data.chatDenied) ? data.chatDenied : []);
    const accountAdmin = Boolean(data && data.isAdmin);
    const leader = Boolean(data && data.leader) ||
      Boolean(els.memberNewLeader && els.memberNewLeader.checked);
    box.innerHTML = rooms.map(function (room) {
      const id = String(room && room.id ? room.id : '');
      if (!id) return '';
      const roleRoom = Boolean(room.adminOnly);
      const locked = roleRoom || accountAdmin;
      const remembered = previous[id];
      const checked = accountAdmin
        ? true
        : (roleRoom ? leader : (remembered !== undefined ? remembered : !denied.has(id)));
      const note = roleRoom ? 'только руководство клуба' : (room.note || 'доступ открыт');
      return '<label class="check-row' + (locked ? ' is-locked' : '') + '" for="member-chat-' + escapeHTML(id) + '">' +
        '<input type="checkbox" id="member-chat-' + escapeHTML(id) + '" data-chat-room="' + escapeHTML(id) + '"' +
        (roleRoom ? ' data-chat-room-role="1"' : '') +
        (accountAdmin ? ' data-chat-admin="1"' : '') +
        (checked ? ' checked' : '') + (locked ? ' disabled' : '') + '>' +
        '<span><strong>' + escapeHTML(room.title || id) + '</strong> — ' + escapeHTML(note) + '</span>' +
        '</label>';
    }).join('');
  }

   
  function syncMemberChatRoleRoom() {
    const box = els.memberNewChatRooms;
    if (!box) return;
    const leader = Boolean(els.memberNewLeader && els.memberNewLeader.checked);
    box.querySelectorAll('[data-chat-room-role="1"]').forEach(function (input) {
      if (input.dataset.chatAdmin === '1') return;
      input.checked = leader;
    });
  }

   
  function collectMemberChatDenied() {
    const box = els.memberNewChatRooms;
    if (!box) return [];
    const denied = [];
    box.querySelectorAll('[data-chat-room]').forEach(function (input) {
      if (!input.disabled && !input.checked) denied.push(input.dataset.chatRoom);
    });
    return denied;
  }

  function resetMemberNewForm(draft) {
    if (!els.memberNewForm) return;
    const data = draft || {};
    const socials = memberNewSocials(data);
    memberNewEdit = data.edit
      ? {
          email: data.editEmail || '',
          accountEmail: data.accountEmail || data.editAccount || '',
          accountId: data.accountId || data.editAccountId || '',
          key: data.editKey || '',
          sign: data.editSign || data.callsign || '',
          rowId: data.rowId || ''
        }
      : null;
    memberNewPhotoBlob = null;
    memberNewPhotoRemoved = false;
    memberNewSetFullscreen(false);
    els.memberNewForm.reset();
    if (els.memberNewChatRooms) delete els.memberNewChatRooms.dataset.touched;
    clearFormError(els.memberNewError);
    els.memberNewForm.hidden = false;
    if (els.memberNewSuccess) els.memberNewSuccess.hidden = true;

    els.memberNewCallsign.value = data.callsign || '';
    els.memberNewName.value = data.name || '';
    els.memberNewEmail.value = data.email || data.mail || '';
    els.memberNewRadio.value = data.radio || '';
    if (els.memberNewRadioPrev) els.memberNewRadioPrev.value = data.radioPrev || '';
    if (els.memberNewVk) els.memberNewVk.value = socials.vk || '';
    if (els.memberNewTelegram) els.memberNewTelegram.value = socials.telegram || '';
    if (els.memberNewWebsite) els.memberNewWebsite.value = socials.website || '';
    const dateInput = data.date ? parseCallDateInput(data.date) : null;
    


    const existingRecord = Boolean(data.edit || data.rowId);
    const fallbackDate = existingRecord ? '' : todayCallDate();
    els.memberNewDate.value = dateInput && dateInput.ok ? dateInput.value : (data.date || fallbackDate);
    if (!existingRecord && !els.memberNewDate.value) els.memberNewDate.value = todayCallDate();
    els.memberNewDate.dataset.initial = els.memberNewDate.value;
    els.memberNewPosition.value = data.position || '';
    if (els.memberNewRoundtable) els.memberNewRoundtable.value = data.roundtable || '';
    els.memberNewBio.value = data.bio || '';
     
    els.memberNewLogin.value = String(data.email || data.mail || '').trim().toLowerCase();
    els.memberNewLogin.dataset.auto = '1';
    els.memberNewPassword.value = '';
    delete els.memberNewPassword.dataset.masked;
     
    if (els.memberNewId) {
      const dbId = String(data.dbId || '').trim();
      els.memberNewId.hidden = !dbId;
      if (els.memberNewIdValue) els.memberNewIdValue.textContent = dbId;
    }
    els.memberNewLeader.checked = Boolean(data.leader);
    els.memberNewActive.checked = Boolean(data.active);
    els.memberNewEditor.checked = Boolean(data.editor);
    if (els.memberNewCallsigns) els.memberNewCallsigns.checked = Boolean(data.callsignsEditor);
    if (els.memberNewSite) els.memberNewSite.checked = Boolean(data.site);
    els.memberNewExtended.checked = Boolean(data.extended);
    renderMemberNewChatAccess(data);
    

    if (isAdmin() && Store && typeof Store.isRemote === 'function' && Store.isRemote()) {
      Store.refreshUsers().then(function () {
        if (!els.memberNewModal || els.memberNewModal.hidden) return;
        const wanted = String(data.editEmail || data.email || '').trim().toLowerCase();
        const fresh = (Store.listUsers() || []).find(function (user) {
          return String(user.email || '').trim().toLowerCase() === wanted;
        });
        if (fresh) {
          data.chatDenied = Array.isArray(fresh.chatDenied) ? fresh.chatDenied : [];
          data.isAdmin = Boolean(fresh.isAdmin);
          data.leader = fresh.isLeaderFlag !== undefined ? Boolean(fresh.isLeaderFlag) : Boolean(fresh.isLeader);
        }
         
        renderMemberNewChatAccess(data, Boolean(fresh) && !(els.memberNewChatRooms && els.memberNewChatRooms.dataset.touched));
      }).catch(function () {});
    }
     
    $$('#member-new-modal [data-member-role-field]').forEach(function (field) {
      field.hidden = !isAdmin();
    });
    memberNewSetPhoto(data.photo || '');
    if (els.memberNewPhotoHint) {
      els.memberNewPhotoHint.textContent = 'JPEG, PNG или WebP. Квадрат 200×200, не больше 150 КБ.';
    }

    const editing = Boolean(memberNewEdit);
    const hasAccount = Boolean(memberNewEdit && (memberNewEdit.accountEmail || memberNewEdit.accountId));
    memberNewSetAccountBadge(hasAccount, editing);
    if (els.memberNewEyebrow) els.memberNewEyebrow.textContent = editing ? 'Карточка участника' : 'Новый участник';
    if (els.memberNewHeading) els.memberNewHeading.textContent = editing ? 'Редактировать участника' : 'Зарегистрировать участника';
    if (els.memberNewIntro) {
      els.memberNewIntro.textContent = editing
        ? 'Изменения сразу появятся в реестре, учётной записи и визитке участника.'
        : 'Одна форма создаёт строку реестра, учётную запись и визитку. Результат появится сразу после сохранения.';
    }
    if (els.memberNewPasswordRequired) els.memberNewPasswordRequired.hidden = editing && hasAccount;
    if (els.memberNewPasswordHint) {
      els.memberNewPasswordHint.textContent = editing && hasAccount
        ? 'Пароль уже задан: звёздочки означают «не менять». Новый пароль можно отправить на почту кнопкой рядом.'
        : (editing
          ? 'Учётной записи на сайте ещё нет: задайте пароль, чтобы её создать. Логин — почтовый ящик участника.'
          : 'Логин — почтовый ящик участника. Пароль администратор задаёт вручную и передаёт участнику.');
    }
    

    memberNewCheckReset(editing ? memberNewEdit.email : '');
    if (els.memberNewSubmit) {
      els.memberNewSubmit.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>' +
        (editing ? ' Сохранить' : ' Зарегистрировать');
    }
    delete els.memberNewSubmit.dataset.original;

    

    const visitKey = String(data.editEmail || data.email || data.callsign || data.name || '').trim();
    if (els.memberNewVisit) {
      const canVisit = Boolean(data.edit && visitKey);
      els.memberNewVisit.hidden = !canVisit;
      els.memberNewVisit.dataset.visitKey = canVisit ? visitKey : '';
      els.memberNewVisit.dataset.visitLabel = data.callsign || data.name || '';
    }
    

    if (els.memberNewDelete) {
      const deleteEmail = String((memberNewEdit && memberNewEdit.email) || '').trim().toLowerCase();
      const self = Boolean(deleteEmail && state.user &&
        String(state.user.email || '').toLowerCase() === deleteEmail);
      const locked = Boolean(deleteEmail && Store.isPrimaryAdmin && Store.isPrimaryAdmin(deleteEmail));
      const canDelete = editing && isAdmin() && !self && !locked;
      els.memberNewDelete.hidden = !canDelete;
      els.memberNewDelete.dataset.email = canDelete ? deleteEmail : '';
    }
  }

  function openMemberNew(draft) {
    if (!canManageRegistry() || !Store || !els.memberNewModal) return;
    resetMemberNewForm(draft);
    showOverlay(els.memberNewModal, '#member-new-callsign');
    window.setTimeout(function () {
      const node = document.querySelector('#member-new-callsign');
      if (node) node.focus({ preventScroll: true });
    }, 60);
  }

   
  function memberNewDraft(card, item, account) {
    const source = card || {};
    const row = item || {};
    const acc = account || {};
    const socials = source.socials && typeof source.socials === 'object' ? source.socials : {};
    const email = String(acc.email || source.email || source.mail || row.email || '').trim();
    const sign = String(source.callsign || row.sign || acc.callsign || '').trim();
    return {
      edit: Boolean(acc.email || source.key || row.id || source.kind === 'account'),
      editEmail: email,
      accountEmail: String(acc.email || '').trim(),
      accountId: acc.id !== undefined ? String(acc.id) : '',
      editKey: source.kind === 'account' ? '' : String(source.key || ''),
      editSign: sign,
      rowId: String(row.id || ''),
      name: source.name || row.name || acc.name || '',
      callsign: sign,
      email: email,
      radio: source.radio || row.radio || acc.radio || '',
      radioPrev: source.radioPrev || '',
      


      date: row.id ? String(row.date || '').trim() : (source.joinedAt || row.date || ''),
      position: source.position || row.position || acc.position || '',
      roundtable: String(row.roundtable || source.roundtable || ''),
      bio: source.bio || acc.bio || '',
      login: acc.login || '',
      isAdmin: Boolean(acc.isAdmin),
      chatDenied: Array.isArray(acc.chatDenied) ? acc.chatDenied.slice() : [],
      leader: acc.email
        ? Boolean(acc.isLeaderFlag !== undefined ? acc.isLeaderFlag : (acc.isAdmin ? false : acc.isLeader))
        : Boolean(row.leader),
      editor: Boolean(acc.isEditor),
      callsignsEditor: Boolean(acc.isCallsignsEditor),
      site: acc.role === 'site',
      extended: Boolean(acc.isExtended),
      active: Boolean(row.active),
      photo: source.photo || acc.photo || '',
      dbId: /^\d+$/.test(String(source.id === undefined || source.id === null ? '' : source.id).trim())
        ? String(source.id).trim()
        : (/^\d+$/.test(String(acc.id === undefined || acc.id === null ? '' : acc.id).trim())
          ? String(acc.id).trim()
          : ''),
      page: String(source.page || '').trim(),
      slug: String(source.slug || '').trim(),
      socials: socials
    };
  }

  function memberNewAccountFor(item, card) {
    const users = typeof Store.listUsers === 'function' ? Store.listUsers() : [];
    const email = String((item && item.account) || (card && card.email) || (card && card.mail) || '').trim().toLowerCase();
    if (email) {
      const byEmail = users.find(function (user) {
        return String(user.email || '').toLowerCase() === email;
      });
      if (byEmail) return byEmail;
    }
    const keys = [
      item && item.sign,
      card && card.callsign,
      card && card.radio
    ].map(normalizeCallsignKey).filter(Boolean);
    if (!keys.length) return null;
    return users.find(function (user) {
      return [user.callsign, user.login].map(normalizeCallsignKey).some(function (key) {
        return key && keys.indexOf(key) !== -1;
      });
    }) || null;
  }

  function openMemberEditorFromRegistry(idOrItem, createAccount) {
    const item = idOrItem && typeof idOrItem === 'object' ? idOrItem : findCallsign(idOrItem);
    if (!item) return false;
    const card = callsignCardFor(item);
    const account = memberNewAccountFor(item, card);
    const draft = memberNewDraft(card, item, account);
    

    if (createAccount && !account) {
      draft.edit = false;
      draft.editEmail = '';
      draft.editKey = '';
    }
    openMemberNew(draft);
    return true;
  }

  function openMemberEditorFromCard(card) {
    if (!card) return false;
    const item = callsignItems().find(function (row) {
      return normalizeCallsignKey(row.sign) === normalizeCallsignKey(card.callsign) ||
        (card.kind === 'account' && row.account && String(row.account).toLowerCase() === String(card.email || '').toLowerCase());
    }) || null;
    const account = memberNewAccountFor(item, card);
    openMemberNew(memberNewDraft(card, item, account));
    return true;
  }

  async function openMemberEditorByEmail(email) {
    const raw = String(email || '').trim();
    if (!raw) {
      openMemberNew();
      return;
    }
    const account = (typeof Store.listUsers === 'function' ? Store.listUsers() : []).find(function (user) {
      return String(user.email || '').toLowerCase() === raw.toLowerCase();
    }) || null;
    

    let card = null;
    try { card = await findMemberCard(raw); } catch (error) { card = null; }
    if (!card && account) {
      try {
        const result = await Store.getCard(account.email);
        card = result && result.card ? result.card : null;
      } catch (error) { card = null; }
    }
    if (!card) card = account;
    if (!card) {
      showToast('Участник не найден', 'Обновите список и попробуйте снова.');
      return;
    }
    const item = callsignItems().find(function (row) {
      return normalizeCallsignKey(row.sign) === normalizeCallsignKey(card.callsign) ||
        (account && row.account && String(row.account).toLowerCase() === account.email.toLowerCase());
    }) || null;
    openMemberNew(memberNewDraft(card, item, account));
  }

   
  async function openMemberVisitByEmail(email) {
    const raw = String(email || '').trim();
    if (!raw) return;
    let card = null;
    try { card = await findMemberCard(raw); } catch (error) { card = null; }
    if (!card && raw.indexOf('@') !== -1 && Store.getCard) {
      try {
        const result = await Store.getCard(raw);
        card = result && result.card ? result.card : null;
      } catch (error) { card = null; }
    }
    if (!card) {
      showToast('Визитка не найдена', 'Обновите список и попробуйте снова.');
      return;
    }
    const page = callsignPageFor(card.callsign || '');
    const url = cardVisitLink(card, page);
    if (!url) {
      showToast('Визитка не найдена', 'У участника пока нет страницы визитки.');
      return;
    }
    openVisitModal(url, card.callsign || card.name || raw, card);
  }

  function memberNewShowSuccess(saved, data, card) {
    if (!els.memberNewSuccess) return;
    if (els.memberNewForm) els.memberNewForm.hidden = true;
    els.memberNewSuccess.hidden = false;
    const name = (saved && saved.name) || data.name || '';
    const sign = (saved && saved.callsign) || data.callsign || '';
    const login = (saved && saved.login) || data.login || sign || (saved && saved.email) || '';
    if (els.memberNewSuccessName) els.memberNewSuccessName.textContent = name;
    if (els.memberNewSuccessSign) els.memberNewSuccessSign.textContent = sign ? '· ' + sign : '';
    if (els.memberNewSuccessLogin) els.memberNewSuccessLogin.textContent = 'Логин: ' + login;

    const page = String((card && card.page) || '').trim();
    const slug = String((card && card.slug) || '').trim();
    const href = page || (slug ? cardPageLink(slug) : '');
    if (els.memberNewOpenCard) {
      els.memberNewOpenCard.hidden = !href;
      if (href) els.memberNewOpenCard.setAttribute('href', href);
    }
    if (els.memberNewSuccessCard) {
      els.memberNewSuccessCard.textContent = page
        ? 'Страница ' + page
        : (slug ? 'Карточка #users/' + slug : 'Создана в каталоге участников');
    }
    const warn = Boolean(saved && saved.cardPage === false);
    if (els.memberNewSuccessWarn) {
      els.memberNewSuccessWarn.hidden = !warn;
      els.memberNewSuccessWarn.textContent = warn
        ? 'Папку визитки создать не удалось: проверьте права на запись в users/. Карточка в каталоге при этом доступна.'
        : '';
    }
    if (els.memberNewOpenRegistry) els.memberNewOpenRegistry.dataset.sign = sign;
  }

  

  async function handleMemberNewReset() {
    if (!isAdmin() || !Store || typeof Store.resetPassword !== 'function' || !els.memberNewReset) return;
    const email = String(els.memberNewReset.dataset.email || '').trim();
    if (!email) return;
    if (!window.confirm('Сбросить пароль и отправить новый на ' + email + '?')) return;
    const status = els.memberNewResetStatus;
    const report = function (message, isError) {
      if (!status) return;
      status.textContent = message || '';
      status.classList.toggle('is-error', Boolean(isError));
    };
    report('');
    setBusy(els.memberNewResetBtn, true, 'Отправляем…');
    try {
      const result = await Store.resetPassword(email);
      if (result.local && result.password) {
        report('Локальный режим: новый пароль — ' + result.password, false);
        showToast('Пароль сброшен', 'Локально: ' + result.password);
      } else {
        report('Новый пароль отправлен на ' + result.email + '. Логин — этот же адрес.', false);
        showToast('Пароль сброшен', 'Письмо отправлено на ' + result.email);
      }
    } catch (error) {
      const message = (error && error.message) || 'Не удалось сбросить пароль.';
      report(message, true);
      showToast('Не удалось сбросить пароль', message);
    } finally {
      setBusy(els.memberNewResetBtn, false);
    }
  }

  async function handleMemberNewSubmit(event) {
    event.preventDefault();
    if (!canManageRegistry() || !Store || !els.memberNewForm) return;
    clearFormError(els.memberNewError);

    const editing = Boolean(memberNewEdit);
    const edit = memberNewEdit || {};
    const name = els.memberNewName.value.trim().replace(/\s+/g, ' ');
    const rawCallsign = els.memberNewCallsign.value.trim().replace(/\s+/g, ' ');
    const email = els.memberNewEmail.value.trim().toLowerCase();
    const radio = els.memberNewRadio.value.trim().toUpperCase().replace(/\s+/g, '');
    const radioPrev = els.memberNewRadioPrev ? els.memberNewRadioPrev.value.trim().toUpperCase().replace(/\s+/g, '') : '';
    const position = els.memberNewPosition.value.trim().replace(/\s+/g, ' ');
    const roundtable = els.memberNewRoundtable ? els.memberNewRoundtable.value : '';
    const bio = els.memberNewBio.value.trim();
     
    const login = email;
     
    const password = els.memberNewPassword.dataset.masked === '1'
      ? ''
      : els.memberNewPassword.value;
    const socials = {
      vk: els.memberNewVk ? els.memberNewVk.value.trim() : '',
      telegram: els.memberNewTelegram ? els.memberNewTelegram.value.trim() : '',
      website: els.memberNewWebsite ? els.memberNewWebsite.value.trim() : ''
    };
    const dateInput = parseCallDateInput(els.memberNewDate.value);
    const date = dateInput.ok ? dateInput.value : els.memberNewDate.value.trim();
    

    const initialDate = String(els.memberNewDate.dataset.initial || '').trim();
    const dateChanged = !editing || date !== initialDate;
    const chatDenied = isAdmin() ? collectMemberChatDenied() : [];

    if (name.length < 2) {
      showFormError(els.memberNewError, 'Укажите имя — как к вам обращаться в клубе.');
      els.memberNewName.focus();
      return;
    }
    if (!rawCallsign) {
      showFormError(els.memberNewError, 'Укажите гражданский позывной.');
      els.memberNewCallsign.focus();
      return;
    }
    const format = joinCallsignFormat(rawCallsign);
    

    const sameSign = editing && normalizeCallsignKey(rawCallsign) === normalizeCallsignKey(edit.sign);
    if (!format.ok && !sameSign) {
      showFormError(els.memberNewError, format.error);
      els.memberNewCallsign.focus();
      return;
    }
    const callsign = format.ok ? format.value : rawCallsign;
    if (email && !validEmail(email)) {
      showFormError(els.memberNewError, 'Проверьте адрес почтового ящика — похоже, в нём опечатка.');
      els.memberNewEmail.focus();
      return;
    }

    const key = normalizeCallsignKey(callsign);
    



    if (editing && Store.isRemote && Store.isRemote() && typeof Store.refreshUsers === 'function') {
      try { await Store.refreshUsers(); } catch (error) {   }
    }
    const users = typeof Store.listUsers === 'function' ? Store.listUsers() : [];
    const accountEmail = String(edit.accountEmail || edit.email || '').trim().toLowerCase();
    const accountId = String(edit.accountId || '').trim();
    let account = accountId
      ? users.find(function (user) { return String(user.id) === accountId; }) || null
      : null;
    if (!account && accountEmail) {
      account = users.find(function (user) {
        return String(user.email || '').toLowerCase() === accountEmail;
      }) || null;
    }
    if (!account && editing) {
      

      const oldKey = normalizeCallsignKey(edit.sign);
      account = users.find(function (user) {
        const keys = [user.callsign, user.login].map(normalizeCallsignKey);
        return keys.indexOf(key) !== -1 || (oldKey && keys.indexOf(oldKey) !== -1);
      }) || null;
    }
    

    if (!email && (!editing || account || password)) {
      showFormError(els.memberNewError, 'Укажите почтовый ящик: он нужен для входа и связи с участником.');
      els.memberNewEmail.focus();
      return;
    }
    if (!editing) {
      const existingAccount = users.find(function (user) {
        const sameSign = [user.callsign, user.login].map(normalizeCallsignKey).indexOf(key) !== -1;
        const sameRadio = Boolean(radio) && normalizeCallsignKey(user.radio) === normalizeCallsignKey(radio);
        return sameSign || sameRadio || String(user.email || '').toLowerCase() === email;
      }) || (Array.isArray(callsignCardList) ? callsignCardList.find(function (card) {
        if (!card || String(card.kind || '') !== 'account') return false;
        const sameRadio = Boolean(radio) && normalizeCallsignKey(card.radio) === normalizeCallsignKey(radio);
        return normalizeCallsignKey(card.callsign) === key || sameRadio ||
          String(card.email || card.mail || '').toLowerCase() === email;
      }) : null);
      if (existingAccount) {
        

        account = existingAccount;
      } else if (!password) {
        showFormError(els.memberNewError, 'Придумайте пароль для входа на сайт.');
        els.memberNewPassword.focus();
        return;
      }
    }

    const beforeRow = (function () {
      if (editing && edit.rowId) {
        const byId = findCallsign(edit.rowId);
        if (byId) return byId;
      }
      if (editing && edit.sign) {
        const bySign = callsignItems().find(function (item) {
          return normalizeCallsignKey(item.sign) === normalizeCallsignKey(edit.sign);
        });
        if (bySign) return bySign;
      }
      return callsignItems().find(function (item) {
        return normalizeCallsignKey(item.sign) === key;
      }) || null;
    })();

     
    const registryDate = dateChanged
      ? date
      : String((beforeRow && beforeRow.date) || date || '');

    setBusy(els.memberNewSubmit, true, editing ? 'Сохраняем…' : 'Создаём…');
    try {
      let saved = account;
      if (account) {
        saved = await Store.updateUser(account.email, {
          id: account.id,
          name: name,
          callsign: callsign,
          login: login,
          radio: radio,
          mail: email,
          bio: bio,
          position: position,
          joinedAt: dateChanged ? date : undefined,
          email: email,
          password: password,
          isLeader: els.memberNewLeader.checked,
          isEditor: els.memberNewEditor.checked,
          isCallsignsEditor: els.memberNewCallsigns ? els.memberNewCallsigns.checked : false,
          isSite: els.memberNewSite ? els.memberNewSite.checked : false,
          isExtended: els.memberNewExtended.checked,
          chatDenied: chatDenied,
          isAdmin: Boolean(account.isAdmin)
        });
      } else if (!editing || password) {
        saved = await Store.createUser({
          name: name,
          callsign: callsign,
          login: login,
          radio: radio,
          mail: email,
          bio: bio,
          position: position,
          joinedAt: date,
          email: email,
          password: password,
          isLeader: els.memberNewLeader.checked,
          isEditor: els.memberNewEditor.checked,
          isCallsignsEditor: els.memberNewCallsigns ? els.memberNewCallsigns.checked : false,
          isSite: els.memberNewSite ? els.memberNewSite.checked : false,
          isExtended: els.memberNewExtended.checked,
          chatDenied: chatDenied,
          isAdmin: false
        });
      }

      const registryRow = {
        sign: String((saved && saved.callsign) || callsign),
        name: name,
        date: registryDate,
        email: email,
        radio: radio,
        leader: isAdmin() ? els.memberNewLeader.checked : Boolean(beforeRow && beforeRow.leader),
        position: position,
        roundtable: roundtable,
        active: els.memberNewActive.checked
      };
      if (Content) {
        try {
          const synthetic = Boolean(beforeRow) &&
            (String(beforeRow.id || '').indexOf('account-') === 0 || beforeRow.source === false);
          let target = beforeRow && !synthetic ? beforeRow : null;
          if (!target) target = callsignRowForAccount(saved || account);
          if (target) {
            

            Content.saveCallsign(Object.assign({}, target, registryRow), false);
          } else {
            Content.saveCallsign(registryRow, true);
          }
        } catch (error) {
          showToast('Строка реестра не сохранена', error.message || 'Проверьте данные позывного.');
        }
      }

      

      let card = null;
      let accountCard = false;
      if (edit.key) {
        try { card = await Store.getMemberCard(edit.key); } catch (error) { card = null; }
      }
      if (!card) card = callsignCardFor({ sign: (saved && saved.callsign) || callsign, name: name });
      if (card && card.kind === 'account') {
        card = null;
        accountCard = true;
      }
      

      let cardKey = card && card.key ? String(card.key) : '';
      if (!cardKey && Store.getMemberCard) {
        const derivedKey = normalizeCallsignKey((saved && saved.callsign) || callsign)
          .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
        if (derivedKey && (!email || derivedKey !== email)) {
          try {
            const derived = await Store.getMemberCard(derivedKey);
            if (derived && derived.kind !== 'account' && derived.key) cardKey = String(derived.key);
          } catch (error) {   }
        }
      }
      

      if (card || cardKey || (editing && !accountCard)) {
        try {
          card = await Store.saveMemberCard(cardKey, {
            name: name,
            callsign: callsign,
            radio: radio,
            radioPrev: radioPrev,
            joinedAt: dateChanged ? date : ((card && card.joinedAt) || registryDate),
            position: position,
            isSk: Boolean(card && card.isSk),
            active: Boolean(card && card.active),
            roundtable: String((card && card.roundtable) || ''),
            leader: Boolean(card && card.leader),
            sourceId: String((card && card.sourceId) || ''),
            mail: email,
            bio: bio,
            socials: socials
          });
        } catch (error) {
          showToast('Карточка не сохранена', error.message || 'Проверьте данные участника.');
        }
      }

      const accountEmail = String((saved && saved.email) || (account && account.email) || email || '').trim();
      if (memberNewPhotoBlob) {
        if (card && card.key && Store.uploadMemberCardPhoto) {
          try { card = await Store.uploadMemberCardPhoto(card.key, memberNewPhotoBlob); } catch (error) {   }
        }
        if (accountEmail && Store.uploadCardPhoto) {
          try { await Store.uploadCardPhoto(accountEmail, memberNewPhotoBlob); } catch (error) {
            showToast('Фото не сохранено', error.message || 'Попробуйте ещё раз.');
          }
        }
      } else if (memberNewPhotoRemoved) {
        if (card && card.key && Store.removeMemberCardPhoto) {
          try { card = await Store.removeMemberCardPhoto(card.key); } catch (error) {   }
        }
        if (accountEmail && Store.removeCardPhoto) {
          try { await Store.removeCardPhoto(accountEmail); } catch (error) {   }
        }
      }

      await loadCallsignCards(true);
      if (saved) syncCallsignRowsForAccount(saved, position);
      renderRecords();
      renderRegistered();
      if (currentView() === 'users') renderCards();
      if (currentView() === 'callsigns') initCallsigns();

      if (!card) {
        try {
          const result = await Store.getCard(accountEmail);
          card = result && result.card ? result.card : null;
        } catch (error) {
          card = null;
        }
      }

      memberNewPhotoBlob = null;
      memberNewPhotoRemoved = false;
      if (editing && memberNewEdit) {
        

        memberNewEdit.email = String((saved && saved.email) || email || '').trim();
        memberNewEdit.accountEmail = memberNewEdit.email;
        memberNewEdit.accountId = saved && saved.id !== undefined ? String(saved.id) : memberNewEdit.accountId;
        memberNewEdit.sign = String((saved && saved.callsign) || callsign || '').trim();
        if (card && card.key && card.kind !== 'account') memberNewEdit.key = String(card.key);
      }
      if (editing) {
        hideOverlay(els.memberNewModal);
        showToast('Изменения сохранены', name + ' · ' + ((saved && saved.callsign) || callsign));
      } else {
        memberNewShowSuccess(saved, registryRow, card);
        showToast('Участник зарегистрирован', name + ' · ' + callsign);
      }
    } catch (error) {
      showFormError(els.memberNewError, error.message ||
        (editing ? 'Не удалось сохранить участника.' : 'Не удалось зарегистрировать участника.'));
    } finally {
      setBusy(els.memberNewSubmit, false);
      els.memberNewSubmit.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>' +
        ' ' + (memberNewEdit ? 'Сохранить' : 'Зарегистрировать');
    }
  }

  


  async function handleMemberNewDelete() {
    if (!isAdmin() || !Store || !memberNewEdit || !els.memberNewModal) return;
    const edit = memberNewEdit;
    const name = String(els.memberNewName.value || '').trim() || edit.sign || edit.email || 'участник';
    const email = String(edit.accountEmail || edit.email || '').trim().toLowerCase();
    

    if (Store.isRemote && Store.isRemote() && typeof Store.refreshUsers === 'function') {
      try { await Store.refreshUsers(); } catch (error) {   }
    }
    const users = typeof Store.listUsers === 'function' ? Store.listUsers() : [];
    const accountId = String(edit.accountId || '').trim();
    let account = accountId
      ? users.find(function (user) { return String(user.id) === accountId; }) || null
      : null;
    if (!account && email) {
      account = users.find(function (user) {
        return String(user.email || '').toLowerCase() === email;
      }) || null;
    }

    if (account && Store.isPrimaryAdmin && Store.isPrimaryAdmin(account.email)) {
      showToast('Основная учётная запись', 'Её нельзя удалить.');
      return;
    }
    if (account && state.user &&
      String(state.user.email || '').toLowerCase() === String(account.email || '').toLowerCase()) {
      showToast('Своя учётная запись', 'Нельзя удалить аккаунт, под которым вы вошли.');
      return;
    }

    let row = edit.rowId ? findCallsign(edit.rowId) : null;
    if (!row && edit.sign) {
      row = callsignItems().find(function (item) {
        return normalizeCallsignKey(item.sign) === normalizeCallsignKey(edit.sign);
      }) || null;
    }
    

    let cardKey = '';
    const keyCandidates = [];
    if (edit.key) keyCandidates.push(String(edit.key).trim());
    if (edit.sign) {
      keyCandidates.push(normalizeCallsignKey(edit.sign)
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''));
    }
    const checkedKeys = {};
    for (let i = 0; i < keyCandidates.length && !cardKey; i += 1) {
      const candidate = keyCandidates[i];
      if (!candidate || checkedKeys[candidate]) continue;
      checkedKeys[candidate] = true;
      if (email && candidate.toLowerCase() === email) continue;
      try {
        const found = await Store.getMemberCard(candidate);
        if (found && found.kind !== 'account' && found.key) cardKey = String(found.key);
      } catch (error) {   }
    }
    if (!cardKey) {
      try {
        const found = await findMemberCard(email || (row && row.sign) || edit.sign);
        if (found && found.key && found.kind !== 'account') cardKey = String(found.key);
      } catch (error) {   }
    }
    if (!cardKey && Store.listMemberCards) {
      try {
        const list = await Store.listMemberCards();
        const wantedSign = normalizeCallsignKey(edit.sign || '');
        const match = list.find(function (card) {
          if (!card || card.kind === 'account' || !card.key) return false;
          if (wantedSign && normalizeCallsignKey(card.callsign) === wantedSign) return true;
          return Boolean(email) && String(card.mail || card.email || '').toLowerCase() === email;
        });
        if (match) cardKey = String(match.key);
      } catch (error) {   }
    }
    const syntheticRow = Boolean(row) && String(row.id || '').indexOf('account-') === 0;
    const removableRow = Boolean(row) && !syntheticRow && row.source === false;

    const parts = [];
    if (account) parts.push('учётная запись и вход на сайт');
    if (cardKey) parts.push('визитка и папка users/');
    if (removableRow) parts.push('строка реестра позывных');
    if (!parts.length) {
      showToast('Нечего удалять', 'Карточка уже удалена или не найдена.');
      return;
    }
    if (!window.confirm('Удалить карточку «' + name + '»? Будет удалено: ' +
      parts.join(', ') + '. Это действие нельзя отменить.')) return;

    setBusy(els.memberNewDelete, true, 'Удаляем…');
    let failed = null;
    try {
      if (account) {
        try { await Store.removeUser(account.email, account.id); }
        catch (error) { failed = error; }
      }
      if (cardKey) {
        try { await Store.removeMemberCard(cardKey); }
        catch (error) { failed = failed || error; }
      }
      if (removableRow && Content) {
        try { Content.removeCallsign(row.id); }
        catch (error) { failed = failed || error; }
      }
    } finally {
      setBusy(els.memberNewDelete, false);
    }

    if (failed) {
      showFormError(els.memberNewError, failed.message || 'Не удалось удалить карточку полностью.');
      showToast('Удалено не всё', failed.message || 'Попробуйте ещё раз.');
    } else {
      hideOverlay(els.memberNewModal);
      showToast('Карточка удалена', name);
    }

    await loadCallsignCards(true);
    renderRecords();
    renderRegistered();
    if (currentView() === 'users') {
      if (cardSlugFromHash()) window.location.hash = 'users';
      else renderCards();
    }
    if (currentView() === 'callsigns') initCallsigns();
  }

  function showMemberNewInRegistry() {
    const sign = els.memberNewOpenRegistry ? String(els.memberNewOpenRegistry.dataset.sign || '') : '';
    if (els.memberNewModal) hideOverlay(els.memberNewModal);
    state.callsignQuery = sign;
    if (els.callsignSearch) els.callsignSearch.value = sign;
    if (currentView() !== 'callsigns') {
      window.location.hash = 'callsigns';
    }
    window.setTimeout(function () {
      state.callsignQuery = sign;
      if (els.callsignSearch) els.callsignSearch.value = sign;
      initCallsigns();
    }, 80);
  }

   

  let cardRenderToken = 0;
  let cardShownSlug = null;
  

  let cardCatalogBySlug = {};
   
  let cardShownData = null;

  function cardSlugFromHash() {
    const hash = String(window.location.hash || '').replace(/^#/, '');
    const match = hash.match(/^users\/(.+)$/);
    return match ? decodeURIComponent(match[1]) : '';
  }

  function cardPageLink(slug) {
    return '#users/' + encodeURIComponent(String(slug || ''));
  }

  

  function cardOpenLink(card) {
    const page = String((card && card.page) || '').trim();
    return page || cardPageLink(card && card.slug);
  }

  function cardInitials(card) {
    const parts = String((card && card.name) || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) {
      return String((card && (card.radio || card.callsign)) || 'Д6').slice(0, 2).toUpperCase();
    }
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
  }

  function cardPhotoSource(card) {
    const photo = String((card && card.photo) || '');
    if (!photo) return '';
    if (photo.indexOf('data:') === 0) return photo;
    const base = photo.replace(/^\/+/, '');
    const version = card && (card.photoUpdatedAt || card.updatedAt);
    return version ? base + '?v=' + encodeURIComponent(version) : base;
  }

   
  const CARD_EXAMPLE_PHOTO = 'assets/card-example.png';

  function cardDisplayPhoto(card) {
    return cardPhotoSource(card) || CARD_EXAMPLE_PHOTO;
  }

  


  function cardBelongsToUser(card) {
    if (!state.user || !card) return false;
    const userKey = normalizeCallsignKey(state.user.callsign);
    const cardKeys = [card.callsign, card.radio]
      .map(normalizeCallsignKey)
      .filter(Boolean);
    if (userKey && cardKeys.indexOf(userKey) !== -1) return true;
    const email = String(card.mail || card.email || '').trim().toLowerCase();
    const userEmail = String(state.user.email || '').trim().toLowerCase();
    return Boolean(email) && Boolean(userEmail) && email === userEmail;
  }

  function cardEditAllowed(card) {
    if (!state.user || !card) return false;
    return Boolean(state.user.isAdmin || (card.kind !== 'account' && cardBelongsToUser(card)));
  }

  

  function hasExtendedAccess() {
    return Boolean(state.user && (state.user.isAdmin || state.user.isExtended || state.user.isCallsignsEditor));
  }

  function cardFullView(card) {
    return hasExtendedAccess() || cardBelongsToUser(card);
  }

   
  function cardPublicUrl(card) {
    const slug = String((card && (card.slug || card.key)) || '').trim();
    if (!slug) return '';
    return window.location.origin + window.location.pathname + '#users/' + encodeURIComponent(slug);
  }

  async function shareCardProfile(card) {
    const url = cardPublicUrl(card);
    if (!url) {
      showToast('Сначала сохраните карточку', 'После сохранения появится ссылка.');
      return;
    }
    const title = 'Карточка участника: ' + (card.callsign || card.name || 'Дивизион');
    if (navigator.share) {
      try {
        await navigator.share({ title: title, text: title, url: url });
        return;
      } catch (error) {
        if (error && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast('Ссылка на карточку скопирована', url);
    } catch (error) {
      window.prompt('Скопируйте ссылку на карточку:', url);
    }
  }

  

  function cardActionButtons() {
    return '<button class="btn btn-ghost btn-sm" type="button" data-card-share>' +
        '<svg class="icon" aria-hidden="true"><use href="#i-send"/></svg>Поделиться</button>' +
      (isAdmin()
        ? '<button class="btn btn-ghost btn-sm" type="button" data-card-jpg>' +
            '<svg class="icon" aria-hidden="true"><use href="#i-download"/></svg>Сохранить как JPG</button>'
        : '');
  }

   
  async function saveCardJpg(button) {
    if (!isAdmin()) {
      showToast('Недоступно', 'Грамоту сохраняет администратор клуба.');
      return;
    }
    if (!cardShownData) {
      showToast('Карточка не открыта', 'Откройте карточку участника.');
      return;
    }
    if (!window.DivizionGif || typeof window.DivizionGif.exportCardJpg !== 'function') {
      showToast('Не удалось сохранить JPG', 'Обновите страницу и попробуйте ещё раз.');
      return;
    }
    const previous = button ? button.innerHTML : '';
    if (button) {
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      button.textContent = 'Готовим JPG…';
    }
    try {
      const result = await window.DivizionGif.exportCardJpg(cardShownData);
      window.DivizionGif.download(result.blob, result.filename);
      showToast('JPG сохранён', result.filename + ' · A4, 300 dpi');
    } catch (error) {
      showToast('Не удалось сохранить JPG', (error && error.message) || 'Попробуйте ещё раз.');
    } finally {
      if (button) {
        button.disabled = false;
        button.removeAttribute('aria-busy');
        button.innerHTML = previous;
      }
    }
  }

   
  async function shareVisitCard() {
    const raw = els.visitFrame ? String(els.visitFrame.getAttribute('src') || '') : '';
    let url = '';
    try {
      url = raw && raw !== 'about:blank' ? new window.URL(raw, window.location.href).href : window.location.href;
    } catch (error) {
      url = window.location.href;
    }
    const title = (els.visitTitle && els.visitTitle.textContent ? els.visitTitle.textContent : 'Визитка участника') + ' · Дивизион';
    if (navigator.share) {
      try {
        await navigator.share({ title: title, text: title, url: url });
        return;
      } catch (error) {
        if (error && error.name === 'AbortError') return;
      }
    }
    if (await copyText(url)) {
      showToast('Ссылка скопирована', url);
    } else {
      window.prompt('Скопируйте ссылку на визитку:', url);
    }
  }

   
  function cardMailValue(card) {
    if (!card) return '';
    const value = card.mail === undefined || card.mail === null ? card.email : card.mail;
    return String(value || '').trim();
  }

  function setUsersHead(title, description, count, back) {
    if (els.usersTitle) els.usersTitle.textContent = title;
    if (els.usersDesc) els.usersDesc.textContent = description;
    if (els.usersCount) els.usersCount.textContent = count;
    if (els.usersBack) els.usersBack.hidden = !back;
    if (els.usersAdd) els.usersAdd.hidden = !isAdmin() || back;
  }

  

  function visiblePosition(value) {
    const text = String(value == null ? '' : value).trim();
    return text && text.toLowerCase() !== 'участник дивизиона' ? text : '';
  }

  function cardCatalogMarkup(card) {
    


    const full = hasExtendedAccess();
    const photo = cardDisplayPhoto(card);
    const photoMarkup = '<img class="vc-card-photo' + (cardPhotoSource(card) ? '' : ' vc-card-photo--example') + '" src="' +
      escapeHTML(photo) + '" alt="' + escapeHTML(card.name || card.callsign || 'Пример фото') + '" width="200" height="200" loading="lazy"' +
      (cardPhotoSource(card) ? ' onerror="this.onerror=null;this.src=\'' + CARD_EXAMPLE_PHOTO + '\';this.classList.add(\'vc-card-photo--example\');"' : '') + '>';
    const sk = card.isSk
      ? '<span class="vc-card-sk" title="Silent Key — память об участнике">SK</span>'
      : '';
    const radio = String(card.radio || '').trim();
    const civil = String(card.callsign || '').trim();
    const name = String(card.name || '').trim();
    const joinedRaw = String(card.joinedAt || '').trim();
    const joinedText = joinedRaw ? 'В клубе с ' + formatCallDate(joinedRaw) : 'В клубе очень давно';
    const position = visiblePosition(card.position);
    const mail = full ? cardMailValue(card) : '';
    


    

    const primary = civil || radio;
    const staff = Boolean(card.leader)
      || /Администратор|Руководитель/i.test(String(card.role || ''));
    const skClass = card.isSk ? ' vc-card--sk' : '';
    const inner = '<span class="vc-card-photo-wrap">' + photoMarkup + sk + '</span>' +
      '<span class="vc-card-body">' +
        (primary ? '<span class="vc-card-call' + (staff ? ' vc-card-call--staff' : '') + '"><span class="vc-card-call-text">' + escapeHTML(primary) + '</span></span>' : '') +
        (name ? '<span class="vc-card-name">' + escapeHTML(name) + '</span>' : '') +
        (full && radio && civil && civil !== radio
          ? '<span class="vc-card-radio">' + escapeHTML(radio) + '</span>'
          : '') +
        (full && position ? '<span class="vc-card-position">' + escapeHTML(position) + '</span>' : '') +
        '<span class="vc-card-joined">' + escapeHTML(joinedText) + '</span>' +
        


        (mail ? '<span class="vc-card-email">' + escapeHTML(mail) + '</span>' : '') +
      '</span>';
    


    const visitUrl = cardVisitLink(card);
    const label = String(primary || name || '').trim();
    if (!visitUrl) {
      return '<div class="vc-card vc-card--member' + skClass + '">' + inner + '</div>';
    }
    return '<a class="vc-card vc-card--member' + skClass + '" href="' + escapeHTML(visitUrl) + '" ' +
      'data-card-visit="' + escapeHTML(card.slug || '') + '" data-visit-label="' + escapeHTML(label) + '" ' +
      'title="Открыть визитку ' + escapeHTML(label || 'участника') + '">' + inner + '</a>';
  }

  

  function cardSearchText(card, full) {
    const fields = full
      ? [card.name, card.callsign, card.radio, card.radioPrev, card.position, card.mail, card.email, card.bio, card.slug]
      : [card.name, card.callsign, card.joinedAt, card.slug];
    return normalizeCallText(fields.filter(Boolean).join(' '));
  }

  function resetCardSearch() {
    state.cardQuery = '';
    if (els.usersSearch) els.usersSearch.value = '';
    if (els.usersSearchReset) els.usersSearchReset.hidden = true;
    if (!cardSlugFromHash()) renderCardCatalog();
    if (els.usersSearch) els.usersSearch.focus();
  }

  function cardSearchEmptyMarkup() {
    return '<div class="vc-empty">' +
      '<span class="vc-empty-icon"><svg class="icon icon--xl" aria-hidden="true"><use href="#i-search"/></svg></span>' +
      '<h3>Ничего не найдено</h3>' +
      '<p>Попробуйте другое имя, позывной, должность или часть почтового адреса.</p>' +
      '<button class="btn btn-ghost btn-sm" type="button" data-card-search-reset>Сбросить поиск</button>' +
    '</div>';
  }

   
  function cardAccountEmptyMarkup() {
    return '<div class="vc-empty">' +
      '<span class="vc-empty-icon"><svg class="icon icon--xl" aria-hidden="true"><use href="#i-user"/></svg></span>' +
      '<h3>Нет карточек с учётной записью</h3>' +
      '<p>Новый участник регистрируется одной формой — кнопка «Новый участник»: строка реестра, учётная запись и визитка создаются сразу.</p>' +
      '<button class="btn btn-ghost btn-sm" type="button" data-card-account-reset>Показать все карточки</button>' +
    '</div>';
  }

  async function renderCardCatalog() {
    const token = ++cardRenderToken;
    setUsersHead(
      els.usersTitleDefault || 'Карточки участников',
      els.usersDescDefault || '',
      'Загрузка…',
      false
    );
    try {
      const cards = Store.listAllCards ? await Store.listAllCards() : await Store.listCards();
      if (token !== cardRenderToken) return;
      cardCatalogBySlug = {};
      cards.forEach(function (card) {
        const slug = String(card.slug || card.key || '').trim();
        if (slug) cardCatalogBySlug[slug] = card;
      });
      const count = cards.length;
      const query = normalizeCallText(state.cardQuery);
      const fullInfo = hasExtendedAccess();
      const accountOnly = isAdmin() && state.cardAccountOnly;
      let accounts = [];
      if (accountOnly) {
        try {
          accounts = typeof Store.refreshUsers === 'function' ? await Store.refreshUsers() : Store.listUsers();
        } catch (error) {
          accounts = typeof Store.listUsers === 'function' ? Store.listUsers() : [];
        }
      }
      if (token !== cardRenderToken) return;
      if (els.usersAccountFilter) {
        els.usersAccountFilter.hidden = !isAdmin();
        els.usersAccountFilter.classList.toggle('is-active', accountOnly);
        els.usersAccountFilter.setAttribute('aria-pressed', accountOnly ? 'true' : 'false');
      }
      if (els.usersAccountReset) els.usersAccountReset.hidden = !accountOnly;
      let shown = accountOnly
        ? cards.filter(function (card) { return Boolean(cardAccountFor(card, accounts)); })
        : cards;
      if (query) {
        shown = shown.filter(function (card) { return cardSearchText(card, fullInfo).indexOf(query) !== -1; });
      }
      if (els.usersSearchReset) els.usersSearchReset.hidden = !query;
      setUsersHead(
        els.usersTitleDefault || 'Карточки участников',
        els.usersDescDefault || '',
        query
          ? 'Найдено ' + shown.length + (accountOnly ? ' с учётной записью' : ' из ' + count)
          : (accountOnly
            ? shown.length + ' с учётной записью'
            : count + ' ' + plural(count, ['карточка', 'карточки', 'карточек'])),
        false
      );
      if (!count) {
        const own = isAdmin()
          ? '<button class="btn btn-primary btn-sm" type="button" data-card-add>Добавить карточку</button>'
          : (state.user
            ? '<button class="btn btn-primary btn-sm" type="button" data-card-edit="' + escapeHTML(state.user.email) + '">Заполнить мою карточку</button>'
            : '<button class="btn btn-primary btn-sm" type="button" data-open-auth>Войти в клуб</button>');
        els.cardRoot.innerHTML = '<div class="vc-empty">' +
          '<span class="vc-empty-icon"><svg class="icon icon--xl" aria-hidden="true"><use href="#i-user"/></svg></span>' +
          '<h3>Пока нет карточек</h3>' +
          '<p>Карточка есть у каждого позывного клуба: фото, позывные, дата регистрации, должность и контакты.</p>' +
          own +
        '</div>';
        return;
      }
      if (!shown.length) {
        els.cardRoot.innerHTML = (accountOnly && !query)
          ? cardAccountEmptyMarkup()
          : cardSearchEmptyMarkup();
        return;
      }
      els.cardRoot.innerHTML = '<div class="vc-grid">' + shown.map(cardCatalogMarkup).join('') + '</div>';
      fitCardCalls(els.cardRoot);
    } catch (error) {
      if (token !== cardRenderToken) return;
      setUsersHead(els.usersTitleDefault || 'Карточки участников', els.usersDescDefault || '', 'Ошибка', false);
      els.cardRoot.innerHTML = '<div class="vc-empty">' +
        '<span class="vc-empty-icon"><svg class="icon icon--xl" aria-hidden="true"><use href="#i-radio"/></svg></span>' +
        '<h3>Не удалось загрузить карточки</h3>' +
        '<p>' + escapeHTML(error.message || 'Попробуйте обновить страницу.') + '</p>' +
        '<a class="btn btn-ghost btn-sm" href="#users" data-card-retry>Повторить</a>' +
      '</div>';
    }
  }

   

  function blankMemberCard() {
    return {
      key: '',
      slug: '',
      kind: 'member',
      sourceId: '',
      name: '',
      callsign: '',
      radio: '',
      radioPrev: '',
      joinedAt: '',
      position: 'Участник Дивизиона',
      mail: '',
      bio: '',
      isSk: false,
      socials: {},
      photo: ''
    };
  }

  function cardEditInput(id, className, value, placeholder, extra) {
    return '<input class="' + className + '" id="' + id + '" type="text" value="' +
      escapeHTML(value || '') + '" placeholder="' + escapeHTML(placeholder || '') +
      '" autocomplete="off"' + (extra || '') + '>';
  }

  function cardAccessField(label, id, type, value, placeholder, extra) {
    return '<label class="mc-access-field">' +
      '<span class="mc-edit-label">' + escapeHTML(label) + '</span>' +
      '<input class="mc-edit-box" id="' + id + '" type="' + type + '" value="' +
        escapeHTML(type === 'password' ? '' : (value || '')) + '" placeholder="' +
        escapeHTML(placeholder || '') + '"' + (extra || '') + '>' +
    '</label>';
  }

  function memberCardEditorMarkup(card) {
    const source = card || {};
    const admin = isAdmin();
    const photo = cardPhotoSource(source);
    const radio = String(source.radio || '').trim();
    const civil = String(source.callsign || '').trim();
    const primary = civil || radio;
    const name = String(source.name || '').trim();
    const position = String(source.position || '').trim() || 'Участник Дивизиона';
     
    const joined = source.joinedAt ? formatCallDate(source.joinedAt) : (source.key ? '' : todayCallDate());
    const mail = cardMailValue(source);
    const bio = String(source.bio || '').trim();
    const socials = source.socials && typeof source.socials === 'object' ? source.socials : {};
    const photoMarkup = '<img class="mc-photo' + (photo ? '' : ' mc-photo--example') + '" src="' +
      escapeHTML(photo || CARD_EXAMPLE_PHOTO) + '" alt="' +
      escapeHTML(photo ? (name || primary || 'Фото участника') : 'Пример фото участника') + '" width="200" height="200">';
    const sk = '<span class="mc-sk" id="mc-edit-sk-badge" title="Silent Key — память об участнике"' +
      (source.isSk ? '' : ' hidden') + '>SK</span>';

    return '<form class="mc-card mc-card--site mc-card--page mc-card--edit" id="mc-edit-form" novalidate>' +
      '<button class="mc-close-btn" type="button" data-card-close aria-label="Закрыть карточку" title="Закрыть карточку">' +
        '<svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>' +
      '</button>' +
      '<div class="mc-photo-wrap mc-photo-edit">' +
        '<button class="mc-photo-btn" type="button" id="mc-edit-photo-btn" aria-label="Заменить фото" title="Заменить фото">' +
          '<span id="mc-edit-photo-holder">' + photoMarkup + '</span>' +
          sk +
        '</button>' +
        '<input type="file" id="mc-edit-photo" accept="image/jpeg,image/png,image/webp" hidden>' +
        '<button class="mc-photo-remove" type="button" id="mc-edit-photo-remove"' + (photo ? '' : ' hidden') + '>Убрать фото</button>' +
        (photo ? '' : '<small class="mc-photo-note" id="mc-edit-photo-note">Пример фото — нажмите, чтобы загрузить своё</small>') +
      '</div>' +
      '<div class="mc-body">' +
        '<p class="mc-kicker">Дивизион · Самара</p>' +
        cardEditInput('mc-edit-radio', 'mc-radio mc-edit-input' + (!radio && civil ? ' mc-edit-input--fallback' : ''),
          radio, radio || civil || 'Радиолюбительский основной позывной', ' maxlength="24"') +
        cardEditInput('mc-edit-name', 'mc-name mc-edit-input', name, 'Имя и фамилия', ' maxlength="120"') +
        cardEditInput('mc-edit-position', 'mc-position mc-edit-input', position, 'Должность в клубе', ' maxlength="80"') +
        '<dl class="mc-facts mc-facts--edit">' +
          '<div class="mc-fact"><dt>Гражданский позывной</dt><dd>' +
            (admin
              ? '<input class="mc-edit-input" id="mc-edit-civil" type="text" value="' +
                  escapeHTML(civil) + '" placeholder="—" maxlength="40" autocomplete="off">'
              : '<span id="mc-edit-fact-civil">' + escapeHTML(civil || '—') + '</span>') +
          '</dd></div>' +
          '<div class="mc-fact"><dt>Радиолюбительский основной позывной</dt><dd id="mc-edit-fact-radio">' + escapeHTML(radio || '—') + '</dd></div>' +
          '<div class="mc-fact"><dt>Предыдущий позывной</dt><dd>' +
            '<input class="mc-edit-input" id="mc-edit-prev" type="text" value="' +
              escapeHTML(source.radioPrev || '') + '" placeholder="—" maxlength="24" autocomplete="off">' +
          '</dd></div>' +
          '<div class="mc-fact"><dt>В клубе с</dt><dd>' +
            '<input class="mc-edit-input" id="mc-edit-joined" type="text" value="' +
              escapeHTML(joined) + '" placeholder="ГГГГ.ММ.ДД" autocomplete="off">' +
          '</dd></div>' +
          '<div class="mc-fact"><dt>Почтовый ящик</dt><dd>' +
            '<input class="mc-edit-input" id="mc-edit-mail" type="email" value="' +
              escapeHTML(mail) + '" placeholder="name@example.ru" autocomplete="off">' +
          '</dd></div>' +
        '</dl>' +
        '<div class="mc-edit-extra">' +
          '<div class="mc-edit-socials">' +
            '<label class="mc-edit-field"><span class="mc-edit-label">ВКонтакте</span>' +
              '<input class="mc-edit-box" id="mc-edit-vk" type="text" value="' + escapeHTML(socials.vk || '') +
              '" placeholder="https://vk.com/…" autocomplete="off"></label>' +
            '<label class="mc-edit-field"><span class="mc-edit-label">Telegram</span>' +
              '<input class="mc-edit-box" id="mc-edit-telegram" type="text" value="' + escapeHTML(socials.telegram || '') +
              '" placeholder="@nickname или ссылка" autocomplete="off"></label>' +
            '<label class="mc-edit-field"><span class="mc-edit-label">Сайт</span>' +
              '<input class="mc-edit-box" id="mc-edit-website" type="text" value="' + escapeHTML(socials.website || '') +
              '" placeholder="https://…" autocomplete="off"></label>' +
          '</div>' +
          '<label class="mc-edit-field"><span class="mc-edit-label">Дополнительная информация</span>' +
            '<textarea class="mc-edit-box" id="mc-edit-bio" maxlength="600" rows="3" placeholder="Коротко о себе, увлечения, проекты">' +
              escapeHTML(bio) +
            '</textarea>' +
          '</label>' +
        '</div>' +
        '<div class="mc-edit-actions">' +
          '<button class="btn btn-primary btn-sm" type="submit" id="mc-edit-submit">' +
            (source.key ? 'Сохранить карточку' : 'Создать карточку') +
          '</button>' +
          (source.key
            ? '<button class="btn btn-ghost btn-sm" type="button" id="mc-edit-visit" title="Посмотреть визитку участника">' +
                '<svg class="icon" aria-hidden="true"><use href="#i-user"/></svg>Визитка</button>'
            : '') +
          (source.key ? cardActionButtons() : '') +
          (source.key && admin
            ? '<button class="btn btn-ghost btn-sm vc-danger" type="button" id="mc-edit-delete">Удалить карточку</button>'
            : '') +
          (admin
            ? '<label class="mc-check mc-check--sk"><input type="checkbox" id="mc-edit-sk"' +
              (source.isSk ? ' checked' : '') + '> SK — память об участнике</label>'
            : '') +
          '<p class="mc-edit-status" id="mc-edit-status" role="status"></p>' +
        '</div>' +
      '</div>' +
    '</form>';
  }

  


  function syncRegistryFromCard(card, data) {
    if (!Content || !card || !card.sourceId) return;
     
    if (Store && typeof Store.isRemote === 'function' && Store.isRemote()) return;
    const item = findCallsign(card.sourceId);
    if (!item) return;
    if (normalizeCallText(item.sign) !== normalizeCallText(data.callsign)) return;
    const date = data.isSk
      ? (data.joinedAt ? 'SK - ' + data.joinedAt : 'SK')
      : (data.joinedAt || String(item.date || ''));
    try {
      Content.saveCallsign(Object.assign({}, item, {
        name: data.name,
        radio: data.radio || '',
        email: String(data.mail || '').toLowerCase(),
        position: data.position || '',
        date: date
      }), false);
    } catch (error) {
       
    }
  }

  function bindMemberCardEditor(card) {
    const form = document.getElementById('mc-edit-form');
    if (!form || !Store) return;
    const status = document.getElementById('mc-edit-status');
    const submit = document.getElementById('mc-edit-submit');
    const photoBtn = document.getElementById('mc-edit-photo-btn');
    const photoInput = document.getElementById('mc-edit-photo');
    const photoRemove = document.getElementById('mc-edit-photo-remove');
    const visitBtn = document.getElementById('mc-edit-visit');
    const radioInput = document.getElementById('mc-edit-radio');
    const civilInput = document.getElementById('mc-edit-civil');
    const factRadio = document.getElementById('mc-edit-fact-radio');
    const factCivil = document.getElementById('mc-edit-fact-civil');
    const skBox = document.getElementById('mc-edit-sk');
    const skBadge = document.getElementById('mc-edit-sk-badge');
    let photoBlob = null;
    let photoRemoved = false;

    function setStatus(message, isError) {
      if (!status) return;
      status.textContent = message || '';
      status.classList.toggle('is-error', Boolean(isError));
    }

    function syncFacts() {
      if (factRadio) factRadio.textContent = String(radioInput && radioInput.value || '').trim() || '—';
      if (factCivil) factCivil.textContent = String(civilInput && civilInput.value || '').trim() || '—';
      

      if (radioInput && !String(radioInput.value || '').trim()) {
        const fallback = String(civilInput && civilInput.value || '').trim();
        radioInput.placeholder = fallback || 'Радиолюбительский основной позывной';
        radioInput.classList.toggle('mc-edit-input--fallback', Boolean(fallback));
      }
    }

    function setPhoto(src) {
      const holder = document.getElementById('mc-edit-photo-holder');
      if (holder) {
        holder.innerHTML = src
          ? '<img class="mc-photo" src="' + escapeHTML(src) + '" alt="" width="200" height="200" onerror="this.onerror=null;this.src=\'' + CARD_EXAMPLE_PHOTO + '\';this.classList.add(\'mc-photo--example\');">'
          : '<img class="mc-photo mc-photo--example" src="' + CARD_EXAMPLE_PHOTO +
            '" alt="Пример фото участника" width="200" height="200">';
      }
      if (photoRemove) photoRemove.hidden = !src;
      const note = document.getElementById('mc-edit-photo-note');
      if (note) note.hidden = Boolean(src);
    }

    if (radioInput) radioInput.addEventListener('input', syncFacts);
    if (civilInput) civilInput.addEventListener('input', syncFacts);
    if (skBox && skBadge) {
      skBox.addEventListener('change', function () { skBadge.hidden = !skBox.checked; });
    }

    if (photoBtn && photoInput) {
      photoBtn.addEventListener('click', function () { photoInput.click(); });
    }
    if (photoInput) {
      photoInput.addEventListener('change', async function () {
        const file = photoInput.files && photoInput.files[0];
        photoInput.value = '';
        if (!file) return;
        setStatus('Готовим фото: обрезаем и сжимаем…');
        try {
          const prepared = await Store.prepareCardPhoto(file);
          photoBlob = prepared.blob;
          photoRemoved = false;
          setPhoto(prepared.dataUrl);
          setStatus('Фото готово: 200×200, ' + Math.max(1, Math.round(prepared.size / 1024)) + ' КБ.');
        } catch (error) {
          setStatus(error.message || 'Не удалось подготовить фото.', true);
        }
      });
    }
    if (photoRemove) {
      photoRemove.addEventListener('click', function () {
        photoBlob = null;
        photoRemoved = true;
        setPhoto('');
        setStatus('Фото будет удалено после сохранения.');
      });
    }

    if (visitBtn) {
      visitBtn.addEventListener('click', function () {
        const url = cardVisitLink(card);
        if (!url) {
          setStatus('Сначала сохраните карточку — после этого визитка откроется.', true);
          return;
        }
        openVisitModal(url, String(card.callsign || card.name || '').trim(), card);
      });
    }

    const del = document.getElementById('mc-edit-delete');
    if (del) {
      del.addEventListener('click', async function () {
        if (!isAdmin()) return;
        const label = String(card.callsign || card.name || '').trim() || 'участника';
        if (!window.confirm('Удалить карточку ' + label + '? Папка users/ и фото тоже будут удалены.')) return;
        setBusy(del, true, 'Удаляем…');
        try {
          await Store.removeMemberCard(card.key);
          showToast('Карточка удалена', label);
          window.location.hash = 'users';
        } catch (error) {
          setStatus(error.message || 'Не удалось удалить карточку.', true);
          setBusy(del, false);
        }
      });
    }

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (!cardEditAllowed(card)) return;
      setStatus('');
      

      const joinedInput = document.getElementById('mc-edit-joined')
        ? document.getElementById('mc-edit-joined').value
        : '';
      const originalJoined = String(card.joinedAt || '');
      const joinedAt = originalJoined && joinedInput === formatCallDate(originalJoined)
        ? originalJoined
        : joinedInput;
      const data = {
        name: document.getElementById('mc-edit-name') ? document.getElementById('mc-edit-name').value : '',
         
        callsign: civilInput ? civilInput.value : String(card.callsign || ''),
        radio: radioInput ? radioInput.value : '',
        radioPrev: document.getElementById('mc-edit-prev') ? document.getElementById('mc-edit-prev').value : '',
        joinedAt: joinedAt,
        position: document.getElementById('mc-edit-position') ? document.getElementById('mc-edit-position').value : '',
        isSk: isAdmin() ? Boolean(skBox && skBox.checked) : Boolean(card.isSk),
        active: Boolean(card.active),
        roundtable: String(card.roundtable || ''),
        leader: Boolean(card.leader),
        sourceId: String(card.sourceId || ''),
        mail: document.getElementById('mc-edit-mail') ? document.getElementById('mc-edit-mail').value : '',
        bio: document.getElementById('mc-edit-bio') ? document.getElementById('mc-edit-bio').value : '',
        socials: {
          vk: document.getElementById('mc-edit-vk') ? document.getElementById('mc-edit-vk').value : '',
          telegram: document.getElementById('mc-edit-telegram') ? document.getElementById('mc-edit-telegram').value : '',
          website: document.getElementById('mc-edit-website') ? document.getElementById('mc-edit-website').value : ''
        }
      };
      setBusy(submit, true, card.key ? 'Сохраняем…' : 'Создаём…');
      try {
        let saved = await Store.saveMemberCard(card.key || '', data);
        if (photoBlob) saved = await Store.uploadMemberCardPhoto(saved.key, photoBlob);
        else if (photoRemoved && saved.key) saved = await Store.removeMemberCardPhoto(saved.key);
        syncRegistryFromCard(card, data);
        showToast(card.key ? 'Карточка сохранена' : 'Карточка создана', saved.name || saved.callsign || '');
        if (!card.key) {
          const next = cardPageLink(saved.slug || saved.key);
          if (cardSlugFromHash() === 'new') window.location.hash = next;
          else renderCards();
        } else {
          renderCards();
        }
      } catch (error) {
        setStatus(error.message || 'Не удалось сохранить карточку.', true);
      } finally {
        setBusy(submit, false);
      }
    });
  }

   

  function cardAccountFor(card, users) {
    const list = Array.isArray(users) ? users : [];
    if (!card || !list.length) return null;
    const email = String(card.email || card.mail || '').trim().toLowerCase();
    if (email) {
      const byEmail = list.find(function (user) {
        return String(user.email || '').toLowerCase() === email;
      });
      if (byEmail) return byEmail;
    }
    const keys = [card.callsign, card.radio].map(normalizeCallsignKey).filter(Boolean);
    if (!keys.length) return null;
    return list.find(function (user) {
      return [user.login, user.callsign].map(normalizeCallsignKey).some(function (key) {
        return key && keys.indexOf(key) !== -1;
      });
    }) || null;
  }

  function cardAccessMarkup(card, account) {
    if (!account) {
      return '<section class="mc-access" id="mc-access" aria-labelledby="mc-access-title">' +
        '<h3 class="mc-access-title" id="mc-access-title">Учётная запись</h3>' +
        '<p class="mc-access-hint">Новый участник регистрируется одной формой: учётная запись, визитка и строка реестра создаются сразу.</p>' +
        '<div class="mc-access-actions">' +
          '<button class="btn btn-primary btn-sm" type="button" id="mc-access-create">Зарегистрировать участника</button>' +
        '</div>' +
      '</section>';
    }
    const locked = Boolean(account && Store.isPrimaryAdmin && Store.isPrimaryAdmin(account.email));
    const emailValue = account ? account.email : cardMailValue(card);
    const hint = locked
      ? 'Это основная учётная запись администратора — менять её нельзя.'
      : (account
        ? 'Вход уже создан. Логин — почтовый ящик. Пароль можно оставить пустым, если менять его не нужно.'
        : 'Создайте вход: логин — почтовый ящик участника, пароль — не короче 8 символов.');
    const resetMarkup = account && !locked
      ? (emailValue
        ? '<div class="mc-access-reset">' +
            '<div class="mc-access-reset-text">' +
              '<strong>Пароль по почте</strong>' +
              '<span>Новый пароль придёт на ' + escapeHTML(emailValue) + '. Логин — этот же адрес.</span>' +
            '</div>' +
            '<button class="btn btn-ghost btn-sm" type="button" id="mc-access-reset" data-email="' +
              escapeHTML(emailValue) + '">' +
              '<svg class="icon" aria-hidden="true"><use href="#i-send"/></svg>Сбросить пароль и отправить по почте</button>' +
            '<p class="mc-edit-status" id="mc-access-reset-status" role="status"></p>' +
          '</div>'
        : '<p class="mc-access-hint">Почта не указана — отправить новый пароль некуда.</p>')
      : '';
    return '<section class="mc-access" id="mc-access" aria-labelledby="mc-access-title">' +
      '<h3 class="mc-access-title" id="mc-access-title">' + (account ? 'Вход на сайт' : 'Создать вход на сайт') + '</h3>' +
      (account
        ? '<p class="mc-access-state"><strong>' + escapeHTML(account.name || account.email || 'Учётная запись') +
          '</strong> · ' + escapeHTML(accountRoleLabel(account)) + '</p>'
        : '') +
      '<p class="mc-access-hint" id="mc-access-hint">' + escapeHTML(hint) + '</p>' +
      (locked ? '' :
        '<form id="mc-access-form" novalidate>' +
          '<div class="mc-access-grid">' +
            cardAccessField('Почта для входа', 'mc-access-email', 'email', emailValue, 'name@example.ru', ' autocomplete="username"') +
            cardAccessField('Пароль', 'mc-access-password', 'password', '', account ? 'Оставьте пустым, чтобы не менять' : 'Минимум 8 символов, буквы и цифры', ' autocomplete="new-password"') +
            cardAccessField('Повтор пароля', 'mc-access-password2', 'password', '', 'Повторите пароль', ' autocomplete="new-password"') +
          '</div>' +
          '<p class="mc-access-hint">Логин на сайте — этот же почтовый ящик.</p>' +
          '<div class="mc-access-actions">' +
            '<button class="btn btn-primary btn-sm" type="submit" id="mc-access-submit">' +
              (account ? 'Сохранить вход' : 'Создать вход') +
            '</button>' +
            '<p class="mc-edit-status" id="mc-access-status" role="status"></p>' +
          '</div>' +
        '</form>') +
      resetMarkup +
    '</section>';
  }

  function bindCardAccess(card, account) {
    const create = document.getElementById('mc-access-create');
    if (create && !account && Store) {
      create.addEventListener('click', function () {
        openMemberNew({
          callsign: card.callsign || '',
          name: card.name || '',
          email: cardMailValue(card),
          radio: card.radio || '',
          position: card.position || '',
          date: card.joinedAt || ''
        });
      });
      return;
    }
    const reset = document.getElementById('mc-access-reset');
    if (reset && Store && typeof Store.resetPassword === 'function') {
      reset.addEventListener('click', async function () {
        if (!isAdmin()) return;
        const target = String(reset.dataset.email || '').trim();
        if (!target) return;
        if (!window.confirm('Сбросить пароль и отправить новый на ' + target + '?')) return;
        const resetStatus = document.getElementById('mc-access-reset-status');
        const report = function (message, isError) {
          if (!resetStatus) return;
          resetStatus.textContent = message || '';
          resetStatus.classList.toggle('is-error', Boolean(isError));
        };
        report('');
        setBusy(reset, true, 'Отправляем…');
        try {
          const result = await Store.resetPassword(target);
          if (result.local && result.password) {
            report('Локальный режим: новый пароль — ' + result.password, false);
            showToast('Пароль сброшен', 'Локально: ' + result.password);
          } else {
            report('Новый пароль отправлен на ' + result.email + '. Логин — этот же адрес.', false);
            showToast('Пароль сброшен', 'Письмо отправлено на ' + result.email);
          }
        } catch (error) {
          const message = (error && error.message) || 'Не удалось сбросить пароль.';
          report(message, true);
          showToast('Не удалось сбросить пароль', message);
        } finally {
          setBusy(reset, false);
        }
      });
    }

    const form = document.getElementById('mc-access-form');
    if (!form || !Store) return;
    const status = document.getElementById('mc-access-status');
    const submit = document.getElementById('mc-access-submit');

    function setStatus(message, isError) {
      if (!status) return;
      status.textContent = message || '';
      status.classList.toggle('is-error', Boolean(isError));
    }
    function value(id) {
      const field = document.getElementById(id);
      return field ? String(field.value || '').trim() : '';
    }

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (!isAdmin()) return;
      setStatus('');
      const email = value('mc-access-email').toLowerCase();
       
      const login = email;
      const password = value('mc-access-password');
      const repeat = value('mc-access-password2');
      if (!validEmail(email)) { setStatus('Проверьте почту для входа.', true); return; }
      if (!account || password) {
        if (password !== repeat) { setStatus('Пароли не совпадают.', true); return; }
        if (password.length < 8) { setStatus('Пароль — не короче 8 символов, с буквами и цифрой.', true); return; }
      }
      const cardData = {
        name: String(card.name || '').trim(),
        callsign: String(card.callsign || '').trim(),
        radio: String(card.radio || '').trim(),
        mail: cardMailValue(card),
        bio: String(card.bio || '').trim(),
        position: String(card.position || '').trim()
      };
      setBusy(submit, true, account ? 'Сохраняем…' : 'Создаём…');
      try {
        if (account) {
          await Store.updateUser(account.email, {
            name: account.name || cardData.name,
            callsign: account.callsign || cardData.callsign,
            login: login,
            email: email,
            radio: cardData.radio,
            mail: cardData.mail || email,
            bio: cardData.bio,
            position: cardData.position,
            password: password,
            isAdmin: Boolean(account.isAdmin),
            isLeader: Boolean(account.isLeader),
            isEditor: Boolean(account.isEditor)
          });
          showToast('Вход обновлён', login);
        } else {
          await Store.createUser({
            name: cardData.name,
            callsign: cardData.callsign,
            login: login,
            email: email,
            radio: cardData.radio,
            mail: cardData.mail || email,
            bio: cardData.bio,
            position: cardData.position,
            password: password,
            isAdmin: false,
            isLeader: false,
            isEditor: false
          });
          showToast('Вход создан', login);
        }
        await fillCardAccess(card);
      } catch (error) {
        setStatus(error.message || 'Не удалось сохранить вход.', true);
      } finally {
        setBusy(submit, false);
      }
    });
  }

  async function fillCardAccess(card) {
    const slot = document.getElementById('mc-access-slot');
    if (!slot || !isAdmin() || !Store || !card || !card.key) return;
    let users = [];
    try {
      users = typeof Store.refreshUsers === 'function' ? await Store.refreshUsers() : Store.listUsers();
    } catch (error) {
      users = typeof Store.listUsers === 'function' ? Store.listUsers() : [];
    }
    if (document.getElementById('mc-access-slot') !== slot) return;
    const account = cardAccountFor(card, users);
    slot.innerHTML = cardAccessMarkup(card, account);
    bindCardAccess(card, account);
  }

  function renderMemberCardEditor(card) {
    els.cardRoot.innerHTML = '<div class="mc-profile-wrap mc-profile-wrap--edit">' +
      memberCardEditorMarkup(card) +
      '<div class="mc-access-slot" id="mc-access-slot"></div>' +
    '</div>';
    bindMemberCardEditor(card);
    if (card.key) {
      fillCardAccess(card);
    } else {
      const slot = document.getElementById('mc-access-slot');
      if (slot) {
        slot.innerHTML = '<section class="mc-access">' +
          '<h3 class="mc-access-title">Вход на сайт</h3>' +
          '<p class="mc-access-hint">Сначала сохраните карточку — после этого здесь появится создание логина и пароля.</p>' +
        '</section>';
      }
    }
  }

  function renderCardProfile(card) {
    const owner = cardEditAllowed(card);
    const isNew = !card.key;
    const fullView = cardFullView(card);
    cardShownData = card;
    

    const memberEditable = owner && card.kind !== 'account' && !isAdmin();
    const name = String(card.name || '').trim();
    

    const primary = String(card.callsign || card.radio || '').trim();

    setUsersHead(
      els.usersTitleDefault || 'Карточки участников',
      isNew
        ? 'Новая карточка участника: заполните поля и сохраните.'
        : (fullView
          ? 'Карточка участника дивизиона: фото, позывные, дата регистрации, должность, отметка SK и контакты.'
          : 'Карточка участника клуба «Дивизион».'),
      isNew ? 'Новая карточка' : 'Карточка участника',
      true
    );
    if (els.usersEdit) els.usersEdit.hidden = !(isAdmin() && card.key && !isNew);

    if (memberEditable) {
      if (els.usersEdit) els.usersEdit.hidden = true;
      renderMemberCardEditor(card);
      return;
    }

    const withAccess = isAdmin() && Boolean(card.key || card.kind === 'account');
    const cardMarkup = window.DivizionMemberCard && typeof window.DivizionMemberCard.render === 'function'
      ? window.DivizionMemberCard.render(card, { site: true, page: true, close: true, limited: !fullView })
      : (function () {
        const mail = cardMailValue(card);
        const position = String(card.position || '').trim();
        const photo = cardDisplayPhoto(card);
        return '<article class="vc-profile">' +
          '<img class="vc-profile-photo" src="' + escapeHTML(photo) + '" alt="' + escapeHTML(name || primary || 'Пример фото') + '" width="200" height="200"' +
            (cardPhotoSource(card) ? ' onerror="this.onerror=null;this.src=\'' + CARD_EXAMPLE_PHOTO + '\';"' : '') + '>' +
          (primary ? '<span class="vc-profile-radio">' + escapeHTML(primary) + '</span>' : '') +
          (name ? '<h3 class="vc-profile-name">' + escapeHTML(name) + '</h3>' : '') +
          (card.radio && String(card.radio).trim() !== primary
            ? '<span class="vc-profile-call" title="Радиолюбительский позывной">' + escapeHTML(String(card.radio).trim()) + '</span>'
            : '') +
          (mail ? '<p class="vc-profile-mail">' + escapeHTML(mail) + '</p>' : '') +
          (position ? '<p class="vc-profile-position">' + escapeHTML(position) + '</p>' : '') +
        '</article>';
      })();

    els.cardRoot.innerHTML = '<div class="mc-profile-wrap' + (withAccess ? ' mc-profile-wrap--edit' : '') + '">' +
      cardMarkup +
      (card.key && fullView ? '<div class="mc-card-tools">' + cardActionButtons() + '</div>' : '') +
      (withAccess ? '<div class="mc-access-slot" id="mc-access-slot"></div>' : '') +
    '</div>';
    if (withAccess) fillCardAccess(card);
  }

   
  function renderCardGate() {
    setUsersHead(
      els.usersTitleDefault || 'Карточки участников',
      'Карточка участника клуба «Дивизион».',
      'Не найдена',
      true
    );
    els.cardRoot.innerHTML = '<div class="vc-empty">' +
      '<span class="vc-empty-icon"><svg class="icon icon--xl" aria-hidden="true"><use href="#i-search"/></svg></span>' +
      '<h3>Карточка не найдена</h3>' +
      '<p>Возможно, ссылка устарела или карточка участника удалена.</p>' +
    '</div>';
  }

   
  function renderCardLocked() {
    setUsersHead(
      els.usersTitleDefault || 'Карточки участников',
      'Карточка участника клуба «Дивизион».',
      'Только после входа',
      true
    );
    els.cardRoot.innerHTML = '<div class="vc-empty vc-empty--locked">' +
      '<span class="vc-empty-icon"><svg class="icon icon--xl" aria-hidden="true"><use href="#i-lock"/></svg></span>' +
      '<h3>Карточка доступна участникам клуба</h3>' +
      '<p>Карточки участников открываются после входа на сайт. Каталог можно смотреть без входа.</p>' +
      '<button class="btn btn-primary btn-sm" type="button" data-open-auth>Войти в клуб</button>' +
      '<a class="btn btn-ghost btn-sm" href="#users">Все карточки</a>' +
    '</div>';
  }

  async function renderCards() {
    if (!els.cardRoot) return;
    const slug = cardSlugFromHash();
    const usersView = document.getElementById('users');
    if (usersView) usersView.classList.remove('users-view--card');
    if (slug !== cardShownSlug) {
      cardShownSlug = slug;
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
    

    if (slug === 'new') {
      window.location.hash = 'users';
      if (isAdmin()) openMemberNew();
      return;
    }
    await renderCardCatalog();
    if (!slug) {
      cardShownData = null;
      return;
    }
    

    const token = ++cardRenderToken;
    try {
      const result = await Store.getCard(slug);
      if (token !== cardRenderToken || cardSlugFromHash() !== slug) return;
      const card = result && result.card ? result.card : null;
      if (!card) {
        showToast('Визитка не найдена', 'Возможно, ссылка устарела.');
        window.location.hash = 'users';
        return;
      }
      cardShownData = card;
      const url = cardVisitLink(card);
      if (!url) {
        showToast('Визитка не найдена', 'У этой карточки пока нет страницы визитки.');
        window.location.hash = 'users';
        return;
      }
      openVisitModal(url, String(card.callsign || card.name || '').trim(), card);
    } catch (error) {
      if (token !== cardRenderToken) return;
      showToast('Не удалось открыть визитку', error.message || 'Попробуйте ещё раз.');
      window.location.hash = 'users';
    }
  }

  function renderCardEditorPhoto(dataUrl) {
    if (!els.cardEditorPreview) return;
    if (dataUrl) {
      els.cardEditorPreview.innerHTML = '<img src="' + escapeHTML(dataUrl) + '" alt="" width="132" height="132" onerror="this.onerror=null;this.src=\'' + CARD_EXAMPLE_PHOTO + '\';">';
    } else {
      const card = state.cardEditorCard || {};
      els.cardEditorPreview.innerHTML = '<span aria-hidden="true">' + escapeHTML(cardInitials(card)) + '</span>';
    }
  }

  function updateCardBioCounter() {
    if (!els.cardEditorBioCount || !els.cardEditorBio) return;
    els.cardEditorBioCount.textContent = String(els.cardEditorBio.value.length);
  }

  async function findMemberCard(target) {
    const raw = String(target || '').trim();
    if (!raw) return null;
    if (raw.indexOf('@') === -1) {
      if (Store.getMemberCard) return Store.getMemberCard(raw);
      const result = await Store.getCard(raw);
      return result && result.card ? result.card : null;
    }
    const result = await Store.getCard(raw);
    const account = result && result.card ? result.card : null;
    if (account && account.kind === 'member') return account;
    if (!account) return null;
    const list = Store.listMemberCards ? await Store.listMemberCards() : [];
    const callsign = String(account.callsign || '').trim().toLowerCase();
    const email = String(account.email || raw).trim().toLowerCase();
    if (!callsign) return null;
    return list.find(function (item) {
      return String(item.callsign || '').trim().toLowerCase() === callsign;
    }) || null;
  }

  



  function applyCardEditorMode(accountMode) {
    const rows = [els.cardEditorName, els.cardEditorTelegram];
    const labels = [els.cardEditorRadioPrev, els.cardEditorJoined, els.cardEditorVk];
    const checks = [els.cardEditorSk];
    rows.forEach(function (field) {
      if (!field) return;
      const box = field.closest('.field-row');
      if (box) box.hidden = Boolean(accountMode);
    });
    labels.forEach(function (field) {
      if (!field) return;
      const box = field.closest('label.field');
      if (box) box.hidden = Boolean(accountMode);
    });
    checks.forEach(function (field) {
      if (!field) return;
      const box = field.closest('.vc-check');
      if (box) box.hidden = Boolean(accountMode);
    });
    [els.cardEditorName, els.cardEditorCall, els.cardEditorRadioPrev, els.cardEditorJoined,
      els.cardEditorSk, els.cardEditorVk, els.cardEditorTelegram, els.cardEditorWebsite]
      .forEach(function (field) {
        if (field) field.disabled = Boolean(accountMode);
      });
  }

  function fillCardEditorForm(card, account) {
    const source = card || account || {};
    const socials = source.socials && typeof source.socials === 'object' ? source.socials : {};
    state.cardEditorCard = source;
    state.cardPhotoBlob = null;
    state.cardPhotoRemoved = false;
    state.cardEditorBusy = false;
    els.cardEditorForm.reset();
    clearFormError(els.cardEditorError);
    if (els.cardEditorKey) els.cardEditorKey.value = String(source.key || '');
    if (els.cardEditorEmail) els.cardEditorEmail.value = String((account && account.email) || source.email || '');
    if (els.cardEditorName) els.cardEditorName.value = source.name || '';
    if (els.cardEditorCall) els.cardEditorCall.value = source.callsign || '';
    if (els.cardEditorRadio) els.cardEditorRadio.value = source.radio || '';
    if (els.cardEditorRadioPrev) els.cardEditorRadioPrev.value = source.radioPrev || '';
    if (els.cardEditorJoined) els.cardEditorJoined.value = source.joinedAt ? formatCallDate(source.joinedAt) : '';
    if (els.cardEditorPosition) els.cardEditorPosition.value = source.position || '';
    if (els.cardEditorSk) els.cardEditorSk.checked = Boolean(source.isSk);
    if (els.cardEditorMail) els.cardEditorMail.value = cardMailValue(source);
    if (els.cardEditorVk) els.cardEditorVk.value = socials.vk || '';
    if (els.cardEditorTelegram) els.cardEditorTelegram.value = socials.telegram || '';
    if (els.cardEditorWebsite) els.cardEditorWebsite.value = socials.website || '';
    if (els.cardEditorBio) els.cardEditorBio.value = source.bio || '';
    const photo = cardPhotoSource(source);
    renderCardEditorPhoto(photo);
    if (els.cardEditorPhotoHint) {
      els.cardEditorPhotoHint.textContent = photo
        ? 'Фото загружено. Выберите новое, чтобы заменить.'
        : (els.cardPhotoHintDefault || 'JPEG, PNG или WebP. Квадрат 200×200, не больше 150 КБ.');
    }
    if (els.cardEditorPhotoRemove) els.cardEditorPhotoRemove.hidden = !photo;
    if (els.cardEditorPhotoBlock) els.cardEditorPhotoBlock.hidden = false;
    if (els.cardEditorRadioField) els.cardEditorRadioField.hidden = false;
    applyCardEditorMode(Boolean(source && source.kind === 'account'));
    if (els.cardEditorDelete) {
      els.cardEditorDelete.hidden = !(card && card.key && isAdmin());
    }
    updateCardBioCounter();
  }

  async function openCardEditor(target) {
    if (!Store) return;
    if (!state.user) {
      openAuth('login');
      return;
    }
    

    if (!state.user.isAdmin) {
      showToast('Карточки участников', 'Карточку участника меняет администратор клуба.');
      return;
    }
    const raw = String(target || '').trim();
    if (!raw) {
      openMemberNew();
      return;
    }
    await openMemberEditorByEmail(raw);
    return;
  }

  async function openCardEditorLegacy(target) {
    if (!Store || !els.cardEditorModal) return;
    if (!state.user) {
      openAuth('login');
      return;
    }
    if (!state.user.isAdmin) {
      showToast('Карточки участников', 'Карточку участника меняет администратор клуба.');
      return;
    }
    const raw = String(target || '').trim();
    if (!raw) {
      openNewCardEditor();
      return;
    }
    let card = null;
    let account = null;
    try {
      card = await findMemberCard(raw);
      if (raw.indexOf('@') !== -1) {
        const result = await Store.getCard(raw);
        account = result && result.card ? result.card : null;
      }
    } catch (error) {
      showToast('Не удалось открыть карточку', error.message || 'Попробуйте ещё раз.');
      return;
    }
    if (!card && !account) {
      showToast('Карточка не найдена', 'Обновите список и попробуйте снова.');
      return;
    }
    const source = card || account;
    

    const accountCard = Boolean(source && source.kind === 'account');
    state.cardEditorAccount = accountCard
      ? String(source.email || source.key || (raw.indexOf('@') !== -1 ? raw : ''))
      : '';
    state.cardEditorKey = (card && !accountCard) ? String(card.key || '') : state.cardEditorAccount;
    state.cardEditorEmail = String((account && account.email) || source.email || '');
    fillCardEditorForm(card, account);
    if (els.cardEditorHeading) {
      els.cardEditorHeading.textContent = source
        ? 'Карточка: ' + (source.name || source.callsign || 'участник')
        : 'Новая карточка участника';
    }
    if (els.cardEditorIntro) {
      const pageAddress = source && Store.isRemote() && source.folder
        ? 'users/' + source.folder + '/'
        : (source && source.slug ? '#users/' + source.slug : '');
      els.cardEditorIntro.textContent = 'Фото обрезается по центру до 200×200 и сжимается до 150 КБ.' +
        (accountCard ? ' Имя и гражданский позывной меняются в учётной записи (раздел «Зарегистрированные на сайте»).' : '') +
        (pageAddress ? ' Страница карточки: ' + pageAddress + '.' : '');
    }
    if (els.cardEditorPath) {
      els.cardEditorPath.hidden = !source;
      els.cardEditorPath.innerHTML = source
        ? 'Адрес: <code>' + escapeHTML(cardPageLink(source.slug)) + '</code>' +
          (Store.isRemote() && source.folder && !accountCard ? ' · страница <code>users/' + escapeHTML(source.folder) + '/</code>' : '')
        : '';
    }
    showOverlay(els.cardEditorModal, '#card-editor-name');
    window.setTimeout(function () {
      const focusField = accountCard ? els.cardEditorRadio : els.cardEditorName;
      if (focusField) focusField.focus({ preventScroll: true });
    }, 60);
  }

  function openNewCardEditor() {
    if (!Store || !els.cardEditorModal) return;
    if (!state.user || !state.user.isAdmin) {
      openAuth('login');
      return;
    }
    state.cardEditorKey = '';
    state.cardEditorEmail = '';
    state.cardEditorAccount = '';
    fillCardEditorForm(null, {
      name: '',
      callsign: '',
      radio: '',
      radioPrev: '',
      joinedAt: todayCallDate(),
      position: '',
      isSk: false,
      mail: '',
      socials: {},
      bio: '',
      photo: ''
    });
    if (els.cardEditorKey) els.cardEditorKey.value = '';
    if (els.cardEditorDelete) els.cardEditorDelete.hidden = true;
    if (els.cardEditorHeading) els.cardEditorHeading.textContent = 'Новая карточка участника';
    if (els.cardEditorIntro) {
      els.cardEditorIntro.textContent = 'Фото обрезается по центру до 200×200 и сжимается до 150 КБ. Новая карточка появится в разделе «Участники клуба» и в папке users/.';
    }
    if (els.cardEditorPath) els.cardEditorPath.hidden = true;
    showOverlay(els.cardEditorModal, '#card-editor-name');
    window.setTimeout(function () { els.cardEditorName.focus({ preventScroll: true }); }, 60);
  }

  async function handleCardPhotoPick() {
    if (!els.cardEditorPhoto || !Store) return;
    const file = els.cardEditorPhoto.files && els.cardEditorPhoto.files[0];
    els.cardEditorPhoto.value = '';
    if (!file) return;
    clearFormError(els.cardEditorError);
    if (els.cardEditorPhotoHint) els.cardEditorPhotoHint.textContent = 'Готовим фото: обрезаем и сжимаем…';
    try {
      const prepared = await Store.prepareCardPhoto(file);
      state.cardPhotoBlob = prepared.blob;
      state.cardPhotoRemoved = false;
      renderCardEditorPhoto(prepared.dataUrl);
      if (els.cardEditorPhotoRemove) els.cardEditorPhotoRemove.hidden = false;
      if (els.cardEditorPhotoHint) {
        els.cardEditorPhotoHint.textContent = 'Готово: 200×200, ' + Math.max(1, Math.round(prepared.size / 1024)) + ' КБ.';
      }
    } catch (error) {
      if (els.cardEditorPhotoHint) {
        els.cardEditorPhotoHint.textContent = els.cardPhotoHintDefault || 'JPEG, PNG или WebP. Квадрат 200×200, не больше 150 КБ.';
      }
      showFormError(els.cardEditorError, error.message || 'Не удалось подготовить фото.');
    }
  }

  function removeCardEditorPhoto() {
    state.cardPhotoBlob = null;
    state.cardPhotoRemoved = true;
    renderCardEditorPhoto('');
    if (els.cardEditorPhotoRemove) els.cardEditorPhotoRemove.hidden = true;
    if (els.cardEditorPhotoHint) els.cardEditorPhotoHint.textContent = 'Фото будет удалено после сохранения.';
    clearFormError(els.cardEditorError);
  }

  async function handleCardEditorSubmit(event) {
    event.preventDefault();
    if (!Store || state.cardEditorBusy) return;
    if (!isAdmin()) {
      showToast('Карточки участников', 'Карточку участника меняет администратор клуба.');
      return;
    }
    clearFormError(els.cardEditorError);
    state.cardEditorBusy = true;
    setBusy(els.cardEditorSubmit, true, 'Сохраняем…');
    const wasNew = !state.cardEditorKey;
    const socials = {
      vk: els.cardEditorVk ? els.cardEditorVk.value : '',
      telegram: els.cardEditorTelegram ? els.cardEditorTelegram.value : '',
      website: els.cardEditorWebsite ? els.cardEditorWebsite.value : ''
    };
    try {
      let card;
      if (state.cardEditorAccount) {
        

        card = await Store.saveCard(state.cardEditorAccount, {
          radio: els.cardEditorRadio ? els.cardEditorRadio.value : '',
          position: els.cardEditorPosition ? els.cardEditorPosition.value : '',
          mail: els.cardEditorMail ? els.cardEditorMail.value : '',
          bio: els.cardEditorBio.value
        });
        if (state.cardPhotoBlob) {
          card = await Store.uploadCardPhoto(state.cardEditorAccount, state.cardPhotoBlob);
        } else if (state.cardPhotoRemoved) {
          card = await Store.removeCardPhoto(state.cardEditorAccount);
        }
      } else {
        

        const joinedInput = els.cardEditorJoined ? els.cardEditorJoined.value : '';
        const originalJoined = state.cardEditorCard
          ? String(state.cardEditorCard.joinedAt || '')
          : '';
        const joinedAt = originalJoined && joinedInput === formatCallDate(originalJoined)
          ? originalJoined
          : joinedInput;
        card = await Store.saveMemberCard(state.cardEditorKey, {
          name: els.cardEditorName ? els.cardEditorName.value : '',
          callsign: els.cardEditorCall ? els.cardEditorCall.value : '',
          radio: els.cardEditorRadio ? els.cardEditorRadio.value : '',
          radioPrev: els.cardEditorRadioPrev ? els.cardEditorRadioPrev.value : '',
          joinedAt: joinedAt,
          position: els.cardEditorPosition ? els.cardEditorPosition.value : '',
          isSk: els.cardEditorSk ? els.cardEditorSk.checked : false,
          active: Boolean(state.cardEditorCard && state.cardEditorCard.active),
          roundtable: String((state.cardEditorCard && state.cardEditorCard.roundtable) || ''),
          leader: Boolean(state.cardEditorCard && state.cardEditorCard.leader),
          sourceId: String((state.cardEditorCard && state.cardEditorCard.sourceId) || ''),
          mail: els.cardEditorMail ? els.cardEditorMail.value : '',
          bio: els.cardEditorBio.value,
          socials: socials
        });
        if (state.cardPhotoBlob) {
          card = await Store.uploadMemberCardPhoto(card.key, state.cardPhotoBlob);
        } else if (state.cardPhotoRemoved && card.key) {
          card = await Store.removeMemberCardPhoto(card.key);
        }
      }
      state.cardEditorKey = card && card.key ? card.key : state.cardEditorKey;
      state.cardEditorCard = card;
      state.cardPhotoBlob = null;
      state.cardPhotoRemoved = false;
      hideOverlay(els.cardEditorModal);
      const openTarget = Store.isRemote() && card && card.folder
        ? 'users/' + card.folder + '/'
        : (card && card.slug ? cardPageLink(card.slug) : '');
      showToast(wasNew ? 'Карточка создана' : 'Карточка сохранена', openTarget ? 'Открыть: ' + openTarget : 'Изменения уже на сайте.');
      if (currentView() === 'users') renderCards();
      loadCallsignCards(true);
      

      if (state.user) refreshProfilePhoto();
    } catch (error) {
      showFormError(els.cardEditorError, error.message || 'Не удалось сохранить карточку.');
    } finally {
      state.cardEditorBusy = false;
      setBusy(els.cardEditorSubmit, false);
    }
  }

  async function handleCardEditorDelete() {
    if (!Store || !isAdmin() || !state.cardEditorKey) return;
    const card = state.cardEditorCard || {};
    const label = card.name || card.callsign || 'участника';
    if (!window.confirm('Удалить карточку ' + label + '? Папка users/ и фото тоже будут удалены.')) return;
    setBusy(els.cardEditorDelete, true, 'Удаляем…');
    try {
      await Store.removeMemberCard(state.cardEditorKey);
      hideOverlay(els.cardEditorModal);
      state.cardEditorKey = '';
      state.cardEditorCard = null;
      showToast('Карточка удалена', 'Запись скрыта из каталога.');
      if (currentView() === 'users') {
        if (cardSlugFromHash()) {
          window.location.hash = 'users';
        } else {
          renderCards();
        }
      }
      loadCallsignCards(true);
    } catch (error) {
      showFormError(els.cardEditorError, error.message || 'Не удалось удалить карточку.');
    } finally {
      setBusy(els.cardEditorDelete, false);
    }
  }

  async function openOwnCard() {
    if (!state.user) {
      openAuth('login');
      return;
    }
    try {
      const result = await Store.getCard(state.user.email);
      if (!result.card) {
        showToast('Визитка не найдена', 'Откройте раздел визиток и попробуйте снова.', 'info');
        return;
      }
      window.location.hash = 'users/' + result.card.slug;
    } catch (error) {
      showToast('Не удалось открыть визитку', error.message || 'Попробуйте ещё раз.');
    }
  }

  

  async function openOwnMemberCard() {
    if (!state.user) {
      openAuth('login');
      return;
    }
    closeUserDropdown();
    if (typeof openMemberEditorByEmail !== 'function') {
      openMemberNew();
      return;
    }
    try {
      await openMemberEditorByEmail(state.user.email);
    } catch (error) {
      showToast('Не удалось открыть карточку', error.message || 'Попробуйте ещё раз.');
    }
  }

  function stripTags(html) {
    return String(html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function plainTextToHTML(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    if (text.indexOf('<') !== -1) return text;
    return text.split(/\n{2,}/).map(function (block) {
      return '<p>' + escapeHTML(block.trim()).replace(/\n/g, '<br>') + '</p>';
    }).join('\n');
  }

  function parsePairs(value, hasLabel) {
    return String(value || '').split(/\r?\n/).map(function (line) {
      return line.trim();
    }).filter(Boolean).map(function (line) {
      if (!hasLabel) return line;
      const index = line.indexOf('|');
      if (index === -1) return { label: '', value: line };
      return {
        label: line.slice(0, index).trim(),
        value: line.slice(index + 1).trim()
      };
    }).filter(Boolean);
  }

  function buildRecordPatch(kind, read) {
    if (kind === 'events') {
      const title = read.title.trim();
      if (title.length < 3) throw new Error('Укажите название события.');
      const type = read.type === 'offline' ? 'offline' : 'online';
      return {
        title: title,
        weekday: read.weekday.trim(),
        time: read.time.trim(),
        place: read.place.trim(),
        type: type,
        typeLabel: type === 'online' ? 'Онлайн' : 'Офлайн',
        day: read.day.trim(),
        month: read.month.trim(),
        description: read.description.trim(),
        note: read.note.trim()
      };
    }

    if (kind === 'museum') {
      const name = read.name.trim();
      if (name.length < 2) throw new Error('Укажите название.');
      const cover = read.cover.trim();
      const gallery = parsePairs(read.gallery, false);
      const text = plainTextToHTML(read.text);
      let excerpt = read.excerpt.trim();
      if (!excerpt) {
        const flat = stripTags(text);
        excerpt = flat.length > 180 ? flat.slice(0, 177).replace(/\s+\S*$/, '') + '…' : flat;
      }
      return {
        name: name,
        label: read.label.trim(),
        alt: read.alt.trim() || name,
        cover: cover,
        gallery: gallery,
        excerpt: excerpt,
        text: text,
        photoCount: (cover ? 1 : 0) + gallery.length
      };
    }

    const name = read.name.trim();
    if (name.length < 2) throw new Error('Укажите имя.');
    return {
      name: name,
      kicker: read.kicker.trim() || 'История',
      role: read.role.trim(),
      photo: read.photo.trim(),
      photoAlt: read.photoAlt.trim() || name,
      sign: read.sign.trim(),
      facts: parsePairs(read.facts, true),
      textHtml: plainTextToHTML(read.textHtml),
      quote: read.quote.trim(),
      gallery: parsePairs(read.gallery, true).map(function (row) {
        return { src: row.label, alt: row.value };
      }).filter(function (row) { return row.src; }),
      reverse: Boolean(read.reverse),
      hasVideo: Boolean(read.hasVideo)
    };
  }

  function handleRecordEditorSubmit(event) {
    event.preventDefault();
    if (!isAdmin() || !Content) return;
    const kind = state.recordEditorKind;
    if (!kind) return;
    clearFormError(els.recordEditorError);

    const read = {};
    $$('[data-field]', els.recordEditorFields).forEach(function (input) {
      read[input.dataset.field] = input.type === 'checkbox' ? input.checked : input.value;
    });

    let patch;
    try {
      patch = buildRecordPatch(kind, read);
    } catch (error) {
      showFormError(els.recordEditorError, error.message);
      return;
    }

    const id = state.recordEditorId;
    setBusy(els.recordEditorSubmit, true, 'Сохраняем…');
    try {
      if (kind === 'events') Content.saveEvent(patch, id);
      else if (kind === 'museum') Content.saveMuseumItem(patch, id);
      else if (kind === 'zhzl') Content.saveZhzlPerson(patch, id);
      else throw new Error('Неизвестный раздел.');
      hideOverlay(els.recordEditorModal);
      refreshAfterRecords(kind);
      showToast(id ? 'Запись обновлена' : 'Запись создана', recordTitle(kind, patch));
    } catch (error) {
      showFormError(els.recordEditorError, error.message || 'Не удалось сохранить запись.');
    } finally {
      setBusy(els.recordEditorSubmit, false);
      els.recordEditorSubmit.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>' +
        (id ? ' Сохранить изменения' : ' Создать запись');
    }
  }

  function renderAdminUI() {
    const admin = isAdmin();
    const canCreate = canEditNews();
    const manager = canManageRegistry();
    if (!manager && state.callsignEditMode) state.callsignEditMode = false;
    if (els.newsAddBtn) els.newsAddBtn.hidden = !canCreate;
     
    if (els.callsignAdminBar) els.callsignAdminBar.hidden = !manager;
    if (els.callsignAddBtn) {
      els.callsignAddBtn.hidden = !manager;
      els.callsignAddBtn.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-plus"/></svg> ' +
        (admin ? 'Новый участник' : 'Добавить запись');
    }
     
    if (els.callsignExportGroup) els.callsignExportGroup.hidden = !admin;
    if (els.recordsOpen) els.recordsOpen.hidden = !admin;
    if (els.registeredOpen) els.registeredOpen.hidden = !manager;
    if (els.securityOpen) els.securityOpen.hidden = !admin;
    

    $$('[data-members-link]').forEach(function (link) {
      link.hidden = false;
      link.setAttribute('href', hasExtendedAccess() ? '#callsigns' : '#users');
    });
    $$('.admin-section-btn').forEach(function (button) { button.hidden = !admin; });
    $$('[data-add-record]').forEach(function (button) { button.hidden = !admin; });
    if (els.callsignEditToggle) {
      els.callsignEditToggle.hidden = !manager;
      els.callsignEditToggle.classList.toggle('is-active', state.callsignEditMode);
      els.callsignEditToggle.setAttribute('aria-pressed', state.callsignEditMode ? 'true' : 'false');
      const label = els.callsignEditToggle.querySelector('span');
      if (label) label.textContent = state.callsignEditMode ? 'Готово' : 'Редактировать';
    }
    if (els.dropdownRole) els.dropdownRole.hidden = !roleLabelFor(state.user);
    if (els.profileRole) els.profileRole.hidden = !roleLabelFor(state.user);
     
    if (window.DivizionChat) window.DivizionChat.sync();
    updateEventsVisibility();
  }

   
  function applyRemoteMode() {
    const remote = Boolean(Store && Store.isRemote());
    document.documentElement.classList.toggle('is-remote', remote);
    const note = document.querySelector('.footer-demo-note');
    if (note) note.hidden = remote;
  }

   
  var THEME_KEY = 'dvz.theme.v1';
  var THEME_COOKIE = 'dvz_theme';
  var THEME_META = { light: '#c9cdd2', dark: '#040912' };

  function readThemeCookie() {
    try {
      var match = document.cookie.match(/(?:^|;\s*)dvz_theme=(light|dark)(?:;|$)/);
      return match ? match[1] : '';
    } catch (error) {
      return '';
    }
  }

  function writeThemeCookie(theme) {
    try {
      document.cookie = THEME_COOKIE + '=' + theme + '; path=/; max-age=31536000; SameSite=Lax';
    } catch (error) {   }
  }

  function clearThemeCookie() {
    try {
      document.cookie = THEME_COOKIE + '=; path=/; max-age=0; SameSite=Lax';
    } catch (error) {   }
  }

  function applyTheme(theme) {
    var next = theme === 'dark' ? 'dark' : 'light';
    var light = next === 'light';
    document.documentElement.setAttribute('data-theme', next);
    var meta = document.getElementById('meta-theme-color');
    if (meta) meta.setAttribute('content', THEME_META[next]);
    if (els.themeToggle) {
      els.themeToggle.setAttribute('aria-pressed', light ? 'true' : 'false');
      els.themeToggle.setAttribute('aria-label', light ? 'Включить тёмное оформление' : 'Включить светлое оформление');
      els.themeToggle.setAttribute('title', light ? 'Тёмное оформление' : 'Светлое оформление');
    }
    var chatThemeState = document.querySelector('[data-chat-theme-state]');
    if (chatThemeState) chatThemeState.textContent = light ? 'Светлая' : 'Тёмная';
    var chatThemeButtons = document.querySelectorAll('[data-chat-theme]');
    for (var i = 0; i < chatThemeButtons.length; i += 1) {
      chatThemeButtons[i].setAttribute('aria-pressed', light ? 'false' : 'true');
      chatThemeButtons[i].setAttribute('aria-label', light ? 'Включить тёмную тему' : 'Включить светлую тему');
      chatThemeButtons[i].setAttribute('title', light ? 'Тёмная тема' : 'Светлая тема');
    }
  }

  

  function themeForNow() {
    var hour = new Date().getHours();
    return hour >= 9 && hour < 21 ? 'light' : 'dark';
  }

  function initTheme() {
    applyTheme(readThemeCookie() || themeForNow());
  }

  /* Вошедшему участнику возвращаем его сохранённую тему. Если на сервере
     выбора ещё нет, запоминаем тему, выбранную в этом браузере. Гостям
     показываем оформление по времени суток и ничего не запоминаем. */
  function syncThemeForUser(user) {
    if (!user) {
      clearThemeCookie();
      applyTheme(themeForNow());
      return;
    }
    var saved = user.theme === 'dark' || user.theme === 'light' ? user.theme : '';
    if (saved) {
      writeThemeCookie(saved);
      applyTheme(saved);
      return;
    }
    /* Участник ещё не выбирал тему: действует общее правило по времени. */
    clearThemeCookie();
    applyTheme(themeForNow());
  }

  function applyRadioPrefs(user) {
    if (!user || !window.__dvzRadio || typeof window.__dvzRadio.applyPrefs !== 'function') return;
    window.__dvzRadio.applyPrefs({
      volume: user.radioVolume,
      channel: user.radioChannel
    });
  }

  function setMobileMenu(open) {
    if (!els.mobileNav || !els.burger) return;
    els.mobileNav.hidden = !open;
    els.siteHeader.classList.toggle('is-open', open);
    els.burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    els.burger.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
  }

  function closeUserDropdown() {
    if (!els.userDropdown.hidden) {
      els.userDropdown.hidden = true;
      els.userChipBtn.setAttribute('aria-expanded', 'false');
    }
  }

  function toggleUserDropdown() {
    const open = els.userDropdown.hidden;
    els.userDropdown.hidden = !open;
    els.userChipBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  let appliedView = '';
  let appliedHash = '';

  function currentView() {
    const hash = String(window.location.hash || '').replace(/^#/, '');
    if (hash === 'news' || hash.indexOf('article-') === 0) return 'news';
    if (hash === 'callsigns') return 'callsigns';
    if (hash === 'frequencies') return 'frequencies';
    if (hash === 'museum' || hash.indexOf('museum/') === 0) return 'museum';
    if (hash === 'zhzl' || hash.indexOf('zhzl/') === 0) return 'zhzl';
    if (hash === 'active') return 'active';
    if (hash === 'srr') return 'srr';
    if (hash === 'mumble') return 'mumble';
    if (hash === 'online') return 'online';
    if (hash === 'whomap') return 'whomap';
    if (hash === 'users' || hash.indexOf('users/') === 0) return 'users';
    if (hash === 'leaders') return 'leaders';
    return 'home';
  }

  function setNavActive(href) {
    $$('.primary-nav .nav-link').forEach(function (link) {
      const isActive = Boolean(href) && link.getAttribute('href') === href;
      link.classList.toggle('is-active', isActive);
      if (isActive) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }

  function updateNavActive() {
    const view = currentView();
    if (view === 'news') {
      setNavActive('#news');
      return;
    }
    if (view === 'callsigns') {
      setNavActive('#callsigns');
      return;
    }
    if (view === 'frequencies') {
      setNavActive('#frequencies');
      return;
    }
    if (view === 'museum') {
      setNavActive('#museum');
      return;
    }
    if (view === 'zhzl') {
      setNavActive('#zhzl');
      return;
    }
    if (view === 'active') {
      setNavActive('#active');
      return;
    }
    if (view === 'srr') {
      setNavActive('#srr');
      return;
    }
    if (view === 'mumble') {
      setNavActive('#mumble');
      return;
    }
    if (view === 'online') {
      setNavActive('#online');
      return;
    }
    if (view === 'whomap') {
      setNavActive('#whomap');
      return;
    }
    if (view === 'users') {
      /* У гостей и «пользователей сайта» «Позывные» — это страница карточек,
         поэтому пункт меню остаётся подсвеченным. */
      setNavActive(hasExtendedAccess() ? '' : '#users');
      return;
    }
    const hash = '#' + String(window.location.hash || '').replace(/^#/, '');
    const homeLinks = ['#about', '#join', '#top'];
    setNavActive(homeLinks.indexOf(hash) !== -1 ? hash : '');
  }

  function updateScrollUI() {
    if (els.siteHeader) els.siteHeader.classList.toggle('is-scrolled', window.scrollY > 18);
    updateNavActive();
  }

  


  let headerFitFrame = 0;

  function fitHeaderNav() {
    const header = els.siteHeader;
    const nav = document.getElementById('primary-nav');
    if (!header || !nav) return;
    const inner = header.querySelector('.header-inner');
    const brand = inner ? inner.querySelector('.header-brand') : null;
    const actions = header.querySelector('.header-actions');
    if (!inner || !brand || !actions) return;

    header.classList.remove('is-tight', 'is-shift', 'is-nav-row');
    if (window.getComputedStyle(nav).display === 'none') return;

    const gap = parseFloat(window.getComputedStyle(inner).columnGap) || 0;

    

    const total = brand.offsetWidth + nav.scrollWidth + actions.offsetWidth + gap * 2;

    if (total > inner.clientWidth + 2) {
      


      header.classList.add('is-nav-row');
      if (nav.scrollWidth <= inner.clientWidth + 2) {
        if (els.mobileNav && !els.mobileNav.hidden) setMobileMenu(false);
        return;
      }
      header.classList.remove('is-nav-row');
      header.classList.add('is-tight');
    }

    if (!header.classList.contains('is-tight') && els.mobileNav && !els.mobileNav.hidden) {
      setMobileMenu(false);
    }
  }

  


  function syncHeaderHeight() {
    const header = els.siteHeader;
    if (!header) return;
    if (header.classList.contains('is-nav-row')) {
      document.documentElement.style.setProperty('--header-h', Math.round(header.offsetHeight) + 'px');
    } else {
      document.documentElement.style.removeProperty('--header-h');
    }
  }

  function scheduleHeaderFit() {
    if (headerFitFrame) window.clearTimeout(headerFitFrame);
    headerFitFrame = window.setTimeout(function () {
      headerFitFrame = 0;
      fitHeaderNav();
      syncHeaderHeight();
    }, 60);
  }

  

  window.__dvzFitHeader = scheduleHeaderFit;

  

  const WHOMAP_SRC = 'radiomap/index.html?v=20261220-2';
  let whomapFrame = null;

  function syncWhomap(active) {
    if (!whomapFrame) whomapFrame = document.getElementById('whomap-frame');
    if (!whomapFrame) return;
    const target = active ? WHOMAP_SRC : 'about:blank';
    if (whomapFrame.getAttribute('src') !== target) {
      whomapFrame.setAttribute('src', target);
    }
  }

   
  function syncOnline(active) {
    if (!window.DivizionOnline) return;
    if (active) window.DivizionOnline.start();
    else window.DivizionOnline.stop();
  }

  function applyView() {
    
    /* Табличный реестр — только сотрудникам реестра (админ, редактор
       позывных, расширенный доступ). Гости и «пользователи сайта»
       видят позывные карточками на странице #users. */
    if (!hasExtendedAccess() && String(window.location.hash || '') === '#callsigns') {
      try {
        window.history.replaceState(null, '', '#users');
      } catch (error) {
        window.location.hash = 'users';
      }
    }
    const view = currentView();
    const changed = view !== appliedView;
    const hash = String(window.location.hash || '').replace(/^#/, '');
    

    const anchorChanged = hash !== appliedHash;
    appliedView = view;
    appliedHash = hash;
    document.documentElement.setAttribute('data-view', view);
    document.body.setAttribute('data-view', view);
    updateScrollUI();

    if (view === 'users') renderCards();
    syncWhomap(view === 'whomap');
    syncOnline(view === 'online');

    if (!changed && !(view === 'home' && anchorChanged)) {
      return;
    }

    window.requestAnimationFrame(function () {
      if (view === 'home') {
        const target = hash ? document.getElementById(hash) : null;
        if (target) target.scrollIntoView({ block: 'start', behavior: 'instant' });
        else window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      } else {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      }
      updateScrollUI();
    });
  }

  function initNavSections() {
    updateNavActive();
  }

  function observeReveals() {
    const nodes = $$('.reveal');
    if (!nodes.length) return;
    if (!('IntersectionObserver' in window)) {
      nodes.forEach(function (node) { node.classList.add('is-visible'); });
      return;
    }
    const observer = new IntersectionObserver(function (entries, obs) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          obs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });
    nodes.forEach(function (node, index) {
      node.style.transitionDelay = (index % 4) * 55 + 'ms';
      observer.observe(node);
    });
  }

   

  function cacheElements() {
    els.siteHeader = $('#site-header');
    els.themeToggle = $('#theme-toggle');
    els.loginBtn = $('#login-btn');
    els.userChip = $('#user-chip');
    els.userChipBtn = $('#user-chip-btn');
    els.headerAvatar = $('#header-avatar');
    els.headerName = $('#header-name');
    els.userDropdown = $('#user-dropdown');
    els.dropdownName = $('#dropdown-name');
    els.dropdownCall = $('#dropdown-call');
    els.dropdownRole = $('#dropdown-role');
    els.profileRole = $('#profile-role');
    els.burger = $('#burger');
    els.mobileNav = $('#mobile-nav');
    els.mobileAuthBtn = $('.mobile-nav [data-open-auth]');

    els.newsGrid = $('#news-grid');
    els.newsEmpty = $('#news-empty');
    els.newsMore = $('#news-more');
    els.newsMoreBtn = $('#news-more-btn');
    els.newsMoreCount = $('#news-more-count');
    els.callsignGate = $('#callsign-gate');
    els.callsignApp = $('#callsign-app');
    els.callsignAside = $('#callsign-aside');
    els.visitModal = $('#visit-modal');
    els.visitFrame = $('#visit-frame');
    els.visitTitle = $('#visit-modal-title');
    els.visitShare = $('#visit-share');
    els.newsCount = $('#news-count');
    els.newsSearch = $('#news-search');
    els.newsReset = $('#news-reset');
    els.newsAddBtn = $('#news-add-btn');
    els.eventsGrid = $('#events-grid');
    els.museumGrid = $('#museum .museum-grid');
    els.museumFeature = $('#museum .museum-feature');
    els.museumPulse = $('#museum .pulse-label');

    els.newsEditorModal = $('#news-editor-modal');
    els.newsEditorForm = $('#news-editor-form');
    els.newsEditorId = $('#news-editor-id');
    els.newsEditorHeading = $('#news-editor-heading');
    els.newsEditorIntro = $('#news-editor-intro');
    els.newsEditorTitle = $('#news-editor-title');
    els.newsEditorDate = $('#news-editor-date');
    els.newsEditorSection = $('#news-editor-section');
    els.newsEditorCategory = $('#news-editor-category');
    els.newsEditorMembers = $('#news-editor-members');
    els.newsEditorLeaders = $('#news-editor-leaders');
    els.newsEditorExcerpt = $('#news-editor-excerpt');
    els.newsEditorBody = $('#news-editor-body');
    els.newsEditorVideo = $('#news-editor-video');
    els.newsEditorPoster = $('#news-editor-poster');
    els.newsEditorSource = $('#news-editor-source');
    els.newsEditorFiles = $('#news-editor-files');
    els.newsEditorUpload = $('#news-editor-upload');
    els.newsEditorPhotos = $('#news-editor-photos');
    els.newsEditorPhotosEmpty = $('#news-editor-photos-empty');
    els.newsEditorMediaFiles = $('#news-editor-media-files');
    els.newsEditorMediaUpload = $('#news-editor-media-upload');
    els.newsEditorMediaList = $('#news-editor-media-list');
    els.newsEditorMediaEmpty = $('#news-editor-media-empty');
    els.newsEditorFolder = $('#news-editor-folder');
    els.newsEditorError = $('#news-editor-error');
    els.newsEditorSubmit = $('#news-editor-submit');
    els.newsEditorDelete = $('#news-editor-delete');

    els.recordsModal = $('#records-modal');
    els.recordsOpen = $('#records-open');
    els.recordsList = $('#records-list');
    els.recordsSearch = $('#records-search');
    els.recordsAdd = $('#records-add');
    els.recordsWhere = $('#records-where');
    els.registeredModal = $('#registered-modal');
    els.registeredOpen = $('#registered-open');
    els.securityOpen = $('#security-open');
    els.registeredList = $('#registered-list');
    els.registeredSearch = $('#registered-search');
    els.registeredAddBtn = $('#registered-add-btn');
    els.registeredShowCards = $('#registered-show-cards');
    els.recordEditorModal = $('#record-editor-modal');
    els.recordEditorForm = $('#record-editor-form');
    els.recordEditorEyebrow = $('#record-editor-eyebrow');
    els.recordEditorHeading = $('#record-editor-heading');
    els.recordEditorIntro = $('#record-editor-intro');
    els.recordEditorFields = $('#record-editor-fields');
    els.recordEditorError = $('#record-editor-error');
    els.recordEditorSubmit = $('#record-editor-submit');
    els.recordEditorDelete = $('#record-editor-delete');

    els.userEditorModal = $('#user-editor-modal');
    els.userEditorForm = $('#user-editor-form');
    els.userEditorHeading = $('#user-editor-heading');
    els.userEditorIntro = $('#user-editor-intro');
    els.userEditorName = $('#user-editor-name');
    els.userEditorCallsign = $('#user-editor-callsign');
    els.userEditorRadio = $('#user-editor-radio');
    els.userEditorPosition = $('#user-editor-position');
    els.userEditorEmail = $('#user-editor-email');
    els.userEditorBio = $('#user-editor-bio');
    els.userEditorBioCount = $('#user-editor-bio-count');
    els.userEditorLogin = $('#user-editor-login');
    els.userEditorPassword = $('#user-editor-password');
    els.userEditorPasswordLabel = $('#user-editor-password-label');
    els.userEditorLeader = $('#user-editor-leader');
    els.userEditorEditor = $('#user-editor-editor');
    els.userEditorExtended = $('#user-editor-extended');
    els.userEditorAdmin = $('#user-editor-admin');
    els.userEditorRoleMode = $('#user-editor-role-mode');
    els.userEditorAdminHint = $('#user-editor-admin-hint');
    els.userEditorError = $('#user-editor-error');
    els.userEditorSubmit = $('#user-editor-submit');
    els.userEditorDelete = $('#user-editor-delete');
    els.userEditorCard = $('#user-editor-card');

    els.memberNewModal = $('#member-new-modal');
    els.memberNewForm = $('#member-new-form');
    els.memberNewHeading = $('#member-new-heading');
    els.memberNewCallsign = $('#member-new-callsign');
    els.memberNewName = $('#member-new-name');
    els.memberNewEmail = $('#member-new-email');
    els.memberNewRadio = $('#member-new-radio');
    els.memberNewDate = $('#member-new-date');
    els.memberNewPosition = $('#member-new-position');
    els.memberNewRoundtable = $('#member-new-roundtable');
    els.memberNewBio = $('#member-new-bio');
    els.memberNewLogin = $('#member-new-login');
    els.memberNewPassword = $('#member-new-password');
    els.memberNewLeader = $('#member-new-leader');
    els.memberNewActive = $('#member-new-active');
    els.memberNewEditor = $('#member-new-editor');
    els.memberNewCallsigns = $('#member-new-callsigns');
    els.memberNewSite = $('#member-new-site');
    els.memberNewExtended = $('#member-new-extended');
    els.memberNewChatRooms = $('#member-new-chat-rooms');
    els.memberNewEyebrow = $('#member-new-eyebrow');
    els.memberNewIntro = $('#member-new-intro');
    els.memberNewRadioPrev = $('#member-new-radio-prev');
    els.memberNewVk = $('#member-new-vk');
    els.memberNewTelegram = $('#member-new-telegram');
    els.memberNewWebsite = $('#member-new-website');
    els.memberNewPhoto = $('#member-new-photo');
    els.memberNewPhotoPreview = $('#member-new-photo-preview');
    els.memberNewId = $('#member-new-id');
    els.memberNewIdValue = $('#member-new-id-value');
    els.memberNewAccountBadge = $('#member-new-account-badge');
    els.memberNewExpand = $('#member-new-expand');
    els.memberNewPhotoBtn = $('#member-new-photo-btn');
    els.memberNewPhotoRemove = $('#member-new-photo-remove');
    els.memberNewPhotoHint = $('#member-new-photo-hint');
    els.memberNewPasswordRequired = $('#member-new-password-required');
    els.memberNewPasswordHint = $('#member-new-password-hint');
    els.memberNewReset = $('#member-new-reset');
    els.memberNewResetBtn = $('#member-new-reset-btn');
    els.memberNewResetText = $('#member-new-reset-text');
    els.memberNewResetStatus = $('#member-new-reset-status');
    els.memberNewError = $('#member-new-error');
    els.memberNewSubmit = $('#member-new-submit');
    els.memberNewVisit = $('#member-new-visit');
    els.memberNewDelete = $('#member-new-delete');
    els.memberNewSuccess = $('#member-new-success');
    els.memberNewSuccessName = $('#member-new-success-name');
    els.memberNewSuccessSign = $('#member-new-success-sign');
    els.memberNewSuccessLogin = $('#member-new-success-login');
    els.memberNewSuccessCard = $('#member-new-success-card');
    els.memberNewSuccessWarn = $('#member-new-success-warn');
    els.memberNewOpenCard = $('#member-new-open-card');
    els.memberNewOpenRegistry = $('#member-new-open-registry');
    els.memberNewAgain = $('#member-new-again');

    els.cardRoot = $('#card-root');
    els.usersTitle = $('#users-title');
    els.usersDesc = $('#users-desc');
    els.usersCount = $('#users-count');
    els.usersBack = $('#users-back');
    els.usersAdd = $('#users-add');
    els.usersSearch = $('#users-search');
    els.usersSearchReset = $('#users-search-reset');
    els.usersAccountFilter = $('#users-account-filter');
    els.usersAccountReset = $('#users-account-reset');
    els.usersTitleDefault = els.usersTitle ? els.usersTitle.textContent : 'Карточки участников';
    els.usersDescDefault = els.usersDesc ? els.usersDesc.textContent : '';

    els.cardEditorModal = $('#card-editor-modal');
    els.cardEditorForm = $('#card-editor-form');
    els.cardEditorHeading = $('#card-editor-heading');
    els.cardEditorIntro = $('#card-editor-intro');
    els.cardEditorEmail = $('#card-editor-email');
    els.cardEditorKey = $('#card-editor-key');
    els.cardEditorPreview = $('#card-editor-preview');
    els.cardEditorPhotoBlock = $('#card-editor-photo-block');
    els.cardEditorPhoto = $('#card-editor-photo');
    els.cardEditorPhotoRemove = $('#card-editor-photo-remove');
    els.cardEditorPhotoHint = $('#card-editor-photo-hint');
    els.cardEditorBio = $('#card-editor-bio');
    els.cardEditorBioCount = $('#card-editor-bio-count');
    els.cardEditorName = $('#card-editor-name');
    els.cardEditorCall = $('#card-editor-call');
    els.cardEditorRadio = $('#card-editor-radio');
    els.cardEditorRadioField = $('#card-editor-radio-field');
    els.cardEditorRadioPrev = $('#card-editor-radio-prev');
    els.cardEditorJoined = $('#card-editor-joined');
    els.cardEditorSk = $('#card-editor-sk');
    els.cardEditorVk = $('#card-editor-vk');
    els.cardEditorTelegram = $('#card-editor-telegram');
    els.cardEditorWebsite = $('#card-editor-website');
    els.cardEditorDelete = $('#card-editor-delete');
    els.cardEditorPosition = $('#card-editor-position');
    els.cardEditorMail = $('#card-editor-mail');
    els.cardEditorPath = $('#card-editor-path');
    els.cardEditorError = $('#card-editor-error');
    els.cardEditorSubmit = $('#card-editor-submit');
    els.cardPhotoHintDefault = els.cardEditorPhotoHint ? els.cardEditorPhotoHint.textContent : '';

    els.callsignBody = $('#callsign-body');
    els.callsignSearch = $('#callsign-search');
    els.callsignCount = $('#callsign-count');
    els.callsignEmpty = $('#callsign-empty');
    els.callsignReset = $('#callsign-reset');
    els.callsignTotal = $('#callsign-total');
    els.callsignTable = $('.callsign-table');
    els.callsignTablewrap = $('#callsign-tablewrap');
    els.callsignSort = $('#callsign-sort');
    els.callsignAdminBar = $('#callsign-admin-bar');
    els.callsignAddBtn = $('#callsign-add-btn');
    els.callsignExportGroup = $('#callsign-export-group');
    els.callsignExportXlsx = $('#callsign-export-xlsx');
    els.callsignExportJson = $('#callsign-export-json');
    els.callsignExportYaml = $('#callsign-export-yaml');
    els.callsignEditToggle = $('#callsign-edit-toggle');
    els.callsignAdminTh = $('.callsign-admin-th');

    els.callsignEditorModal = $('#callsign-editor-modal');
    els.callsignEditorForm = $('#callsign-editor-form');
    els.callsignEditorId = $('#callsign-editor-id');
    els.callsignEditorHeading = $('#callsign-editor-heading');
    els.callsignEditorSign = $('#callsign-editor-sign');
    els.callsignEditorName = $('#callsign-editor-name');
    els.callsignEditorEmail = $('#callsign-editor-email');
    els.callsignEditorRadio = $('#callsign-editor-radio');
    els.callsignEditorPosition = $('#callsign-editor-position');
    els.callsignEditorPositionField = $('#callsign-editor-position-field');
    els.callsignEditorRoundtable = $('#callsign-editor-roundtable');
    els.callsignEditorAdminFields = $('#callsign-editor-admin-fields');
    els.callsignEditorDate = $('#callsign-editor-date');
    els.callsignEditorSk = $('#callsign-editor-sk');
    els.callsignEditorSkRow = $('#callsign-editor-sk-row');
    els.callsignEditorLeader = $('#callsign-editor-leader');
    els.callsignEditorLeaderRow = $('#callsign-editor-leader-row');
    els.callsignEditorActive = $('#callsign-editor-active');
    els.callsignEditorActiveRow = $('#callsign-editor-active-row');
    els.callsignEditorAccess = $('#callsign-editor-access');
    els.callsignEditorAccessState = $('#callsign-editor-access-state');
    els.callsignEditorAccessSave = $('#callsign-editor-access-save');
    els.callsignEditorAccessSaveLabel = $('#callsign-editor-access-save-label');
    els.callsignEditorAccessHint = $('#callsign-editor-access-hint');
    els.callsignEditorCardOpen = $('#callsign-editor-card-open');
    els.callsignEditorError = $('#callsign-editor-error');
    els.callsignEditorSubmit = $('#callsign-editor-submit');

    els.authModal = $('#auth-modal');
    els.authContext = $('#auth-context');
    els.loginForm = $('#login-form');
    els.loginEmail = $('#login-email');
    els.loginPassword = $('#login-password');
    els.loginRemember = $('#login-remember');
    els.loginSubmit = $('#login-submit');
    els.loginError = $('#login-error');

    els.joinForm = $('#join-apply-form');
    els.joinName = $('#join-name');
    els.joinCallsign = $('#join-callsign');
    els.joinEmail = $('#join-email');
    els.joinCity = $('#join-city');
    els.joinAbout = $('#join-about');
    els.joinStatus = $('#join-status');
    els.joinCheck = $('#join-check');
    els.joinSubmit = $('#join-submit');
    els.joinCharterNote = $('#join-charter-note');

    els.articleModal = $('#article-modal');
    els.charterModal = $('#charter-modal');
    els.charterShell = els.charterModal ? els.charterModal.querySelector('.charter-shell') : null;
    els.articleHero = $('#article-hero');
    els.articleMeta = $('#article-meta');
    els.articleTitle = $('#article-title');
    els.articleLead = $('#article-lead');
    els.articleBody = $('#article-body');
    els.articleActions = $('#article-actions');
    els.photoLightbox = $('#photo-lightbox');
    els.photoLightboxImg = $('#photo-lightbox-img');
    els.photoLightboxCount = $('#photo-lightbox-count');
    els.photoLightboxPrev = $('#photo-lightbox [data-photo-prev]');
    els.photoLightboxNext = $('#photo-lightbox [data-photo-next]');
    els.audioMini = $('#audio-mini');
    els.audioMiniPlayer = $('#audio-mini-player');
    els.audioMiniTitle = $('#audio-mini-title');
    els.audioMiniMeta = $('#audio-mini-meta');
    els.audioMiniClose = $('#audio-mini-close');
    els.audioMiniToggle = $('#audio-mini-toggle');
    els.audioMiniSeek = $('#audio-mini-seek');
    els.audioMiniCurrent = $('#audio-mini-current');
    els.audioMiniDuration = $('#audio-mini-duration');

    els.profileDrawer = $('#profile-drawer');
    els.profileAvatar = $('#profile-avatar');
    els.profileName = $('#profile-name');
    els.profileCall = $('#profile-call');
    els.profileEmail = $('#profile-email');
    els.profileCardBtn = $('.profile-card-btn');
    els.profilePhotoInput = $('#profile-photo-input');
    els.profilePhotoUpload = $('#profile-photo-upload');
    els.profilePhotoLabel = $('#profile-photo-label');
    els.profilePhotoRemove = $('#profile-photo-remove');
    els.profilePhotoError = $('#profile-photo-error');
    els.profileAuth = $('#profile-auth');
    els.profileEmailForm = $('#profile-email-form');
    els.profileNewEmail = $('#profile-new-email');
    els.profileEmailPassword = $('#profile-email-password');
    els.profileEmailSubmit = $('#profile-email-submit');
    els.profileEmailError = $('#profile-email-error');
    els.profilePasswordForm = $('#profile-password-form');
    els.profilePasswordCurrent = $('#profile-password-current');
    els.profilePasswordNew = $('#profile-password-new');
    els.profilePasswordRepeat = $('#profile-password-repeat');
    els.profilePasswordSubmit = $('#profile-password-submit');
    els.profilePasswordError = $('#profile-password-error');

    els.toastStack = $('#toast-stack');
    els.currentYear = $('#current-year');
  }

   

  function joinStatus(message, kind) {
    const node = els.joinStatus;
    if (!node) return;
    if (!message) {
      node.hidden = true;
      node.textContent = '';
      node.className = 'join-apply-status';
      return;
    }
    node.hidden = false;
    node.textContent = message;
    node.className = 'join-apply-status is-' + (kind || 'info');
  }

   
  function joinCallsignTaken(value) {
    const key = normalizeCallsignKey(value);
    if (!key) return false;
    return callsignItems().some(function (item) {
      return (item.sign && normalizeCallsignKey(item.sign) === key) ||
        (item.radio && normalizeCallsignKey(item.radio) === key);
    });
  }

  function joinCallsignFormat(value) {
    if (window.DivizionNames && typeof window.DivizionNames.checkCallsign === 'function') {
      return window.DivizionNames.checkCallsign(value);
    }
    const text = String(value || '').trim();
    if (text.length < 3) return { ok: false, error: 'Позывной слишком короткий: нужно минимум 3 буквы.' };
    if (!/^[A-Za-zА-Яа-яЁё -]+$/.test(text)) {
      return { ok: false, error: 'В позывном только буквы — без цифр и символов.' };
    }
    return { ok: true, error: '', value: text };
  }

  

  window.DivizionJoinCallsignTaken = joinCallsignTaken;

  

  async function joinCheckCallsign(announce) {
    const raw = els.joinCallsign ? els.joinCallsign.value : '';
    const format = joinCallsignFormat(raw);
    if (!format.ok) {
      if (announce) joinStatus(format.error, 'error');
      return false;
    }
    if (joinCallsignTaken(format.value)) {
      if (announce) {
        joinStatus('Позывной «' + format.value + '» уже есть в базе клуба. Придумайте другой — например, «Ягуар».', 'error');
      }
      return false;
    }
    let availability = null;
    try {
      availability = await Store.checkAvailability({ callsign: format.value });
    } catch (error) {
      availability = null;
    }
    if (availability && availability.callsign && availability.callsign.taken) {
      if (announce) joinStatus('Позывной «' + format.value + '» уже занят. Придумайте другой.', 'error');
      return false;
    }
    if (announce) joinStatus('Позывной «' + format.value + '» свободен. Укажите почту и отправляйте заявку.', 'ok');
    return true;
  }

  async function handleJoinCheck(event) {
    event.preventDefault();
    if (!els.joinCallsign) return;
    setBusy(els.joinCheck, true, 'Проверяем…');
    try {
      await joinCheckCallsign(true);
    } finally {
      setBusy(els.joinCheck, false);
    }
  }

  


  const CHARTER_READ_KEY = 'dvz.charter.read.v1';
  let charterRead = readCharterRead();

  function readCharterRead() {
    try { return window.localStorage.getItem(CHARTER_READ_KEY) === '1'; }
    catch (error) { return false; }
  }

  function applyCharterGate() {
    if (els.joinSubmit) els.joinSubmit.disabled = !charterRead;
    if (els.joinCharterNote) els.joinCharterNote.hidden = charterRead;
  }

  function markCharterRead() {
    if (charterRead) return;
    charterRead = true;
    try { window.localStorage.setItem(CHARTER_READ_KEY, '1'); }
    catch (error) {   }
    applyCharterGate();
  }

  function charterScrolledToEnd(shell) {
    if (!shell) return false;
    const remaining = shell.scrollHeight - shell.scrollTop - shell.clientHeight;
    return remaining <= 32;
  }

  async function handleJoinSubmit(event) {
    event.preventDefault();
    if (!Store || !els.joinForm) return;
    if (!charterRead) {
      joinStatus('Сначала прочитайте устав клуба — после этого кнопка «Отправить заявку» станет доступной.', 'error');
      applyCharterGate();
      return;
    }
    const name = els.joinName ? els.joinName.value.trim() : '';
    const email = els.joinEmail ? els.joinEmail.value.trim() : '';
    const city = els.joinCity ? els.joinCity.value.trim() : '';
    const about = els.joinAbout ? els.joinAbout.value.trim() : '';
    const format = joinCallsignFormat(els.joinCallsign ? els.joinCallsign.value : '');
    if (name.length < 2) {
      joinStatus('Укажите имя — как к вам обращаться в клубе.', 'error');
      if (els.joinName) els.joinName.focus();
      return;
    }
    if (!format.ok) {
      joinStatus(format.error, 'error');
      if (els.joinCallsign) els.joinCallsign.focus();
      return;
    }
    if (!email) {
      joinStatus('Укажите почтовый ящик: без него руководство клуба не сможет ответить.', 'error');
      if (els.joinEmail) els.joinEmail.focus();
      return;
    }
    if (!validEmail(email)) {
      joinStatus('Проверьте адрес почтового ящика — похоже, в нём опечатка.', 'error');
      if (els.joinEmail) els.joinEmail.focus();
      return;
    }
    if (joinCallsignTaken(format.value)) {
      joinStatus('Позывной «' + format.value + '» уже есть в базе клуба. Придумайте другой.', 'error');
      if (els.joinCallsign) els.joinCallsign.focus();
      return;
    }
    setBusy(els.joinSubmit, true, 'Отправляем…');
    try {
      const result = await Store.submitApplication({
        name: name,
        email: email,
        callsign: format.value,
        city: city,
        about: about
      });
      joinStatus('Заявка сформирована. Письмо для Divizion@samaracb.ru открылось — отправьте его. Доступ на сайт выдадут после решения руководства клуба.', 'ok');
      if (result && result.mailto) {
        const link = document.createElement('a');
        link.href = result.mailto;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
    } catch (error) {
      joinStatus(error.message || 'Не удалось отправить заявку. Попробуйте ещё раз.', 'error');
    } finally {
      setBusy(els.joinSubmit, false);
      applyCharterGate();
    }
  }

   

  function bindEvents() {
    window.addEventListener('scroll', updateScrollUI, { passive: true });
    window.addEventListener('hashchange', applyView);
    window.addEventListener('resize', function () {
      if (window.innerWidth > 980) {
        setMobileMenu(false);
        closeUserDropdown();
      }
      scheduleHeaderFit();
      scheduleCardCallFit();
    });

    if (els.themeToggle) {
      els.themeToggle.addEventListener('click', function () {
        var next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
        applyTheme(next);
        if (state.user) {
          writeThemeCookie(next);
          if (Store && Store.savePrefs) {
            Store.savePrefs({ theme: next }).catch(function () {   });
          }
        } else {
          clearThemeCookie();
        }
      });
    }

    els.loginBtn.addEventListener('click', function () { openAuth('login'); });
    els.userChipBtn.addEventListener('click', function (event) {
      event.stopPropagation();
      toggleUserDropdown();
    });

    els.burger.addEventListener('click', function () {
      setMobileMenu(els.mobileNav.hidden);
    });


    $$('.mobile-link').forEach(function (link) {
      link.addEventListener('click', function () {
        /* Переключатель радио остаётся в меню: иначе пропадает
           мигающий индикатор и кнопку не видно при включённом эфире. */
        if (link.hasAttribute('data-radio-divizion')) return;
        setMobileMenu(false);
      });
    });

    els.loginForm.addEventListener('submit', handleLoginSubmit);
    els.loginForm.addEventListener('input', function () { clearFormError(els.loginError); });

    if (els.charterShell) {
      els.charterShell.addEventListener('scroll', function () {
        if (charterScrolledToEnd(els.charterShell)) markCharterRead();
      }, { passive: true });
    }

    if (els.joinForm) {
      els.joinForm.addEventListener('submit', handleJoinSubmit);
      if (els.joinCheck) els.joinCheck.addEventListener('click', handleJoinCheck);
      if (els.joinCallsign) {
        els.joinCallsign.addEventListener('input', function () {
          const value = els.joinCallsign.value.trim();
          if (!value) {
            joinStatus('');
            return;
          }
          const format = joinCallsignFormat(value);
          if (!format.ok) {
            joinStatus(format.error, 'error');
            return;
          }
          if (joinCallsignTaken(format.value)) {
            joinStatus('Позывной «' + format.value + '» уже есть в базе клуба. Придумайте другой.', 'error');
            return;
          }
          joinStatus('Позывной свободен в реестре. Проверьте его кнопкой и отправляйте заявку.', 'ok');
        });
      }
    }

    if (els.newsAddBtn) {
      els.newsAddBtn.addEventListener('click', function () { openNewsEditor(null); });
    }
    if (els.newsEditorForm) {
      els.newsEditorForm.addEventListener('submit', handleNewsEditorSubmit);
      els.newsEditorForm.addEventListener('input', function () { clearFormError(els.newsEditorError); });
    }
    if (els.newsEditorMembers && els.newsEditorLeaders) {
      els.newsEditorMembers.addEventListener('change', function () {
        if (els.newsEditorMembers.checked) els.newsEditorLeaders.checked = false;
      });
      els.newsEditorLeaders.addEventListener('change', function () {
        if (els.newsEditorLeaders.checked) els.newsEditorMembers.checked = false;
      });
    }
    if (els.newsEditorFiles) {
      els.newsEditorFiles.addEventListener('change', function () { addEditorPhotos(els.newsEditorFiles.files); });
    }
    if (els.newsEditorPhotos) {
      els.newsEditorPhotos.addEventListener('click', function (event) {
        const remove = event.target.closest('[data-photo-remove]');
        if (!remove) return;
        const index = Number(remove.dataset.photoRemove);
        if (!Number.isInteger(index)) return;
        state.editorPhotos.splice(index, 1);
        renderEditorPhotos();
      });

      let photoDrag = null;

      function orderedEditorPhotos() {
        const figures = Array.prototype.slice.call(els.newsEditorPhotos.querySelectorAll('[data-photo-index]'));
        const ordered = figures.map(function (figure) {
          return state.editorPhotos[Number(figure.dataset.photoIndex)];
        }).filter(Boolean);
        return ordered.length === state.editorPhotos.length ? ordered : null;
      }

      function finishPhotoDrag(event) {
        if (!photoDrag) return;
        if (event && event.pointerId !== undefined && event.pointerId !== photoDrag.pointerId) return;
        const active = photoDrag.active;
        const photo = photoDrag.photo;
        const pointerId = photoDrag.pointerId;
        photoDrag = null;
        document.body.classList.remove('is-photo-dragging');
        try { els.newsEditorPhotos.releasePointerCapture(pointerId); } catch (error) {}
        if (!active) return;
        if (photo) photo.classList.remove('is-dragging');
        const ordered = orderedEditorPhotos();
        if (ordered) state.editorPhotos = ordered;
        renderEditorPhotos();
      }

      els.newsEditorPhotos.addEventListener('pointerdown', function (event) {
        if (photoDrag) return;
        if (event.isPrimary === false) return;
        if (event.button !== undefined && event.button !== 0) return;
        if (event.target.closest('button')) return;
        const photo = event.target.closest('[data-photo-index]');
        if (!photo) return;
        photoDrag = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          photo: photo,
          active: false
        };
      });

      els.newsEditorPhotos.addEventListener('pointermove', function (event) {
        if (!photoDrag || event.pointerId !== photoDrag.pointerId) return;
        if (!photoDrag.active) {
          const dx = event.clientX - photoDrag.startX;
          const dy = event.clientY - photoDrag.startY;
          if (Math.sqrt(dx * dx + dy * dy) < 5) return;
          photoDrag.active = true;
          photoDrag.photo.classList.add('is-dragging');
          document.body.classList.add('is-photo-dragging');
          try { els.newsEditorPhotos.setPointerCapture(event.pointerId); } catch (error) {}
        }
        event.preventDefault();
        const element = document.elementFromPoint(event.clientX, event.clientY);
        const target = element ? element.closest('[data-photo-index]') : null;
        if (!target || target === photoDrag.photo || !els.newsEditorPhotos.contains(target)) return;
        const rect = target.getBoundingClientRect();
        const after = event.clientX > rect.left + rect.width / 2;
        target.parentNode.insertBefore(photoDrag.photo, after ? target.nextSibling : target);
      }, { passive: false });

      els.newsEditorPhotos.addEventListener('pointerup', finishPhotoDrag);
      els.newsEditorPhotos.addEventListener('pointercancel', finishPhotoDrag);
      window.addEventListener('pointerup', finishPhotoDrag);
    }
    if (els.newsEditorMediaFiles) {
      els.newsEditorMediaFiles.addEventListener('change', function () { addEditorMedia(els.newsEditorMediaFiles.files); });
    }
    if (els.newsEditorMediaList) {
      els.newsEditorMediaList.addEventListener('click', function (event) {
        const remove = event.target.closest('[data-media-remove]');
        if (!remove) return;
        const index = Number(remove.dataset.mediaRemove);
        if (!Number.isInteger(index)) return;
        const item = state.editorMedia[index];
        if (!item) return;
        state.editorMedia.splice(index, 1);
        if (state.editorMediaNew.indexOf(item.id) !== -1) {
          state.editorMediaNew = state.editorMediaNew.filter(function (id) { return id !== item.id; });
          if (Media) Media.remove(item.id);
        } else if (state.editorMediaRemoved.indexOf(item.id) === -1) {
          state.editorMediaRemoved.push(item.id);
        }
        renderEditorMedia();
      });
    }
    if (els.callsignAddBtn) {
      els.callsignAddBtn.addEventListener('click', function () {
        if (isAdmin()) openMemberNew();
        else openCallsignEditor(null);
      });
    }

    if (els.callsignExportXlsx) {
      els.callsignExportXlsx.addEventListener('click', exportCallsignsXlsx);
    }
    if (els.callsignExportJson) {
      els.callsignExportJson.addEventListener('click', exportCallsignsJson);
    }
    if (els.callsignExportYaml) {
      els.callsignExportYaml.addEventListener('click', exportCallsignsYaml);
    }
    if (els.callsignEditToggle) {
      els.callsignEditToggle.addEventListener('click', function () { setCallsignEditMode(!state.callsignEditMode); });
    }
    if (els.callsignEditorForm) {
      els.callsignEditorForm.addEventListener('submit', handleCallsignEditorSubmit);
      els.callsignEditorForm.addEventListener('input', function () { clearFormError(els.callsignEditorError); });
    }
    if (els.callsignEditorSign) {
      els.callsignEditorSign.addEventListener('input', refreshCallsignEditorAccess);
    }
    if (els.callsignEditorEmail) {
      els.callsignEditorEmail.addEventListener('input', refreshCallsignEditorAccess);
    }
    if (els.callsignEditorAccessSave) {
      els.callsignEditorAccessSave.addEventListener('click', handleCallsignAccessSave);
    }

    $$('[data-records-tab]').forEach(function (tab) {
      tab.addEventListener('click', async function () {
        state.recordsTab = tab.dataset.recordsTab;
        renderRecords();
        if (state.recordsTab === 'users' && Store && Store.isRemote()) {
          try {
            await Store.refreshUsers();
            renderRecords();
          } catch (error) {
            showToast('Не удалось загрузить пользователей', error.message || 'Попробуйте ещё раз.');
          }
        }
      });
    });

    if (els.recordsSearch) {
      els.recordsSearch.addEventListener('input', function () {
        state.recordsQuery = els.recordsSearch.value;
        renderRecords();
      });
    }

    if (els.recordsAdd) {
      els.recordsAdd.addEventListener('click', function () {
        if (state.recordsTab === 'users') openCardsWithAccounts();
        else openRecordByKind(state.recordsTab, null);
      });
    }

    if (els.recordsList) {
      els.recordsList.addEventListener('click', function (event) {
        const userCard = event.target.closest('[data-user-card]');
        if (userCard) {
          openMemberVisitByEmail(userCard.dataset.userCard);
          return;
        }
        const userEdit = event.target.closest('[data-user-edit]');
        if (userEdit) {
          openUserEditor(userEdit.dataset.userEdit);
          return;
        }
        const edit = event.target.closest('[data-record-edit]');
        if (edit) {
          openRecordByKind(state.recordsTab, edit.dataset.recordEdit);
          return;
        }
        const remove = event.target.closest('[data-record-delete]');
        if (remove) deleteRecord(state.recordsTab, remove.dataset.recordDelete);
      });
      els.recordsList.addEventListener('change', async function (event) {
        const leaderToggle = event.target.closest('[data-user-leader]');
        const editorToggle = event.target.closest('[data-user-editor]');
        const toggle = leaderToggle || editorToggle;
        if (!toggle) return;
        const isLeaderToggle = Boolean(leaderToggle);
        try {
          const user = isLeaderToggle
            ? await Store.setLeader(toggle.dataset.userLeader, toggle.checked)
            : await Store.setEditor(toggle.dataset.userEditor, toggle.checked);
          if (isLeaderToggle) {
            syncCallsignRowsForAccount(user);
            if (currentView() === 'callsigns') initCallsigns();
          }
          showToast(
            isLeaderToggle
              ? (toggle.checked ? 'Руководитель назначен' : 'Руководитель снят')
              : (toggle.checked ? 'Редактор назначен' : 'Редактор снят'),
            (user.name || user.email) + (isLeaderToggle
              ? (toggle.checked ? ' теперь в руководстве клуба.' : ' больше не в руководстве клуба.')
              : (toggle.checked ? ' теперь может добавлять новости и позывные.' : ' больше не может добавлять записи.'))
          );
          renderRecords();
        } catch (error) {
          toggle.checked = !toggle.checked;
          showToast('Не удалось изменить права', error.message || 'Попробуйте ещё раз.');
        }
      });
    }

    if (els.recordEditorForm) {
      els.recordEditorForm.addEventListener('submit', handleRecordEditorSubmit);
      els.recordEditorForm.addEventListener('input', function () { clearFormError(els.recordEditorError); });
    }

    if (els.profileEmailForm) {
      els.profileEmailForm.addEventListener('submit', handleProfileEmailSubmit);
      els.profileEmailForm.addEventListener('input', function () { clearFormError(els.profileEmailError); });
    }
    if (els.profilePasswordForm) {
      els.profilePasswordForm.addEventListener('submit', handleProfilePasswordSubmit);
      els.profilePasswordForm.addEventListener('input', function () { clearFormError(els.profilePasswordError); });
    }

    if (els.profilePhotoUpload) els.profilePhotoUpload.addEventListener('click', handleProfilePhotoPick);
    if (els.profilePhotoInput) els.profilePhotoInput.addEventListener('change', handleProfilePhotoChange);
    if (els.profilePhotoRemove) els.profilePhotoRemove.addEventListener('click', handleProfilePhotoRemove);

    if (els.registeredOpen) {
      els.registeredOpen.addEventListener('click', openRegistered);
    }
    if (els.securityOpen) {
      els.securityOpen.addEventListener('click', function () {
        closeUserDropdown();
        if (window.DivizionSecurity) window.DivizionSecurity.open();
      });
    }
    if (els.registeredSearch) {
      els.registeredSearch.addEventListener('input', function () {
        state.registeredQuery = els.registeredSearch.value;
        renderRegistered();
      });
    }
    if (els.registeredShowCards) {
      els.registeredShowCards.addEventListener('click', openCardsWithAccounts);
    }
    if (els.registeredAddBtn) {
      els.registeredAddBtn.addEventListener('click', function () { openMemberNew(); });
    }
    if (els.memberNewForm) {
      els.memberNewForm.addEventListener('submit', handleMemberNewSubmit);
      els.memberNewForm.addEventListener('input', function () { clearFormError(els.memberNewError); });
    }
    if (els.memberNewLeader) {
      els.memberNewLeader.addEventListener('change', syncMemberChatRoleRoom);
    }
    if (els.memberNewChatRooms) {
      els.memberNewChatRooms.addEventListener('change', function () {
        els.memberNewChatRooms.dataset.touched = '1';
      });
    }
    if (els.memberNewResetBtn) {
      els.memberNewResetBtn.addEventListener('click', handleMemberNewReset);
    }
    if (els.memberNewEmail && els.memberNewLogin) {
      els.memberNewEmail.addEventListener('input', function () {
        els.memberNewLogin.value = els.memberNewEmail.value.trim().toLowerCase();
      });
    }
    if (els.memberNewPhotoBtn && els.memberNewPhoto) {
      els.memberNewPhotoBtn.addEventListener('click', function () {
        els.memberNewPhoto.click();
      });
      els.memberNewPhoto.addEventListener('change', async function () {
        const file = els.memberNewPhoto.files && els.memberNewPhoto.files[0];
        els.memberNewPhoto.value = '';
        if (!file) return;
        if (els.memberNewPhotoHint) els.memberNewPhotoHint.textContent = 'Готовим фото: обрезаем и сжимаем…';
        try {
          const prepared = await Store.prepareCardPhoto(file);
          memberNewPhotoBlob = prepared.blob;
          memberNewPhotoRemoved = false;
          memberNewSetPhoto(prepared.dataUrl);
          if (els.memberNewPhotoHint) {
            els.memberNewPhotoHint.textContent = 'Готово: 200×200, ' + Math.max(1, Math.round(prepared.size / 1024)) + ' КБ.';
          }
        } catch (error) {
          if (els.memberNewPhotoHint) {
            els.memberNewPhotoHint.textContent = 'JPEG, PNG или WebP. Квадрат 200×200, не больше 150 КБ.';
          }
          showFormError(els.memberNewError, error.message || 'Не удалось подготовить фото.');
        }
      });
    }
    if (els.memberNewPhotoRemove) {
      els.memberNewPhotoRemove.addEventListener('click', function () {
        memberNewPhotoBlob = null;
        memberNewPhotoRemoved = true;
        memberNewSetPhoto('');
        if (els.memberNewPhotoHint) els.memberNewPhotoHint.textContent = 'Фото будет удалено после сохранения.';
        clearFormError(els.memberNewError);
      });
    }
    if (els.memberNewExpand) {
      els.memberNewExpand.addEventListener('click', function () {
        memberNewSetFullscreen(!els.memberNewModal.classList.contains('is-fullscreen'));
      });
    }
     
    if (els.memberNewPassword) {
      els.memberNewPassword.addEventListener('focus', function () {
        if (this.dataset.masked === '1') this.select();
      });
      els.memberNewPassword.addEventListener('input', function () {
        if (this.dataset.masked === '1' && this.value !== MEMBER_NEW_PASSWORD_MASK) {
          delete this.dataset.masked;
          this.classList.remove('is-masked');
        }
      });
    }
    if (els.memberNewAgain) {
      els.memberNewAgain.addEventListener('click', function () {
        resetMemberNewForm({});
        const node = document.querySelector('#member-new-callsign');
        if (node) node.focus({ preventScroll: true });
      });
    }
    if (els.memberNewVisit) {
      els.memberNewVisit.addEventListener('click', function () {
        const key = String(els.memberNewVisit.dataset.visitKey || '').trim();
        if (!key) return;
        openMemberVisitByEmail(key);
      });
    }
    if (els.memberNewDelete) {
      els.memberNewDelete.addEventListener('click', handleMemberNewDelete);
    }
    if (els.memberNewOpenRegistry) {
      els.memberNewOpenRegistry.addEventListener('click', showMemberNewInRegistry);
    }
    if (els.registeredList) {
      els.registeredList.addEventListener('click', function (event) {
        const cardButton = event.target.closest('[data-registered-card]');
        if (cardButton) {
          openMemberVisitByEmail(cardButton.dataset.registeredCard);
          return;
        }
        const edit = event.target.closest('[data-registered-edit]');
        if (edit) {
          openUserEditor(edit.dataset.registeredEdit);
          return;
        }
        const remove = event.target.closest('[data-registered-delete]');
        if (remove) deleteRegistered(remove.dataset.registeredDelete);
      });
      els.registeredList.addEventListener('change', handleRegisteredToggle);
    }

    if (els.recordEditorDelete) {
      els.recordEditorDelete.addEventListener('click', async function () {
        const kind = state.recordEditorKind;
        const id = state.recordEditorId;
        if (!kind || !id) return;
        const removed = await deleteRecord(kind, id);
        if (removed && els.recordEditorModal && !els.recordEditorModal.hidden) {
          hideOverlay(els.recordEditorModal);
        }
      });
    }

    if (els.userEditorForm) {
      els.userEditorForm.addEventListener('submit', handleUserEditorSubmit);
      els.userEditorForm.addEventListener('input', function () { clearFormError(els.userEditorError); });
    }

    if (els.userEditorCallsign) {
      els.userEditorCallsign.addEventListener('input', suggestUserLogin);
    }
    if (els.userEditorEmail) {
      els.userEditorEmail.addEventListener('input', suggestUserLogin);
    }
    if (els.userEditorLogin) {
      els.userEditorLogin.addEventListener('input', function () {
        els.userEditorLogin.dataset.auto = '0';
      });
    }
    if (els.userEditorAdmin) {
      els.userEditorAdmin.addEventListener('change', function () {
        suggestUserLogin();
        updateUserRoleMode();
      });
    }
    [els.userEditorLeader, els.userEditorEditor].forEach(function (box) {
      if (box) box.addEventListener('change', updateUserRoleMode);
    });
    if (els.userEditorBio) {
      els.userEditorBio.addEventListener('input', updateUserBioCounter);
    }

    if (els.userEditorCard) {
      els.userEditorCard.addEventListener('click', function () {
        if (state.userEditorEmail) openMemberVisitByEmail(state.userEditorEmail);
      });
    }

    if (els.cardEditorForm) {
      els.cardEditorForm.addEventListener('submit', handleCardEditorSubmit);
      els.cardEditorForm.addEventListener('input', function () { clearFormError(els.cardEditorError); });
    }

    if (els.cardEditorBio) {
      els.cardEditorBio.addEventListener('input', updateCardBioCounter);
    }

    if (els.cardEditorPhoto) {
      els.cardEditorPhoto.addEventListener('change', handleCardPhotoPick);
    }

    if (els.cardEditorPhotoRemove) {
      els.cardEditorPhotoRemove.addEventListener('click', removeCardEditorPhoto);
    }

    if (els.cardEditorDelete) {
      els.cardEditorDelete.addEventListener('click', handleCardEditorDelete);
    }

    if (els.usersBack) {
      els.usersBack.addEventListener('click', function () {
        if (cardSlugFromHash()) window.location.hash = 'users';
      });
    }

    if (els.usersSearch) {
      els.usersSearch.addEventListener('input', function () {
        state.cardQuery = els.usersSearch.value;
        if (els.usersSearchReset) els.usersSearchReset.hidden = !state.cardQuery.trim();
        window.clearTimeout(cardSearchTimer);
        cardSearchTimer = window.setTimeout(function () {
          if (!cardSlugFromHash()) renderCardCatalog();
        }, 160);
      });
      els.usersSearch.addEventListener('keydown', function (event) {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        resetCardSearch();
      });
    }

    if (els.usersSearchReset) {
      els.usersSearchReset.addEventListener('click', function () {
        resetCardSearch();
      });
    }

    if (els.usersAccountFilter) {
      els.usersAccountFilter.addEventListener('click', function () {
        if (!isAdmin()) return;
        state.cardAccountOnly = !state.cardAccountOnly;
        if (!cardSlugFromHash()) renderCardCatalog();
      });
    }

    if (els.usersAccountReset) {
      els.usersAccountReset.addEventListener('click', function () {
        state.cardAccountOnly = false;
        if (!cardSlugFromHash()) renderCardCatalog();
      });
    }

    if (els.userEditorDelete) {
      els.userEditorDelete.addEventListener('click', async function () {
        const email = state.userEditorEmail;
        if (!email || !Store) return;
        const user = recordsItems('users').find(function (item) { return item.email === email; });
        const title = user ? (user.name || user.email) : email;
        if (!window.confirm('Удалить пользователя «' + title + '»? Он больше не сможет войти на сайт.')) return;
        try {
          await Store.removeUser(email);
          hideOverlay(els.userEditorModal);
          state.userEditorEmail = null;
          renderRecords();
          renderRegistered();
          showToast('Пользователь удалён', title);
        } catch (error) {
          showFormError(els.userEditorError, error.message || 'Не удалось удалить пользователя.');
        }
      });
    }

    if (els.newsEditorDelete) {
      els.newsEditorDelete.addEventListener('click', async function () {
        const id = state.editorArticleId;
        if (!id) return;
        if (!await deleteRecord('news', id)) return;
        state.editorSaving = true;
        hideOverlay(els.newsEditorModal);
        state.editorSaving = false;
      });
    }

    $$('[data-toggle-password]').forEach(function (button) {
      button.addEventListener('click', function () {
        const input = document.getElementById(button.dataset.togglePassword);
        if (!input) return;
        const visible = input.type === 'text';
        input.type = visible ? 'password' : 'text';
        button.textContent = visible ? 'Показать' : 'Скрыть';
      });
    });

    const newsSection = $('#news');
    newsSection.addEventListener('click', function (event) {
      const edit = event.target.closest('[data-edit-news]');
      if (edit) {
        event.preventDefault();
        event.stopPropagation();
        openNewsEditor(edit.dataset.editNews);
        return;
      }
      const like = event.target.closest('[data-like]');
      if (like) {
        event.preventDefault();
        event.stopPropagation();
        handleLike(like.dataset.like);
        return;
      }
      const save = event.target.closest('[data-save]');
      if (save) {
        event.preventDefault();
        event.stopPropagation();
        handleSave(save.dataset.save);
        return;
      }
      const card = event.target.closest('[data-article-id]');
      if (card) openArticle(card.dataset.articleId);
    });

    $$('#news .chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        state.filter = chip.dataset.filter;
        $$('#news .chip').forEach(function (item) {
          const active = item === chip;
          item.classList.toggle('is-active', active);
          item.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        renderNews();
      });
    });

    if (els.newsMoreBtn) {
      els.newsMoreBtn.addEventListener('click', function () { appendNewsBatch(NEWS_BATCH); });
      setupNewsMore();
    }

    let searchTimer = 0;
    els.newsSearch.addEventListener('input', function () {
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(function () {
        state.query = els.newsSearch.value;
        renderNews();
      }, 140);
    });

    els.newsReset.addEventListener('click', function () {
      state.filter = 'all';
      state.query = '';
      els.newsSearch.value = '';
      $$('#news .chip').forEach(function (chip) {
        const active = chip.dataset.filter === 'all';
        chip.classList.toggle('is-active', active);
        chip.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      renderNews();
    });

    $$('[data-call-tab]').forEach(function (tab) {
      tab.addEventListener('click', function () { setCallsignTab(tab.dataset.callTab); });
      tab.addEventListener('keydown', handleCallsignTabKey);
    });

    $$('.callsign-sort-btn').forEach(function (button) {
      button.addEventListener('click', function () { setCallsignSort(button.dataset.sort); });
    });

    if (els.callsignSort) {
      els.callsignSort.addEventListener('change', function () {
        const value = els.callsignSort.value;
        if (value === 'source') {
          setCallsignSort('');
          return;
        }
        const parts = value.split('-');
        setCallsignSort(parts[0], parts[1]);
      });
    }

    if (els.callsignSearch) {
      let callsignTimer = 0;
      els.callsignSearch.addEventListener('input', function () {
        window.clearTimeout(callsignTimer);
        callsignTimer = window.setTimeout(function () {
          state.callsignQuery = els.callsignSearch.value;
          renderCallsigns();
        }, 120);
      });
    }

    if (els.callsignReset) {
      els.callsignReset.addEventListener('click', function () {
        state.callsignQuery = '';
        els.callsignSearch.value = '';
        renderCallsigns();
        els.callsignSearch.focus();
      });
    }

    if (els.callsignBody) {
      els.callsignBody.addEventListener('click', function (event) {
        const save = event.target.closest('[data-inline-save]');
        if (save) {
          event.preventDefault();
          saveCallsignInline(save.dataset.inlineSave, save.closest('tr'));
          return;
        }
        const cancel = event.target.closest('[data-inline-cancel]');
        if (cancel) {
          event.preventDefault();
          renderCallsigns();
          return;
        }
        const visit = event.target.closest('[data-visit-link]');
        if (visit) {
          event.preventDefault();
          const row = visit.closest('tr');
          const item = row ? findCallsign(row.dataset.callId) : null;
          openVisitModal(
            visit.getAttribute('href'),
            visit.dataset.visitLabel || '',
            item ? callsignCardFor(item) : null
          );
          return;
        }
        const rightsCreate = event.target.closest('[data-rights-create]');
        if (rightsCreate) {
          event.preventDefault();
          openMemberEditorFromRegistry(rightsCreate.dataset.rightsCreate, true);
          return;
        }
        const member = event.target.closest('[data-member-edit]');
        if (member) {
          event.preventDefault();
          openMemberEditorFromRegistry(member.dataset.memberEdit);
          return;
        }
        

        const rowTarget = event.target.closest('tr[data-member-row]');
        if (rowTarget && !event.target.closest('a, button, input, select, textarea, label')) {
          event.preventDefault();
          openMemberEditorFromRegistry(rowTarget.dataset.memberRow);
          return;
        }
        const edit = event.target.closest('[data-edit-call]');
        if (!edit) return;
        if (openCallsignCardEditor(edit.dataset.editCall)) return;
        openCallsignEditor(edit.dataset.editCall);
      });
       
      els.callsignBody.addEventListener('change', function (event) {
        const toggle = event.target.closest('[data-right-toggle]');
        if (toggle) toggleCallsignRight(toggle);
      });
       
      els.callsignBody.addEventListener('keydown', function (event) {
        const input = event.target.closest('[data-inline-field]');
        if (!input) {
          const row = event.target.closest('tr[data-member-row]');
          if (row && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            openMemberEditorFromRegistry(row.dataset.memberRow);
          }
          return;
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          const row = input.closest('tr');
          if (row) saveCallsignInline(row.dataset.callId, row);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          renderCallsigns();
        }
      });
    }

    els.eventsGrid.addEventListener('click', function (event) {
      const edit = event.target.closest('[data-edit-event]');
      if (edit) {
        event.preventDefault();
        openRecordEditor('events', edit.dataset.editEvent);
        return;
      }
      const button = event.target.closest('[data-rsvp]');
      if (button) handleRsvp(button.dataset.rsvp);
    });

    els.articleModal.addEventListener('click', function (event) {
      const galleryItem = event.target.closest('.gallery-item');
      if (galleryItem) {
        event.preventDefault();
        openPhotoLightbox(
          galleryItem.getAttribute('data-gallery-src') || galleryItem.getAttribute('href') || '',
          Number(galleryItem.getAttribute('data-gallery-index'))
        );
        return;
      }
      const audio = event.target.closest('[data-audio-open]');
      if (audio) {
        const url = audio.getAttribute('data-media-resolved') || audio.getAttribute('data-media-url') || '';
        if (!url) return;
        openAudioMini({
          name: audio.getAttribute('data-audio-name') || 'Аудио',
          size: Number(audio.getAttribute('data-audio-size')) || 0,
          url: url
        }, true);
        return;
      }
      const edit = event.target.closest('[data-edit-news]');
      if (edit) return openNewsEditor(edit.dataset.editNews);
      const play = event.target.closest('[data-play-video]');
      if (play) {
        const box = play.closest('.article-video');
        const src = box ? box.getAttribute('data-video-src') : '';
        if (box && src) {
          box.innerHTML = '<iframe src="' + escapeHTML(src + '&autoplay=1') + '" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen title="Видео во ВКонтакте"></iframe>';
        }
        return;
      }
      const like = event.target.closest('[data-like]');
      if (like) return handleLike(like.dataset.like);
      const save = event.target.closest('[data-save]');
      if (save) return handleSave(save.dataset.save);
      const share = event.target.closest('[data-share]');
      if (share) return handleShare(share.dataset.share);
    });

    if (els.photoLightboxPrev) {
      els.photoLightboxPrev.addEventListener('click', function () { stepPhotoLightbox(-1); });
    }
    if (els.photoLightboxNext) {
      els.photoLightboxNext.addEventListener('click', function () { stepPhotoLightbox(1); });
    }

    if (els.audioMiniClose) els.audioMiniClose.addEventListener('click', closeAudioMini);
    if (els.audioMiniToggle) {
      els.audioMiniToggle.addEventListener('click', function () {
        const player = els.audioMiniPlayer;
        if (!player) return;
        if (player.paused) {
          const started = player.play();
          if (started && typeof started.catch === 'function') started.catch(function () {});
        } else {
          player.pause();
        }
      });
    }
    if (els.audioMiniSeek) {
      els.audioMiniSeek.addEventListener('input', function () {
        const player = els.audioMiniPlayer;
        const duration = player ? Number(player.duration) : 0;
        if (!player || !isFinite(duration) || duration <= 0) return;
        player.currentTime = ((Number(els.audioMiniSeek.value) || 0) / 1000) * duration;
        syncAudioMiniTime();
      });
    }
    if (els.audioMiniPlayer) {
      els.audioMiniPlayer.addEventListener('play', function () { setAudioMiniPlaying(true); });
      els.audioMiniPlayer.addEventListener('pause', function () { setAudioMiniPlaying(false); });
      els.audioMiniPlayer.addEventListener('ended', function () { setAudioMiniPlaying(false); syncAudioMiniTime(); });
      els.audioMiniPlayer.addEventListener('timeupdate', syncAudioMiniTime);
      els.audioMiniPlayer.addEventListener('loadedmetadata', syncAudioMiniTime);
      els.audioMiniPlayer.addEventListener('durationchange', syncAudioMiniTime);
    }

    

    document.addEventListener('dvz:card-photo-changed', function () {
      if (!state.user) return;
      refreshProfilePhoto();
      if (currentView() === 'users') renderCards();
    });

    document.addEventListener('click', function (event) {
      const cardShare = event.target.closest('[data-card-share]');
      if (cardShare) {
        event.preventDefault();
        shareCardProfile(cardShownData);
        return;
      }

      const cardJpg = event.target.closest('[data-card-jpg]');
      if (cardJpg) {
        event.preventDefault();
        saveCardJpg(cardJpg);
        return;
      }

      const visitShare = event.target.closest('[data-visit-share]');
      if (visitShare) {
        event.preventDefault();
        shareVisitCard();
        return;
      }

      const close = event.target.closest('[data-close]');
      if (close) {
        const overlay = close.closest('.modal, .drawer');
        if (overlay) hideOverlay(overlay);
      }

      if (event.target.closest('[data-visit-close]')) {
        event.preventDefault();
        closeVisitModal();
      }

      const recordsTrigger = event.target.closest('[data-open-records]');
      if (recordsTrigger) {
        event.preventDefault();
        openRecords(recordsTrigger.dataset.openRecords || 'news');
      }

      const addRecordTrigger = event.target.closest('[data-add-record]');
      if (addRecordTrigger) {
        event.preventDefault();
        openRecordByKind(addRecordTrigger.dataset.addRecord, null);
      }

      const authTrigger = event.target.closest('[data-open-auth]');
      if (authTrigger) {
        event.preventDefault();
        setMobileMenu(false);
        if (state.user) {
          if (canManageRegistry()) openOwnMemberCard();
          else openProfile();
        } else openAuth('login');
      }

      const charterTrigger = event.target.closest('[data-open-charter]');
      if (charterTrigger) {
        event.preventDefault();
        showOverlay(els.charterModal, '.modal-close');
        window.requestAnimationFrame(function () {
          if (!els.charterShell) return;
          if (charterRead) return;
          els.charterShell.scrollTop = 0;
          if (!els.charterShell.clientHeight || els.charterShell.scrollHeight <= els.charterShell.clientHeight + 32) {
            markCharterRead();
          }
        });
      }
      const logout = event.target.closest('[data-logout]');
      if (logout) {
        event.preventDefault();
        closeUserDropdown();
        Store.logout();
        showToast('Вы вышли из аккаунта', 'Сессия завершена. Будем ждать снова.', 'info');
      }

      const profileTrigger = event.target.closest('[data-open-profile]');
      if (profileTrigger) {
        event.preventDefault();
        closeUserDropdown();
        

        if (canManageRegistry()) {
          openOwnMemberCard();
        } else {
          openProfile();
        }
      }

      const ownCardTrigger = event.target.closest('[data-open-card]');
      if (ownCardTrigger) {
        event.preventDefault();
        closeUserDropdown();
        openOwnMemberCard();
      }

      const profileCardTrigger = event.target.closest('[data-profile-card]');
      if (profileCardTrigger) {
        event.preventDefault();
        if (els.profileDrawer && !els.profileDrawer.hidden) hideOverlay(els.profileDrawer);
        openOwnMemberCard();
      }

      const cardVisitTrigger = event.target.closest('[data-card-visit]');
      if (cardVisitTrigger) {
        event.preventDefault();
        const visitSlug = String(cardVisitTrigger.dataset.cardVisit || '').trim();
        openVisitModal(
          cardVisitTrigger.getAttribute('href'),
          cardVisitTrigger.dataset.visitLabel || '',
          visitSlug ? cardCatalogBySlug[visitSlug] || null : null
        );
        return;
      }

      const cardEditTrigger = event.target.closest('[data-card-edit]');
      if (cardEditTrigger) {
        event.preventDefault();
        openCardEditor(cardEditTrigger.dataset.cardEdit);
      }

      const cardAddTrigger = event.target.closest('[data-card-add]');
      if (cardAddTrigger) {
        event.preventDefault();
        if (!isAdmin()) {
          openAuth('login');
        } else {
          state.cardAccountOnly = false;
          openMemberNew();
        }
      }

      const cardSearchReset = event.target.closest('[data-card-search-reset]');
      if (cardSearchReset) {
        event.preventDefault();
        resetCardSearch();
      }

      const cardAccountReset = event.target.closest('[data-card-account-reset]');
      if (cardAccountReset) {
        event.preventDefault();
        state.cardAccountOnly = false;
        renderCardCatalog();
      }

      const cardClose = event.target.closest('[data-card-close]');
      if (cardClose) {
        event.preventDefault();
        if (cardSlugFromHash()) window.location.hash = 'users';
      }

      const cardRetry = event.target.closest('[data-card-retry]');
      if (cardRetry) {
        event.preventDefault();
        renderCards();
      }

      if (!event.target.closest('.user-chip')) closeUserDropdown();
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        if (overlayStack.length) {
          event.preventDefault();
          closeTopOverlay();
          return;
        }
        if (!els.userDropdown.hidden) {
          event.preventDefault();
          closeUserDropdown();
          return;
        }
        if (!els.mobileNav.hidden) setMobileMenu(false);
        return;
      }
      if (els.photoLightbox && !els.photoLightbox.hidden && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault();
        stepPhotoLightbox(event.key === 'ArrowLeft' ? -1 : 1);
        return;
      }
      if (event.key === 'Tab') {
        trapFocus(event);
        return;
      }
      if ((event.key === 'Enter' || event.key === ' ') && event.target instanceof Element && event.target.matches('.news-card, .featured-card') && !event.target.closest('button')) {
        event.preventDefault();
        openArticle(event.target.dataset.articleId);
      }
    });
  }

   

  function openAuthFromHash() {
    const hash = window.location.hash;
    if (hash !== '#login' && hash !== '#profile') return;
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch (error) {   }
    if (hash === '#profile') openProfile();
    else openAuth('login');
  }

  async function init() {
    cacheElements();
    bindEvents();
    initTheme();
    els.currentYear.textContent = new Date().getFullYear();
    await Store.init();
    await Store.loadLikes();
    if (Content) await Content.init();
    state.user = Store.getUser();
    syncThemeForUser(state.user);
    applyRadioPrefs(state.user);
    Store.onChange(handleAuthChange);
    renderAuthState();
    if (state.user) refreshProfilePhoto();
    renderAdminUI();
    applyCharterGate();
    applyRemoteMode();
    renderNews();
    renderEvents();
    renderMuseumPreview();
    initCallsigns();
    initNavSections();
    applyView();
    observeReveals();
    updateScrollUI();
    scheduleHeaderFit();
    window.requestAnimationFrame(scheduleHeaderFit);
    if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
      document.fonts.ready.then(scheduleHeaderFit).catch(function () {   });
      document.fonts.ready.then(function () { fitCardCalls(document); }).catch(function () {   });
    }

    const match = String(window.location.hash).match(/^#article-(.+)$/);
    if (match) {
      const id = decodeURIComponent(match[1]);
      if (findArticle(id)) window.setTimeout(function () { openArticle(id); }, 120);
    }

    openAuthFromHash();
    window.addEventListener('hashchange', openAuthFromHash);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();


