 
(function () {
  'use strict';

  const Content = window.DivizionContent || null;
  const Store = window.DivizionStore || null;

  const grid = document.getElementById('freq-grid');
  const totalLabel = document.getElementById('freq-total');
  const addButton = document.getElementById('freq-add-btn');

  const editorModal = document.getElementById('freq-editor');
  const editorForm = document.getElementById('freq-editor-form');
  const editorFields = document.getElementById('freq-editor-fields');
  const editorHeading = document.getElementById('freq-editor-heading');
  const editorIntro = document.getElementById('freq-editor-intro');
  const editorError = document.getElementById('freq-editor-error');
  const editorDelete = document.getElementById('freq-editor-delete');
  const editorSubmit = document.getElementById('freq-editor-submit');
  const toastStack = document.getElementById('freq-toast-stack');

  const KINDS = [
    { value: 'primary', label: 'Основной канал' },
    { value: 'repeater', label: 'УКВ-репитер' },
    { value: 'reserve', label: 'Резервные частоты' }
  ];

  const EDITOR_FIELDS = [
    {
      name: 'kind',
      label: 'Тип записи',
      type: 'select',
      options: KINDS,
      wide: true,
      hint: 'От типа зависит вид карточки и набор полей.',
      showFor: ['primary', 'repeater', 'reserve']
    },
    {
      name: 'band',
      label: 'Диапазон / подпись',
      type: 'text',
      required: true,
      placeholder: 'УКВ · R3',
      showFor: ['primary', 'repeater', 'reserve']
    },
    {
      name: 'badge',
      label: 'Метка',
      type: 'text',
      placeholder: 'Самара, Тольятти, Основной',
      showFor: ['primary', 'repeater', 'reserve']
    },
    {
      name: 'value',
      label: 'Частота',
      type: 'text',
      placeholder: '145.675',
      showFor: ['primary', 'repeater']
    },
    {
      name: 'unit',
      label: 'Единица',
      type: 'text',
      placeholder: 'МГц',
      showFor: ['primary', 'repeater']
    },
    {
      name: 'role',
      label: 'Роль',
      type: 'text',
      placeholder: 'Приём',
      showFor: ['repeater']
    },
    {
      name: 'tx',
      label: 'Передача',
      type: 'text',
      placeholder: '145.075 МГц',
      showFor: ['repeater']
    },
    {
      name: 'subtone',
      label: 'Субтон',
      type: 'text',
      placeholder: '94.8 Гц',
      showFor: ['repeater']
    },
    {
      name: 'schedule',
      label: 'Расписание',
      type: 'text',
      wide: true,
      placeholder: 'Круглый стол · вторник, 20:00',
      showFor: ['repeater']
    },
    {
      name: 'description',
      label: 'Описание',
      type: 'textarea',
      rows: 3,
      wide: true,
      placeholder: 'Коротко о том, для чего эта частота.',
      showFor: ['primary', 'reserve']
    },
    {
      name: 'reserve',
      label: 'Резервные частоты',
      type: 'textarea',
      rows: 4,
      wide: true,
      hint: 'По одной строке: «Частота | Единица | Примечание».',
      showFor: ['reserve']
    }
  ];

  let isAdmin = false;
  let editorId = '';
  let editorLastFocus = null;
  let currentKind = 'repeater';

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

  function items() {
    if (!Content || typeof Content.getFrequencies !== 'function') return [];
    return Content.getFrequencies() || [];
  }

  function kindOf(item) {
    return item && (item.kind === 'primary' || item.kind === 'reserve') ? item.kind : 'repeater';
  }

  function reserveRows(item) {
    return Array.isArray(item && item.reserve) ? item.reserve.filter(function (row) {
      return row && text(row.value);
    }) : [];
  }

  function editButton(item) {
    return '<button class="freq-card-edit is-icon-only pencil-btn" type="button" data-edit-freq="' + escapeAttr(item.id) + '" aria-label="Редактировать частоту" title="Редактировать">' +
      '<svg class="icon" aria-hidden="true"><use href="#i-edit"/></svg>' +
    '</button>';
  }

  function footMarkup(item) {
    return isAdmin ? '<div class="freq-card-foot">' + editButton(item) + '</div>' : '';
  }

  function topMarkup(item, muted) {
    const badge = text(item.badge) || (kindOf(item) === 'primary' ? 'Основной' : '');
    const tag = badge
      ? '<span class="status-tag' + (muted ? ' status-tag--muted' : '') + '">' +
          (muted ? '' : '<i aria-hidden="true"></i>') + escapeHTML(badge) +
        '</span>'
      : '';
    return '<div class="freq-top">' +
      '<span class="band-label">' + escapeHTML(item.band || 'Частота') + '</span>' +
      (tag ? '<span class="freq-top-right">' + tag + '</span>' : '') +
    '</div>';
  }

  function frequencyValue(value, unit) {
    return escapeHTML(value || '—') + ' <span>' + escapeHTML(unit || 'МГц') + '</span>';
  }

  function cardMarkup(item) {
    const kind = kindOf(item);
    if (kind === 'reserve') {
      const rows = reserveRows(item);
      return '<article class="freq-card freq-reserve-card reveal is-visible">' +
        topMarkup(item, true) +
        (text(item.description) ? '<p>' + escapeHTML(item.description) + '</p>' : '') +
        '<div class="freq-reserve-list">' +
          rows.map(function (row) {
            return '<div class="freq-reserve-row">' +
              '<div class="freq-reserve-value">' + frequencyValue(row.value, row.unit) + '</div>' +
              '<div class="freq-reserve-note">' + escapeHTML(row.note || 'Без субтона') + '</div>' +
            '</div>';
          }).join('') +
        '</div>' +
        footMarkup(item) +
      '</article>';
    }

    if (kind === 'primary') {
      return '<article class="freq-card freq-card--primary reveal is-visible">' +
        topMarkup(item, false) +
        '<div class="freq-value">' + frequencyValue(item.value, item.unit) + '</div>' +
        (text(item.description) ? '<p>' + escapeHTML(item.description) + '</p>' : '') +
        '<div class="freq-visual" aria-hidden="true">' +
          '<span></span><span></span><span></span><span></span><span></span><span></span>' +
          '<span></span><span></span><span></span><span></span><span></span><span></span>' +
        '</div>' +
        footMarkup(item) +
      '</article>';
    }

    const specs = [];
    if (text(item.tx)) specs.push('<div class="freq-spec"><dt>Передача</dt><dd>' + escapeHTML(item.tx) + '</dd></div>');
    if (text(item.subtone)) specs.push('<div class="freq-spec"><dt>Субтон</dt><dd>' + escapeHTML(item.subtone) + '</dd></div>');

    return '<article class="freq-card freq-card--repeater reveal is-visible">' +
      topMarkup(item, true) +
      (text(item.role) ? '<div class="freq-role">' + escapeHTML(item.role) + '</div>' : '') +
      '<div class="freq-value">' + frequencyValue(item.value, item.unit) + '</div>' +
      (specs.length ? '<dl class="freq-specs">' + specs.join('') + '</dl>' : '') +
      (text(item.schedule)
        ? '<div class="freq-schedule"><svg class="icon" aria-hidden="true"><use href="#i-clock"/></svg>' +
          escapeHTML(item.schedule) + '</div>'
        : '') +
      footMarkup(item) +
    '</article>';
  }

  function plural(count, one, few, many) {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
    return many;
  }

  function renderTotal(list) {
    if (!totalLabel) return;
    let channels = 0;
    let repeaters = 0;
    list.forEach(function (item) {
      if (kindOf(item) === 'primary') channels += 1;
      if (kindOf(item) === 'repeater') repeaters += 1;
    });
    const parts = [];
    if (channels) parts.push(channels + ' ' + plural(channels, 'канал', 'канала', 'каналов'));
    if (repeaters) parts.push(repeaters + ' ' + plural(repeaters, 'репитер', 'репитера', 'репитеров'));
    totalLabel.textContent = parts.length ? parts.join(' · ') : 'Частоты клуба';
  }

  function render() {
    if (!grid) return;
    const list = items();
    grid.innerHTML = list.length
      ? list.map(cardMarkup).join('')
      : '<div class="freq-empty reveal is-visible">' +
          '<svg class="icon icon--xl" aria-hidden="true"><use href="#i-radio"/></svg>' +
          '<h3>Частоты пока не добавлены</h3>' +
          '<p>Администратор может добавить первую запись кнопкой «Добавить запись».</p>' +
        '</div>';
    renderTotal(list);
  }

   

  function fieldVisible(field) {
    return field.showFor.indexOf(currentKind) !== -1;
  }

  function fieldMarkup(field, value) {
    const id = 'freq-field-' + field.name;
    const wide = field.wide ? ' field--wide' : '';
    const placeholder = field.placeholder ? ' placeholder="' + escapeAttr(field.placeholder) + '"' : '';
    const required = field.required ? ' required' : '';
    let control = '';

    if (field.type === 'textarea') {
      control = '<textarea id="' + id + '" data-field="' + field.name + '" rows="' + (field.rows || 4) + '"' + placeholder + '>' +
        escapeHTML(value) + '</textarea>';
    } else if (field.type === 'select') {
      control = '<select id="' + id + '" data-field="' + field.name + '">' +
        field.options.map(function (option) {
          return '<option value="' + escapeAttr(option.value) + '"' +
            (String(value) === option.value ? ' selected' : '') + '>' + escapeHTML(option.label) + '</option>';
        }).join('') +
      '</select>';
    } else {
      control = '<input type="text" id="' + id + '" data-field="' + field.name + '" value="' +
        escapeAttr(value) + '"' + placeholder + required + '>';
    }

    return '<label class="field' + wide + '" for="' + id + '">' +
      '<span>' + escapeHTML(field.label) + (field.required ? ' <em>*</em>' : '') + '</span>' +
      control +
      (field.hint ? '<small class="field-hint">' + escapeHTML(field.hint) + '</small>' : '') +
    '</label>';
  }

  function readFields() {
    const values = {};
    if (!editorFields) return values;
    editorFields.querySelectorAll('[data-field]').forEach(function (node) {
      values[node.getAttribute('data-field')] = node.value;
    });
    return values;
  }

  function renderFields(values) {
    if (!editorFields) return;
    editorFields.innerHTML = EDITOR_FIELDS.filter(fieldVisible).map(function (field) {
      return fieldMarkup(field, values[field.name] || '');
    }).join('');
  }

  function syncKind(value, values) {
    currentKind = value === 'primary' || value === 'reserve' ? value : 'repeater';
    renderFields(values);
    const select = editorFields ? editorFields.querySelector('[data-field="kind"]') : null;
    if (select) select.value = currentKind;
  }

  if (editorFields) {
    editorFields.addEventListener('change', function (event) {
      const target = event.target;
      if (!target || target.getAttribute('data-field') !== 'kind') return;
      const values = readFields();
      values.kind = target.value;
      syncKind(target.value, values);
    });
  }

  function reserveToText(item) {
    return reserveRows(item).map(function (row) {
      return [text(row.value), text(row.unit) || 'МГц', text(row.note)].filter(Boolean).join(' | ');
    }).join('\n');
  }

  function editorValues(item) {
    return {
      kind: item ? kindOf(item) : 'repeater',
      band: item ? item.band || '' : '',
      badge: item ? item.badge || '' : '',
      value: item ? item.value || '' : '',
      unit: item ? item.unit || 'МГц' : 'МГц',
      role: item ? item.role || '' : '',
      tx: item ? item.tx || '' : '',
      subtone: item ? item.subtone || '' : '',
      schedule: item ? item.schedule || '' : '',
      description: item ? item.description || '' : '',
      reserve: item ? reserveToText(item) : ''
    };
  }

  function setEditorError(message) {
    if (!editorError) return;
    editorError.textContent = message || '';
    editorError.hidden = !message;
  }

  function syncScrollLock() {
    const open = editorModal && !editorModal.hidden;
    document.body.classList.toggle('no-scroll', Boolean(open));
  }

  function openEditor(id) {
    if (!isAdmin || !editorModal) return;
    const list = items();
    const item = id ? list.find(function (entry) { return entry.id === id; }) : null;
    if (id && !item) return;
    editorId = item ? item.id : '';
    editorLastFocus = document.activeElement;
    const values = editorValues(item);
    currentKind = values.kind;
    renderFields(values);
    const select = editorFields ? editorFields.querySelector('[data-field="kind"]') : null;
    if (select) select.value = currentKind;

    if (editorHeading) {
      editorHeading.textContent = item ? 'Редактировать частоту' : 'Добавить частоту';
    }
    if (editorIntro) {
      editorIntro.textContent = 'Изменения сохранятся в этом браузере и сразу появятся в разделе «Частоты».';
    }
    if (editorDelete) editorDelete.hidden = !item;
    if (editorSubmit) editorSubmit.disabled = false;
    setEditorError('');

    editorModal.hidden = false;
    syncScrollLock();
    window.setTimeout(function () {
      const first = editorFields ? editorFields.querySelector('input, textarea, select') : null;
      if (first) first.focus({ preventScroll: true });
    }, 40);
  }

  function closeEditor() {
    if (!editorModal || editorModal.hidden) return;
    editorModal.hidden = true;
    editorId = '';
    setEditorError('');
    syncScrollLock();
    if (editorLastFocus && document.contains(editorLastFocus)) {
      window.setTimeout(function () { editorLastFocus.focus({ preventScroll: true }); }, 30);
    }
  }

  function parseReserve(raw) {
    return String(raw || '').split(/\r?\n/).map(function (line) {
      const parts = line.split('|').map(function (part) { return part.trim(); });
      if (!parts[0]) return null;
      return {
        value: parts[0],
        unit: parts[1] || 'МГц',
        note: parts[2] || ''
      };
    }).filter(Boolean);
  }

  function buildPatch(read) {
    const kind = read.kind === 'primary' || read.kind === 'reserve' ? read.kind : 'repeater';
    const band = text(read.band);
    if (band.length < 2) throw new Error('Укажите диапазон или подпись частоты.');
    const value = text(read.value);
    if (kind !== 'reserve' && !value) throw new Error('Укажите частоту.');
    return {
      kind: kind,
      band: band,
      badge: text(read.badge),
      value: value,
      unit: text(read.unit) || 'МГц',
      role: text(read.role),
      tx: text(read.tx),
      subtone: text(read.subtone),
      schedule: text(read.schedule),
      description: text(read.description),
      reserve: kind === 'reserve' ? parseReserve(read.reserve) : []
    };
  }

  function saveEditor(event) {
    event.preventDefault();
    if (!isAdmin || !Content) return;
    setEditorError('');
    const read = readFields();
    const isEdit = Boolean(editorId);
    try {
      const patch = buildPatch(read);
      Content.saveFrequency(patch, editorId || undefined);
      render();
      closeEditor();
      showToast(isEdit ? 'Частота обновлена' : 'Частота добавлена', patch.band);
    } catch (error) {
      setEditorError(error && error.message ? error.message : 'Не удалось сохранить запись.');
    }
  }

  function deleteRecord() {
    if (!isAdmin || !Content || !editorId) return;
    const item = items().find(function (entry) { return entry.id === editorId; });
    if (!item) return;
    const name = item.band || 'эту частоту';
    if (!window.confirm('Удалить «' + name + '»? Запись исчезнет из раздела «Частоты» в этом браузере.')) return;
    Content.removeFrequency(item.id);
    render();
    closeEditor();
    showToast('Частота удалена', name);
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
    render();
  }

  if (editorForm) editorForm.addEventListener('submit', saveEditor);
  if (editorDelete) editorDelete.addEventListener('click', deleteRecord);
  if (addButton) addButton.addEventListener('click', function () { openEditor(''); });

  if (editorModal) {
    editorModal.addEventListener('click', function (event) {
      if (event.target.closest('[data-freq-close]')) {
        event.preventDefault();
        closeEditor();
      }
    });
  }

  document.addEventListener('click', function (event) {
    const edit = event.target.closest('[data-edit-freq]');
    if (!edit) return;
    event.preventDefault();
    openEditor(edit.getAttribute('data-edit-freq'));
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && editorModal && !editorModal.hidden) {
      closeEditor();
    }
  });

   

  render();
  if (addButton) addButton.hidden = true;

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
})();
