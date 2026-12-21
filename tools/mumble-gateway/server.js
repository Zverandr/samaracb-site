'use strict';

/*
 * Mumble WebSocket gateway.
 *
 * Браузер не умеет говорить по протоколу Mumble напрямую. Этот шлюз принимает
 * WebSocket от mumble-web и прозрачно передаёт байты в TCP/TLS Mumble-сервер.
 * Одно WebSocket-соединение = одно подключение к Mumble (один гость).
 *
 * Запуск:
 *   node tools/mumble-gateway/server.js
 *
 * Переменные окружения:
 *   PORT, HOST, MUMBLE_HOST, MUMBLE_PORT, ALLOWED_ORIGINS,
 *   MAX_CONNECTIONS, TLS_REJECT_UNAUTHORIZED, ALLOW_NO_ORIGIN
 */

const http = require('http');
const crypto = require('crypto');
const net = require('net');
const tls = require('tls');

const PORT = Number(process.env.PORT || 64737);
const HOST = process.env.HOST || '0.0.0.0';
const MUMBLE_HOST = process.env.MUMBLE_HOST || 'm.samarasdr.com';
const MUMBLE_PORT = Number(process.env.MUMBLE_PORT || 64738);
const MAX_CONNECTIONS = Number(process.env.MAX_CONNECTIONS || 200);
const MAX_MESSAGE_SIZE = 1024 * 1024;
const HIGH_WATER = 1024 * 1024;
const REJECT_UNAUTHORIZED = process.env.TLS_REJECT_UNAUTHORIZED === 'true';
const ALLOW_NO_ORIGIN = process.env.ALLOW_NO_ORIGIN === 'true';

const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ||
  'http://localhost:4173,http://127.0.0.1:4173,http://localhost:64737,http://127.0.0.1:64737')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

let activeConnections = 0;

function log(...args) {
  console.log(new Date().toISOString(), ...args);
}

function originAllowed(origin) {
  if (!origin) return ALLOW_NO_ORIGIN;
  if (ALLOWED_ORIGINS.length === 0) return true;
  return ALLOWED_ORIGINS.includes(origin);
}

function reject(socket, status, message) {
  const body = message || 'Request rejected';
  socket.write(
    'HTTP/1.1 ' + status + '\r\n' +
    'Connection: close\r\n' +
    'Content-Type: text/plain; charset=utf-8\r\n' +
    'Content-Length: ' + Buffer.byteLength(body) + '\r\n' +
    '\r\n' + body
  );
  socket.destroy();
}

function encodeFrame(opcode, payload) {
  const data = payload || Buffer.alloc(0);
  let header;

  if (data.length < 126) {
    header = Buffer.from([0x80 | opcode, data.length]);
  } else if (data.length < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(data.length, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(data.length), 2);
  }

  return Buffer.concat([header, data]);
}

function attachGateway(socket, head) {
  let buffer = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
  let fragmented = null;
  let fragmentedOpcode = 0;
  let closed = false;
  let drainHooked = false;

  // Браузер может исчезнуть без FIN (закрытие вкладки, спящий ноутбук).
  // Keepalive освобождает занятый гостевой слот, когда пир перестал отвечать.
  socket.setNoDelay(true);
  socket.setKeepAlive(true, 30000);

  const tlsOptions = {
    host: MUMBLE_HOST,
    port: MUMBLE_PORT,
    rejectUnauthorized: REJECT_UNAUTHORIZED
  };

  // SNI нельзя задавать IP-адресом: Node бросает ERR_INVALID_ARG_VALUE.
  if (!net.isIP(MUMBLE_HOST)) tlsOptions.servername = MUMBLE_HOST;

  const tcp = tls.connect(tlsOptions);

  tcp.setNoDelay(true);
  tcp.setKeepAlive(true, 30000);

  function sendFrame(opcode, payload) {
    if (closed || socket.destroyed || !socket.writable) return;

    try {
      socket.write(encodeFrame(opcode, payload));
    } catch (error) {
      shutdown(1011, 'Gateway write failed');
    }
  }

  function sendClose(code, reason) {
    if (socket.destroyed || !socket.writable) return;

    const text = Buffer.from(reason || '', 'utf8');
    const payload = Buffer.alloc(2 + text.length);
    payload.writeUInt16BE(code || 1000, 0);
    text.copy(payload, 2);

    try {
      socket.write(encodeFrame(0x8, payload));
    } catch (error) {
      /* закрываемся ниже */
    }
  }

  function shutdown(code, reason) {
    if (closed) return;
    closed = true;

    sendClose(code, reason);

    try {
      socket.end();
    } catch (error) {
      /* сокет уже закрыт */
    }

    try {
      tcp.destroy();
    } catch (error) {
      /* сокет уже закрыт */
    }
  }

  function writeToMumble(payload) {
    if (closed || tcp.destroyed) return;

    try {
      const ok = tcp.write(payload);
      if (!ok) {
        socket.pause();
        tcp.once('drain', function () {
          if (!closed) socket.resume();
        });
      }
    } catch (error) {
      shutdown(1011, 'Mumble connection lost');
    }
  }

  function handleData(chunk) {
    buffer = Buffer.concat([buffer, chunk]);

    while (true) {
      if (buffer.length < 2) return;

      const first = buffer[0];
      const second = buffer[1];
      const fin = (first & 0x80) !== 0;
      const rsv = first & 0x70;
      const opcode = first & 0x0f;
      const masked = (second & 0x80) !== 0;

      let length = second & 0x7f;
      let offset = 2;

      if (rsv !== 0) {
        shutdown(1002, 'Reserved bits are not supported');
        return;
      }

      if (!masked) {
        shutdown(1002, 'Client frames must be masked');
        return;
      }

      if (length === 126) {
        if (buffer.length < 4) return;
        length = buffer.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        if (buffer.length < 10) return;
        const bigLength = buffer.readBigUInt64BE(2);
        if (bigLength > BigInt(MAX_MESSAGE_SIZE)) {
          shutdown(1009, 'Message is too large');
          return;
        }
        length = Number(bigLength);
        offset = 10;
      }

      if (length > MAX_MESSAGE_SIZE) {
        shutdown(1009, 'Message is too large');
        return;
      }

      if (buffer.length < offset + 4 + length) return;

      const mask = buffer.subarray(offset, offset + 4);
      offset += 4;

      const payload = Buffer.allocUnsafe(length);
      for (let index = 0; index < length; index += 1) {
        payload[index] = buffer[offset + index] ^ mask[index % 4];
      }

      buffer = buffer.subarray(offset + length);

      if (opcode >= 0x8) {
        if (!fin || length > 125) {
          shutdown(1002, 'Invalid control frame');
          return;
        }

        if (opcode === 0x8) {
          let code = 1000;
          let reason = '';

          if (payload.length >= 2) {
            code = payload.readUInt16BE(0);
            reason = payload.subarray(2).toString('utf8');
          }

          shutdown(code, reason);
          return;
        }

        if (opcode === 0x9) {
          sendFrame(0xa, payload);
          continue;
        }

        if (opcode === 0xa) continue;

        shutdown(1002, 'Unknown control frame');
        return;
      }

      if (opcode === 0x0) {
        if (!fragmented) {
          shutdown(1002, 'Unexpected continuation frame');
          return;
        }

        fragmented = Buffer.concat([fragmented, payload]);
        if (fragmented.length > MAX_MESSAGE_SIZE) {
          shutdown(1009, 'Message is too large');
          return;
        }

        if (fin) {
          const message = fragmented;
          const messageOpcode = fragmentedOpcode;
          fragmented = null;
          fragmentedOpcode = 0;

          if (messageOpcode === 0x2) writeToMumble(message);
          else {
            shutdown(1003, 'Only binary Mumble messages are supported');
            return;
          }
        }

        continue;
      }

      if (opcode === 0x1 || opcode === 0x2) {
        if (fragmented) {
          shutdown(1002, 'Fragmented message already in progress');
          return;
        }

        if (!fin) {
          fragmented = payload;
          fragmentedOpcode = opcode;
          continue;
        }

        if (opcode === 0x2) writeToMumble(payload);
        else {
          shutdown(1003, 'Only binary Mumble messages are supported');
          return;
        }

        continue;
      }

      shutdown(1002, 'Unknown data frame');
      return;
    }
  }

  tcp.on('data', function (chunk) {
    sendFrame(0x2, chunk);

    if (!drainHooked && socket.writableLength > HIGH_WATER) {
      drainHooked = true;
      tcp.pause();
      socket.once('drain', function () {
        drainHooked = false;
        if (!closed) tcp.resume();
      });
    }
  });

  tcp.on('secureConnect', function () {
    log('mumble tls connected', socket.remoteAddress || '');
  });

  tcp.on('error', function (error) {
    log('mumble error', error.message);
    shutdown(1011, 'Mumble server unavailable');
  });

  tcp.on('close', function () {
    if (!closed) shutdown(1001, 'Mumble connection closed');
  });

  socket.on('data', handleData);

  socket.on('error', function (error) {
    log('websocket error', error.message);
    shutdown(1011, 'WebSocket error');
  });

  socket.on('close', function () {
    if (!closed) {
      closed = true;
      try {
        tcp.destroy();
      } catch (error) {
        /* уже закрыт */
      }
    }
  });

  if (head && head.length) handleData(head);
}

const server = http.createServer(function (request, response) {
  if (request.url === '/health') {
    response.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*'
    });
    response.end(JSON.stringify({
      ok: true,
      mumble: { host: MUMBLE_HOST, port: MUMBLE_PORT },
      connections: activeConnections,
      maxConnections: MAX_CONNECTIONS
    }));
    return;
  }

  response.writeHead(200, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  response.end('Mumble WebSocket gateway. Health: /health\n');
});

server.on('upgrade', function (request, socket, head) {
  socket.setNoDelay(true);
  socket.setTimeout(0);

  const origin = request.headers.origin;
  if (!originAllowed(origin)) {
    log('origin rejected', origin || '(none)');
    reject(socket, '403 Forbidden', 'Origin is not allowed');
    return;
  }

  if (request.method !== 'GET' ||
      String(request.headers.upgrade || '').toLowerCase() !== 'websocket' ||
      request.headers['sec-websocket-version'] !== '13' ||
      !request.headers['sec-websocket-key']) {
    reject(socket, '400 Bad Request', 'Invalid WebSocket handshake');
    return;
  }

  if (activeConnections >= MAX_CONNECTIONS) {
    reject(socket, '503 Service Unavailable', 'Too many connections');
    return;
  }

  const accept = crypto
    .createHash('sha1')
    .update(request.headers['sec-websocket-key'] + WS_GUID)
    .digest('base64');

  // mumble-web открывает сокет с подпротоколом «binary». Браузер отклоняет
  // рукопожатие, если сервер не выбрал ни один из запрошенных подпротоколов.
  const requestedProtocols = String(request.headers['sec-websocket-protocol'] || '')
    .split(',')
    .map(function (value) { return value.trim(); })
    .filter(Boolean);
  const selectedProtocol = requestedProtocols.length ? requestedProtocols[0] : '';

  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    'Sec-WebSocket-Accept: ' + accept + '\r\n' +
    (selectedProtocol ? 'Sec-WebSocket-Protocol: ' + selectedProtocol + '\r\n' : '') +
    '\r\n'
  );

  activeConnections += 1;
  log('websocket open', socket.remoteAddress || '', 'active=' + activeConnections);

  let released = false;
  function release() {
    if (released) return;
    released = true;
    activeConnections -= 1;
    log('websocket closed', 'active=' + activeConnections);
  }

  socket.once('close', release);
  attachGateway(socket, head);
});

server.on('error', function (error) {
  console.error('gateway error', error);
});

server.listen(PORT, HOST, function () {
  log('mumble gateway listening on ' + HOST + ':' + PORT);
  log('mumble server ' + MUMBLE_HOST + ':' + MUMBLE_PORT);
  log('allowed origins: ' + (ALLOWED_ORIGINS.join(', ') || '(any)'));
});

function shutdownServer() {
  log('shutting down');
  server.close(function () {
    process.exit(0);
  });
  setTimeout(function () {
    process.exit(1);
  }, 5000).unref();
}

process.on('SIGINT', shutdownServer);
process.on('SIGTERM', shutdownServer);
