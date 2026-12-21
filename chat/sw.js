


'use strict';

self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(function () {
    return new Response(
      '<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width, initial-scale=1">' +
        '<title>Нет сети — Чат клуба</title></head>' +
        '<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;' +
        'background:#0b1622;color:#e8eef6;font-family:system-ui,-apple-system,sans-serif;text-align:center">' +
        '<div style="padding:24px"><h1 style="font-size:20px;margin:0 0 8px">Нет подключения</h1>' +
        '<p style="margin:0;opacity:.75">Чат откроется, когда появится интернет.</p></div>' +
      '</body></html>',
      { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }));
});
