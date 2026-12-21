# Mumble WebSocket gateway

Прозрачный мост между браузерным клиентом `mumble-web` и обычным Mumble-сервером.

Браузер не умеет открывать TCP/TLS-соединение к Mumble, поэтому `mumble-web` говорит по WebSocket, а этот шлюз перекладывает байты в TLS-сокет `m.samarasdr.com:64738`. Одно WebSocket-соединение — один гость в эфире.

Зависимостей нет: только стандартные модули Node.js (нужен Node 18+).

## Локальный запуск

```powershell
node tools/mumble-gateway/server.js
```

Проверка:

```powershell
curl.exe http://127.0.0.1:64737/health
```

Сайт при этом открывается на `http://localhost:4173/`, раздел — `#mumble`. В `js/listen-config.js` локальный адрес шлюза уже прописан (`127.0.0.1:64737`).

## Переменные окружения

| Переменная | По умолчанию | Назначение |
| --- | --- | --- |
| `PORT` | `64737` | Порт WebSocket-шлюза |
| `HOST` | `0.0.0.0` | Интерфейс прослушивания |
| `MUMBLE_HOST` | `m.samarasdr.com` | Хост Mumble-сервера |
| `MUMBLE_PORT` | `64738` | Порт Mumble-сервера (TLS) |
| `ALLOWED_ORIGINS` | локальные адреса сайта | Список Origin через запятую |
| `MAX_CONNECTIONS` | `200` | Одновременных гостей |
| `TLS_REJECT_UNAUTHORIZED` | `false` | `true` — проверять сертификат Mumble |
| `ALLOW_NO_ORIGIN` | `false` | `true` — пускать запросы без заголовка Origin |

Для продакшена обязательно укажите свой домен:

```bash
ALLOWED_ORIGINS=https://samaracb.ru,https://www.samaracb.ru node server.js
```

## Публикация

Шлюз слушает обычный HTTP/WebSocket. Перед ним ставится Nginx с TLS и проксирует `wss://` на локальный порт:

```nginx
location /mumble-ws {
    proxy_pass http://127.0.0.1:64737;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header X-Real-IP $remote_addr;
    proxy_read_timeout 3600s;
}
```

Тогда в `js/listen-config.js` для продакшена укажите хост сайта и порт `443`, а в `listen/` клиент сам выберет `wss://`, потому что страница откроется по HTTPS.

Готовый образ:

```bash
docker build -t divizion-mumble-gateway tools/mumble-gateway
docker run -d --restart=always -p 127.0.0.1:64737:64737 \
  -e ALLOWED_ORIGINS=https://samaracb.ru \
  -e MUMBLE_HOST=m.samarasdr.com \
  divizion-mumble-gateway
```

Пример systemd-юнита:

```ini
[Unit]
Description=Divizion Mumble WebSocket gateway
After=network.target

[Service]
WorkingDirectory=/opt/divizion/tools/mumble-gateway
ExecStart=/usr/bin/node server.js
Environment=ALLOWED_ORIGINS=https://samaracb.ru
Restart=always
User=www-data

[Install]
WantedBy=multi-user.target
```

## Как это работает

1. Браузер открывает WebSocket на шлюз (`ws://` локально, `wss://` на HTTPS-сайте).
2. Шлюз проверяет `Origin` и открывает TLS-соединение к Mumble.
3. Кадры WebSocket идут в сокет как есть, обратно — ответы сервера.
4. При закрытии сокета с любой стороны вторая сторона тоже закрывается.

Шлюз не разбирает протокол Mumble: он не логинится, не хранит пароли и не проверяет права. Это значит, что ограничение «только приём» держится на клиенте (`listen/listen-preload.js` подменяет `getUserMedia` на тишину), а не на сервере.

## Ограничения

- Имена гостей — `web01`…`web99`. При 99 одновременных слушателях возможны совпадения, и Mumble отключит предыдущего гостя с тем же именем.
- Нет авторизации: шлюз открыт всем, кому разрешён `Origin`. Для закрытого клуба нужен токен или серверный пароль Mumble.
- Шлюз не масштабируется горизонтально без «липких» сессий: WebSocket должен оставаться на одном процессе.
- `/health` не проверяет доступность Mumble, только жизнь самого шлюза.
