 
(function () {
  'use strict';

  const DB_NAME = 'dvz-media.v1';
  const STORE_NAME = 'files';
  const MAX_FILES = 4;
  const LIMITS = {
    audio: 100 * 1024 * 1024,
    video: 100 * 1024 * 1024,
    pdf: 25 * 1024 * 1024
  };
  const AUDIO_EXT = ['mp3', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'wav', 'flac', 'weba'];
  const VIDEO_EXT = ['mp4', 'm4v', 'webm', 'ogv', 'mov', 'mkv'];

  const memory = new Map();
  const urlCache = new Map();
  let dbPromise = null;

  function isQuotaError(error) {
    return Boolean(error) && (
      error.name === 'QuotaExceededError' ||
      error.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      error.code === 22 ||
      error.code === 1014
    );
  }

  function openDB() {
    if (!('indexedDB' in window)) {
      return Promise.reject(new Error('Браузер не поддерживает хранение медиафайлов.'));
    }
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      let request;
      try {
        request = window.indexedDB.open(DB_NAME, 1);
      } catch (error) {
        reject(error);
        return;
      }
      request.onupgradeneeded = function () {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () {
        reject(request.error || new Error('Не удалось открыть хранилище медиафайлов.'));
      };
      request.onblocked = function () {
        reject(new Error('Хранилище медиафайлов занято другой вкладкой. Закройте лишние вкладки и попробуйте снова.'));
      };
    });
    return dbPromise;
  }

  function extension(name) {
    const match = String(name || '').toLowerCase().match(/\.([a-z0-9]{2,5})$/);
    return match ? match[1] : '';
  }

  function kindOf(file) {
    const type = String((file && file.type) || '').toLowerCase();
    if (type === 'application/pdf') return 'pdf';
    if (type.indexOf('audio/') === 0) return 'audio';
    if (type.indexOf('video/') === 0) return 'video';
    const ext = extension(file && file.name);
    if (ext === 'pdf') return 'pdf';
    if (AUDIO_EXT.indexOf(ext) !== -1) return 'audio';
    if (VIDEO_EXT.indexOf(ext) !== -1) return 'video';
    return '';
  }

  function defaultType(kind, name) {
    if (kind === 'pdf') return 'application/pdf';
    const ext = extension(name);
    if (kind === 'audio') {
      if (ext === 'wav') return 'audio/wav';
      if (ext === 'ogg' || ext === 'oga' || ext === 'opus') return 'audio/ogg';
      if (ext === 'flac') return 'audio/flac';
      if (ext === 'm4a') return 'audio/mp4';
      if (ext === 'aac') return 'audio/aac';
      return 'audio/mpeg';
    }
    if (ext === 'webm') return 'video/webm';
    if (ext === 'ogv') return 'video/ogg';
    if (ext === 'mov') return 'video/quicktime';
    return 'video/mp4';
  }

  function validate(file) {
    if (!file) throw new Error('Файл не выбран.');
    const kind = kindOf(file);
    if (!kind) throw new Error('Подойдут аудио, видео или PDF.');
    if (file.size > LIMITS[kind]) {
      const limit = Math.round(LIMITS[kind] / (1024 * 1024));
      throw new Error('Файл больше ' + limit + ' МБ. Выберите файл поменьше.');
    }
    if (!file.size) throw new Error('Файл пустой.');
    return kind;
  }

  function makeId() {
    return 'media-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function normalizeMeta(record) {
    if (!record) return null;
    return {
      id: record.id,
      name: record.name || 'Файл',
      type: record.type || defaultType(record.kind, record.name),
      size: Number(record.size) || (record.blob ? record.blob.size : 0),
      kind: record.kind || kindOf({ name: record.name, type: record.type })
    };
  }

  async function put(file) {
    const kind = validate(file);
    const meta = {
      id: makeId(),
      name: String(file.name || ('Файл.' + (kind === 'pdf' ? 'pdf' : 'bin'))).slice(0, 180),
      type: String(file.type || defaultType(kind, file.name)),
      size: file.size,
      kind: kind
    };

    try {
      const db = await openDB();
      await new Promise(function (resolve, reject) {
        const transaction = db.transaction(STORE_NAME, 'readwrite');
        transaction.objectStore(STORE_NAME).put({
          id: meta.id,
          name: meta.name,
          type: meta.type,
          size: meta.size,
          kind: meta.kind,
          blob: file,
          createdAt: Date.now()
        });
        transaction.oncomplete = function () { resolve(); };
        transaction.onerror = function () { reject(transaction.error || new Error('Не удалось сохранить файл.')); };
        transaction.onabort = function () { reject(transaction.error || new Error('Не удалось сохранить файл.')); };
      });
    } catch (error) {
      if (isQuotaError(error)) {
        throw new Error('Не хватает места в браузере. Удалите часть вложений и попробуйте снова.');
      }
      if (error && error.name === 'SecurityError') {
        throw new Error('Браузер запретил хранение файлов на этой странице. Откройте сайт через локальный сервер.');
      }
      throw error && error.message ? error : new Error('Не удалось сохранить файл.');
    }

    memory.set(meta.id, meta);
    return meta;
  }

  async function getMeta(id) {
    if (!id) return null;
    try {
      const db = await openDB();
      const record = await new Promise(function (resolve, reject) {
        const transaction = db.transaction(STORE_NAME, 'readonly');
        const request = transaction.objectStore(STORE_NAME).get(id);
        request.onsuccess = function () { resolve(request.result || null); };
        request.onerror = function () { reject(request.error || new Error('Не удалось прочитать файл.')); };
      });
      return normalizeMeta(record);
    } catch (error) {
      return memory.get(id) || null;
    }
  }

  function getURL(id) {
    if (!id) return Promise.resolve('');
    if (urlCache.has(id)) return urlCache.get(id);
    const pending = (async function () {
      try {
        const db = await openDB();
        const record = await new Promise(function (resolve, reject) {
          const transaction = db.transaction(STORE_NAME, 'readonly');
          const request = transaction.objectStore(STORE_NAME).get(id);
          request.onsuccess = function () { resolve(request.result || null); };
          request.onerror = function () { reject(request.error || new Error('Не удалось прочитать файл.')); };
        });
        if (!record || !record.blob) return '';
        return window.URL.createObjectURL(record.blob);
      } catch (error) {
        return '';
      }
    })();
    urlCache.set(id, pending);
    pending.then(function (url) {
      if (!url) urlCache.delete(id);
    });
    return pending;
  }

  async function remove(id) {
    if (!id) return;
    const pending = urlCache.get(id);
    urlCache.delete(id);
    memory.delete(id);
    if (pending) {
      pending.then(function (url) {
        if (url) window.URL.revokeObjectURL(url);
      }).catch(function () {   });
    }
    try {
      const db = await openDB();
      await new Promise(function (resolve, reject) {
        const transaction = db.transaction(STORE_NAME, 'readwrite');
        transaction.objectStore(STORE_NAME).delete(id);
        transaction.oncomplete = function () { resolve(); };
        transaction.onerror = function () { reject(transaction.error || new Error('Не удалось удалить файл.')); };
      });
    } catch (error) {
       
    }
  }

  window.DivizionMedia = {
    MAX_FILES: MAX_FILES,
    LIMITS: LIMITS,
    kindOf: kindOf,
    validate: validate,
    put: put,
    getMeta: getMeta,
    getURL: getURL,
    remove: remove
  };
})();
