 
(function () {
  'use strict';

  const Api = window.DivizionApi;
  const Names = window.DivizionNames || null;
  let apiMode = false;
  let apiUsers = [];
  let apiChatRooms = [];

  

  const CHAT_ROOMS_FALLBACK = [
    { id: 'general', title: 'Общий чат', note: 'Общий чат видят все зарегистрированные участники', adminOnly: false, color: '#5b9dff', retentionDays: 30 },
    { id: 'baraholka', title: 'Барахолка', note: 'Чат барахолка видят все зарегистрированные участники', adminOnly: false, color: '#4bbf87', retentionDays: 30 },
    { id: 'tech', title: 'Технический чат', note: 'Техника, антенны и связь', adminOnly: false, color: '#8b6cff', retentionDays: 30 },
    { id: 'srr', title: 'СРР', note: 'Союз радиолюбителей России', adminOnly: false, color: '#e25757', retentionDays: 30 },
    { id: 'active', title: 'Руководство клуба', note: 'Только руководство клуба', adminOnly: true, color: '#e8a24b', retentionDays: 90 }
  ];

  function callsignFormatProblem(value) {
    return Names && typeof Names.checkCallsign === 'function'
      ? Names.checkCallsign(value)
      : { ok: true, error: '', value: String(value || '').trim() };
  }

  function passwordProblem(password, context) {
    if (Names && typeof Names.passwordProblem === 'function') {
      return Names.passwordProblem(password, context);
    }
    return String(password || '').length < 8 ? 'Пароль должен содержать минимум 8 символов.' : '';
  }

  


  function staticCallsignTaken(callsign) {
    if (typeof window.DivizionJoinCallsignTaken === 'function') {
      return window.DivizionJoinCallsignTaken(callsign);
    }
    return false;
  }

  function assertCallsignAvailable(callsign) {
    const value = String(callsign || '').trim();
    if (value && staticCallsignTaken(value)) {
      throw new Error('Позывной «' + value + '» уже есть в базе клуба. Придумайте другой — например, «Ягуар».');
    }
  }

  const KEYS = {
    users: 'dvz.users.v1',
    session: 'dvz.session.v1',
    saved: 'dvz.saved.v1',
    rsvp: 'dvz.rsvp.v1',
    likes: 'dvz.likes.v2',
    comments: 'dvz.comments.v1',
    applications: 'dvz.applications.v1',
    cards: 'dvz.usercards.v1',
    memberCards: 'dvz.membercards.v1'
  };

  const CARD_LIMITS = {
    bio: 600,
    radio: 24,
    mail: 80,
    position: 80,
    name: 120,
    callsign: 80,
    joinedAt: 10,
    social: 200,
    photoBytes: 150 * 1024,
    sourceBytes: 12 * 1024 * 1024
  };

  const CARD_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const CARD_RADIO_RE = /^[A-Z0-9/.-]{2,24}$/;

  const DEMO = {
    email: 'demo@divizion.ru',
    password: 'demo1234'
  };

  const ADMIN = {
    email: 'admin@divizion.ru',
    password: 'admin1234'
  };

   
  function isPrimaryAdmin(email) {
    return !apiMode && normalizeEmail(email) === ADMIN.email;
  }

  const memory = new Map();
  const listeners = new Set();
  let currentUser = null;
  let initialized = false;
  let initPromise = null;

  function safeGet(store, key) {
    try {
      const value = store.getItem(key);
      if (value !== null) return value;
    } catch (error) {   }
    return memory.has(key) ? memory.get(key) : null;
  }

  function safeSet(store, key, value) {
    memory.set(key, value);
    try { store.setItem(key, value); } catch (error) {   }
  }

  function safeRemove(store, key) {
    memory.delete(key);
    try { store.removeItem(key); } catch (error) {   }
  }

  function readJSON(key, fallback) {
    const raw = safeGet(window.localStorage, key);
    if (!raw) return fallback;
    try {
      const value = JSON.parse(raw);
      return value === null || value === undefined ? fallback : value;
    } catch (error) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    safeSet(window.localStorage, key, JSON.stringify(value));
  }

  function normalizeEmail(email) {
    return String(email || '').trim().toLowerCase();
  }

  

  function normalizeLogin(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    return text.indexOf('@') !== -1 ? text.toLowerCase() : text.toUpperCase();
  }

  function defaultLogin(user) {
    const row = user || {};
    const stored = normalizeLogin(row.login);
    if (stored) return stored;
    if (row.role === 'admin') return normalizeEmail(row.email);
    return normalizeLogin(row.callsign) || normalizeEmail(row.email);
  }

   
  function cardHasPhone(value) {
    const text = String(value || '');
    if (/(?:\+?\d[\s().-]{0,4}){9,}\d/.test(text)) return true;
    return /(?:^|\s)(?:тел|телефон|моб|whatsapp|viber)\.?\s*[:+]?\s*\d/i.test(text);
  }

  function randomSalt() {
    const bytes = new Uint8Array(16);
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(bytes, function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }

  function fallbackHash(value) {
    let h1 = 0xdeadbeef ^ value.length;
    let h2 = 0x41c6ce57 ^ value.length;
    for (let i = 0; i < value.length; i += 1) {
      const ch = value.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }

  async function hashPassword(password, salt) {
    const value = 'dvz:' + salt + ':' + password;
    if (window.crypto && window.crypto.subtle && window.TextEncoder) {
      try {
        const data = new TextEncoder().encode(value);
        const buffer = await window.crypto.subtle.digest('SHA-256', data);
        const hex = Array.from(new Uint8Array(buffer), function (b) {
          return b.toString(16).padStart(2, '0');
        }).join('');
        return 'sha256:' + hex;
      } catch (error) {   }
    }
    return 'fallback:' + fallbackHash(value);
  }

  async function verifyPassword(password, user) {
    if (String(user.hash).indexOf('fallback:') === 0) {
      return 'fallback:' + fallbackHash('dvz:' + user.salt + ':' + password) === user.hash;
    }
    return (await hashPassword(password, user.salt)) === user.hash;
  }

  function initials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'РД';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
  }

  const avatarColors = ['#57e6c1', '#74a9ff', '#ffc46b', '#ff9bb0', '#b9a2ff'];

  function colorFor(email) {
    let sum = 0;
    const value = String(email || '');
    for (let i = 0; i < value.length; i += 1) sum = (sum + value.charCodeAt(i) * (i + 1)) % 997;
    return avatarColors[sum % avatarColors.length];
  }

  function publicUser(user) {
    return {
      id: user.id,
      name: user.name,
      callsign: user.callsign || '',
      login: defaultLogin(user),
      email: user.email,
      initials: user.initials || initials(user.name),
      color: user.color || colorFor(user.email),
      createdAt: user.createdAt || Date.now(),
      isDemo: Boolean(user.isDemo),
      role: user.role === 'admin' ? 'admin' : (user.role === 'site' ? 'site' : 'member'),
      isLeader: user.role === 'admin' || (user.role !== 'site' && Boolean(user.isLeader)),
      isLeaderFlag: user.isLeaderFlag !== undefined ? Boolean(user.isLeaderFlag) : (user.role === 'admin' ? false : Boolean(user.isLeader)),
      isEditor: user.role !== 'site' && Boolean(user.isEditor),
      isCallsignsEditor: user.role === 'admin' || (user.role !== 'site' && Boolean(user.isCallsignsEditor)),
      isExtended: user.role === 'admin' || (user.role !== 'site' && Boolean(user.isExtended)),
      isAdmin: user.role === 'admin',
      isSite: user.role === 'site',
       
      chatDenied: Array.isArray(user.chatDenied) ? user.chatDenied.filter(function (room) {
        return typeof room === 'string' && room !== '';
      }) : [],
       
      chatGeneral: user.role === 'admin' || (user.chatGeneral !== undefined ? Boolean(user.chatGeneral) : true),
      chatMarket: user.role === 'admin' || (user.chatMarket !== undefined ? Boolean(user.chatMarket) : true),
      chatActive: user.role === 'admin' || Boolean(user.chatActive),
      chatDm: user.role === 'admin' || Boolean(user.chatDm),
      chatAccess: {
        general: user.role === 'admin' || (user.chatGeneral !== undefined ? Boolean(user.chatGeneral) : true),
        market: user.role === 'admin' || (user.chatMarket !== undefined ? Boolean(user.chatMarket) : true),
        active: user.role === 'admin' || Boolean(user.chatActive),
        dm: user.role === 'admin' || Boolean(user.chatDm)
      },
      theme: user.theme === 'dark' || user.theme === 'light' ? user.theme : '',
      chatBg: ['default', 'light', 'mist', 'gray', 'dark', 'graphite', 'black'].indexOf(user.chatBg) !== -1 ? user.chatBg : '',
      chatPalette: ['classic', 'spring', 'summer', 'autumn', 'winter', 'space', 'nostalgia', 'forest'].indexOf(user.chatPalette) !== -1 ? user.chatPalette : '',
      chatScale: ['100', '120', '140'].indexOf(String(user.chatScale)) !== -1 ? String(user.chatScale) : '',
      radioVolume: typeof user.radioVolume === 'number' && isFinite(user.radioVolume)
        ? Math.max(0, Math.min(100, Math.round(user.radioVolume)))
        : null,
      radioChannel: typeof user.radioChannel === 'string' ? user.radioChannel : ''
    };
  }

  function getUsers() {
    const users = readJSON(KEYS.users, []);
    return Array.isArray(users) ? users : [];
  }

  function saveUsers(users) {
    writeJSON(KEYS.users, users);
  }

  async function ensureDemoUser() {
    const users = getUsers();
    if (users.some(function (user) { return user.email === DEMO.email; })) return;
    const salt = randomSalt();
    const hash = await hashPassword(DEMO.password, salt);
    users.push({
      id: 'demo-' + Date.now().toString(36),
      name: 'Демо Пользователь',
      callsign: 'R4H-DEMO',
      login: 'R4H-DEMO',
      email: DEMO.email,
      salt: salt,
      hash: hash,
      initials: 'АР',
      color: '#57e6c1',
      createdAt: Date.now(),
      isDemo: true
    });
    saveUsers(users);
  }

  async function ensureAdminUser() {
    const users = getUsers();
    const existing = users.find(function (user) { return user.email === ADMIN.email; });
    if (existing) {
      let changed = false;
      if (existing.role !== 'admin') {
        existing.role = 'admin';
        changed = true;
      }
      if (normalizeLogin(existing.login) !== normalizeEmail(ADMIN.email)) {
        existing.login = normalizeEmail(ADMIN.email);
        changed = true;
      }
      if (!existing.salt || !existing.hash) {
        existing.salt = randomSalt();
        existing.hash = await hashPassword(ADMIN.password, existing.salt);
        changed = true;
      } else {
        const expected = await hashPassword(ADMIN.password, existing.salt);
        if (expected !== existing.hash) {
          existing.salt = randomSalt();
          existing.hash = await hashPassword(ADMIN.password, existing.salt);
          changed = true;
        }
      }
      if (changed) saveUsers(users);
      return;
    }
    const salt = randomSalt();
    const hash = await hashPassword(ADMIN.password, salt);
    users.push({
      id: 'admin-' + Date.now().toString(36),
      name: 'Администратор сайта',
      callsign: 'R4H-ADMIN',
      login: ADMIN.email,
      email: ADMIN.email,
      salt: salt,
      hash: hash,
      initials: 'АС',
      color: '#ffc46b',
      createdAt: Date.now(),
      role: 'admin'
    });
    saveUsers(users);
  }

  function readSessionPayload() {
    let raw = safeGet(window.localStorage, KEYS.session);
    if (!raw) raw = safeGet(window.sessionStorage, KEYS.session);
    if (!raw) return null;
    try {
      const payload = JSON.parse(raw);
      if (!payload || !payload.email) return null;
      if (payload.expiresAt && Date.now() > payload.expiresAt) {
        clearSession();
        return null;
      }
      return payload;
    } catch (error) {
      clearSession();
      return null;
    }
  }

  function saveSession(email, remember) {
    const payload = {
      email: email,
      createdAt: Date.now(),
      expiresAt: remember ? Date.now() + 30 * 24 * 60 * 60 * 1000 : 0
    };
    if (remember) {
      safeSet(window.localStorage, KEYS.session, JSON.stringify(payload));
      safeRemove(window.sessionStorage, KEYS.session);
    } else {
      safeSet(window.sessionStorage, KEYS.session, JSON.stringify(payload));
      safeRemove(window.localStorage, KEYS.session);
    }
  }

  function clearSession() {
    safeRemove(window.localStorage, KEYS.session);
    safeRemove(window.sessionStorage, KEYS.session);
  }

  function restoreUser() {
    const payload = readSessionPayload();
    if (!payload) return null;
    const user = getUsers().find(function (item) { return item.email === payload.email; });
    if (!user) {
      clearSession();
      return null;
    }
    return publicUser(user);
  }

  function emit() {
    listeners.forEach(function (listener) {
      try { listener(currentUser); } catch (error) {   }
    });
  }

  function init() {
    if (initialized) return Promise.resolve(currentUser);
    if (initPromise) return initPromise;
    initPromise = (async function () {
      const online = Api ? await Api.probe() : false;
      if (online) {
        apiMode = true;
        const data = Api.initial() || {};
        currentUser = data.user || null;
        initialized = true;
        return currentUser;
      }
      await ensureDemoUser();
      await ensureAdminUser();
      ensureLocalCards();
      currentUser = restoreUser();
      initialized = true;
      return currentUser;
    }()).finally(function () {
      initPromise = null;
    });
    return initPromise;
  }

  async function apiLogin(identifier, password, remember) {
    const data = await Api.post('api/session.php', {
      action: 'login',
      login: String(identifier || '').trim(),
      email: String(identifier || '').trim(),
      password: String(password || ''),
      remember: Boolean(remember)
    });
    Api.setCsrf(data.csrf);
    currentUser = data.user || null;
    emit();
    return currentUser;
  }

  

  function findLocalUser(identifier) {
    const users = getUsers();
    const email = normalizeEmail(identifier);
    const login = normalizeLogin(identifier);
    if (email.indexOf('@') !== -1) {
      const byEmail = users.find(function (item) { return normalizeEmail(item.email) === email; });
      if (byEmail) return byEmail;
    }
    let user = users.find(function (item) { return defaultLogin(item) === login; });
    if (user) return user;
    user = users.find(function (item) { return normalizeLogin(item.callsign) === login; });
    if (user) return user;
    const cards = readCards();
    const cardKey = Object.keys(cards).find(function (key) {
      return normalizeLogin(cards[key] && cards[key].radio) === login;
    });
    if (!cardKey) return null;
    const cardEmail = normalizeEmail(cards[cardKey].email);
    return users.find(function (item) { return normalizeEmail(item.email) === cardEmail; }) || null;
  }

  async function login(identifier, password, remember) {
    

    if (!initialized) await init();
    const value = String(identifier || '').trim();
    if (apiMode) return apiLogin(value, password, remember);
    const user = findLocalUser(value);
    if (!user) throw new Error('Аккаунт с таким логином не найден. Проверьте логин, позывной или почту.');
    const valid = await verifyPassword(String(password || ''), user);
    if (!valid) throw new Error('Неверный пароль. Попробуйте ещё раз.');
    saveSession(user.email, Boolean(remember));
    currentUser = publicUser(user);
    emit();
    return currentUser;
  }

  async function register(data) {
    const name = String(data.name || '').trim();
    const email = normalizeEmail(data.email);
    const password = String(data.password || '');
    let callsign = String(data.callsign || '').trim().toUpperCase();
    if (name.length < 2) throw new Error('Укажите имя — как к вам обращаться в клубе.');
    if (!email) throw new Error('Укажите почтовый ящик: без него клуб не сможет ответить на заявку.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Введите корректный email.');
    const passwordIssue = passwordProblem(password, { email: email, callsign: callsign, name: name });
    if (passwordIssue) throw new Error(passwordIssue);
    const callsignIssue = callsignFormatProblem(callsign);
    if (!callsignIssue.ok) throw new Error(callsignIssue.error);
    if (callsignIssue.value) callsign = callsignIssue.value.toUpperCase();
    assertCallsignAvailable(callsign);
    if (apiMode) {
      const result = await Api.post('api/session.php', {
        action: 'register',
        name: name,
        email: email,
        password: password,
        callsign: callsign,
        remember: Boolean(data.remember)
      });
      Api.setCsrf(result.csrf);
      currentUser = result.user || null;
      emit();
      return currentUser;
    }
    const users = getUsers();
    assertEmailFree(email, users);
    assertCallsignFree(callsign, users);
    assertLoginFree(email, users);
    const salt = randomSalt();
    const hash = await hashPassword(password, salt);
    const user = {
      id: 'u-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      name: name,
      callsign: callsign,
      login: email,
      email: email,
      salt: salt,
      hash: hash,
      initials: initials(name),
      color: colorFor(email),
      createdAt: Date.now(),
      isLeader: false,
      isEditor: false,
      isExtended: false
    };
    users.push(user);
    saveUsers(users);
    ensureLocalCard(user);
    saveSession(email, Boolean(data.remember));
    currentUser = publicUser(user);
    emit();
    return currentUser;
  }

  function logout() {
    if (apiMode) {
      currentUser = null;
      emit();
      if (Api) Api.post('api/session.php', { action: 'logout' }).catch(function () {   });
      return;
    }
    clearSession();
    currentUser = null;
    emit();
  }

  function getUser() {
    return currentUser;
  }

  /* Сохранение выбранной темы и настроек эфира. Для вошедшего участника
     значения живут на сервере и переезжают между устройствами; в демо-
     режиме без API — в локальном списке пользователей. */
  async function savePrefs(patch) {
    if (!initialized) await init();
    if (!currentUser || !patch) return currentUser;

    const payload = { action: 'prefs' };
    if (patch.theme === 'light' || patch.theme === 'dark') payload.theme = patch.theme;
    if (typeof patch.chatBg === 'string' &&
        ['', 'default', 'light', 'mist', 'gray', 'dark', 'graphite', 'black'].indexOf(patch.chatBg) !== -1) {
      payload.chatBg = patch.chatBg;
    }
    if (typeof patch.chatScale === 'string' &&
        ['100', '120', '140'].indexOf(patch.chatScale) !== -1) {
      payload.chatScale = patch.chatScale;
    }
    if (typeof patch.chatPalette === 'string' &&
        ['classic', 'spring', 'summer', 'autumn', 'winter', 'space', 'nostalgia', 'forest'].indexOf(patch.chatPalette) !== -1) {
      payload.chatPalette = patch.chatPalette;
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'radioVolume')) {
      payload.radioVolume = patch.radioVolume === null ? null
        : Math.max(0, Math.min(100, Math.round(Number(patch.radioVolume) || 0)));
    }
    if (typeof patch.radioChannel === 'string') payload.radioChannel = patch.radioChannel;

    if (apiMode) {
      const data = await Api.post('api/session.php', payload);
      if (data && data.user) {
        currentUser = data.user;
      }
      return currentUser;
    }

    const users = getUsers();
    const row = users.find(function (user) {
      return String(user.email || '').toLowerCase() === String(currentUser.email || '').toLowerCase();
    });
    if (!row) return currentUser;
    if (payload.theme) row.theme = payload.theme;
    if (Object.prototype.hasOwnProperty.call(payload, 'chatBg')) row.chatBg = payload.chatBg;
    if (typeof payload.chatScale === 'string') row.chatScale = payload.chatScale;
    if (typeof payload.chatPalette === 'string') row.chatPalette = payload.chatPalette;
    if (Object.prototype.hasOwnProperty.call(payload, 'radioVolume')) row.radioVolume = payload.radioVolume;
    if (typeof payload.radioChannel === 'string') row.radioChannel = payload.radioChannel;
    saveUsers(users);
    currentUser = publicUser(row);
    return currentUser;
  }

  function listUsers() {
    

    if (!currentUser || !(currentUser.isAdmin || currentUser.isCallsignsEditor)) return [];
    if (apiMode) return apiUsers.slice();
    return getUsers().map(publicUser).sort(function (a, b) {
      if (a.isAdmin !== b.isAdmin) return a.isAdmin ? -1 : 1;
      if (a.isLeader !== b.isLeader) return a.isLeader ? -1 : 1;
      if (a.isEditor !== b.isEditor) return a.isEditor ? -1 : 1;
      if (a.isCallsignsEditor !== b.isCallsignsEditor) return a.isCallsignsEditor ? -1 : 1;
      return String(a.name || '').localeCompare(String(b.name || ''), 'ru');
    });
  }

  async function refreshUsers() {
    if (!apiMode) return listUsers();
    const data = await Api.get('api/users.php');
    apiUsers = Array.isArray(data.users) ? data.users : [];
    if (Array.isArray(data.chatRooms) && data.chatRooms.length) {
      apiChatRooms = data.chatRooms;
    }
    return apiUsers.slice();
  }

   
  function chatRooms() {
    return (apiChatRooms.length ? apiChatRooms : CHAT_ROOMS_FALLBACK).slice();
  }

  function upsertApiUser(user) {
    if (!user) return;
    const index = apiUsers.findIndex(function (item) { return item.email === user.email; });
    if (index === -1) apiUsers.push(user);
    else apiUsers[index] = user;
  }

  async function setLeader(email, value) {
    if (!currentUser || !currentUser.isAdmin) throw new Error('Недостаточно прав.');
    const normalized = normalizeEmail(email);
    if (apiMode) {
      const data = await Api.post('api/users.php', { action: 'setLeader', email: normalized, value: Boolean(value) });
      upsertApiUser(data.user);
      if (currentUser.email === normalized) {
        currentUser = data.user;
        emit();
      }
      return data.user;
    }
    const users = getUsers();
    const user = users.find(function (item) { return item.email === normalized; });
    if (!user) throw new Error('Пользователь не найден.');
    if (user.role === 'admin') return publicUser(user);
    user.isLeader = Boolean(value);
    saveUsers(users);
    if (currentUser.email === user.email) {
      currentUser = publicUser(user);
      emit();
    }
    return publicUser(user);
  }

  async function setEditor(email, value) {
    if (!currentUser || !currentUser.isAdmin) throw new Error('Недостаточно прав.');
    const normalized = normalizeEmail(email);
    if (apiMode) {
      const data = await Api.post('api/users.php', { action: 'setEditor', email: normalized, value: Boolean(value) });
      upsertApiUser(data.user);
      if (currentUser.email === normalized) {
        currentUser = data.user;
        emit();
      }
      return data.user;
    }
    const users = getUsers();
    const user = users.find(function (item) { return item.email === normalized; });
    if (!user) throw new Error('Пользователь не найден.');
    if (user.role === 'admin') return publicUser(user);
    user.isEditor = Boolean(value);
    saveUsers(users);
    if (currentUser.email === user.email) {
      currentUser = publicUser(user);
      emit();
    }
    return publicUser(user);
  }

   
  async function setCallsignsEditor(email, value) {
    if (!currentUser || !currentUser.isAdmin) throw new Error('Недостаточно прав.');
    const normalized = normalizeEmail(email);
    if (apiMode) {
      const data = await Api.post('api/users.php', { action: 'setCallsignsEditor', email: normalized, value: Boolean(value) });
      upsertApiUser(data.user);
      if (currentUser.email === normalized) {
        currentUser = data.user;
        emit();
      }
      return data.user;
    }
    const users = getUsers();
    const user = users.find(function (item) { return item.email === normalized; });
    if (!user) throw new Error('Пользователь не найден.');
    if (user.role === 'admin') return publicUser(user);
    user.isCallsignsEditor = Boolean(value);
    saveUsers(users);
    if (currentUser.email === user.email) {
      currentUser = publicUser(user);
      emit();
    }
    return publicUser(user);
  }

  

  async function setExtended(email, value) {
    if (!currentUser || !currentUser.isAdmin) throw new Error('Недостаточно прав.');
    const normalized = normalizeEmail(email);
    if (apiMode) {
      const data = await Api.post('api/users.php', { action: 'setExtended', email: normalized, value: Boolean(value) });
      upsertApiUser(data.user);
      if (currentUser.email === normalized) {
        currentUser = data.user;
        emit();
      }
      return data.user;
    }
    const users = getUsers();
    const user = users.find(function (item) { return item.email === normalized; });
    if (!user) throw new Error('Пользователь не найден.');
    if (user.role === 'admin') return publicUser(user);
    user.isExtended = Boolean(value);
    saveUsers(users);
    if (currentUser.email === user.email) {
      currentUser = publicUser(user);
      emit();
    }
    return publicUser(user);
  }

   

  function requireAccountsManager() {
    if (!currentUser || !(currentUser.isAdmin || currentUser.isCallsignsEditor)) {
      throw new Error('Недостаточно прав.');
    }
  }

   
  function requireAdmin() {
    if (!currentUser || !currentUser.isAdmin) {
      throw new Error('Недостаточно прав.');
    }
  }

  function readUserInput(data, isNew) {
    const source = data || {};
    const name = String(source.name || '').trim();
    const email = normalizeEmail(source.email);
    const callsign = String(source.callsign || '').trim();
    const radio = String(source.radio || '').trim().toUpperCase().replace(/\s+/g, '');
    const mail = String(source.mail || '').trim().toLowerCase();
    const bio = String(source.bio || '').trim();
    const position = String(source.position || '').trim().replace(/\s+/g, ' ');
    

    const joinedAt = source.joinedAt === undefined || source.joinedAt === null
      ? undefined
      : String(source.joinedAt).trim();
    const password = String(source.password || '');
    const isAdmin = Boolean(source.isAdmin);
     
    const login = email;
    if (name.length < 2) throw new Error('Укажите имя — как к вам обращаться в клубе.');
    if (Names && typeof Names.hasProfanity === 'function' && Names.hasProfanity(name)) {
      throw new Error('В имени нецензурное слово. Укажите настоящее имя.');
    }
    if (callsign.length < 2) throw new Error('Укажите гражданский позывной.');
    if (isNew) {
      const callsignIssue = callsignFormatProblem(callsign);
      if (!callsignIssue.ok) throw new Error(callsignIssue.error);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Введите корректный почтовый ящик.');
    if (login.length < 2 || login.length > 190 || !/^[A-Za-zА-Яа-яЁё0-9@._+-]+$/.test(login)) {
      throw new Error('Проверьте почтовый ящик: он же служит логином для входа.');
    }
    if (isNew || password) {
      const issue = passwordProblem(password, { email: email, login: login, callsign: callsign, name: name });
      if (issue) throw new Error(issue);
    }
    if (Names && typeof Names.hasProfanity === 'function' && Names.hasProfanity(callsign)) {
      throw new Error('В позывном нецензурное слово. Придумайте классический позывной.');
    }
    if (radio.length > CARD_LIMITS.radio || (radio && !CARD_RADIO_RE.test(radio))) {
      throw new Error('Радиолюбительский позывной — латиница, цифры, дефис или дробь.');
    }
    if (mail.length > CARD_LIMITS.mail || (mail && !CARD_EMAIL_RE.test(mail))) {
      throw new Error('Проверьте адрес почтового ящика.');
    }
    if (bio.length > CARD_LIMITS.bio) throw new Error('Дополнительная информация — не больше 600 символов.');
    if (cardHasPhone(bio)) throw new Error('Телефон в визитке не указываем: для связи оставьте почтовый ящик.');
    if (position.length > CARD_LIMITS.position) throw new Error('Должность в клубе — не больше 80 символов.');
    if (cardHasPhone(position)) throw new Error('Телефон в должности не указываем.');
    return {
      name: name,
      email: email,
      callsign: callsign,
      login: login,
      radio: radio,
      mail: mail,
      bio: bio,
      position: position,
      joinedAt: joinedAt,
      password: password,
      isAdmin: isAdmin,
      isLeader: Boolean(source.isLeader),
      isEditor: Boolean(source.isEditor),
      isCallsignsEditor: Boolean(source.isCallsignsEditor),
      isSite: Boolean(source.isSite),
      isExtended: Boolean(source.isExtended),
      chatDenied: Array.isArray(source.chatDenied) ? source.chatDenied.filter(function (room) {
        return typeof room === 'string' && room !== '';
      }) : [],
      chatGeneral: source.chatGeneral === undefined ? true : Boolean(source.chatGeneral),
      chatMarket: source.chatMarket === undefined ? true : Boolean(source.chatMarket),
      chatActive: Boolean(source.chatActive),
      chatDm: Boolean(source.chatDm)
    };
  }

  function assertEmailFree(email, users, ignoreEmail) {
    const value = normalizeEmail(email);
    const ignore = normalizeEmail(ignoreEmail);
    if (!value) throw new Error('Укажите почтовый ящик.');
    const taken = users.some(function (user) {
      return normalizeEmail(user.email) !== ignore && normalizeEmail(user.email) === value;
    });
    if (taken) throw new Error('Этот почтовый ящик уже занят другой учётной записью. Укажите другой.');
    const cards = readCards();
    const cardTaken = Object.keys(cards).some(function (key) {
      if (normalizeEmail(key) === ignore) return false;
      const card = cards[key] || {};
      return normalizeEmail(card.mail) === value || normalizeEmail(card.email) === value;
    });
    if (cardTaken) throw new Error('Этот почтовый ящик уже указан в визитке участника. Укажите другой.');
  }

  

  function assertCallsignFree(callsign, users, ignoreEmail) {
    const ignore = normalizeEmail(ignoreEmail);
    const value = normalizeLogin(callsign);
    if (!value) return;
    const taken = users.some(function (user) {
      return normalizeEmail(user.email) !== ignore && normalizeLogin(user.callsign) === value;
    });
    if (taken) throw new Error('Такой позывной уже занят. Придумайте другой.');
    const cards = readCards();
    const cardTaken = Object.keys(cards).some(function (key) {
      if (normalizeEmail(key) === ignore) return false;
      const card = cards[key] || {};
      return normalizeLogin(card.callsign) === value || normalizeLogin(card.radio) === value;
    });
    if (cardTaken) throw new Error('Такой позывной уже занят в визитке участника. Придумайте другой.');
  }

   
  function assertCardDetailsFree(radio, mail, email) {
    const owner = normalizeEmail(email);
    const cards = readCards();
    const users = getUsers();
    if (radio) {
      const radioTaken = Object.keys(cards).some(function (key) {
        return normalizeEmail(key) !== owner && normalizeLogin(cards[key] && cards[key].radio) === normalizeLogin(radio);
      });
      if (radioTaken) throw new Error('Этот радиолюбительский позывной уже занят другим участником.');
      const account = users.find(function (item) {
        return normalizeEmail(item.email) !== owner && normalizeLogin(item.callsign) === normalizeLogin(radio);
      });
      if (account) throw new Error('Этот позывной уже занят другим участником.');
    }
    if (mail) {
      const value = normalizeEmail(mail);
      const mailTaken = Object.keys(cards).some(function (key) {
        return normalizeEmail(key) !== owner && normalizeEmail(cards[key] && cards[key].mail) === value;
      });
      if (mailTaken) throw new Error('Этот почтовый ящик уже указан в другой визитке.');
      const account = users.find(function (item) {
        return normalizeEmail(item.email) !== owner && normalizeEmail(item.email) === value;
      });
      if (account) throw new Error('Этот почтовый ящик уже занят другой учётной записью.');
    }
  }

  function assertLoginFree(login, users, ignoreEmail) {
    const ignore = normalizeEmail(ignoreEmail);
    const value = normalizeLogin(login);
    const byEmail = users.find(function (user) {
      return normalizeEmail(user.email) !== ignore && normalizeEmail(user.email) === normalizeEmail(login);
    });
    if (byEmail) throw new Error('Этот почтовый ящик уже используется. Укажите другой логин.');
    const byLogin = users.find(function (user) {
      return normalizeEmail(user.email) !== ignore && normalizeLogin(user.login) === value;
    });
    if (byLogin) throw new Error('Такой логин уже занят. Придумайте другой.');
    const byCallsign = users.find(function (user) {
      return normalizeEmail(user.email) !== ignore && normalizeLogin(user.callsign) === value;
    });
    if (byCallsign) throw new Error('Этот позывной уже занят как логин другого участника.');
    const cards = readCards();
    const cardTaken = Object.keys(cards).some(function (key) {
      if (normalizeEmail(key) === ignore) return false;
      const card = cards[key] || {};
      return normalizeLogin(card.radio) === value || normalizeLogin(card.callsign) === value;
    });
    if (cardTaken) throw new Error('Этот позывной уже занят в визитке участника.');
  }

   
  function renameSessionEmail(oldEmail, newEmail) {
    const storages = [window.localStorage, window.sessionStorage];
    for (let i = 0; i < storages.length; i += 1) {
      let raw = null;
      try { raw = storages[i].getItem(KEYS.session); } catch (error) { raw = null; }
      if (!raw) continue;
      try {
        const payload = JSON.parse(raw);
        if (normalizeEmail(payload.email) !== oldEmail) continue;
        payload.email = newEmail;
        try { storages[i].setItem(KEYS.session, JSON.stringify(payload)); } catch (error) {   }
      } catch (error) {   }
    }
  }

  

  function markCardPage(user, result) {
    if (user && result && result.cardPage === false) {
      try { Object.defineProperty(user, 'cardPage', { value: false, configurable: true }); } catch (error) {   }
    }
    return user;
  }

  


  async function createUser(data) {
    requireAccountsManager();
    const input = readUserInput(data, true);
    if (!currentUser || !currentUser.isAdmin) {
      input.isAdmin = false;
      input.isLeader = false;
      input.isEditor = false;
      input.isCallsignsEditor = false;
      input.isExtended = false;
      input.chatDenied = [];
      input.chatActive = false;
      input.chatDm = false;
    }
    if (apiMode) {
      const result = await Api.post('api/users.php', {
        action: 'create',
        name: input.name,
        callsign: input.callsign,
        login: input.login,
        radio: input.radio,
        mail: input.mail,
        bio: input.bio,
        position: input.position,
        joinedAt: input.joinedAt,
        email: input.email,
        password: input.password,
        isAdmin: input.isAdmin,
        isLeader: input.isLeader,
        isEditor: input.isEditor,
        isCallsignsEditor: input.isCallsignsEditor,
        isSite: input.isSite,
        isExtended: input.isExtended,
        chatDenied: input.chatDenied,
        chatGeneral: input.chatGeneral,
        chatMarket: input.chatMarket,
        chatActive: input.chatActive,
        chatDm: input.chatDm
      });
      if (Array.isArray(result.chatRooms) && result.chatRooms.length) apiChatRooms = result.chatRooms;
      upsertApiUser(result.user);
      return markCardPage(result.user, result);
    }
    const users = getUsers();
    assertEmailFree(input.email, users);
    assertCallsignFree(input.callsign, users);
    assertLoginFree(input.login, users);
    assertCardDetailsFree(input.radio, input.mail, input.email);
    const salt = randomSalt();
    const hash = await hashPassword(input.password, salt);
    const user = {
      id: 'u-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      name: input.name,
      callsign: input.callsign,
      login: input.login,
      email: input.email,
      salt: salt,
      hash: hash,
      initials: initials(input.name),
      color: colorFor(input.email),
      createdAt: Date.now(),
      role: input.isAdmin ? 'admin' : (input.isSite ? 'site' : 'member'),
      isLeader: input.isLeader,
      isEditor: input.isEditor,
      isCallsignsEditor: input.isCallsignsEditor,
      isExtended: input.isExtended,
      chatDenied: input.chatDenied,
      chatGeneral: input.chatGeneral,
      chatMarket: input.chatMarket,
      chatActive: input.chatActive,
      chatDm: input.chatDm
    };
    users.push(user);
    saveUsers(users);
    ensureLocalCard(user);
    applyLocalCardDetails(user.email, input);
    return publicUser(user);
  }

  async function updateUser(email, data) {
    requireAccountsManager();
    const normalized = normalizeEmail(email);
    if (isPrimaryAdmin(normalized)) {
      throw new Error('Основную учётную запись администратора изменить нельзя.');
    }
    const input = readUserInput(data, false);
    

    const accountId = Number(data && (data.id || data.userId)) || 0;
    if (!currentUser || !currentUser.isAdmin) {
      

      const existingUsers = apiMode ? apiUsers : getUsers();
      const existing = (existingUsers || []).find(function (user) {
        return normalizeEmail(user.email) === normalized;
      });
      input.isAdmin = false;
      input.isLeader = Boolean(existing && existing.isLeader);
      input.isEditor = Boolean(existing && existing.isEditor);
      input.isCallsignsEditor = Boolean(existing && existing.isCallsignsEditor);
      input.isExtended = Boolean(existing && existing.isExtended);
      input.chatDenied = Array.isArray(existing && existing.chatDenied) ? existing.chatDenied.slice() : [];
      input.chatGeneral = existing && existing.chatGeneral !== undefined ? Boolean(existing.chatGeneral) : true;
      input.chatMarket = existing && existing.chatMarket !== undefined ? Boolean(existing.chatMarket) : true;
      input.chatActive = Boolean(existing && existing.chatActive);
      input.chatDm = Boolean(existing && existing.chatDm);
      input.isSite = existing ? existing.role === 'site' : input.isSite;
    }
    if (apiMode) {
      const result = await Api.post('api/users.php', {
        action: 'update',
        id: accountId,
        email: normalized,
        name: input.name,
        callsign: input.callsign,
        login: input.login,
        radio: input.radio,
        mail: input.mail,
        bio: input.bio,
        position: input.position,
        joinedAt: input.joinedAt,
        newEmail: input.email,
        password: input.password,
        isAdmin: input.isAdmin,
        isLeader: input.isLeader,
        isEditor: input.isEditor,
        isCallsignsEditor: input.isCallsignsEditor,
        isSite: input.isSite,
        isExtended: input.isExtended,
        chatDenied: input.chatDenied,
        chatGeneral: input.chatGeneral,
        chatMarket: input.chatMarket,
        chatActive: input.chatActive,
        chatDm: input.chatDm
      });
      if (Array.isArray(result.chatRooms) && result.chatRooms.length) apiChatRooms = result.chatRooms;
      if (normalized !== input.email) {
        apiUsers = apiUsers.filter(function (item) { return normalizeEmail(item.email) !== normalized; });
      }
      upsertApiUser(result.user);
      markCardPage(result.user, result);
      if (currentUser && normalizeEmail(currentUser.email) === normalized) {
        currentUser = result.user;
        emit();
      }
      return result.user;
    }

    const users = getUsers();
    const user = users.find(function (item) { return item.email === normalized; }) ||
      (accountId ? users.find(function (item) { return String(item.id) === String(accountId); }) : null);
    if (!user) throw new Error('Пользователь не найден.');
    if (!currentUser || !currentUser.isAdmin) {
       
      input.isLeader = Boolean(user.isLeader);
      input.isEditor = Boolean(user.isEditor);
      input.isCallsignsEditor = Boolean(user.isCallsignsEditor);
      input.isExtended = Boolean(user.isExtended);
      input.chatDenied = Array.isArray(user.chatDenied) ? user.chatDenied.slice() : [];
      input.chatGeneral = user.chatGeneral !== undefined ? Boolean(user.chatGeneral) : true;
      input.chatMarket = user.chatMarket !== undefined ? Boolean(user.chatMarket) : true;
      input.chatActive = Boolean(user.chatActive);
      input.chatDm = Boolean(user.chatDm);
      input.isSite = user.role === 'site';
    }
    if (normalizeLogin(input.callsign) !== normalizeLogin(user.callsign)) {
      const callsignIssue = callsignFormatProblem(input.callsign);
      if (!callsignIssue.ok) throw new Error(callsignIssue.error);
    }
    if (input.email !== normalized) assertEmailFree(input.email, users, normalized);
    assertCallsignFree(input.callsign, users, normalized);
    assertLoginFree(input.login, users, normalized);
    assertCardDetailsFree(input.radio, input.mail, input.email);
    const self = currentUser && normalizeEmail(currentUser.email) === normalized;
    if (self && !input.isAdmin) {
      throw new Error('Нельзя снять права администратора с самого себя.');
    }

    const oldEmail = user.email;
    const oldCallsign = user.callsign;
    const oldLogin = defaultLogin(user);
    let login = input.login;
    if (login === oldLogin && oldLogin === normalizeLogin(oldCallsign)) {
      login = normalizeLogin(input.callsign) || login;
    }
    if (login === normalizeEmail(oldEmail)) login = input.email;
    user.name = input.name;
    user.callsign = input.callsign;
    user.login = login;
    user.email = input.email;
    user.initials = initials(input.name);
    user.color = colorFor(input.email);
    user.role = input.isAdmin ? 'admin' : (input.isSite ? 'site' : 'member');
    user.isLeader = input.isLeader;
    user.isEditor = input.isEditor;
    user.isCallsignsEditor = input.isCallsignsEditor;
    user.isExtended = input.isExtended;
    user.chatDenied = input.chatDenied;
    user.chatGeneral = input.chatGeneral;
    user.chatMarket = input.chatMarket;
    user.chatActive = input.chatActive;
    user.chatDm = input.chatDm;
    if (input.password) {
      user.salt = randomSalt();
      user.hash = await hashPassword(input.password, user.salt);
    }
    saveUsers(users);
    syncLocalCard(user, oldCallsign, oldEmail);
    applyLocalCardDetails(user.email, input);
    if (self) {
      currentUser = publicUser(user);
      if (input.email !== oldEmail) renameSessionEmail(oldEmail, input.email);
      emit();
    }
    return publicUser(user);
  }

  function randomChar(chars) {
    const alphabet = String(chars || '');
    if (!alphabet) return '';
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      const value = new Uint32Array(1);
      window.crypto.getRandomValues(value);
      return alphabet.charAt(value[0] % alphabet.length);
    }
    return alphabet.charAt(Math.floor(Math.random() * alphabet.length));
  }

  function generateLocalPassword() {
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lower = 'abcdefghijkmnopqrstuvwxyz';
    const digits = '23456789';
    const all = upper + lower + digits;
    const chars = [randomChar(upper), randomChar(lower), randomChar(digits)];
    while (chars.length < 14) chars.push(randomChar(all));
    for (let i = chars.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const swap = chars[i];
      chars[i] = chars[j];
      chars[j] = swap;
    }
    return chars.join('');
  }

  

  async function resetPassword(email) {
    requireAdmin();
    const normalized = normalizeEmail(email);
    if (!normalized) throw new Error('Укажите почтовый ящик участника.');
    if (apiMode) {
      const result = await Api.post('api/password-reset.php', { email: normalized });
      return {
        email: result.email || normalized,
        login: result.login || normalized,
        mailed: Boolean(result.mailed),
        local: false
      };
    }
    if (isPrimaryAdmin(normalized)) {
      throw new Error('Пароль основной учётной записи администратора не сбрасываем.');
    }
    const users = getUsers();
    const user = users.find(function (item) { return normalizeEmail(item.email) === normalized; });
    if (!user) throw new Error('Участник с такой почтой не найден.');
    if (!CARD_EMAIL_RE.test(normalized)) throw new Error('Укажите корректный почтовый ящик.');
    let password = '';
    let passwordValid = false;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      password = generateLocalPassword();
      if (!passwordProblem(password, {
        email: normalized,
        login: normalized,
        callsign: user.callsign || '',
        name: user.name || ''
      })) {
        passwordValid = true;
        break;
      }
    }
    if (!passwordValid) throw new Error('Не удалось подобрать пароль.');
    user.login = normalized;
    user.salt = randomSalt();
    user.hash = await hashPassword(password, user.salt);
    saveUsers(users);
    if (currentUser && normalizeEmail(currentUser.email) === normalized) {
      currentUser = publicUser(user);
      emit();
    }
    return {
      email: user.email,
      login: user.login,
      password: password,
      mailed: false,
      local: true
    };
  }

  

  async function changeOwnEmail(password, email) {
    if (!currentUser) throw new Error('Нужно войти в клуб.');
    if (!apiMode) throw new Error('Смена почты доступна на сайте клуба.');
    const result = await Api.post('api/profile.php', {
      action: 'email',
      password: String(password || ''),
      email: normalizeEmail(email)
    });
    if (result && result.user) {
      currentUser = result.user;
      emit();
    }
    return result;
  }

   
  async function changeOwnPassword(password, newPassword) {
    if (!currentUser) throw new Error('Нужно войти в клуб.');
    const next = String(newPassword || '');
    if (apiMode) {
      return Api.post('api/profile.php', {
        action: 'password',
        password: String(password || ''),
        new_password: next,
        new_password_confirm: next
      });
    }
    const users = getUsers();
    const user = users.find(function (item) {
      return normalizeEmail(item.email) === normalizeEmail(currentUser.email);
    });
    if (!user) throw new Error('Учётная запись не найдена.');
    const currentHash = await hashPassword(String(password || ''), user.salt);
    if (currentHash !== user.hash) throw new Error('Текущий пароль указан неверно.');
    const issue = passwordProblem(next, {
      email: user.email,
      login: user.login,
      callsign: user.callsign,
      name: user.name
    });
    if (issue) throw new Error(issue);
    if (next === String(password || '')) {
      throw new Error('Новый пароль совпадает с текущим. Придумайте другой.');
    }
    user.salt = randomSalt();
    user.hash = await hashPassword(next, user.salt);
    saveUsers(users);
    return { ok: true, changed: true, local: true };
  }

  


  async function updateOwnRecord(data) {
    if (!currentUser || !normalizeEmail(currentUser.email)) {
      throw new Error('Нужно войти в клуб.');
    }
    const source = data || {};
    const name = String(source.name || '').trim().replace(/\s+/g, ' ');
    const radio = String(source.radio || '').trim().toUpperCase().replace(/\s+/g, '');
    const position = String(source.position || '').trim().replace(/\s+/g, ' ');
    if (name.length < 2) throw new Error('Укажите имя — как к вам обращаться в клубе.');
    if (name.length > 60) throw new Error('Имя — не больше 60 символов.');
    if (Names && typeof Names.hasProfanity === 'function' && Names.hasProfanity(name)) {
      throw new Error('В имени нецензурное слово. Укажите настоящее имя.');
    }
    if (radio.length > CARD_LIMITS.radio || (radio && !CARD_RADIO_RE.test(radio))) {
      throw new Error('Радиолюбительский позывной — латиница, цифры, дефис или дробь.');
    }
    if (position.length > CARD_LIMITS.position) throw new Error('Должность в клубе — не больше 80 символов.');
    if (cardHasPhone(position)) throw new Error('Телефон в должности не указываем.');
    const email = normalizeEmail(currentUser.email);
    if (radio) {
      const cards = readCards();
      const duplicate = Object.keys(cards).some(function (key) {
        return normalizeEmail(key) !== email && normalizeLogin(cards[key] && cards[key].radio) === normalizeLogin(radio);
      });
      if (duplicate) throw new Error('Этот радиолюбительский позывной уже занят другим участником.');
      const account = getUsers().find(function (item) {
        return normalizeEmail(item.email) !== email && normalizeLogin(item.callsign) === normalizeLogin(radio);
      });
      if (account) throw new Error('Этот позывной уже занят другим участником.');
    }

    if (apiMode) {
      const result = await Api.post('api/cards.php', {
        action: 'saveOwn',
        name: name,
        radio: radio,
        position: position
      });
      if (result && result.user) {
        upsertApiUser(result.user);
        currentUser = result.user;
        emit();
      }
      return result ? result.user : currentUser;
    }

    const users = getUsers();
    const user = users.find(function (item) { return normalizeEmail(item.email) === email; });
    if (!user) throw new Error('Пользователь не найден.');
    user.name = name;
    user.initials = initials(name);
    saveUsers(users);
    syncLocalCard(user);
    applyLocalCardDetails(email, { radio: radio, position: position });
    currentUser = publicUser(user);
    emit();
    return currentUser;
  }

  async function removeUser(email, id) {
    requireAdmin();
    const normalized = normalizeEmail(email);
    const accountId = Number(id) || 0;
    if (isPrimaryAdmin(normalized)) {
      throw new Error('Основную учётную запись администратора удалить нельзя.');
    }
    if (currentUser && normalizeEmail(currentUser.email) === normalized) {
      throw new Error('Нельзя удалить собственную учётную запись.');
    }
    if (apiMode) {
      const result = await Api.post('api/users.php', {
        action: 'remove',
        id: accountId,
        email: normalized
      });
      apiUsers = apiUsers.filter(function (item) {
        return normalizeEmail(item.email) !== normalized &&
          (!accountId || String(item.id) !== String(accountId));
      });
      return result.user || null;
    }
    const users = getUsers();
    const index = users.findIndex(function (item) {
      return item.email === normalized ||
        (accountId && String(item.id) === String(accountId));
    });
    if (index === -1) throw new Error('Пользователь не найден.');
    const removed = users.splice(index, 1)[0];
    saveUsers(users);
    removeLocalCard(normalized);
    return publicUser(removed);
  }

   

  const SLUG_LETTERS = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z',
    и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
    с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'shch',
    ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya'
  };

  function cardSlugBase(user) {
    const source = user || {};
    const raw = String(source.callsign || '').trim() || String(source.name || '').trim() ||
      String(source.email || '').split('@')[0];
    let value = String(raw).toLowerCase();
    value = value.split('').map(function (char) {
      return Object.prototype.hasOwnProperty.call(SLUG_LETTERS, char) ? SLUG_LETTERS[char] : char;
    }).join('');
    value = value.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (value.length > 40) value = value.slice(0, 40).replace(/-+$/g, '');
    return value || 'user';
  }

  function readCards() {
    const map = readJSON(KEYS.cards, {});
    return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
  }

  function writeCards(map) {
    writeJSON(KEYS.cards, map);
  }

  function cardRole(email) {
    const normalized = normalizeEmail(email);
    if (!normalized) return '';
    const user = getUsers().find(function (item) { return normalizeEmail(item.email) === normalized; });
    if (!user) return '';
    if (user.role === 'admin') return 'Администратор';
    if (user.isLeader) return 'Руководитель клуба';
    if (user.isEditor) return 'Редактор';
    return 'Участник клуба';
  }

  function cardCopy(card) {
    if (!card) return null;
    const copy = Object.assign({}, card);
    if (copy.kind === undefined) copy.kind = 'account';
    if (copy.key === undefined) copy.key = copy.email || copy.slug || '';
    if (copy.radio === undefined || copy.radio === null) copy.radio = '';
    if (copy.radioPrev === undefined || copy.radioPrev === null) copy.radioPrev = '';
    if (copy.joinedAt === undefined || copy.joinedAt === null) copy.joinedAt = '';
    if (copy.isSk === undefined || copy.isSk === null) copy.isSk = false;
    if (copy.socials === undefined || copy.socials === null) copy.socials = {};
    if (copy.mail === undefined || copy.mail === null) {
      copy.mail = copy.email ? normalizeEmail(copy.email) : '';
    }
    if (copy.callsign === undefined || copy.callsign === null) copy.callsign = '';
    if (copy.position === undefined || copy.position === null) copy.position = '';
    if (copy.role === undefined || copy.role === null) copy.role = cardRole(copy.email);
    return copy;
  }

  function uniqueCardSlug(base, map, ignoreEmail) {
    const ignore = normalizeEmail(ignoreEmail);
    const used = Object.keys(map).map(function (key) { return map[key]; })
      .filter(function (card) { return card && normalizeEmail(card.email) !== ignore; })
      .map(function (card) { return String(card.slug || ''); });
    let slug = base || 'user';
    let index = 2;
    while (used.indexOf(slug) !== -1) {
      slug = (base || 'user') + '-' + index;
      index += 1;
    }
    return slug;
  }

  function createLocalCard(user, map) {
    const target = map || readCards();
    const card = {
      email: normalizeEmail(user.email),
      slug: uniqueCardSlug(cardSlugBase(user), target),
      name: String(user.name || ''),
      callsign: String(user.callsign || ''),
      radio: '',
      mail: normalizeEmail(user.email),
      position: '',
      photo: '',
      bio: '',
      contacts: '',
      visibility: 'public',
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    target[card.email] = card;
    writeCards(target);
    return card;
  }

  function ensureLocalCard(user) {
    if (!user || !normalizeEmail(user.email)) return null;
    const map = readCards();
    const email = normalizeEmail(user.email);
    const card = map[email] || createLocalCard(user, map);
    return cardCopy(card);
  }

  function syncLocalCard(user, oldCallsign, oldEmail) {
    if (!user || !normalizeEmail(user.email)) return null;
    const map = readCards();
    const email = normalizeEmail(user.email);
    const previous = normalizeEmail(oldEmail || '');
    let card = map[email];
    if (!card && previous && map[previous]) {
      card = map[previous];
      delete map[previous];
    }
    if (!card) {
      const keys = Object.keys(map);
      for (let i = 0; i < keys.length; i += 1) {
        if (normalizeEmail(map[keys[i]].email) === email) {
          card = map[keys[i]];
          delete map[keys[i]];
          break;
        }
      }
    }
    if (!card) return ensureLocalCard(user);

    card.email = email;
    card.name = String(user.name || '');
    card.callsign = String(user.callsign || '');
    if (oldCallsign !== undefined &&
        String(oldCallsign || '').trim().toUpperCase() !== String(user.callsign || '').trim().toUpperCase() &&
        String(user.callsign || '').trim() !== '') {
      const preferred = uniqueCardSlug(cardSlugBase(user), map, email);
      if (preferred !== card.slug) card.slug = preferred;
    }
    card.updatedAt = Date.now();
    map[email] = card;
    writeCards(map);
    return cardCopy(card);
  }

   
  function applyLocalCardDetails(email, details) {
    const normalized = normalizeEmail(email);
    if (!normalized) return null;
    const map = readCards();
    let card = map[normalized];
    if (!card) {
      const user = getUsers().find(function (item) { return normalizeEmail(item.email) === normalized; });
      if (!user) return null;
      card = createLocalCard(user, map);
    }
    const source = details || {};
    if (source.radio !== undefined) card.radio = String(source.radio || '').trim().toUpperCase().replace(/\s+/g, '');
    if (source.mail !== undefined) card.mail = String(source.mail || '').trim().toLowerCase();
    if (source.bio !== undefined) card.bio = String(source.bio || '').trim();
    if (source.position !== undefined) card.position = String(source.position || '').trim().replace(/\s+/g, ' ');
    if (source.joinedAt !== undefined) card.joinedAt = String(source.joinedAt || '').trim();
    card.updatedAt = Date.now();
    map[normalized] = card;
    writeCards(map);
    return cardCopy(card);
  }

  function removeLocalCard(email) {
    const normalized = normalizeEmail(email);
    if (!normalized) return;
    const map = readCards();
    if (!map[normalized]) return;
    delete map[normalized];
    writeCards(map);
  }

  function ensureLocalCards() {
    const map = readCards();
    let changed = false;
    const emails = [];
    getUsers().forEach(function (user) {
      const email = normalizeEmail(user.email);
      emails.push(email);
      if (!map[email]) {
        map[email] = {
          email: email,
          slug: uniqueCardSlug(cardSlugBase(user), map),
          name: String(user.name || ''),
          callsign: String(user.callsign || ''),
          radio: '',
          mail: email,
          position: '',
          photo: '',
          bio: '',
          contacts: '',
          visibility: 'public',
          createdAt: Date.now(),
          updatedAt: Date.now()
        };
        changed = true;
      }
    });
    if (changed) writeCards(map);
  }

  function localCardByKey(map, key) {
    const value = String(key || '').trim();
    if (!value) return null;
    const email = normalizeEmail(value);
    if (map[email]) return map[email];
    const wanted = value.toLowerCase();
    const keys = Object.keys(map);
    for (let i = 0; i < keys.length; i += 1) {
      const card = map[keys[i]];
      if (card && String(card.slug || '').toLowerCase() === wanted) return card;
    }
    return null;
  }

  function resolveLocalCard(email) {
    const normalized = normalizeEmail(email);
    if (!currentUser) throw new Error('Нужно войти в клуб.');
    const owner = normalizeEmail(currentUser.email) === normalized;
    if (!owner && !currentUser.isAdmin) throw new Error('Недостаточно прав для этой визитки.');
    const map = readCards();
    let card = map[normalized];
    if (!card) {
      const user = getUsers().find(function (item) { return normalizeEmail(item.email) === normalized; });
      if (!user) throw new Error('Пользователь не найден.');
      card = createLocalCard(user, map);
    }
    return { map: map, card: card };
  }

   
  function canSeeLocalCard(card) {
    return Boolean(card);
  }

  async function getCard(key) {
    const wanted = String(key || '').trim();
    if (apiMode) {
      if (wanted.indexOf('@') !== -1) {
        try {
          const data = await Api.get('api/cards.php?email=' + encodeURIComponent(normalizeEmail(wanted)));
          return { card: data.card || null, locked: Boolean(data.locked) };
        } catch (error) {
          if (error.status === 401 || error.status === 403) return { card: null, locked: true };
          throw error;
        }
      }
      const member = await getMemberCard(wanted);
      if (member) return { card: member, locked: false };
      const data = await Api.get('api/cards.php?slug=' + encodeURIComponent(wanted));
      return { card: data.card || null, locked: Boolean(data.locked) };
    }
    if (wanted.indexOf('@') === -1) {
      const member = buildLocalMemberCards().find(function (card) {
        return card.key === wanted || String(card.slug || '').toLowerCase() === wanted.toLowerCase();
      });
      if (member) return { card: memberCardCopy(member), locked: false };
    }
    const map = readCards();
    const card = localCardByKey(map, wanted);
    if (!card) return { card: null, locked: false };
    if (wanted.indexOf('@') !== -1) {
      const owner = currentUser && normalizeEmail(currentUser.email) === normalizeEmail(card.email);
      if (!currentUser || (!owner && !currentUser.isAdmin)) return { card: null, locked: true };
      return { card: cardCopy(card), locked: false };
    }
    return { card: cardCopy(card), locked: false };
  }

  

  async function getAccountCard(key) {
    const wanted = String(key || '').trim();
    if (!wanted) return { card: null, locked: false };
    if (apiMode) {
      const data = await Api.get('api/cards.php?slug=' + encodeURIComponent(wanted));
      return { card: data.card || null, locked: Boolean(data.locked) };
    }
    const map = readCards();
    const card = localCardByKey(map, wanted);
    return { card: card ? cardCopy(card) : null, locked: false };
  }

  async function listCards() {
    if (apiMode) {
      const data = await Api.get('api/cards.php');
      return Array.isArray(data.cards) ? data.cards : [];
    }
    const map = readCards();
    return Object.keys(map).map(function (key) { return map[key]; })
      .filter(canSeeLocalCard)
      .sort(function (a, b) {
        return String(a.name || '').localeCompare(String(b.name || ''), 'ru');
      })
      .map(cardCopy);
  }

   

  function registryMemberRows() {
    if (window.DivizionContent && typeof window.DivizionContent.getCallsigns === 'function') {
      return window.DivizionContent.getCallsigns().map(function (item) {
        return {
          id: String(item.id || ''),
          sign: String(item.sign || ''),
          name: String(item.name || ''),
          date: String(item.date || ''),
          email: String(item.email || ''),
          radio: String(item.radio || ''),
          position: String(item.position || ''),
          active: Boolean(item.active),
          roundtable: String(item.roundtable || ''),
          leader: Boolean(item.leader),
          group: String(item.group || '')
        };
      });
    }
    const source = window.DIVIZION_CALLSIGNS || {};
    const rows = [];
    (source.groups || []).forEach(function (group) {
      (group.items || []).forEach(function (row, index) {
        rows.push({
          id: 'base-' + group.id + '-' + index,
          sign: String(row[0] || ''),
          name: String(row[1] || ''),
          date: String(row[2] || ''),
          email: String(row[3] || ''),
          radio: String(row[4] || ''),
          position: String(row[6] || ''),
          group: String(group.id || '')
        });
      });
    });
    return rows;
  }

  function memberCardDateParts(value) {
    const source = String(value || '').trim();
    const isSk = /^SK\b/i.test(source);
    const joined = isSk ? source.replace(/^SK\s*[-–—:]?\s*/i, '').trim() : source;
    return { joinedAt: joined, isSk: isSk };
  }

  function memberCardPosition(value) {
    const text = String(value || '').trim().replace(/\s+/g, ' ');
    return text || 'Участник Дивизиона';
  }

  function memberCardKeyBase(row) {
    return cardSlugBase({
      callsign: String((row && (row.sign || row.callsign)) || ''),
      name: String((row && row.name) || '')
    });
  }

  function memberLocalState() {
    const state = readJSON(KEYS.memberCards, {});
    if (!state || typeof state !== 'object' || Array.isArray(state)) {
      return { edits: {}, photos: {}, removed: [], added: [] };
    }
    if (!state.edits || typeof state.edits !== 'object') state.edits = {};
    if (!state.photos || typeof state.photos !== 'object') state.photos = {};
    if (!Array.isArray(state.removed)) state.removed = [];
    if (!Array.isArray(state.added)) state.added = [];
    return state;
  }

  function writeMemberLocalState(state) {
    writeJSON(KEYS.memberCards, state);
  }

  function memberCardCopy(card) {
    if (!card) return null;
    const copy = Object.assign({}, card);
    copy.kind = 'member';
    copy.name = String(copy.name || '');
    copy.callsign = String(copy.callsign || '');
    copy.radio = String(copy.radio || '');
    copy.radioPrev = String(copy.radioPrev || '');
    copy.joinedAt = String(copy.joinedAt || '');
    copy.position = memberCardPosition(copy.position);
    copy.mail = normalizeEmail(copy.mail || '');
    copy.photo = String(copy.photo || '');
    copy.bio = String(copy.bio || '');
    copy.socials = copy.socials && typeof copy.socials === 'object' ? copy.socials : {};
    copy.isSk = Boolean(copy.isSk);
    copy.active = Boolean(copy.active);
    copy.roundtable = ['yes', 'rare', 'no'].indexOf(String(copy.roundtable || '')) !== -1
      ? String(copy.roundtable)
      : '';
    copy.leader = Boolean(copy.leader);
    copy.sourceId = String(copy.sourceId || '');
    copy.role = '';
    copy.visibility = 'public';
    copy.key = String(copy.key || copy.slug || '');
    copy.slug = String(copy.slug || copy.key || '');
    copy.folder = String(copy.folder || copy.slug || '').toUpperCase();
    copy.page = apiMode && copy.folder ? 'users/' + encodeURIComponent(copy.folder) + '/' : '';
    if (!copy.createdAt) copy.createdAt = Date.now();
    if (!copy.updatedAt) copy.updatedAt = copy.createdAt;
    return copy;
  }

  function localMemberCard(row, key, edit) {
    const dates = memberCardDateParts(row.date);
    const card = memberCardCopy({
      key: key,
      slug: key,
      folder: key.toUpperCase(),
      sourceId: row.id || '',
      name: row.name || '',
      callsign: row.sign || '',
      radio: row.radio || '',
      radioPrev: '',
      joinedAt: dates.joinedAt,
      isSk: dates.isSk,
      active: Boolean(row.active),
      roundtable: String(row.roundtable || ''),
      leader: Boolean(row.leader),
      position: memberCardPosition(row.position),
      mail: row.email || '',
      socials: {},
      photo: '',
      bio: '',
      createdAt: Date.now(),
      updatedAt: Date.now()
    });
    return Object.assign(card, edit || {});
  }

  function buildLocalMemberCards() {
    const state = memberLocalState();
    const cards = [];
    const used = {};
    function uniqueKey(base) {
      let value = base || 'member';
      let index = 2;
      while (used[value]) {
        value = (base || 'member') + '-' + index;
        index += 1;
      }
      used[value] = true;
      return value;
    }
    registryMemberRows().forEach(function (row) {
      const key = uniqueKey(memberCardKeyBase(row));
      if (state.removed.indexOf(key) !== -1 || (row.id && state.removed.indexOf(row.id) !== -1)) return;
      const edit = state.edits[key] || {};
      const card = localMemberCard(row, key, edit);
      if (state.photos[key]) card.photo = state.photos[key];
      cards.push(card);
    });
    state.added.forEach(function (item) {
      if (!item || !item.key) return;
      if (state.removed.indexOf(item.key) !== -1) return;
      const card = memberCardCopy(item);
      if (state.edits[item.key]) Object.assign(card, state.edits[item.key]);
      if (state.photos[item.key]) card.photo = state.photos[item.key];
      used[card.key] = true;
      cards.push(card);
    });
    return cards.sort(function (a, b) {
      return String(a.callsign || a.name || '').localeCompare(String(b.callsign || b.name || ''), 'ru');
    });
  }

  

  let memberRemovedSources = [];

  async function listMemberCards() {
    if (apiMode) {
      const data = await Api.get('api/member-cards.php');
      memberRemovedSources = Array.isArray(data.removed)
        ? data.removed.map(function (id) { return String(id || ''); }).filter(Boolean)
        : [];
      return Array.isArray(data.cards) ? data.cards.map(memberCardCopy) : [];
    }
    memberRemovedSources = [];
    return buildLocalMemberCards();
  }

  function removedMemberSources() {
    return memberRemovedSources.slice();
  }

  function accountCardKey(card) {
    return normalizeLogin(card && card.callsign) || normalizeEmail(card && (card.email || card.mail));
  }

  function mergeAccountIntoMember(member, account) {
    const card = Object.assign({}, member);
    if (!account) return card;
    

    if (account.registeredAt || account.createdAt) {
      card.accountCreatedAt = Number(account.registeredAt || account.createdAt) || 0;
    }
    if (!card.mail) card.mail = account.mail || account.email || '';
    if (!card.photo && account.photo) {
      card.photo = account.photo;
      

      card.photoUpdatedAt = account.updatedAt || account.registeredAt || 0;
    }
    if (!card.bio) card.bio = account.bio || '';
    if (!card.radio) card.radio = account.radio || '';
    if (!card.position || card.position === 'Участник Дивизиона') {
      card.position = memberCardPosition(account.position || card.position);
    }
    return card;
  }

  async function listAllCards() {
    const accounts = await listCards();
    const members = await listMemberCards();
    const memberKeys = {};
    const accountByKey = {};
    accounts.forEach(function (card) {
      const key = accountCardKey(card);
      if (key) accountByKey[key] = card;
    });
    

    function personKey(card) {
      const sign = normalizeLogin(card && card.callsign);
      const name = String((card && card.name) || '').trim().toLowerCase()
        .replace(/ё/g, 'е').replace(/\s+/g, ' ');
      return sign && name ? sign + '|' + name : '';
    }
    const seenPeople = {};
    const result = [];
    members.forEach(function (card) {
      const key = normalizeLogin(card.callsign);
      const person = personKey(card);
      if (person && seenPeople[person]) {
        const kept = seenPeople[person];
        ['mail', 'photo', 'bio', 'radio'].forEach(function (field) {
          if (!kept[field] && card[field]) kept[field] = card[field];
        });
        if (key) memberKeys[key] = true;
        return;
      }
      const merged = mergeAccountIntoMember(card, key ? accountByKey[key] : null);
      if (person) seenPeople[person] = merged;
      if (key) memberKeys[key] = true;
      result.push(merged);
    });
    accounts.forEach(function (card) {
      const key = accountCardKey(card);
      if (key && memberKeys[key]) return;
      result.push(Object.assign({ kind: 'account', key: card.email }, card));
    });
    return result.sort(function (a, b) {
      return String(a.callsign || a.name || '').localeCompare(String(b.callsign || b.name || ''), 'ru');
    });
  }

  async function getMemberCard(key) {
    const wanted = String(key || '').trim();
    if (!wanted) return null;
    if (apiMode) {
      const data = await Api.get('api/member-cards.php?key=' + encodeURIComponent(wanted));
      return data.card ? memberCardCopy(data.card) : null;
    }
    const cards = buildLocalMemberCards();
    return cards.find(function (card) {
      return card.key === wanted || String(card.slug || '').toLowerCase() === wanted.toLowerCase();
    }) || null;
  }

  function memberSocialUrl(value, network) {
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

  

  function normalizeMemberDate(value) {
    const raw = String(value == null ? '' : value).trim();
    const pad = function (part) { return ('0' + String(Number(part))).slice(-2); };
    let match = raw.match(/^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})$/);
    if (match) return match[3] + '.' + pad(match[2]) + '.' + pad(match[1]);
    match = raw.match(/^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})$/);
    if (match) return match[1] + '.' + pad(match[2]) + '.' + pad(match[3]);
    return raw;
  }

  function readMemberCardInput(data) {
    const source = data || {};
    const socials = source.socials && typeof source.socials === 'object' ? source.socials : {};
    const details = {
      name: String(source.name || '').trim().replace(/\s+/g, ' '),
      callsign: String(source.callsign || '').trim().replace(/\s+/g, ' '),
      radio: String(source.radio || '').trim().toUpperCase().replace(/\s+/g, ''),
      radioPrev: String(source.radioPrev || '').trim().toUpperCase().replace(/\s+/g, ''),
      joinedAt: normalizeMemberDate(source.joinedAt),
      position: memberCardPosition(source.position),
      mail: normalizeEmail(source.mail || ''),
      bio: String(source.bio || '').trim(),
      isSk: Boolean(source.isSk),
      active: Boolean(source.active),
      roundtable: ['yes', 'rare', 'no'].indexOf(String(source.roundtable || '')) !== -1
        ? String(source.roundtable)
        : '',
      leader: Boolean(source.leader),
      sourceId: String(source.sourceId || '').trim(),
      socials: {}
    };
    if (!details.callsign) throw new Error('Укажите гражданский позывной участника.');
    if (details.name.length > CARD_LIMITS.name || details.callsign.length > CARD_LIMITS.callsign) {
      throw new Error('Имя или позывной слишком длинные.');
    }
    if (cardHasPhone(details.name) || cardHasPhone(details.callsign)) {
      throw new Error('Телефон в карточке не указываем: для связи оставьте почтовый ящик.');
    }
    [details.radio, details.radioPrev].forEach(function (value) {
      if (value && (value.length > CARD_LIMITS.radio || !CARD_RADIO_RE.test(value))) {
        throw new Error('Радиолюбительский позывной — латиница, цифры, дефис или дробь.');
      }
    });
    if (details.position.length > CARD_LIMITS.position) throw new Error('Должность в клубе — не больше 80 символов.');
    if (cardHasPhone(details.position)) throw new Error('Телефон в должности не указываем.');
    if (details.mail && (details.mail.length > CARD_LIMITS.mail || !CARD_EMAIL_RE.test(details.mail))) {
      throw new Error('Проверьте адрес почтового ящика.');
    }
    if (details.bio.length > CARD_LIMITS.bio) throw new Error('Дополнительная информация — не больше 600 символов.');
    if (cardHasPhone(details.bio)) throw new Error('Телефон в карточке не указываем: для связи оставьте почтовый ящик.');
    ['vk', 'telegram', 'website'].forEach(function (network) {
      const value = String(socials[network] || '').trim();
      if (!value) return;
      if (value.length > CARD_LIMITS.social) throw new Error('Ссылка на социальную сеть слишком длинная.');
      const url = memberSocialUrl(value, network);
      if (!url) throw new Error('Проверьте ссылку на социальную сеть.');
      details.socials[network] = url;
    });
    return details;
  }

  async function saveMemberCard(key, data) {
    const details = readMemberCardInput(data);
    if (apiMode) {
      const result = await Api.post('api/member-cards.php', Object.assign({
        action: 'save',
        key: String(key || '')
      }, details));
      return memberCardCopy(result.card);
    }
    const state = memberLocalState();
    const cards = buildLocalMemberCards();
    let card = key ? cards.find(function (item) { return item.key === key; }) : null;
    if (!card) {
      const base = memberCardKeyBase({ sign: details.callsign, name: details.name });
      let nextKey = base;
      let index = 2;
      

      while (state.removed.indexOf(nextKey) !== -1 ||
        cards.some(function (item) { return item.key === nextKey; })) {
        nextKey = base + '-' + index;
        index += 1;
      }
      card = memberCardCopy(Object.assign({
        key: nextKey,
        slug: nextKey,
        folder: nextKey.toUpperCase(),
        sourceId: '',
        photo: '',
        createdAt: Date.now()
      }, details));
      state.added.push(card);
    } else {
      Object.assign(card, details);
      state.edits[card.key] = Object.assign({}, state.edits[card.key], details);
    }
    card.updatedAt = Date.now();
    writeMemberLocalState(state);
    return memberCardCopy(card);
  }

  async function removeMemberCard(key) {
    const wanted = String(key || '').trim();
    if (!wanted) return false;
    if (apiMode) {
      await Api.post('api/member-cards.php', { action: 'remove', key: wanted });
      return true;
    }
    const state = memberLocalState();
    if (state.removed.indexOf(wanted) === -1) state.removed.push(wanted);
    state.added = state.added.filter(function (item) { return item.key !== wanted; });
    delete state.edits[wanted];
    delete state.photos[wanted];
    writeMemberLocalState(state);
    return true;
  }

  async function uploadMemberCardPhoto(key, blob) {
    const wanted = String(key || '').trim();
    if (!wanted) throw new Error('Сначала сохраните карточку.');
    if (!blob) throw new Error('Фото не выбрано.');
    if (blob.size > CARD_LIMITS.photoBytes) throw new Error('Фото больше 150 КБ.');
    if (apiMode) {
      const form = new FormData();
      form.append('key', wanted);
      form.append('photo', blob, 'member-card.jpg');
      const result = await Api.post('api/member-card-photo.php', form);
      return memberCardCopy(result.card);
    }
    const state = memberLocalState();
    const dataUrl = await blobToDataURL(blob);
    state.photos[wanted] = dataUrl;
    writeMemberLocalState(state);
    return getMemberCard(wanted);
  }

  async function removeMemberCardPhoto(key) {
    const wanted = String(key || '').trim();
    if (!wanted) return null;
    if (apiMode) {
      const result = await Api.post('api/member-cards.php', { action: 'removePhoto', key: wanted });
      return memberCardCopy(result.card);
    }
    const state = memberLocalState();
    delete state.photos[wanted];
    if (state.edits[wanted]) state.edits[wanted].photo = '';
    writeMemberLocalState(state);
    return getMemberCard(wanted);
  }

  async function syncMemberCards(rows) {
    if (!apiMode) return 0;
    const result = await Api.post('api/member-cards.php', {
      action: 'sync',
      rows: Array.isArray(rows) ? rows : []
    });
    return Number(result.created || 0);
  }

  function readCardInput(data) {
    const source = data || {};
    const bio = String(source.bio || '').trim();
    const radio = String(source.radio || '').trim().toUpperCase().replace(/\s+/g, '');
    const mail = String(source.mail || '').trim().toLowerCase();
    const position = String(source.position || '').trim().replace(/\s+/g, ' ');
    if (bio.length > CARD_LIMITS.bio) throw new Error('Свободная информация — не больше 600 символов.');
    if (cardHasPhone(bio)) throw new Error('Телефон в визитке не указываем: для связи оставьте почтовый ящик.');
    if (position.length > CARD_LIMITS.position) throw new Error('Должность в клубе — не больше 80 символов.');
    if (cardHasPhone(position)) throw new Error('Телефон в должности не указываем.');
    if (radio.length > CARD_LIMITS.radio || (radio && !CARD_RADIO_RE.test(radio))) {
      throw new Error('Радиолюбительский позывной — латиница, цифры, дефис или дробь.');
    }
    if (mail.length > CARD_LIMITS.mail || (mail && !CARD_EMAIL_RE.test(mail))) {
      throw new Error('Проверьте адрес почтового ящика.');
    }
    


    const joinedAt = source.joinedAt === undefined || source.joinedAt === null
      ? null
      : String(source.joinedAt).trim();
    return { bio: bio, radio: radio, mail: mail, position: position, joinedAt: joinedAt };
  }

  async function saveCard(email, data) {
    const input = readCardInput(data);
    const owner = normalizeEmail(email);
    if (input.radio) {
      const cards = readCards();
      const radioTaken = Object.keys(cards).some(function (key) {
        return normalizeEmail(key) !== owner && normalizeLogin(cards[key] && cards[key].radio) === normalizeLogin(input.radio);
      });
      if (radioTaken) throw new Error('Этот радиолюбительский позывной уже занят другим участником.');
      const account = getUsers().find(function (user) {
        return normalizeEmail(user.email) !== owner && normalizeLogin(user.callsign) === normalizeLogin(input.radio);
      });
      if (account) throw new Error('Этот позывной уже занят другим участником.');
    }
    if (input.mail) {
      const cards = readCards();
      const mailTaken = Object.keys(cards).some(function (key) {
        return normalizeEmail(key) !== owner && normalizeEmail(cards[key] && cards[key].mail) === input.mail;
      });
      if (mailTaken) throw new Error('Этот почтовый ящик уже указан в другой визитке.');
      const account = getUsers().find(function (user) {
        return normalizeEmail(user.email) !== owner && normalizeEmail(user.email) === input.mail;
      });
      if (account) throw new Error('Этот почтовый ящик уже занят другой учётной записью.');
    }
    if (apiMode) {
      const payload = {
        action: 'save',
        email: normalizeEmail(email),
        bio: input.bio,
        radio: input.radio,
        mail: input.mail,
        position: input.position
      };
      if (input.joinedAt !== null) payload.joinedAt = input.joinedAt;
      const result = await Api.post('api/cards.php', payload);
      return result.card;
    }
    const target = resolveLocalCard(email);
    const card = target.card;
    card.bio = input.bio;
    card.radio = input.radio;
    card.mail = input.mail;
    card.position = input.position;
    if (input.joinedAt !== null) card.joinedAt = input.joinedAt;
    card.visibility = 'public';
    card.updatedAt = Date.now();
    target.map[normalizeEmail(card.email)] = card;
    writeCards(target.map);
    return cardCopy(card);
  }

  async function removeCardPhoto(email) {
    if (apiMode) {
      const result = await Api.post('api/cards.php', {
        action: 'removePhoto',
        email: normalizeEmail(email)
      });
      return result.card;
    }
    const target = resolveLocalCard(email);
    target.card.photo = '';
    target.card.updatedAt = Date.now();
    target.map[normalizeEmail(target.card.email)] = target.card;
    writeCards(target.map);
    return cardCopy(target.card);
  }

  function blobToDataURL(blob) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || '')); };
      reader.onerror = function () { reject(new Error('Не удалось прочитать фото.')); };
      reader.readAsDataURL(blob);
    });
  }

  function loadCardImage(file) {
    return new Promise(function (resolve, reject) {
      const url = window.URL.createObjectURL(file);
      const image = new Image();
      image.onload = function () {
        window.URL.revokeObjectURL(url);
        resolve(image);
      };
      image.onerror = function () {
        window.URL.revokeObjectURL(url);
        reject(new Error('Не удалось открыть изображение. Подойдёт JPEG, PNG или WebP.'));
      };
      image.src = url;
    });
  }

  function canvasToBlob(canvas, quality) {
    return new Promise(function (resolve) {
      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob(function (blob) { resolve(blob); }, 'image/jpeg', quality);
        return;
      }
      const data = canvas.toDataURL('image/jpeg', quality);
      const parts = data.split(',');
      const binary = window.atob(parts[1] || '');
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      resolve(new Blob([bytes], { type: 'image/jpeg' }));
    });
  }

  async function prepareCardPhoto(file) {
    if (!file) throw new Error('Фото не выбрано.');
    if (file.size > CARD_LIMITS.sourceBytes) {
      throw new Error('Исходное фото больше 12 МБ. Выберите файл поменьше.');
    }
    if (file.type && String(file.type).indexOf('image/') !== 0) {
      throw new Error('Подойдёт изображение: JPEG, PNG или WebP.');
    }
    const image = await loadCardImage(file);
    if (!image.naturalWidth || !image.naturalHeight) {
      throw new Error('Не удалось определить размер изображения.');
    }
    const canvas = document.createElement('canvas');
    canvas.width = 200;
    canvas.height = 200;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Браузер не может обработать фото.');
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    const sx = Math.round((image.naturalWidth - side) / 2);
    const sy = Math.round((image.naturalHeight - side) / 2);
    context.fillStyle = '#f2f4f7';
    context.fillRect(0, 0, 200, 200);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, sx, sy, side, side, 0, 0, 200, 200);

    let blob = null;
    for (let quality = 0.9; quality >= 0.35; quality -= 0.05) {
      blob = await canvasToBlob(canvas, quality);
      if (blob && blob.size <= CARD_LIMITS.photoBytes) break;
    }
    if (!blob) throw new Error('Не удалось сохранить фото. Попробуйте другое изображение.');
    if (blob.size > CARD_LIMITS.photoBytes) {
      throw new Error('Фото не удалось уложить в 150 КБ. Выберите изображение попроще.');
    }
    const dataUrl = await blobToDataURL(blob);
    return { blob: blob, dataUrl: dataUrl, size: blob.size };
  }

  async function uploadCardPhoto(email, blob) {
    if (!blob) throw new Error('Фото не выбрано.');
    if (blob.size > CARD_LIMITS.photoBytes) throw new Error('Фото больше 150 КБ.');
    if (apiMode) {
      const form = new FormData();
      form.append('email', normalizeEmail(email));
      form.append('photo', blob, 'card.jpg');
      const result = await Api.post('api/card-photo.php', form);
      return result.card;
    }
    const dataUrl = await blobToDataURL(blob);
    const target = resolveLocalCard(email);
    target.card.photo = dataUrl;
    target.card.updatedAt = Date.now();
    target.map[normalizeEmail(target.card.email)] = target.card;
    writeCards(target.map);
    return cardCopy(target.card);
  }

  function cardLimits() {
    return Object.assign({}, CARD_LIMITS);
  }

  function isRemote() {
    return apiMode;
  }

  function onChange(listener) {
    listeners.add(listener);
    return function () { listeners.delete(listener); };
  }

   

  function getSaved(email) {
    if (!email) return [];
    const map = readJSON(KEYS.saved, {});
    const list = map[email];
    return Array.isArray(list) ? list : [];
  }

  function isSaved(email, articleId) {
    return getSaved(email).indexOf(articleId) !== -1;
  }

  function toggleSaved(email, articleId) {
    if (!email) return false;
    const map = readJSON(KEYS.saved, {});
    const list = Array.isArray(map[email]) ? map[email].slice() : [];
    const index = list.indexOf(articleId);
    if (index === -1) list.unshift(articleId);
    else list.splice(index, 1);
    map[email] = list;
    writeJSON(KEYS.saved, map);
    return index === -1;
  }

   

  function getRsvps(email) {
    if (!email) return [];
    const map = readJSON(KEYS.rsvp, {});
    const list = map[email];
    return Array.isArray(list) ? list : [];
  }

  function isRsvped(email, eventId) {
    return getRsvps(email).indexOf(eventId) !== -1;
  }

  function toggleRsvp(email, eventId) {
    if (!email) return false;
    const map = readJSON(KEYS.rsvp, {});
    const list = Array.isArray(map[email]) ? map[email].slice() : [];
    const index = list.indexOf(eventId);
    if (index === -1) list.push(eventId);
    else list.splice(index, 1);
    map[email] = list;
    writeJSON(KEYS.rsvp, map);
    return index === -1;
  }

   

  

  let apiLikes = {};
  let likesPromise = null;

  function likeUsersFromCache(articleId) {
    const list = apiLikes[articleId];
    return Array.isArray(list) ? list.slice() : [];
  }

  async function loadLikes(force) {
    if (!apiMode) return apiLikes;
    if (likesPromise && !force) return likesPromise;
    likesPromise = (async function () {
      try {
        const data = await Api.get('api/likes.php');
        apiLikes = data && data.likes && typeof data.likes === 'object' ? data.likes : {};
      } catch (error) {
         
      }
      return apiLikes;
    }()).finally(function () {
      likesPromise = null;
    });
    return likesPromise;
  }

  function getLikeUsers(articleId) {
    if (apiMode) return likeUsersFromCache(articleId);
    return getLikes(articleId).map(function (email) {
      return { id: 0, name: email, callsign: '', email: email };
    });
  }

  function isLikedBy(user, articleId) {
    if (!user) return false;
    if (apiMode) {
      return likeUsersFromCache(articleId).some(function (item) {
        return Number(item.id) === Number(user.id);
      });
    }
    return getLikes(articleId).indexOf(user.email) !== -1;
  }

  async function toggleLikeAsync(user, articleId) {
    if (!user) return { liked: false, count: 0, users: [] };
    if (apiMode) {
      const data = await Api.post('api/likes.php', { action: 'toggle', article: articleId });
      const list = Array.isArray(data && data.likes) ? data.likes : [];
      apiLikes[articleId] = list;
      return { liked: Boolean(data && data.liked), count: list.length, users: list };
    }
    const result = toggleLike(user.email, articleId);
    return { liked: result.liked, count: result.count, users: getLikeUsers(articleId) };
  }

  function getLikes(articleId) {
    const map = readJSON(KEYS.likes, {});
    const list = map[articleId];
    return Array.isArray(list) ? list : [];
  }

  function isLiked(email, articleId) {
    return Boolean(email) && getLikes(articleId).indexOf(email) !== -1;
  }

  function toggleLike(email, articleId) {
    if (!email) return { liked: false, count: getLikes(articleId).length };
    const map = readJSON(KEYS.likes, {});
    const list = Array.isArray(map[articleId]) ? map[articleId].slice() : [];
    const index = list.indexOf(email);
    if (index === -1) list.push(email);
    else list.splice(index, 1);
    map[articleId] = list;
    writeJSON(KEYS.likes, map);
    return { liked: index === -1, count: list.length };
  }

   

  function getComments(articleId) {
    const map = readJSON(KEYS.comments, {});
    const list = map[articleId];
    return Array.isArray(list) ? list : [];
  }

  function addComment(articleId, user, text) {
    if (!user) throw new Error('Войдите, чтобы оставить комментарий.');
    const value = String(text || '').trim();
    if (value.length < 3) throw new Error('Комментарий слишком короткий.');
    if (value.length > 600) throw new Error('Комментарий длиннее 600 символов.');
    const map = readJSON(KEYS.comments, {});
    const list = Array.isArray(map[articleId]) ? map[articleId].slice() : [];
    const comment = {
      id: 'c-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
      email: user.email,
      name: user.name,
      callsign: user.callsign || '',
      initials: user.initials,
      color: user.color,
      text: value,
      createdAt: Date.now()
    };
    list.unshift(comment);
    map[articleId] = list;
    writeJSON(KEYS.comments, map);
    return comment;
  }

   

  const JOIN_MAILBOX = 'Divizion@samaracb.ru';

  function addApplication(data) {
    const list = readJSON(KEYS.applications, []);
    const application = Object.assign({}, data, {
      id: 'app-' + Date.now().toString(36),
      createdAt: Date.now()
    });
    list.unshift(application);
    writeJSON(KEYS.applications, list);
    return application;
  }

  function getApplications() {
    const list = readJSON(KEYS.applications, []);
    return Array.isArray(list) ? list : [];
  }

  

  async function checkAvailability(data) {
    const source = data || {};
    const email = normalizeEmail(source.email);
    const callsign = String(source.callsign || '').trim();
    const login = normalizeLogin(source.login);
    if (apiMode) {
      return Api.post('api/applications.php', {
        action: 'check',
        email: email,
        callsign: callsign,
        login: login
      });
    }
    const users = getUsers();
    const cards = readCards();
    const emailTaken = Boolean(email) && (
      users.some(function (user) { return normalizeEmail(user.email) === email; }) ||
      Object.keys(cards).some(function (key) { return normalizeEmail(cards[key] && cards[key].mail) === email; })
    );
    const callsignTaken = Boolean(callsign) && (
      users.some(function (user) { return normalizeLogin(user.callsign) === normalizeLogin(callsign); }) ||
      Object.keys(cards).some(function (key) {
        const card = cards[key] || {};
        return normalizeLogin(card.callsign) === normalizeLogin(callsign) ||
          normalizeLogin(card.radio) === normalizeLogin(callsign);
      })
    );
    const loginTaken = Boolean(login) && (
      users.some(function (user) {
        return normalizeLogin(user.login) === login || normalizeLogin(user.callsign) === login;
      }) ||
      Object.keys(cards).some(function (key) {
        return normalizeLogin(cards[key] && cards[key].radio) === login;
      })
    );
    return {
      email: {
        taken: emailTaken,
        message: emailTaken ? 'Этот почтовый ящик уже занят. Укажите другой или войдите в клуб.' : ''
      },
      callsign: {
        taken: callsignTaken,
        message: callsignTaken ? 'Такой позывной уже занят. Придумайте другой.' : ''
      },
      login: {
        taken: loginTaken,
        message: loginTaken ? 'Такой логин уже занят.' : ''
      }
    };
  }

  function applicationMailto(data) {
    const source = data || {};
    const lines = [
      'Здравствуйте!',
      '',
      'Заявка в дивизион.',
      'Имя: ' + String(source.name || '').trim(),
      'Желаемый позывной: ' + String(source.callsign || '').trim(),
      'Почтовый ящик: ' + normalizeEmail(source.email),
      source.city ? 'Откуда: ' + String(source.city).trim() : '',
      source.about ? 'О себе: ' + String(source.about).trim() : '',
      '',
      'Позывной проверен на сайте — свободен.',
      'Прошу рассмотреть заявку и выдать доступ на сайт.'
    ].filter(function (line) { return line !== ''; });
    const subject = 'Заявка в дивизион: ' + String(source.callsign || '').trim();
    return 'mailto:' + JOIN_MAILBOX +
      '?subject=' + encodeURIComponent(subject) +
      '&body=' + encodeURIComponent(lines.join('\r\n'));
  }

  


  async function submitApplication(data) {
    const source = data || {};
    const name = String(source.name || '').trim().replace(/\s+/g, ' ');
    const email = normalizeEmail(source.email);
    const city = String(source.city || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    const about = String(source.about || '').trim().slice(0, 600);
    if (name.length < 2) throw new Error('Укажите имя — как к вам обращаться в клубе.');
    if (!email) throw new Error('Укажите почтовый ящик: без него клуб не сможет ответить на заявку.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Введите корректный почтовый ящик.');
    const callsignIssue = callsignFormatProblem(source.callsign);
    if (!callsignIssue.ok) throw new Error(callsignIssue.error);
    const callsign = callsignIssue.value;
    assertCallsignAvailable(callsign);
    if (cardHasPhone(about)) throw new Error('Телефон в заявке не нужен: для связи достаточно почтового ящика.');

    const availability = await checkAvailability({ email: email, callsign: callsign });
    if (availability.email && availability.email.taken) throw new Error(availability.email.message);
    if (availability.callsign && availability.callsign.taken) throw new Error(availability.callsign.message);

    const application = {
      kind: 'join',
      name: name,
      email: email,
      callsign: callsign,
      city: city,
      about: about,
      status: 'pending'
    };

    if (apiMode) {
      try {
        await Api.post('api/applications.php', Object.assign({ action: 'apply' }, application));
      } catch (error) {
         
        if (error && error.status === 409) throw error;
      }
    }
    const saved = addApplication(application);
    return { application: saved, mailto: applicationMailto(application) };
  }

  window.DivizionStore = {
    DEMO: DEMO,
    ADMIN: ADMIN,
    init: init,
    login: login,
    register: register,
    logout: logout,
    getUser: getUser,
    savePrefs: savePrefs,
    listUsers: listUsers,
    refreshUsers: refreshUsers,
    chatRooms: chatRooms,
    setLeader: setLeader,
    setEditor: setEditor,
    setCallsignsEditor: setCallsignsEditor,
    setExtended: setExtended,
    createUser: createUser,
    updateUser: updateUser,
    resetPassword: resetPassword,
    changeOwnEmail: changeOwnEmail,
    changeOwnPassword: changeOwnPassword,
    updateOwnRecord: updateOwnRecord,
    removeUser: removeUser,
    isPrimaryAdmin: isPrimaryAdmin,
    normalizeLogin: normalizeLogin,
    isRemote: isRemote,
    onChange: onChange,
    getSaved: getSaved,
    isSaved: isSaved,
    toggleSaved: toggleSaved,
    getRsvps: getRsvps,
    isRsvped: isRsvped,
    toggleRsvp: toggleRsvp,
    getLikes: getLikes,
    isLiked: isLiked,
    toggleLike: toggleLike,
    loadLikes: loadLikes,
    getLikeUsers: getLikeUsers,
    isLikedBy: isLikedBy,
    toggleLikeAsync: toggleLikeAsync,
    getComments: getComments,
    addComment: addComment,
    addApplication: addApplication,
    getApplications: getApplications,
    checkAvailability: checkAvailability,
    submitApplication: submitApplication,
    applicationMailto: applicationMailto,
    getCard: getCard,
    getAccountCard: getAccountCard,
    listCards: listCards,
    listMemberCards: listMemberCards,
    removedMemberSources: removedMemberSources,
    listAllCards: listAllCards,
    getMemberCard: getMemberCard,
    saveCard: saveCard,
    saveMemberCard: saveMemberCard,
    removeMemberCard: removeMemberCard,
    syncMemberCards: syncMemberCards,
    prepareCardPhoto: prepareCardPhoto,
    uploadCardPhoto: uploadCardPhoto,
    uploadMemberCardPhoto: uploadMemberCardPhoto,
    removeCardPhoto: removeCardPhoto,
    removeMemberCardPhoto: removeMemberCardPhoto,
    cardLimits: cardLimits,
    cardSlugBase: cardSlugBase
  };
})();
