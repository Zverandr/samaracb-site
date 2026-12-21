 
(function () {
  'use strict';

  const Content = window.DivizionContent || null;
  const Store = window.DivizionStore || null;

  const container = document.getElementById('srr-groups');
  const totalLabel = document.getElementById('srr-total');
  const addButton = document.getElementById('srr-add-btn');
  const addGroupButton = document.getElementById('srr-add-group-btn');

  const editorModal = document.getElementById('srr-editor');
  const editorForm = document.getElementById('srr-editor-form');
  const editorHeading = document.getElementById('srr-editor-heading');
  const editorGroup = document.getElementById('srr-field-group');
  const editorTitle = document.getElementById('srr-field-title');
  const editorTag = document.getElementById('srr-field-tag');
  const editorDate = document.getElementById('srr-field-date');
  const editorExcerpt = document.getElementById('srr-field-excerpt');
  const editorLink = document.getElementById('srr-field-link');
  const editorLinkLabel = document.getElementById('srr-field-link-label');
  const editorPhoto = document.getElementById('srr-field-photo');
  const editorDelete = document.getElementById('srr-editor-delete');
  const editorError = document.getElementById('srr-editor-error');
  const toastStack = document.getElementById('srr-toast-stack');

  const groupModal = document.getElementById('srr-group-editor');
  const groupForm = document.getElementById('srr-group-form');
  const groupHeading = document.getElementById('srr-group-heading');
  const groupTitleInput = document.getElementById('srr-group-title');
  const groupLeadInput = document.getElementById('srr-group-lead');
  const groupDelete = document.getElementById('srr-group-delete');
  const groupError = document.getElementById('srr-group-error');
  const groupHint = document.getElementById('srr-group-hint');

  let isAdmin = false;
  let editorId = '';
  let groupId = '';
  let lastFocus = null;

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
    if (!Content || typeof Content.getSrrGroups !== 'function') return [];
    return Content.getSrrGroups() || [];
  }

  function items() {
    if (!Content || typeof Content.getSrrItems !== 'function') return [];
    return Content.getSrrItems() || [];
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

  function isExternal(link) {
    return /^https?:\/\//i.test(text(link));
  }

  function safeLink(value) {
    const raw = text(value);
    if (!raw) return '';
    if (raw.charAt(0) === '#') {
      return /^#[a-z0-9][a-z0-9/_-]*$/i.test(raw) ? raw : '';
    }
    const url = /^https?:\/\//i.test(raw) || !/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(raw)
      ? raw
      : 'https://' + raw;
    return /^https?:\/\/[^\s]+$/i.test(url) ? url : '';
  }

  function safePhoto(value) {
    const raw = text(value);
    if (!raw) return '';
    if (/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(raw)) return raw;
    if (/^https?:\/\/[^\s]+$/i.test(raw)) return raw;
    if (/^(\.?\/)?(content|assets|images)\//i.test(raw)) return raw;
    return '';
  }

  function linkAttributes(link) {
    return isExternal(link)
      ? ' target="_blank" rel="noopener noreferrer"'
      : '';
  }

  function linkIcon(link) {
    return isExternal(link)
      ? ' <svg class="icon" aria-hidden="true"><use href="#i-external"/></svg>'
      : ' <svg class="icon" aria-hidden="true"><use href="#i-arrow"/></svg>';
  }

  function editButton(item) {
    return '<button class="pencil-btn is-icon-only" type="button" data-edit-srr="' + escapeAttr(item.id) + '"' +
      ' aria-label="Редактировать материал: ' + escapeAttr(text(item.title) || 'без названия') + '" title="Редактировать">' +
      '<svg class="icon" aria-hidden="true"><use href="#i-edit"/></svg>' +
    '</button>';
  }

  function cardMarkup(item) {
    const title = text(item.title) || 'Без названия';
    const link = safeLink(item.link);
    const photo = safePhoto(item.photo);
    const tag = text(item.tag);
    const date = text(item.date);
    const excerpt = text(item.excerpt);
    const linkLabel = text(item.linkLabel) || 'Подробнее';
    const titleMarkup = link
      ? '<a href="' + escapeAttr(link) + '"' + linkAttributes(link) + '>' + escapeHTML(title) + '</a>'
      : escapeHTML(title);

    return '<article class="srr-card">' +
      (photo
        ? '<img class="srr-card-media" src="' + escapeAttr(photo) + '" alt="' + escapeAttr(title) + '" loading="lazy">'
        : '') +
      '<div class="srr-card-body">' +
        ((tag || date)
          ? '<div class="srr-card-meta">' +
              (tag ? '<span class="srr-tag">' + escapeHTML(tag) + '</span>' : '') +
              (date ? '<span class="srr-date">' + escapeHTML(date) + '</span>' : '') +
            '</div>'
          : '') +
        '<h4 class="srr-card-title">' + titleMarkup + '</h4>' +
        (excerpt ? '<p class="srr-excerpt">' + escapeHTML(excerpt) + '</p>' : '') +
        '<div class="srr-card-foot">' +
          (link
            ? '<a class="srr-link" href="' + escapeAttr(link) + '"' + linkAttributes(link) + '>' +
                escapeHTML(linkLabel) + linkIcon(link) +
              '</a>'
            : '') +
          (isAdmin ? editButton(item) : '') +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function groupMarkup(group, list, index) {
    const title = text(group.title) || 'Без названия';
    const lead = text(group.lead);
    const headingId = 'srr-group-' + String(group.id || '').replace(/[^a-z0-9_-]/gi, '-');
    const empty = !list.length;

    return '<section class="srr-group' + (index === 0 ? ' srr-group--lead' : '') + ' reveal is-visible"' +
      ' aria-labelledby="' + escapeAttr(headingId) + '">' +
      '<div class="srr-group-head">' +
        '<div class="srr-group-copy">' +
          '<h3 class="srr-group-title" id="' + escapeAttr(headingId) + '">' + escapeHTML(title) + '</h3>' +
          (lead ? '<p class="srr-group-lead">' + escapeHTML(lead) + '</p>' : '') +
        '</div>' +
        (isAdmin
          ? '<button class="pencil-btn srr-group-edit" type="button" data-edit-srr-group="' + escapeAttr(group.id) + '"' +
            ' aria-label="Редактировать блок «' + escapeAttr(title) + '»" title="Редактировать блок">' +
            '<svg class="icon" aria-hidden="true"><use href="#i-edit"/></svg>' +
            '</button>'
          : '') +
      '</div>' +
      (empty
        ? (isAdmin
          ? '<p class="srr-empty">В блоке пока нет материалов. Нажмите «Добавить запись», чтобы добавить первый.</p>'
          : '')
        : '<div class="srr-grid">' + list.map(cardMarkup).join('') + '</div>') +
    '</section>';
  }

  function render() {
    if (!container) return;
    const list = groups();
    const entries = items();
    const visible = list.filter(function (group) {
      if (isAdmin) return true;
      return entries.some(function (item) { return groupOf(item) === group.id; });
    });

    container.innerHTML = visible.length
      ? visible.map(function (group, index) {
        return groupMarkup(group, entries.filter(function (item) {
          return groupOf(item) === group.id;
        }), index);
      }).join('')
      : '<div class="srr-empty srr-empty--page">' +
          '<svg class="icon icon--xl" aria-hidden="true"><use href="#i-wave"/></svg>' +
          '<h3>В разделе «СРР» пока нет материалов</h3>' +
          '<p>Администратор может добавить первый блок кнопкой «Добавить блок».</p>' +
        '</div>';

    if (totalLabel) {
      const groupCount = visible.length;
      const itemCount = entries.filter(function (item) {
        return visible.some(function (group) { return group.id === groupOf(item); });
      }).length;
      const parts = [];
      if (itemCount) parts.push(itemCount + ' ' + plural(itemCount, 'материал', 'материала', 'материалов'));
      if (groupCount) parts.push(groupCount + ' ' + plural(groupCount, 'блок', 'блока', 'блоков'));
      totalLabel.textContent = parts.length ? parts.join(' · ') : 'Материалы Союза';
    }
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
        escapeHTML(text(group.title)) + '</option>';
    }).join('');
  }

  function openEditor(id) {
    if (!isAdmin || !editorModal) return;
    const list = groups();
    if (!list.length) {
      openGroupEditor('');
      showToast('Сначала создайте блок', 'Добавьте блок, а затем материал.');
      return;
    }

    const item = id ? items().find(function (entry) { return entry.id === id; }) : null;
    if (id && !item) return;

    editorId = item ? item.id : '';
    lastFocus = document.activeElement;
    fillGroupSelect(item ? item.group : '');

    if (editorTitle) editorTitle.value = item ? item.title || '' : '';
    if (editorTag) editorTag.value = item ? item.tag || '' : '';
    if (editorDate) editorDate.value = item ? item.date || '' : '';
    if (editorExcerpt) editorExcerpt.value = item ? item.excerpt || '' : '';
    if (editorLink) editorLink.value = item ? item.link || '' : '';
    if (editorLinkLabel) editorLinkLabel.value = item ? item.linkLabel || '' : '';
    if (editorPhoto) editorPhoto.value = item ? item.photo || '' : '';

    if (editorHeading) editorHeading.textContent = item ? 'Редактировать запись' : 'Добавить запись';
    if (editorDelete) editorDelete.hidden = !item;
    setError(editorError, '');

    editorModal.hidden = false;
    syncScrollLock();
    window.setTimeout(function () {
      if (editorTitle) editorTitle.focus({ preventScroll: true });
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
      title: editorTitle ? editorTitle.value : '',
      tag: editorTag ? editorTag.value : '',
      date: editorDate ? editorDate.value : '',
      excerpt: editorExcerpt ? editorExcerpt.value : '',
      link: editorLink ? editorLink.value : '',
      linkLabel: editorLinkLabel ? editorLinkLabel.value : '',
      photo: editorPhoto ? editorPhoto.value : ''
    };
  }

  function buildPatch(read) {
    const group = text(read.group);
    if (!group || !groups().some(function (entry) { return entry.id === group; })) {
      throw new Error('Выберите блок для материала.');
    }
    const title = text(read.title).replace(/\s+/g, ' ');
    if (title.length < 3) throw new Error('Укажите заголовок — хотя бы три символа.');

    const rawLink = text(read.link);
    const link = safeLink(rawLink);
    if (rawLink && !link) {
      throw new Error('Проверьте ссылку: нужен адрес https://… или внутренний якорь #…');
    }

    const rawPhoto = text(read.photo);
    const photo = safePhoto(rawPhoto);
    if (rawPhoto && !photo) {
      throw new Error('Проверьте адрес фото: нужен https://… или путь вида content/…');
    }

    return {
      group: group,
      title: title,
      tag: text(read.tag).replace(/\s+/g, ' '),
      date: text(read.date).replace(/\s+/g, ' '),
      excerpt: text(read.excerpt).replace(/\s+/g, ' '),
      link: link,
      linkLabel: text(read.linkLabel).replace(/\s+/g, ' '),
      photo: photo
    };
  }

  function saveEditor(event) {
    event.preventDefault();
    if (!isAdmin || !Content) return;
    setError(editorError, '');
    const isEdit = Boolean(editorId);
    try {
      const patch = buildPatch(readEditor());
      Content.saveSrrItem(patch, editorId || undefined);
      render();
      closeEditor();
      showToast(isEdit ? 'Запись обновлена' : 'Запись добавлена', patch.title);
    } catch (error) {
      setError(editorError, error && error.message ? error.message : 'Не удалось сохранить запись.');
    }
  }

  function deleteRecord() {
    if (!isAdmin || !Content || !editorId) return;
    const item = items().find(function (entry) { return entry.id === editorId; });
    if (!item) return;
    const title = text(item.title) || 'эту запись';
    if (!window.confirm('Удалить «' + title + '» из раздела «СРР»? Запись исчезнет в этом браузере.')) return;
    Content.removeSrrItem(item.id);
    render();
    closeEditor();
    showToast('Запись удалена', title);
  }

   

  function openGroupEditor(id) {
    if (!isAdmin || !groupModal) return;
    const group = id ? groups().find(function (entry) { return entry.id === id; }) : null;
    if (id && !group) return;

    groupId = group ? group.id : '';
    lastFocus = document.activeElement;
    if (groupHeading) groupHeading.textContent = group ? 'Редактировать блок' : 'Новый блок';
    if (groupTitleInput) groupTitleInput.value = group ? group.title || '' : '';
    if (groupLeadInput) groupLeadInput.value = group ? group.lead || '' : '';

    const used = group ? items().filter(function (item) { return groupOf(item) === group.id; }).length : 0;
    if (groupDelete) {
      groupDelete.hidden = !group;
      groupDelete.disabled = used > 0;
      groupDelete.title = used > 0 ? 'Сначала перенесите или удалите материалы блока' : 'Удалить блок';
    }
    if (groupHint) {
      groupHint.textContent = used > 0
        ? 'В блоке ' + used + ' ' + plural(used, 'материал', 'материала', 'материалов') + '. Удалить можно только пустой блок.'
        : 'Название и описание блока стоят над карточками материалов.';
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
    const lead = groupLeadInput ? groupLeadInput.value.replace(/\s+/g, ' ').trim() : '';
    if (title.length < 2) {
      setError(groupError, 'Укажите название блока — хотя бы два символа.');
      if (groupTitleInput) groupTitleInput.focus();
      return;
    }
    const isEdit = Boolean(groupId);
    try {
      Content.saveSrrGroup({ title: title, lead: lead }, groupId || undefined);
      render();
      closeGroupEditor();
      showToast(isEdit ? 'Блок обновлён' : 'Блок добавлен', title);
    } catch (error) {
      setError(groupError, error && error.message ? error.message : 'Не удалось сохранить блок.');
    }
  }

  function deleteGroup() {
    if (!isAdmin || !Content || !groupId) return;
    const group = groups().find(function (entry) { return entry.id === groupId; });
    if (!group) return;
    if (!window.confirm('Удалить блок «' + text(group.title) + '»?')) return;
    try {
      Content.removeSrrGroup(group.id);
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
  if (addButton) addButton.addEventListener('click', function () { openEditor(''); });

  if (groupForm) groupForm.addEventListener('submit', saveGroup);
  if (groupDelete) groupDelete.addEventListener('click', deleteGroup);
  if (addGroupButton) addGroupButton.addEventListener('click', function () { openGroupEditor(''); });

  if (editorModal) {
    editorModal.addEventListener('click', function (event) {
      if (event.target.closest('[data-srr-close]')) {
        event.preventDefault();
        closeEditor();
      }
    });
  }

  if (groupModal) {
    groupModal.addEventListener('click', function (event) {
      if (event.target.closest('[data-srr-group-close]')) {
        event.preventDefault();
        closeGroupEditor();
      }
    });
  }

  document.addEventListener('click', function (event) {
    const edit = event.target.closest('[data-edit-srr]');
    if (edit) {
      event.preventDefault();
      openEditor(edit.getAttribute('data-edit-srr'));
      return;
    }
    const editGroup = event.target.closest('[data-edit-srr-group]');
    if (editGroup) {
      event.preventDefault();
      openGroupEditor(editGroup.getAttribute('data-edit-srr-group'));
    }
  });

  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    if (groupModal && !groupModal.hidden) closeGroupEditor();
    else if (editorModal && !editorModal.hidden) closeEditor();
  });

   

  render();
  if (addButton) addButton.hidden = true;
  if (addGroupButton) addGroupButton.hidden = true;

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

  window.addEventListener('load', function () {
    render();
  });
})();
