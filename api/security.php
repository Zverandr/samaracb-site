<?php
/* Панель «Безопасность входа»: какие учётные записи пытались подобрать,
   с каких адресов и кто сейчас заблокирован. Разблокировка — вручную.
   Доступ только у администратора сайта. */
declare(strict_types=1);

require __DIR__ . '/bootstrap.php';

$admin = require_admin();

/* Время в базе хранится в UTC; браузеру отдаём ISO-строку. */
function security_iso(?string $utc): ?string
{
    $value = trim((string) $utc);
    if ($value === '') {
        return null;
    }
    $ts = strtotime($value . ' UTC');
    return $ts === false ? null : gmdate('c', $ts);
}

if (request_method() === 'POST') {
    require_csrf();
    $body = read_json_body();
    $action = str_value($body['action'] ?? '', 20);
    if ($action !== 'unblock') {
        fail('Неизвестное действие.', 422);
    }
    $ip = substr(trim((string) ($body['ip'] ?? '')), 0, 45);
    if ($ip === '') {
        fail('Не указан адрес.', 422);
    }

    $removed = false;
    try {
        $stmt = db()->prepare('DELETE FROM login_ip_blocks WHERE ip = ?');
        $stmt->execute([$ip]);
        $removed = $stmt->rowCount() > 0;
    } catch (Throwable $error) {
    }

    /* Снимаем и накопленные попытки этого адреса: иначе первый же промах
       снова упрётся в порог и адрес мгновенно заблокируется обратно. */
    try {
        db()->prepare('DELETE FROM login_attempts WHERE ip = ?')->execute([$ip]);
    } catch (Throwable $error) {
    }

    error_log('[divizion] security: ' . (string) ($admin['email'] ?? 'admin') . ' unblocked ' . $ip);

    json_out(['ok' => true, 'ip' => $ip, 'removed' => $removed]);
}

require_method('GET');

login_ip_blocks_ensure();

/* Истёкшие блокировки не показываем и заодно подчищаем. */
try {
    db()->prepare('DELETE FROM login_ip_blocks WHERE blocked_until <= ?')->execute([now_utc()]);
} catch (Throwable $error) {
}

$window = 86400;

$attemptRows = [];
try {
    $stmt = db()->prepare(
        'SELECT email AS login, ip, COUNT(*) AS hits, MAX(attempted_at) AS last_at
         FROM login_attempts
         WHERE attempted_at > ?
         GROUP BY email, ip
         ORDER BY last_at DESC
         LIMIT 200'
    );
    $stmt->execute([gmdate('Y-m-d H:i:s', time() - $window)]);
    $attemptRows = $stmt->fetchAll();
} catch (Throwable $error) {
    $attemptRows = [];
}

/* Сопоставляем введённый логин с учётной записью, чтобы администратор
   видел не только «ADMIN», но и имя участника. */
$emailIds = [];
$nameIds = [];
foreach ($attemptRows as $row) {
    $login = (string) $row['login'];
    if ($login === '') {
        continue;
    }
    if (strpos($login, '@') !== false) {
        $emailIds[$login] = true;
    } else {
        $nameIds[$login] = true;
    }
}

$accounts = ['email' => [], 'login' => [], 'callsign' => []];
if ($emailIds || $nameIds) {
    $clauses = [];
    $params = [];
    if ($emailIds) {
        $list = array_keys($emailIds);
        $clauses[] = 'LOWER(email) IN (' . implode(',', array_fill(0, count($list), '?')) . ')';
        foreach ($list as $value) {
            $params[] = $value;
        }
    }
    if ($nameIds) {
        $list = array_keys($nameIds);
        $slots = implode(',', array_fill(0, count($list), '?'));
        $clauses[] = 'UPPER(login) IN (' . $slots . ') OR UPPER(callsign) IN (' . $slots . ')';
        foreach ($list as $value) {
            $params[] = $value;
        }
        foreach ($list as $value) {
            $params[] = $value;
        }
    }
    try {
        $stmt = db()->prepare(
            'SELECT id, name, callsign, login, email, role FROM users WHERE ' . implode(' OR ', $clauses)
        );
        $stmt->execute($params);
        foreach ($stmt->fetchAll() as $user) {
            $accounts['email'][mb_strtolower((string) $user['email'])] = $user;
            if ((string) ($user['login'] ?? '') !== '') {
                $accounts['login'][mb_strtoupper((string) $user['login'])] = $user;
            }
            if ((string) ($user['callsign'] ?? '') !== '') {
                $accounts['callsign'][mb_strtoupper((string) $user['callsign'])] = $user;
            }
        }
    } catch (Throwable $error) {
    }
}

$findAccount = function (string $login) use ($accounts): ?array {
    if (strpos($login, '@') !== false) {
        return $accounts['email'][$login] ?? null;
    }
    $upper = mb_strtoupper($login);
    return $accounts['login'][$upper] ?? $accounts['callsign'][$upper] ?? null;
};

$attempts = [];
foreach ($attemptRows as $row) {
    $login = (string) $row['login'];
    $user = $findAccount($login);
    $attempts[] = [
        'login' => $login,
        'ip' => (string) $row['ip'],
        'count' => (int) $row['hits'],
        'lastAt' => security_iso((string) $row['last_at']),
        'account' => $user ? [
            'exists' => true,
            'name' => (string) $user['name'],
            'callsign' => (string) ($user['callsign'] ?? ''),
            'email' => (string) $user['email'],
            'role' => (string) ($user['role'] ?? 'member'),
        ] : [
            'exists' => false,
        ],
    ];
}

$blocks = [];
try {
    $stmt = db()->query(
        'SELECT ip, blocked_until, strikes, updated_at FROM login_ip_blocks
         ORDER BY blocked_until DESC LIMIT 100'
    );
    foreach ($stmt->fetchAll() as $row) {
        $ip = (string) $row['ip'];
        $remaining = login_ip_block_remaining($ip);
        if ($remaining <= 0) {
            continue;
        }
        $hits = 0;
        $targets = [];
        $lastAt = null;
        foreach ($attempts as $attempt) {
            if ($attempt['ip'] !== $ip) {
                continue;
            }
            $hits += (int) $attempt['count'];
            if (!in_array($attempt['login'], $targets, true)) {
                $targets[] = $attempt['login'];
            }
            if ($lastAt === null || strcmp((string) $attempt['lastAt'], (string) $lastAt) > 0) {
                $lastAt = $attempt['lastAt'];
            }
        }
        $blocks[] = [
            'ip' => $ip,
            'strikes' => (int) $row['strikes'],
            'remaining' => $remaining,
            'until' => security_iso((string) $row['blocked_until']),
            'updatedAt' => security_iso((string) $row['updated_at']),
            'attempts' => $hits,
            'targets' => array_slice($targets, 0, 6),
            'lastAt' => $lastAt,
        ];
    }
} catch (Throwable $error) {
    $blocks = [];
}

$totalHits = 0;
$ipSet = [];
$loginSet = [];
foreach ($attempts as $attempt) {
    $totalHits += (int) $attempt['count'];
    $ipSet[$attempt['ip']] = true;
    $loginSet[$attempt['login']] = true;
}

json_out([
    'generatedAt' => gmdate('c'),
    'windowHours' => (int) ($window / 3600),
    'limits' => [
        'loginAttempts' => 5,
        'loginWindowMinutes' => 10,
        'guardAttempts' => login_guard_limit(),
        'guardWindowMinutes' => (int) (login_guard_window() / 60),
        'blockMinutes' => (int) (login_guard_block() / 60),
        'blockLongMinutes' => (int) (login_guard_block_long() / 60),
    ],
    'summary' => [
        'attempts' => $totalHits,
        'ips' => count($ipSet),
        'logins' => count($loginSet),
        'blocked' => count($blocks),
    ],
    'blocks' => $blocks,
    'attempts' => $attempts,
]);
