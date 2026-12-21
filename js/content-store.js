 
(function () {
  'use strict';

  const KEYS = {
    news: 'dvz.news.admin.v1',
    callsigns: 'dvz.callsigns.admin.v1',
    events: 'dvz.events.admin.v1',
    museum: 'dvz.museum.admin.v1',
    zhzl: 'dvz.zhzl.admin.v1',
    frequencies: 'dvz.frequencies.admin.v1',
    active: 'dvz.active.admin.v1',
    srr: 'dvz.srr.admin.v1'
  };

  const MAX_PHOTOS = 4;
  const MAX_SOURCE_BYTES = 12 * 1024 * 1024;
  const PHOTO_MAX_SIDE = 1280;
  const PHOTO_QUALITY = 0.8;

  const memory = new Map();
  const Api = window.DivizionApi;
  let apiMode = false;
  const SITE = window.DIVIZION || (window.DIVIZION = { news: [], events: [] });
  const BASE_NEWS = Array.isArray(SITE.news) ? SITE.news.slice() : [];
  const BASE_EVENTS = Array.isArray(SITE.events) ? SITE.events.slice() : [];
  const BASE_MUSEUM = (window.DIVIZION_MUSEUM && Array.isArray(window.DIVIZION_MUSEUM.items))
    ? window.DIVIZION_MUSEUM.items.slice()
    : [];
  const BASE_ZHZL = Array.isArray(window.DIVIZION_ZHZL) ? window.DIVIZION_ZHZL.slice() : [];
  const BASE_FREQUENCIES = Array.isArray(window.DIVIZION_FREQUENCIES)
    ? window.DIVIZION_FREQUENCIES.slice()
    : [];
  const ACTIVE_SOURCE = window.DIVIZION_ACTIVE && typeof window.DIVIZION_ACTIVE === 'object'
    ? window.DIVIZION_ACTIVE
    : {};
  const BASE_ACTIVE_GROUPS = Array.isArray(ACTIVE_SOURCE.groups)
    ? ACTIVE_SOURCE.groups.map(function (group) { return Object.assign({}, group); })
    : [];
  const BASE_ACTIVE_ITEMS = Array.isArray(ACTIVE_SOURCE.items)
    ? ACTIVE_SOURCE.items.map(function (item) { return Object.assign({}, item); })
    : [];
  const SRR_SOURCE = window.DIVIZION_SRR && typeof window.DIVIZION_SRR === 'object'
    ? window.DIVIZION_SRR
    : {};
  const BASE_SRR_GROUPS = Array.isArray(SRR_SOURCE.groups)
    ? SRR_SOURCE.groups.map(function (group) { return Object.assign({}, group); })
    : [];
  const BASE_SRR_ITEMS = Array.isArray(SRR_SOURCE.items)
    ? SRR_SOURCE.items.map(function (item) { return Object.assign({}, item); })
    : [];

  let newsState = readState(KEYS.news);
  let callsignState = readCallsignState();
  let eventsState = readState(KEYS.events);
  let museumState = readState(KEYS.museum);
  let zhzlState = readState(KEYS.zhzl);
  let frequenciesState = readState(KEYS.frequencies);
  let activeState = readActiveState(KEYS.active);
  let srrState = readActiveState(KEYS.srr);

  function safeGet(key) {
    try {
      const value = window.localStorage.getItem(key);
      if (value !== null) return value;
    } catch (error) {   }
    return memory.has(key) ? memory.get(key) : null;
  }

  function readJSON(key, fallback) {
    const raw = safeGet(key);
    if (!raw) return fallback;
    try {
      const value = JSON.parse(raw);
      return value && typeof value === 'object' ? value : fallback;
    } catch (error) {
      return fallback;
    }
  }

  function isQuotaError(error) {
    return Boolean(error) && (
      error.name === 'QuotaExceededError' ||
      error.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      error.code === 22 ||
      error.code === 1014
    );
  }

  function persist(key, value) {
    const raw = JSON.stringify(value);
    try {
      window.localStorage.setItem(key, raw);
      memory.set(key, raw);
    } catch (error) {
      if (isQuotaError(error)) {
        throw new Error('Не хватает места в браузере. Удалите часть фотографий и попробуйте снова.');
      }
      memory.set(key, raw);
    }
  }

  function makeId(prefix) {
    return prefix + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function readState(key) {
    const raw = readJSON(key, null);
    const state = raw && typeof raw === 'object' ? raw : {};
    return normalizeState(state);
  }

  function normalizeState(state) {
    const value = state && typeof state === 'object' ? state : {};
    return {
      edits: value.edits && typeof value.edits === 'object' && !Array.isArray(value.edits) ? value.edits : {},
      added: Array.isArray(value.added) ? value.added.filter(function (item) { return item && item.id; }) : [],
      removed: Array.isArray(value.removed) ? value.removed.filter(Boolean) : []
    };
  }

  



  function normalizeCallsignState(state) {
    const value = normalizeState(state);
    const added = [];
    const seen = {};
    value.added.forEach(function (item) {
      const pair = callsignPairKey(item.sign, item.name);
      const mail = String(item.email || '').trim().toLowerCase();
      const radio = String(item.radio || '').trim().toUpperCase();
      const key = (mail ? 'mail:' + mail : '') || (radio ? 'radio:' + radio : '') || pair;
      if (!key) {
        added.push(item);
        return;
      }
      if (seen[key] !== undefined) {
        const kept = added[seen[key]];
        ['email', 'radio', 'date', 'position', 'roundtable', 'leader', 'active'].forEach(function (field) {
          if (!kept[field] && item[field]) kept[field] = item[field];
        });
        return;
      }
      seen[key] = added.length;
      added.push(item);
    });
    return Object.assign({}, value, { added: added });
  }

  function readCallsignState() {
    const raw = readJSON(KEYS.callsigns, null);
    const state = normalizeCallsignState(raw);
    const rawAdded = raw && Array.isArray(raw.added)
      ? raw.added.filter(function (item) { return item && item.id; })
      : [];
    if (rawAdded.length !== state.added.length) {
      try {
        persist(KEYS.callsigns, state);
      } catch (error) {   }
    }
    return state;
  }

  function cloneState(state) {
    return {
      edits: Object.assign({}, state.edits),
      added: state.added.slice(),
      removed: state.removed.slice()
    };
  }

  function normalizeActiveState(state) {
    const value = state && typeof state === 'object' ? state : {};
    return {
      edits: value.edits && typeof value.edits === 'object' && !Array.isArray(value.edits) ? value.edits : {},
      added: Array.isArray(value.added) ? value.added.filter(function (item) { return item && item.id; }) : [],
      removed: Array.isArray(value.removed) ? value.removed.filter(Boolean) : [],
      groupEdits: value.groupEdits && typeof value.groupEdits === 'object' && !Array.isArray(value.groupEdits) ? value.groupEdits : {},
      groupsAdded: Array.isArray(value.groupsAdded) ? value.groupsAdded.filter(function (group) { return group && group.id; }) : [],
      groupsRemoved: Array.isArray(value.groupsRemoved) ? value.groupsRemoved.filter(Boolean) : []
    };
  }

  function readActiveState(key) {
    return normalizeActiveState(readJSON(key, null));
  }

  function cloneActiveState(state) {
    return {
      edits: Object.assign({}, state.edits),
      added: state.added.slice(),
      removed: state.removed.slice(),
      groupEdits: Object.assign({}, state.groupEdits),
      groupsAdded: state.groupsAdded.slice(),
      groupsRemoved: state.groupsRemoved.slice()
    };
  }

  function mergeList(base, state) {
    const removed = state.removed;
    const edited = base.filter(function (item) {
      return removed.indexOf(item.id) === -1;
    }).map(function (item) {
      return state.edits[item.id] ? Object.assign({}, item, state.edits[item.id]) : item;
    });
    const added = state.added.map(function (item) {
      return Object.assign({}, item);
    });
    return edited.concat(added);
  }

  function buildNews() {
    const all = mergeList(BASE_NEWS, newsState);
    all.sort(function (a, b) {
      return String(b.date || '').localeCompare(String(a.date || ''));
    });
    SITE.news = all;
    return all;
  }

  function buildEvents() {
    SITE.events = mergeList(BASE_EVENTS, eventsState);
    return SITE.events;
  }

  function buildMuseum() {
    SITE.museum = mergeList(BASE_MUSEUM, museumState);
    return SITE.museum;
  }

  function buildZhzl() {
    SITE.zhzl = mergeList(BASE_ZHZL, zhzlState);
    return SITE.zhzl;
  }

  function buildFrequencies() {
    SITE.frequencies = mergeList(BASE_FREQUENCIES, frequenciesState);
    return SITE.frequencies;
  }

  


  function isRemovedAirGroup(group) {
    if (!group) return true;
    if (group.id === 'air') return true;
    return String(group.title || '').replace(/\s+/g, ' ').trim().toLowerCase() ===
      'активные участники эфира и клуба';
  }

  function buildActive() {
    const groups = [];
    BASE_ACTIVE_GROUPS.forEach(function (group) {
      if (isRemovedAirGroup(group)) return;
      if (activeState.groupsRemoved.indexOf(group.id) !== -1) return;
      groups.push(Object.assign({}, group, activeState.groupEdits[group.id]));
    });
    activeState.groupsAdded.forEach(function (group) {
      if (isRemovedAirGroup(group)) return;
      groups.push(Object.assign({}, group));
    });
    

    SITE.active = {
      groups: groups,
      items: mergeList(BASE_ACTIVE_ITEMS, activeState).filter(function (item) {
        return item && item.group !== 'air';
      })
    };
    return SITE.active;
  }

  function buildSrr() {
    const groups = [];
    BASE_SRR_GROUPS.forEach(function (group) {
      if (srrState.groupsRemoved.indexOf(group.id) !== -1) return;
      groups.push(Object.assign({}, group, srrState.groupEdits[group.id]));
    });
    srrState.groupsAdded.forEach(function (group) {
      groups.push(Object.assign({}, group));
    });
    SITE.srr = {
      groups: groups,
      items: mergeList(BASE_SRR_ITEMS, srrState)
    };
    return SITE.srr;
  }

  function saveRecord(key, state, patch, id, prefix) {
    const next = cloneState(state);
    let recordId = id;

    if (id && next.added.some(function (item) { return item.id === id; })) {
      next.added = next.added.map(function (item) {
        return item.id === id ? Object.assign({}, item, patch) : item;
      });
    } else if (id) {
      next.edits[id] = Object.assign({}, next.edits[id], patch);
      next.removed = next.removed.filter(function (item) { return item !== id; });
    } else {
      recordId = makeId(prefix);
      next.added.push(Object.assign({}, patch, {
        id: recordId,
        createdAt: Date.now()
      }));
    }

    persist(key, next);
    return { state: next, id: recordId };
  }

  function removeRecord(key, state, id) {
    const next = cloneState(state);
    if (!id) return { state: next, removed: false };
    if (next.added.some(function (item) { return item.id === id; })) {
      next.added = next.added.filter(function (item) { return item.id !== id; });
    } else if (next.removed.indexOf(id) === -1) {
      next.removed.push(id);
    }
    delete next.edits[id];
    persist(key, next);
    return { state: next, removed: true };
  }

  function getNews() {
    return SITE.news || buildNews();
  }

  async function saveNews(patch, id) {
    if (apiMode) {
      const base = Boolean(id) && BASE_NEWS.some(function (item) { return item.id === id; }) &&
        !newsState.added.some(function (item) { return item.id === id; });
      const data = await Api.post('api/news.php', {
        action: 'save',
        id: id || '',
        base: base,
        patch: patch
      });
      newsState = normalizeState(data.state);
      buildNews();
      return data.id;
    }
    const result = saveRecord(KEYS.news, newsState, patch, id, 'local-news-');
    newsState = result.state;
    buildNews();
    return result.id;
  }

  async function removeNews(id) {
    if (apiMode) {
      const base = BASE_NEWS.some(function (item) { return item.id === id; }) &&
        !newsState.added.some(function (item) { return item.id === id; });
      const data = await Api.post('api/news.php', {
        action: 'delete',
        id: id,
        base: base
      });
      newsState = normalizeState(data.state);
      buildNews();
      return true;
    }
    const result = removeRecord(KEYS.news, newsState, id);
    newsState = result.state;
    buildNews();
    return result.removed;
  }

  function getEvents() {
    return SITE.events || buildEvents();
  }

  function saveEvent(patch, id) {
    const result = saveRecord(KEYS.events, eventsState, patch, id, 'local-event-');
    eventsState = result.state;
    buildEvents();
    return result.id;
  }

  function removeEvent(id) {
    const result = removeRecord(KEYS.events, eventsState, id);
    eventsState = result.state;
    buildEvents();
    return result.removed;
  }

  function getMuseum() {
    return SITE.museum || buildMuseum();
  }

  function saveMuseumItem(patch, id) {
    const result = saveRecord(KEYS.museum, museumState, patch, id, 'local-museum-');
    museumState = result.state;
    buildMuseum();
    return result.id;
  }

  function removeMuseumItem(id) {
    const result = removeRecord(KEYS.museum, museumState, id);
    museumState = result.state;
    buildMuseum();
    return result.removed;
  }

  function getZhzl() {
    return SITE.zhzl || buildZhzl();
  }

  function saveZhzlPerson(patch, id) {
    const result = saveRecord(KEYS.zhzl, zhzlState, patch, id, 'local-person-');
    zhzlState = result.state;
    buildZhzl();
    return result.id;
  }

  function removeZhzlPerson(id) {
    const result = removeRecord(KEYS.zhzl, zhzlState, id);
    zhzlState = result.state;
    buildZhzl();
    return result.removed;
  }

  function getFrequencies() {
    return SITE.frequencies || buildFrequencies();
  }

  function saveFrequency(patch, id) {
    const result = saveRecord(KEYS.frequencies, frequenciesState, patch, id, 'local-freq-');
    frequenciesState = result.state;
    buildFrequencies();
    return result.id;
  }

  function removeFrequency(id) {
    const result = removeRecord(KEYS.frequencies, frequenciesState, id);
    frequenciesState = result.state;
    buildFrequencies();
    return result.removed;
  }

  function getActiveGroups() {
    const data = SITE.active || buildActive();
    return data.groups || [];
  }

  function getActiveItems() {
    const data = SITE.active || buildActive();
    return data.items || [];
  }

  function saveActivePerson(patch, id) {
    const next = cloneActiveState(activeState);
    let recordId = id;

    if (id && next.added.some(function (item) { return item.id === id; })) {
      next.added = next.added.map(function (item) {
        return item.id === id ? Object.assign({}, item, patch) : item;
      });
    } else if (id) {
      next.edits[id] = Object.assign({}, next.edits[id], patch);
      next.removed = next.removed.filter(function (item) { return item !== id; });
    } else {
      recordId = makeId('local-active-');
      next.added.push(Object.assign({}, patch, {
        id: recordId,
        createdAt: Date.now()
      }));
    }

    persist(KEYS.active, next);
    activeState = next;
    buildActive();
    return recordId;
  }

  function removeActivePerson(id) {
    if (!id) return false;
    const next = cloneActiveState(activeState);
    if (next.added.some(function (item) { return item.id === id; })) {
      next.added = next.added.filter(function (item) { return item.id !== id; });
    } else if (next.removed.indexOf(id) === -1) {
      next.removed.push(id);
    }
    delete next.edits[id];
    persist(KEYS.active, next);
    activeState = next;
    buildActive();
    return true;
  }

  function saveActiveGroup(patch, id) {
    const next = cloneActiveState(activeState);
    const title = String(patch && patch.title || '').replace(/\s+/g, ' ').trim();
    if (!title) throw new Error('Укажите название блока.');
    let groupId = id;

    const isBase = BASE_ACTIVE_GROUPS.some(function (group) { return group.id === id; });
    const isAdded = next.groupsAdded.some(function (group) { return group.id === id; });

    if (id && isBase) {
      next.groupEdits[id] = Object.assign({}, next.groupEdits[id], { title: title });
    } else if (id && isAdded) {
      next.groupsAdded = next.groupsAdded.map(function (group) {
        return group.id === id ? Object.assign({}, group, { title: title }) : group;
      });
    } else {
      groupId = makeId('local-active-group-');
      next.groupsAdded.push({ id: groupId, title: title, createdAt: Date.now() });
    }

    persist(KEYS.active, next);
    activeState = next;
    buildActive();
    return groupId;
  }

  function removeActiveGroup(id) {
    if (!id) return false;
    const used = mergeList(BASE_ACTIVE_ITEMS, activeState).some(function (item) {
      return item.group === id;
    });
    if (used) throw new Error('В блоке ещё есть записи. Сначала перенесите или удалите их.');

    const next = cloneActiveState(activeState);
    if (next.groupsAdded.some(function (group) { return group.id === id; })) {
      next.groupsAdded = next.groupsAdded.filter(function (group) { return group.id !== id; });
    } else if (next.groupsRemoved.indexOf(id) === -1) {
      next.groupsRemoved.push(id);
    }
    delete next.groupEdits[id];
    persist(KEYS.active, next);
    activeState = next;
    buildActive();
    return true;
  }

  function getSrrGroups() {
    const data = SITE.srr || buildSrr();
    return data.groups || [];
  }

  function getSrrItems() {
    const data = SITE.srr || buildSrr();
    return data.items || [];
  }

  function saveSrrItem(patch, id) {
    const next = cloneActiveState(srrState);
    let recordId = id;

    if (id && next.added.some(function (item) { return item.id === id; })) {
      next.added = next.added.map(function (item) {
        return item.id === id ? Object.assign({}, item, patch) : item;
      });
    } else if (id) {
      next.edits[id] = Object.assign({}, next.edits[id], patch);
      next.removed = next.removed.filter(function (item) { return item !== id; });
    } else {
      recordId = makeId('local-srr-');
      next.added.push(Object.assign({}, patch, {
        id: recordId,
        createdAt: Date.now()
      }));
    }

    persist(KEYS.srr, next);
    srrState = next;
    buildSrr();
    return recordId;
  }

  function removeSrrItem(id) {
    if (!id) return false;
    const next = cloneActiveState(srrState);
    if (next.added.some(function (item) { return item.id === id; })) {
      next.added = next.added.filter(function (item) { return item.id !== id; });
    } else if (next.removed.indexOf(id) === -1) {
      next.removed.push(id);
    }
    delete next.edits[id];
    persist(KEYS.srr, next);
    srrState = next;
    buildSrr();
    return true;
  }

  function saveSrrGroup(patch, id) {
    const next = cloneActiveState(srrState);
    const title = String(patch && patch.title || '').replace(/\s+/g, ' ').trim();
    const lead = String(patch && patch.lead || '').replace(/\s+/g, ' ').trim();
    if (!title) throw new Error('Укажите название блока.');
    let groupId = id;

    const isBase = BASE_SRR_GROUPS.some(function (group) { return group.id === id; });
    const isAdded = next.groupsAdded.some(function (group) { return group.id === id; });

    if (id && isBase) {
      next.groupEdits[id] = Object.assign({}, next.groupEdits[id], { title: title, lead: lead });
    } else if (id && isAdded) {
      next.groupsAdded = next.groupsAdded.map(function (group) {
        return group.id === id ? Object.assign({}, group, { title: title, lead: lead }) : group;
      });
    } else {
      groupId = makeId('local-srr-group-');
      next.groupsAdded.push({ id: groupId, title: title, lead: lead, createdAt: Date.now() });
    }

    persist(KEYS.srr, next);
    srrState = next;
    buildSrr();
    return groupId;
  }

  function removeSrrGroup(id) {
    if (!id) return false;
    const used = mergeList(BASE_SRR_ITEMS, srrState).some(function (item) {
      return item.group === id;
    });
    if (used) throw new Error('В блоке ещё есть материалы. Сначала перенесите или удалите их.');

    const next = cloneActiveState(srrState);
    if (next.groupsAdded.some(function (group) { return group.id === id; })) {
      next.groupsAdded = next.groupsAdded.filter(function (group) { return group.id !== id; });
    } else if (next.groupsRemoved.indexOf(id) === -1) {
      next.groupsRemoved.push(id);
    }
    delete next.groupEdits[id];
    persist(KEYS.srr, next);
    srrState = next;
    buildSrr();
    return true;
  }

  function buildCallsignBase() {
    const source = window.DIVIZION_CALLSIGNS || {};
    const rows = [];
    (source.groups || []).forEach(function (group) {
      (group.items || []).forEach(function (row, index) {
        rows.push({
          id: 'base-' + group.id + '-' + index,
          sign: row[0] || '',
          name: row[1] || '',
          date: row[2] || '',
          email: row[3] || '',
          radio: row[4] || '',
          leader: row[5] === true || row[5] === 1 || row[5] === '1',
          position: row[6] || '',
          active: row[7] === true || row[7] === 1 || row[7] === '1',
          roundtable: row[8] || '',
          group: group.id
        });
      });
    });
    return rows;
  }

  function getCallsigns() {
    return mergeCallsigns(buildCallsignBase());
  }

  

  function callsignPairKey(sign, name) {
    function clean(value) {
      return String(value == null ? '' : value).toLowerCase()
        .replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
    }
    const key = clean(sign);
    return key ? key + '|' + clean(name) : '';
  }

  function mergeCallsigns(baseItems) {
    const removed = callsignState.removed;
    const edited = baseItems.filter(function (item) {
      return removed.indexOf(item.id) === -1;
    }).map(function (item) {
      const override = callsignState.edits[item.id];
      return override
        ? Object.assign({}, item, override, { id: item.id, source: true })
        : item;
    });
    const pairs = {};
    edited.forEach(function (item) {
      const key = callsignPairKey(item.sign, item.name);
      if (key) pairs[key] = true;
    });
    const added = callsignState.added.filter(function (item) {
      const key = callsignPairKey(item.sign, item.name);
      return !key || !pairs[key];
    }).map(function (item) {
      return Object.assign({}, item, { source: false });
    });
    

    const result = [];
    const seen = {};
    edited.concat(added).forEach(function (item) {
      const key = callsignPairKey(item.sign, item.name);
      if (!key) {
        result.push(item);
        return;
      }
      if (!seen[key]) {
        const copy = Object.assign({}, item);
        seen[key] = copy;
        result.push(copy);
        return;
      }
      const kept = seen[key];
      ['email', 'radio', 'date', 'position', 'roundtable'].forEach(function (field) {
        if (!kept[field] && item[field]) kept[field] = item[field];
      });
      if (item.leader) kept.leader = true;
      if (item.active) kept.active = true;
      if (!kept.account && item.account) kept.account = item.account;
      if (!kept.sourceId && item.sourceId) kept.sourceId = item.sourceId;
    });
    return result;
  }

  function saveCallsign(item, isNew) {
    const next = cloneState(callsignState);
    let entryId = item.id;
    let create = isNew || !entryId;

    

    if (create) {
      const pair = callsignPairKey(item.sign, item.name);
      const existing = pair
        ? mergeCallsigns(buildCallsignBase()).find(function (row) {
          return callsignPairKey(row.sign, row.name) === pair;
        })
        : null;
      if (existing && existing.id) {
        entryId = existing.id;
        create = false;
      }
    }

    if (create) {
      entryId = makeId('local-call-');
      next.added.push(Object.assign({}, item, {
        id: entryId,
        createdAt: Date.now()
      }));
    } else if (next.added.some(function (entry) { return entry.id === entryId; })) {
      next.added = next.added.map(function (entry) {
        return entry.id === entryId ? Object.assign({}, entry, item) : entry;
      });
    } else {
      const patch = {
        sign: item.sign,
        name: item.name,
        email: item.email || '',
        radio: item.radio || '',
        date: item.date,
        leader: Boolean(item.leader),
        active: Boolean(item.active),
        position: item.position || '',
        roundtable: item.roundtable || ''
      };
      next.edits[entryId] = Object.assign({}, next.edits[entryId], patch);
      next.removed = next.removed.filter(function (entry) { return entry !== entryId; });
    }

    persist(KEYS.callsigns, next);
    callsignState = next;
    return entryId;
  }

  function removeCallsign(id) {
    const result = removeRecord(KEYS.callsigns, callsignState, id);
    callsignState = result.state;
    return result.removed;
  }

  

  function getCallsignOverrides() {
    return cloneState(callsignState);
  }

  function clearCallsignOverrides() {
    const next = { edits: {}, added: [], removed: [] };
    persist(KEYS.callsigns, next);
    callsignState = next;
  }

   

  function fileToDataURL(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || '')); };
      reader.onerror = function () { reject(new Error('Не удалось прочитать файл фотографии.')); };
      reader.readAsDataURL(file);
    });
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      const image = new Image();
      image.onload = function () { resolve(image); };
      image.onerror = function () { reject(new Error('Не удалось открыть изображение.')); };
      image.src = src;
    });
  }

  async function photoCanvas(file) {
    if (!file) throw new Error('Файл не выбран.');
    if (!/^image\/(jpeg|png|webp|gif)$/i.test(file.type)) {
      throw new Error('Подойдут фотографии JPEG, PNG, WebP или GIF.');
    }
    if (file.size > MAX_SOURCE_BYTES) {
      throw new Error('Фотография больше 12 МБ. Выберите файл поменьше.');
    }

    const src = await fileToDataURL(file);
    const image = await loadImage(src);
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (!width || !height) throw new Error('Не удалось определить размер фотографии.');

    const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Браузер не смог обработать фотографию.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  async function preparePhoto(file) {
    const canvas = await photoCanvas(file);

    if (apiMode) {
      const blob = await canvasToBlob(canvas);
      const uploaded = await Api.upload(blob, 'photo-' + Date.now().toString(36) + '.jpg');
      return uploaded.url;
    }

    const result = canvas.toDataURL('image/jpeg', PHOTO_QUALITY);
    if (!result || result.length < 32) throw new Error('Не удалось подготовить фотографию.');
    return result;
  }

  

  async function prepareNewsPhoto(file, options) {
    const opts = options || {};
    const canvas = await photoCanvas(file);
    if (!apiMode) {
      const result = canvas.toDataURL('image/jpeg', PHOTO_QUALITY);
      if (!result || result.length < 32) throw new Error('Не удалось подготовить фотографию.');
      return { url: result, folder: '' };
    }
    const blob = await canvasToBlob(canvas);
    const uploaded = await Api.upload(blob, 'photo-' + Date.now().toString(36) + '.jpg', {
      folder: opts.folder || '',
      title: opts.title || ''
    });
    return { url: uploaded.url, folder: uploaded.folder || '' };
  }

  function canvasToBlob(canvas) {
    return new Promise(function (resolve, reject) {
      try {
        canvas.toBlob(function (blob) {
          if (blob) resolve(blob);
          else reject(new Error('Не удалось подготовить фотографию.'));
        }, 'image/jpeg', PHOTO_QUALITY);
      } catch (error) {
        reject(new Error('Не удалось подготовить фотографию.'));
      }
    });
  }

  async function uploadMedia(file, onProgress, options) {
    if (!apiMode) return null;
    if (!file) throw new Error('Файл не выбран.');
    if (typeof onProgress === 'function' && Api.uploadWithProgress) {
      return Api.uploadWithProgress(file, file.name || 'file', onProgress, options);
    }
    return Api.upload(file, file.name || 'file', options);
  }

  async function init() {
    if (Api) {
      apiMode = await Api.probe();
    }
    if (apiMode) {
      try {
        const data = await Api.get('api/news.php');
        newsState = normalizeState(data);
      } catch (error) {
        apiMode = false;
        newsState = readState(KEYS.news);
      }
    }
    buildNews();
    buildEvents();
    buildMuseum();
    buildZhzl();
    buildFrequencies();
    buildActive();
    buildSrr();
    return SITE.news;
  }

  window.DivizionContent = {
    MAX_PHOTOS: MAX_PHOTOS,
    init: init,
    getNews: getNews,
    saveNews: saveNews,
    removeNews: removeNews,
    getEvents: getEvents,
    saveEvent: saveEvent,
    removeEvent: removeEvent,
    getMuseum: getMuseum,
    saveMuseumItem: saveMuseumItem,
    removeMuseumItem: removeMuseumItem,
    getZhzl: getZhzl,
    saveZhzlPerson: saveZhzlPerson,
    removeZhzlPerson: removeZhzlPerson,
    getFrequencies: getFrequencies,
    saveFrequency: saveFrequency,
    removeFrequency: removeFrequency,
    getActiveGroups: getActiveGroups,
    getActiveItems: getActiveItems,
    saveActivePerson: saveActivePerson,
    removeActivePerson: removeActivePerson,
    saveActiveGroup: saveActiveGroup,
    removeActiveGroup: removeActiveGroup,
    getSrrGroups: getSrrGroups,
    getSrrItems: getSrrItems,
    saveSrrItem: saveSrrItem,
    removeSrrItem: removeSrrItem,
    saveSrrGroup: saveSrrGroup,
    removeSrrGroup: removeSrrGroup,
    mergeCallsigns: mergeCallsigns,
    getCallsigns: getCallsigns,
    saveCallsign: saveCallsign,
    removeCallsign: removeCallsign,
    getCallsignOverrides: getCallsignOverrides,
    clearCallsignOverrides: clearCallsignOverrides,
    preparePhoto: preparePhoto,
    prepareNewsPhoto: prepareNewsPhoto,
    uploadMedia: uploadMedia,
    isRemote: function () { return apiMode; }
  };
})();
