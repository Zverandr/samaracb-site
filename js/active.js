 
(function () {
  'use strict';

  const Content = window.DivizionContent || null;
  const Store = window.DivizionStore || null;

  const container = document.getElementById('active-groups');
  const totalLabel = document.getElementById('active-total');
  const addButton = document.getElementById('active-add-btn');
  const addGroupButton = document.getElementById('active-add-group-btn');

  const editorModal = document.getElementById('active-editor');
  const editorForm = document.getElementById('active-editor-form');
  const editorHeading = document.getElementById('active-editor-heading');
  const editorGroup = document.getElementById('active-field-group');
  const editorRole = document.getElementById('active-field-role');
  const editorName = document.getElementById('active-field-name');
  const editorCall = document.getElementById('active-field-call');
  const editorSign = document.getElementById('active-field-sign');
  const editorEmail = document.getElementById('active-field-email');
  const editorLink = document.getElementById('active-field-link');
  const editorDelete = document.getElementById('active-editor-delete');
  const editorSubmit = document.getElementById('active-editor-submit');
  const editorError = document.getElementById('active-editor-error');
  const toastStack = document.getElementById('active-toast-stack');

  const editorPhotoPreview = document.getElementById('active-photo-preview');
  const editorPhotoInput = document.getElementById('active-photo-input');
  const editorPhotoPick = document.getElementById('active-photo-pick');
  const editorPhotoRemove = document.getElementById('active-photo-remove');
  const editorPhotoHint = document.getElementById('active-photo-hint');

  const ACTIVE_EXAMPLE_PHOTO = 'assets/card-example.png';

  const groupModal = document.getElementById('active-group-editor');
  const groupForm = document.getElementById('active-group-form');
  const groupHeading = document.getElementById('active-group-heading');
  const groupTitleInput = document.getElementById('active-group-title');
  const groupDelete = document.getElementById('active-group-delete');
  const groupError = document.getElementById('active-group-error');
  const groupHint = document.getElementById('active-group-hint');

  let isAdmin = false;
  let editorId = '';
  let editorPhoto = '';
  let groupId = '';
  let lastFocus = null;

  



  let registryCards = null;

  function normalizeCall(value) {
    return text(value).toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
  }

  function normalizeRadio(value) {
    return text(value).toUpperCase().replace(/\s+/g, '');
  }

  function normalizeMail(value) {
    return text(value).toLowerCase();
  }

  function buildRegistryMaps(cards) {
    const maps = { call: {}, radio: {}, mail: {} };
    (Array.isArray(cards) ? cards : []).forEach(function (card) {
      if (!card) return;
      const call = normalizeCall(card.callsign);
      const radio = normalizeRadio(card.radio);
      const mail = normalizeMail(card.mail || card.email);
      if (call && !maps.call[call]) maps.call[call] = card;
      if (radio && !maps.radio[radio]) maps.radio[radio] = card;
      if (mail && !maps.mail[mail]) maps.mail[mail] = card;
    });
    return maps;
  }

  function registryCardFor(item) {
    if (!registryCards || !item) return null;
    const radio = normalizeRadio(item.sign);
    if (radio && registryCards.radio[radio]) return registryCards.radio[radio];
    const call = normalizeCall(item.call);
    if (call && registryCards.call[call]) return registryCards.call[call];
    const mail = normalizeMail(item.email);
    if (mail && registryCards.mail[mail]) return registryCards.mail[mail];
    return null;
  }

  

  function personFor(item) {
    const reg = registryCardFor(item) || {};
    const ownRole = text(item.role);
    const roleFromRegistry = text(reg.position);
    return {
      id: item.id,
      link: item.link,
      name: text(item.name) || text(reg.name),
      call: text(item.call) || text(reg.callsign),
      sign: text(item.sign) || text(reg.radio),
      email: text(item.email) || text(reg.mail || reg.email),
      role: (!ownRole || normalizeCall(ownRole) === 'участник дивизиона')
        ? (roleFromRegistry || ownRole)
        : ownRole,
      photo: text(item.photo) || text(reg.photo)
    };
  }

  async function loadRegistryPhotos() {
    if (!Store) return;
    try {
      const loads = [];
      loads.push(typeof Store.listCards === 'function'
        ? Store.listCards().catch(function () { return []; })
        : Promise.resolve([]));
      loads.push(typeof Store.listMemberCards === 'function'
        ? Store.listMemberCards().catch(function () { return []; })
        : Promise.resolve([]));
      const lists = await Promise.all(loads);
       
      const maps = buildRegistryMaps((lists[0] || []).concat(lists[1] || []));
      if (Object.keys(maps.call).length || Object.keys(maps.radio).length) {
        registryCards = maps;
        render();
        if (editorModal && !editorModal.hidden) refreshEditorPhotoPreview();
      }
    } catch (error) {
       
    }
  }

  function escapeHTML(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeAttr(value) {
    return escapeHTML(value);
  }

  function text(value) {
    return String(value == null ? '' : value).trim();
  }

  function groups() {
    if (!Content || typeof Content.getActiveGroups !== 'function') return [];
    return Content.getActiveGroups() || [];
  }

  function people() {
    if (!Content || typeof Content.getActiveItems !== 'function') return [];
    return Content.getActiveItems() || [];
  }

  function groupOf(item) {
    return item && item.group ? String(item.group) : '';
  }

  function plural(count, one, few, many) {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
    return many;
  }

  function safeLink(value) {
    const link = text(value).replace(/^#?zhzl\//i, '').replace(/^#/, '');
    return /^[a-z0-9][a-z0-9-]*$/i.test(link) ? link : '';
  }

  function mailHref(email) {
    return 'mailto:' + text(email);
  }

  function photoSrc(value) {
    return text(value) || ACTIVE_EXAMPLE_PHOTO;
  }

  

  function photoMarkup(photo, name) {
    const source = text(photo);
    const label = source ? (text(name) || 'Фото участника') : 'Эмблема Дивизиона';
    const fallback = source
      ? ' onerror="this.onerror=null;this.src=\'' + ACTIVE_EXAMPLE_PHOTO + '\';this.classList.add(\'active-photo--example\');"'
      : '';
    return '<div class="active-photo-wrap">' +
      '<img class="active-photo' + (source ? '' : ' active-photo--example') + '" src="' + escapeAttr(photoSrc(source)) +
      '" alt="' + escapeAttr(label) + '" width="200" height="200" loading="lazy"' + fallback + '>' +
    '</div>';
  }

  function setEditorPhoto(value) {
    editorPhoto = text(value);
    refreshEditorPhotoPreview();
  }

  

  function refreshEditorPhotoPreview() {
    const item = editorId
      ? people().find(function (entry) { return entry.id === editorId; })
      : null;
    const person = item ? personFor(item) : null;
    const base = person ? person.photo : '';
    const own = text(editorPhoto);
    if (editorPhotoPreview) {
      editorPhotoPreview.innerHTML = photoMarkup(own || base, person ? person.name : '');
    }
    if (editorPhotoRemove) editorPhotoRemove.hidden = !own;
    if (editorPhotoHint) {
      editorPhotoHint.textContent = own || !base
        ? 'Квадратное фото 200×200. Без фото показывается эмблема Дивизиона.'
        : 'Фото взято из базы участника и уже показывается в «Активе». Загрузите своё, чтобы заменить.';
    }
  }

  function editButton(item) {
    const person = personFor(item);
    return '<button class="pencil-btn is-icon-only" type="button" data-edit-active="' + escapeAttr(item.id) + '"' +
        ' aria-label="Редактировать запись: ' + escapeAttr(person.name || 'без имени') + '" title="Редактировать">' +
        '<svg class="icon" aria-hidden="true"><use href="#i-edit"/></svg>' +
      '</button>';
  }

  function cardTools(item) {
    if (!isAdmin) return '';
    return '<div class="active-card-foot">' + editButton(item) + '</div>';
  }

  function cardMarkup(item) {
    const person = personFor(item);
    const name = escapeHTML(text(person.name) || 'Имя не указано');
    const call = text(person.call) ? ' <span class="active-call">«' + escapeHTML(person.call) + '»</span>' : '';
    const link = safeLink(item.link);
    const nameMarkup = link
      ? '<a class="active-name-link" href="#zhzl/' + escapeAttr(link) + '">' + name + call + '</a>'
      : name + call;
    const email = text(person.email);

    return '<article class="active-card">' +
      photoMarkup(person.photo, person.name) +
      '<span class="active-role">' + escapeHTML(text(person.role) || 'Роль не указана') + '</span>' +
      '<h4 class="active-name">' + nameMarkup + '</h4>' +
      (text(person.sign) ? '<span class="active-sign">' + escapeHTML(person.sign) + '</span>' : '') +
      (email ? '<a class="active-mail" href="' + escapeAttr(mailHref(email)) + '">' + escapeHTML(email) + '</a>' : '') +
      cardTools(item) +
    '</article>';
  }

  function groupMarkup(group, items) {
    const title = text(group.title) || 'Без названия';
    const headingId = 'active-group-' + String(group.id || '').replace(/[^a-z0-9_-]/gi, '-');
    const lead = group.lead ? ' active-group--lead' : '';
    const empty = !items.length;
    const tools = isAdmin
      ? '<div class="active-group-tools">' +
          '<button class="pencil-btn active-group-edit" type="button" data-edit-active-group="' + escapeAttr(group.id) + '"' +
            ' aria-label="Редактировать блок «' + escapeAttr(title) + '»" title="Редактировать блок">' +
            '<svg class="icon" aria-hidden="true"><use href="#i-edit"/></svg>' +
          '</button>' +
        '</div>'
      : '';

    return '<section class="active-group' + lead + ' reveal is-visible" aria-labelledby="' + escapeAttr(headingId) + '">' +
      '<div class="active-group-head">' +
        '<h3 class="active-group-title" id="' + escapeAttr(headingId) + '">' + escapeHTML(title) + '</h3>' +
        tools +
      '</div>' +
      (empty
        ? (isAdmin
          ? '<p class="active-empty">В блоке пока никого нет. Нажмите «Добавить запись», чтобы добавить участника.</p>'
          : '')
        : '<div class="active-grid">' + items.map(cardMarkup).join('') + '</div>') +
    '</section>';
  }

  



  function centerGrids() {
    if (!container) return;
    const grids = Array.prototype.slice.call(container.querySelectorAll('.active-grid'));
    if (!grids.length) return;
    const available = container.clientWidth;
    if (!available) return;

    const sample = container.querySelector('.active-group');
    const sampleStyle = sample ? getComputedStyle(sample) : null;
    const padX = sampleStyle
      ? parseFloat(sampleStyle.paddingLeft) + parseFloat(sampleStyle.paddingRight) +
        parseFloat(sampleStyle.borderLeftWidth) + parseFloat(sampleStyle.borderRightWidth)
      : 44;
    const gap = 12;
    const minCard = 240;
    const maxColumns = Math.max(1, Math.floor((available - padX + gap) / (minCard + gap)));
     
    const cardWidth = Math.floor(((available - padX - (maxColumns - 1) * gap) / maxColumns) * 100) / 100;

    grids.forEach(function (grid) {
      const cards = Array.prototype.slice.call(grid.querySelectorAll('.active-card'));
      if (!cards.length) return;
      const columns = Math.min(cards.length, maxColumns);
      const group = grid.closest('.active-group');
      if (group) {
        

        group.style.width = Math.ceil(padX + columns * cardWidth + (columns - 1) * gap) + 'px';
      }
      grid.style.display = 'flex';
      grid.style.flexWrap = 'wrap';
      grid.style.justifyContent = 'center';
      grid.style.alignItems = 'stretch';
      cards.forEach(function (card) {
        card.style.flex = '0 0 ' + cardWidth + 'px';
        card.style.maxWidth = '100%';
      });
    });
  }

   
  function equalizeCards() {
    if (!container) return;
    const cards = Array.prototype.slice.call(container.querySelectorAll('.active-card'));
    if (!cards.length) return;
    cards.forEach(function (card) { card.style.minHeight = ''; });
    let tallest = 0;
    cards.forEach(function (card) {
      if (card.offsetParent === null) return;
      tallest = Math.max(tallest, card.offsetHeight);
    });
    if (!tallest) return;
    cards.forEach(function (card) { card.style.minHeight = tallest + 'px'; });
  }

  function layoutCards() {
    centerGrids();
    equalizeCards();
  }

  function render() {
    if (!container) return;
    const list = groups();
    const entries = people();
    const visible = list.filter(function (group) {
      if (isAdmin) return true;
      return entries.some(function (item) { return groupOf(item) === group.id; });
    });

    container.innerHTML = visible.length
      ? visible.map(function (group) {
        return groupMarkup(group, entries.filter(function (item) { return groupOf(item) === group.id; }));
      }).join('')
      : '<div class="active-empty active-empty--page">' +
          '<svg class="icon icon--xl" aria-hidden="true"><use href="#i-users"/></svg>' +
          '<h3>В разделе «Актив» пока никого нет</h3>' +
          '<p>Администратор может добавить первый блок кнопкой «Добавить блок».</p>' +
        '</div>';

    if (totalLabel) {
      const groupCount = visible.length;
      const peopleCount = entries.filter(function (item) {
        return visible.some(function (group) { return group.id === groupOf(item); });
      }).length;
      const parts = [];
      if (peopleCount) parts.push(peopleCount + ' ' + plural(peopleCount, 'человек', 'человека', 'человек'));
      if (groupCount) parts.push(groupCount + ' ' + plural(groupCount, 'блок', 'блока', 'блоков'));
      totalLabel.textContent = parts.length ? parts.join(' · ') : 'Команда клуба';
    }

    layoutCards();
  }

   

  function setError(node, message) {
    if (!node) return;
    node.textContent = message || '';
    node.hidden = !message;
  }

  function syncScrollLock() {
    const open = Boolean(
      (editorModal && !editorModal.hidden) ||
      (groupModal && !groupModal.hidden)
    );
    document.body.classList.toggle('no-scroll', open);
  }

  function fillGroupSelect(selected) {
    if (!editorGroup) return;
    const list = groups();
    const value = selected || (list[0] ? list[0].id : '');
    editorGroup.innerHTML = list.map(function (group) {
      return '<option value="' + escapeAttr(group.id) + '"' + (group.id === value ? ' selected' : '') + '>' +
        escapeHTML(group.title) + '</option>';
    }).join('');
  }

  function fillLinkSelect(selected) {
    if (!editorLink) return;
    const list = Content && typeof Content.getZhzl === 'function' ? (Content.getZhzl() || []) : [];
    const value = safeLink(selected);
    editorLink.innerHTML = '<option value="">— нет —</option>' + list.map(function (person) {
      const label = text(person.name) + (text(person.call) ? ' «' + text(person.call) + '»' : '');
      return '<option value="' + escapeAttr(person.id) + '"' + (person.id === value ? ' selected' : '') + '>' +
        escapeHTML(label) + '</option>';
    }).join('');
  }

  function openEditor(id) {
    if (!isAdmin || !editorModal) return;
    const list = groups();
    if (!list.length) {
      openGroupEditor('');
      showToast('Сначала создайте блок', 'Добавьте блок, а затем участника.');
      return;
    }

    const item = id ? people().find(function (entry) { return entry.id === id; }) : null;
    if (id && !item) return;

    editorId = item ? item.id : '';
    lastFocus = document.activeElement;
    fillGroupSelect(item ? item.group : '');
    fillLinkSelect(item ? item.link : '');

    const person = item ? personFor(item) : null;
    if (editorRole) editorRole.value = person ? person.role || '' : '';
    if (editorName) editorName.value = person ? person.name || '' : '';
    if (editorCall) editorCall.value = person ? person.call || '' : '';
    if (editorSign) editorSign.value = person ? person.sign || '' : '';
    if (editorEmail) editorEmail.value = person ? person.email || '' : '';
    setEditorPhoto(item ? item.photo : '');

    if (editorHeading) editorHeading.textContent = item ? 'Редактировать запись' : 'Добавить запись';
    if (editorDelete) editorDelete.hidden = !item;
    if (editorSubmit) editorSubmit.disabled = false;
    setError(editorError, '');

    editorModal.hidden = false;
    syncScrollLock();
    window.setTimeout(function () {
      if (editorRole) editorRole.focus({ preventScroll: true });
    }, 40);
  }

  function closeEditor() {
    if (!editorModal || editorModal.hidden) return;
    editorModal.hidden = true;
    editorId = '';
    setError(editorError, '');
    syncScrollLock();
    if (lastFocus && document.contains(lastFocus)) {
      window.setTimeout(function () { lastFocus.focus({ preventScroll: true }); }, 30);
    }
  }

  function readEditor() {
    return {
      group: editorGroup ? editorGroup.value : '',
      role: editorRole ? editorRole.value : '',
      name: editorName ? editorName.value : '',
      call: editorCall ? editorCall.value : '',
      sign: editorSign ? editorSign.value : '',
      email: editorEmail ? editorEmail.value : '',
      link: editorLink ? editorLink.value : '',
      photo: editorPhoto
    };
  }

  function callName(raw) {
    return text(raw).replace(/^[«"“'`]+/, '').replace(/[»"”'`]+$/, '').trim();
  }

  function buildPatch(read) {
    const group = text(read.group);
    if (!group || !groups().some(function (entry) { return entry.id === group; })) {
      throw new Error('Выберите блок для записи.');
    }
    const role = text(read.role).replace(/\s+/g, ' ');
    if (role.length < 2) throw new Error('Укажите должность или роль.');
    const name = text(read.name).replace(/\s+/g, ' ');
    if (name.length < 1) throw new Error('Укажите имя.');
    const email = text(read.email);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('Проверьте адрес почты: похоже, в нём опечатка.');
    }
    return {
      group: group,
      role: role,
      name: name,
      call: callName(read.call),
      sign: text(read.sign).replace(/\s+/g, ' '),
      email: email,
      link: safeLink(read.link),
      photo: text(read.photo)
    };
  }

  function saveEditor(event) {
    event.preventDefault();
    if (!isAdmin || !Content) return;
    setError(editorError, '');
    const isEdit = Boolean(editorId);
    try {
      const patch = buildPatch(readEditor());
      Content.saveActivePerson(patch, editorId || undefined);
      render();
      closeEditor();
      showToast(isEdit ? 'Запись обновлена' : 'Запись добавлена', patch.name + (patch.call ? ' «' + patch.call + '»' : ''));
    } catch (error) {
      setError(editorError, error && error.message ? error.message : 'Не удалось сохранить запись.');
    }
  }

  function deleteRecord() {
    if (!isAdmin || !Content || !editorId) return;
    const item = people().find(function (entry) { return entry.id === editorId; });
    if (!item) return;
    const name = text(item.name) || 'эту запись';
    if (!window.confirm('Удалить «' + name + '» из раздела «Актив»? Запись исчезнет в этом браузере.')) return;
    Content.removeActivePerson(item.id);
    render();
    closeEditor();
    showToast('Запись удалена', name);
  }

   

  function openGroupEditor(id) {
    if (!isAdmin || !groupModal) return;
    const group = id ? groups().find(function (entry) { return entry.id === id; }) : null;
    if (id && !group) return;

    groupId = group ? group.id : '';
    lastFocus = document.activeElement;
    if (groupHeading) groupHeading.textContent = group ? 'Редактировать блок' : 'Новый блок';
    if (groupTitleInput) groupTitleInput.value = group ? group.title || '' : '';

    const used = group ? people().filter(function (item) { return groupOf(item) === group.id; }).length : 0;
    if (groupDelete) {
      groupDelete.hidden = !group;
      groupDelete.disabled = used > 0;
      groupDelete.title = used > 0 ? 'Сначала перенесите или удалите записи блока' : 'Удалить блок';
    }
    if (groupHint) {
      groupHint.textContent = used > 0
        ? 'В блоке ' + used + ' ' + plural(used, 'запись', 'записи', 'записей') + '. Удалить можно только пустой блок.'
        : 'Название блока стоит над карточками участников.';
    }

    setError(groupError, '');
    groupModal.hidden = false;
    syncScrollLock();
    window.setTimeout(function () {
      if (groupTitleInput) groupTitleInput.focus({ preventScroll: true });
    }, 40);
  }

  function closeGroupEditor() {
    if (!groupModal || groupModal.hidden) return;
    groupModal.hidden = true;
    groupId = '';
    setError(groupError, '');
    syncScrollLock();
    if (lastFocus && document.contains(lastFocus)) {
      window.setTimeout(function () { lastFocus.focus({ preventScroll: true }); }, 30);
    }
  }

  function saveGroup(event) {
    event.preventDefault();
    if (!isAdmin || !Content) return;
    setError(groupError, '');
    const title = groupTitleInput ? groupTitleInput.value.replace(/\s+/g, ' ').trim() : '';
    if (title.length < 2) {
      setError(groupError, 'Укажите название блока — хотя бы два символа.');
      if (groupTitleInput) groupTitleInput.focus();
      return;
    }
    const isEdit = Boolean(groupId);
    try {
      Content.saveActiveGroup({ title: title }, groupId || undefined);
      render();
      closeGroupEditor();
      showToast(isEdit ? 'Блок переименован' : 'Блок добавлен', title);
    } catch (error) {
      setError(groupError, error && error.message ? error.message : 'Не удалось сохранить блок.');
    }
  }

  function deleteGroup() {
    if (!isAdmin || !Content || !groupId) return;
    const group = groups().find(function (entry) { return entry.id === groupId; });
    if (!group) return;
    if (!window.confirm('Удалить блок «' + group.title + '»?')) return;
    try {
      Content.removeActiveGroup(group.id);
      render();
      closeGroupEditor();
      showToast('Блок удалён', group.title);
    } catch (error) {
      setError(groupError, error && error.message ? error.message : 'Не удалось удалить блок.');
    }
  }

   

  function showToast(title, message) {
    if (!toastStack) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML = '<span class="toast-icon"><svg class="icon" aria-hidden="true"><use href="#i-check"/></svg></span>' +
      '<div><strong>' + escapeHTML(title) + '</strong>' +
      (message ? '<span>' + escapeHTML(message) + '</span>' : '') + '</div>';
    toastStack.appendChild(toast);
    window.setTimeout(function () {
      toast.classList.add('is-leaving');
      window.setTimeout(function () { toast.remove(); }, 260);
    }, 3200);
  }

  function setAdmin(value) {
    const next = Boolean(value);
    if (next === isAdmin) return;
    isAdmin = next;
    if (addButton) addButton.hidden = !isAdmin;
    if (addGroupButton) addGroupButton.hidden = !isAdmin;
    if (!isAdmin) {
      closeEditor();
      closeGroupEditor();
    }
    render();
  }

   

  if (editorForm) editorForm.addEventListener('submit', saveEditor);
  if (editorDelete) editorDelete.addEventListener('click', deleteRecord);

  if (editorPhotoPick && editorPhotoInput) {
    editorPhotoPick.addEventListener('click', function () { editorPhotoInput.click(); });
  }
  if (editorPhotoInput) {
    editorPhotoInput.addEventListener('change', async function () {
      const file = editorPhotoInput.files && editorPhotoInput.files[0];
      editorPhotoInput.value = '';
      if (!file) return;
      if (!Store || typeof Store.prepareCardPhoto !== 'function') {
        setError(editorError, 'Браузер не может обработать фото.');
        return;
      }
      setError(editorError, '');
      try {
        const prepared = await Store.prepareCardPhoto(file);
        setEditorPhoto(prepared.dataUrl);
      } catch (error) {
        setError(editorError, error && error.message ? error.message : 'Не удалось подготовить фото.');
      }
    });
  }
  if (editorPhotoRemove) {
    editorPhotoRemove.addEventListener('click', function () { setEditorPhoto(''); });
  }
  if (addButton) addButton.addEventListener('click', function () { openEditor(''); });

  if (groupForm) groupForm.addEventListener('submit', saveGroup);
  if (groupDelete) groupDelete.addEventListener('click', deleteGroup);
  if (addGroupButton) addGroupButton.addEventListener('click', function () { openGroupEditor(''); });

  if (editorModal) {
    editorModal.addEventListener('click', function (event) {
      if (event.target.closest('[data-active-close]')) {
        event.preventDefault();
        closeEditor();
      }
    });
  }

  if (groupModal) {
    groupModal.addEventListener('click', function (event) {
      if (event.target.closest('[data-active-group-close]')) {
        event.preventDefault();
        closeGroupEditor();
      }
    });
  }

  document.addEventListener('click', function (event) {
    const edit = event.target.closest('[data-edit-active]');
    if (edit) {
      event.preventDefault();
      openEditor(edit.getAttribute('data-edit-active'));
      return;
    }
    const editGroup = event.target.closest('[data-edit-active-group]');
    if (editGroup) {
      event.preventDefault();
      openGroupEditor(editGroup.getAttribute('data-edit-active-group'));
    }
  });

  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    if (groupModal && !groupModal.hidden) closeGroupEditor();
    else if (editorModal && !editorModal.hidden) closeEditor();
  });

   

  let equalizeTimer = 0;
  window.addEventListener('resize', function () {
    window.clearTimeout(equalizeTimer);
    equalizeTimer = window.setTimeout(layoutCards, 120);
  });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(layoutCards).catch(function () {   });
  }

  render();
  if (addButton) addButton.hidden = true;
  if (addGroupButton) addGroupButton.hidden = true;

  window.addEventListener('hashchange', function () {
    if (String(window.location.hash).indexOf('#active') !== 0) return;
    render();
  });

  if (Store) {
    const current = typeof Store.getUser === 'function' ? Store.getUser() : null;
    if (current) setAdmin(current.isAdmin);
    if (typeof Store.init === 'function') {
      Store.init().then(function (user) {
        setAdmin(user && user.isAdmin);
        loadRegistryPhotos();
      }).catch(function () {
         
        loadRegistryPhotos();
      });
    } else {
      loadRegistryPhotos();
    }
    if (typeof Store.onChange === 'function') {
      Store.onChange(function (user) {
        setAdmin(user && user.isAdmin);
      });
    }
  }

  window.addEventListener('load', function () {
    render();
  });
})();
