

(function () {
  'use strict';

  let csrf = '';
  let described = null;
  let probeData = null;
  let probing = null;

  function apiUrl(path) {
    return String(path || '').replace(/^\/+/, '');
  }

  async function parseResponse(response) {
    let data = null;
    try {
      data = await response.json();
    } catch (error) {
      data = null;
    }
    if (!response.ok) {
      const message = data && data.error
        ? String(data.error)
        : 'Сервер ответил ошибкой ' + response.status + '. Попробуйте ещё раз.';
      const failure = new Error(message);
      failure.status = response.status;
      failure.data = data;
      throw failure;
    }
    return data;
  }

  async function request(path, options) {
    const settings = options || {};
    const method = settings.method || 'GET';
    const headers = Object.assign({}, settings.headers || {});
    headers['X-Requested-With'] = 'XMLHttpRequest';
    if (method !== 'GET' && csrf) {
      headers['X-CSRF-Token'] = csrf;
    }
    let body = settings.body;
    if (body && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json; charset=utf-8';
      body = JSON.stringify(body);
    }
    let response;
    try {
      response = await fetch(apiUrl(path), {
        method: method,
        headers: headers,
        body: body,
        credentials: 'same-origin',
        cache: 'no-store'
      });
    } catch (error) {
      


      const failure = new Error('Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.');
      failure.status = 0;
      failure.cause = error;
      throw failure;
    }
    return parseResponse(response);
  }

  async function probe(force) {
    if (described !== null && !force) return described;
    

    if (probing) {
      await probing;
      if (!force) return described;
    }
    probing = (async function () {
      try {
        const response = await fetch(apiUrl('api/session.php'), {
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
          credentials: 'same-origin',
          cache: 'no-store'
        });
        if (!response.ok) {
          described = false;
          probeData = null;
          return false;
        }
        const data = await parseResponse(response);
        if (!data || typeof data !== 'object' || !('user' in data)) {
          described = false;
          probeData = null;
          return false;
        }
        csrf = data.csrf || '';
        probeData = data;
        described = true;
        return true;
      } catch (error) {
        described = false;
        probeData = null;
        return false;
      } finally {
        probing = null;
      }
    })();
    return probing;
  }

  async function post(path, body) {
    try {
      return await request(path, { method: 'POST', body: body || {} });
    } catch (error) {
      if (error.status !== 419) throw error;
      

      if (error.data && error.data.csrf) csrf = String(error.data.csrf);
      else await probe(true);
      try {
        return await request(path, { method: 'POST', body: body || {} });
      } catch (retryError) {
        if (retryError.status !== 419) throw retryError;
        await probe(true);
        return request(path, { method: 'POST', body: body || {} });
      }
    }
  }

  function appendUploadMeta(form, options) {
    const opts = options || {};
    const folder = String(opts.folder || '').trim();
    const title = String(opts.title || '').trim();
    if (folder) form.append('folder', folder);
    if (title) form.append('title', title);
  }

  async function upload(file, name, options) {
    const form = new FormData();
    form.append('file', file, name || file.name || 'file');
    appendUploadMeta(form, options);
    return request('api/upload.php', { method: 'POST', body: form });
  }

  

  function uploadWithProgress(file, name, onProgress, options) {
    const form = new FormData();
    form.append('file', file, name || file.name || 'file');
    appendUploadMeta(form, options);
    return new Promise(function (resolve, reject) {
      let attempt = 0;

      function send() {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', apiUrl('api/upload.php'), true);
        xhr.withCredentials = true;
        xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
        if (csrf) xhr.setRequestHeader('X-CSRF-Token', csrf);

        xhr.upload.onprogress = function (event) {
          if (!event.lengthComputable || typeof onProgress !== 'function') return;
          const percent = event.total ? Math.round((event.loaded / event.total) * 100) : 0;
          onProgress(Math.max(0, Math.min(100, percent)));
        };

        xhr.onload = function () {
          let data = null;
          try { data = JSON.parse(xhr.responseText); } catch (error) { data = null; }
          if (xhr.status >= 200 && xhr.status < 300 && data) {
            if (typeof onProgress === 'function') onProgress(100);
            resolve(data);
            return;
          }
          if (xhr.status === 419 && attempt < 1) {
            attempt += 1;
            if (data && data.csrf) csrf = String(data.csrf);
            const next = data && data.csrf ? Promise.resolve() : probe(true);
            next.then(send, function () {
              reject(new Error('Сессия устарела. Обновите страницу и попробуйте снова.'));
            });
            return;
          }
          const failure = new Error(data && data.error
            ? String(data.error)
            : 'Сервер ответил ошибкой ' + xhr.status + '. Попробуйте ещё раз.');
          failure.status = xhr.status;
          failure.data = data;
          reject(failure);
        };

        xhr.onerror = function () {
          reject(new Error('Не удалось отправить файл. Проверьте соединение.'));
        };
        xhr.onabort = function () {
          reject(new Error('Загрузка отменена.'));
        };

        xhr.send(form);
      }

      send();
    });
  }

  window.DivizionApi = {
    probe: probe,
    get: function (path) { return request(path, { method: 'GET' }); },
    post: post,
    upload: upload,
    uploadWithProgress: uploadWithProgress,
    url: apiUrl,
    isOnline: function () { return described === true; },
    initial: function () { return probeData; },
    setCsrf: function (value) { csrf = String(value || ''); },
    getCsrf: function () { return csrf; }
  };
})();
