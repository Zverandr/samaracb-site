<?php
/* Кто сейчас на сайте и кто был сегодня.
   POST — отметка вошедшего участника и свежая сводка, GET — только сводка.
   Показываем позывные; почта и другие данные наружу не уходят.
   «Онлайн» — отметка за последние 5 минут, «сегодня» — по календарю Самары. */
declare(strict_types=1);

require __DIR__ . '/bootstrap.php';

const PRESENCE_TABLE = 'site_presence';
const GUEST_TABLE = 'site_guest_presence';
const PRESENCE_TZ = 'Europe/Samara';
const PRESENCE_ONLINE_SECONDS = 300;
const PRESENCE_KEEP_DAYS = 60;
const GUEST_KEEP_DAYS = 2;

function presence_today(): string
{
    return (new DateTimeImmutable('now', new DateTimeZone(PRESENCE_TZ)))->format('Y-m-d');
}

function presence_ensure_table(): void
{
    static $ready = false;
    if ($ready) {
        return;
    }
    db()->exec(
        'CREATE TABLE IF NOT EXISTS ' . PRESENCE_TABLE . ' (
            user_id INT UNSIGNED NOT NULL,
            email VARCHAR(190) NOT NULL DEFAULT \'\',
            callsign VARCHAR(64) NOT NULL DEFAULT \'\',
            name VARCHAR(120) NOT NULL DEFAULT \'\',
            last_seen DATETIME NOT NULL,
            seen_date DATE NOT NULL,
            PRIMARY KEY (user_id),
            KEY site_presence_seen (seen_date),
            KEY site_presence_last (last_seen)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
    /* Гости без входа: анонимный ключ из браузера и время последней
       отметки. Имена и адреса гостей не храним. */
    db()->exec(
        'CREATE TABLE IF NOT EXISTS ' . GUEST_TABLE . ' (
            guest_key CHAR(64) NOT NULL,
            last_seen DATETIME NOT NULL,
            PRIMARY KEY (guest_key),
            KEY site_guest_last (last_seen)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
    $ready = true;
}

function presence_mark(array $user, string $day): void
{
    $callsign = trim((string) ($user['callsign'] ?? ''));
    $name = trim((string) ($user['name'] ?? ''));
    if ($callsign === '') {
        $callsign = $name;
    }
    if ($callsign === '') {
        $email = (string) ($user['email'] ?? '');
        $callsign = strstr($email, '@', true) ?: 'Участник';
    }
    $stmt = db()->prepare(
        'INSERT INTO ' . PRESENCE_TABLE . ' (user_id, email, callsign, name, last_seen, seen_date)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE email = VALUES(email), callsign = VALUES(callsign),
             name = VALUES(name), last_seen = VALUES(last_seen), seen_date = VALUES(seen_date)'
    );
    $stmt->execute([
        (int) ($user['id'] ?? 0),
        (string) ($user['email'] ?? ''),
        function_exists('mb_substr') ? mb_substr($callsign, 0, 64, 'UTF-8') : substr($callsign, 0, 64),
        function_exists('mb_substr') ? mb_substr($name, 0, 120, 'UTF-8') : substr($name, 0, 120),
        now_utc(),
        $day,
    ]);
}

/* Анонимная отметка гостя. Ключ приходит из браузера и проверяется:
   только шестнадцатеричная строка 16–64 символа. */
function presence_guest_key($value): string
{
    $key = strtolower(trim((string) $value));
    return preg_match('/^[a-f0-9]{16,64}$/', $key) === 1 ? $key : '';
}

function presence_guest_touch(string $key): void
{
    if ($key === '') {
        return;
    }
    $stmt = db()->prepare(
        'INSERT INTO ' . GUEST_TABLE . ' (guest_key, last_seen) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE last_seen = VALUES(last_seen)'
    );
    $stmt->execute([$key, now_utc()]);
}

/* Вошедший участник не считается гостем: его отметку убираем. */
function presence_guest_clear(string $key): void
{
    if ($key === '') {
        return;
    }
    $stmt = db()->prepare('DELETE FROM ' . GUEST_TABLE . ' WHERE guest_key = ?');
    $stmt->execute([$key]);
}

function presence_guest_online(): int
{
    $threshold = gmdate('Y-m-d H:i:s', time() - PRESENCE_ONLINE_SECONDS);
    $stmt = db()->prepare('SELECT COUNT(*) FROM ' . GUEST_TABLE . ' WHERE last_seen >= ?');
    $stmt->execute([$threshold]);
    return (int) $stmt->fetchColumn();
}

function presence_list(string $sql, array $params): array
{
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    $items = [];
    $seen = [];
    foreach ($stmt->fetchAll() as $row) {
        $label = trim((string) ($row['callsign'] ?? ''));
        if ($label === '') {
            $label = trim((string) ($row['name'] ?? ''));
        }
        if ($label === '') {
            continue;
        }
        $key = function_exists('mb_strtolower') ? mb_strtolower($label, 'UTF-8') : strtolower($label);
        if (isset($seen[$key])) {
            continue;
        }
        $seen[$key] = true;
        $items[] = $label;
    }
    return $items;
}

/* Ключи руководства: id учётных записей, позывные и почты. Берём и роль
   на сайте, и галочку «Руководство клуба» в реестре позывных. */
function presence_norm_call(string $value): string
{
    $value = trim((string) preg_replace('/\s+/u', ' ', $value));
    if ($value === '') {
        return '';
    }
    return function_exists('mb_strtoupper') ? mb_strtoupper($value, 'UTF-8') : strtoupper($value);
}

function presence_staff_keys(): array
{
    $keys = ['ids' => [], 'callsigns' => [], 'emails' => []];
    $remember = function (string $call, string $mail) use (&$keys): void {
        $callKey = presence_norm_call($call);
        if ($callKey !== '') {
            $keys['callsigns'][$callKey] = true;
        }
        $mailKey = strtolower(trim($mail));
        if ($mailKey !== '') {
            $keys['emails'][$mailKey] = true;
        }
    };
    try {
        foreach (db()->query('SELECT id, callsign, email FROM users WHERE role = "admin" OR is_leader = 1') as $row) {
            $id = (int) ($row['id'] ?? 0);
            if ($id > 0) {
                $keys['ids'][$id] = true;
            }
            $remember((string) ($row['callsign'] ?? ''), (string) ($row['email'] ?? ''));
        }
    } catch (Throwable $error) {
        /* Без таблицы users обходимся реестром. */
    }
    try {
        if (function_exists('db_table_exists') && db_table_exists('member_cards')) {
            foreach (db()->query('SELECT callsign, radio, mail FROM member_cards WHERE visible = 1 AND is_leader = 1') as $row) {
                $remember((string) ($row['callsign'] ?? ''), (string) ($row['mail'] ?? ''));
                $radio = presence_norm_call((string) ($row['radio'] ?? ''));
                if ($radio !== '') {
                    $keys['callsigns'][$radio] = true;
                }
            }
            foreach (db()->query(
                'SELECT DISTINCT u.id FROM users u
                 JOIN member_cards mc ON (
                    (mc.mail <> "" AND LOWER(mc.mail) = LOWER(u.email))
                    OR (mc.callsign <> "" AND LOWER(mc.callsign) = LOWER(u.callsign))
                    OR (mc.radio <> "" AND LOWER(mc.radio) = LOWER(u.callsign))
                 )
                 WHERE mc.visible = 1 AND mc.is_leader = 1'
            ) as $row) {
                $id = (int) ($row['id'] ?? 0);
                if ($id > 0) {
                    $keys['ids'][$id] = true;
                }
            }
        }
    } catch (Throwable $error) {
        /* Ошибка реестра не должна ломать список присутствия. */
    }
    return $keys;
}

/* Позывные руководства среди тех, кто был сегодня. */
function presence_staff_labels(string $day): array
{
    $keys = presence_staff_keys();
    $stmt = db()->prepare(
        'SELECT user_id, callsign, name, email FROM ' . PRESENCE_TABLE . '
         WHERE seen_date = ? ORDER BY callsign ASC, name ASC LIMIT 300'
    );
    $stmt->execute([$day]);
    $items = [];
    $seen = [];
    foreach ($stmt->fetchAll() as $row) {
        $label = trim((string) ($row['callsign'] ?? ''));
        if ($label === '') {
            $label = trim((string) ($row['name'] ?? ''));
        }
        if ($label === '') {
            continue;
        }
        $isStaff = isset($keys['ids'][(int) ($row['user_id'] ?? 0)]);
        if (!$isStaff) {
            $isStaff = isset($keys['callsigns'][presence_norm_call($label)]);
        }
        if (!$isStaff) {
            $mailKey = strtolower(trim((string) ($row['email'] ?? '')));
            $isStaff = $mailKey !== '' && isset($keys['emails'][$mailKey]);
        }
        if (!$isStaff) {
            continue;
        }
        $key = function_exists('mb_strtolower') ? mb_strtolower($label, 'UTF-8') : strtolower($label);
        if (isset($seen[$key])) {
            continue;
        }
        $seen[$key] = true;
        $items[] = $label;
    }
    return $items;
}

function presence_stats(string $day): array
{
    $threshold = gmdate('Y-m-d H:i:s', time() - PRESENCE_ONLINE_SECONDS);
    $online = presence_list(
        'SELECT callsign, name FROM ' . PRESENCE_TABLE . ' WHERE last_seen >= ? ORDER BY callsign ASC, name ASC LIMIT 200',
        [$threshold]
    );
    $today = presence_list(
        'SELECT callsign, name FROM ' . PRESENCE_TABLE . ' WHERE seen_date = ? ORDER BY callsign ASC, name ASC LIMIT 300',
        [$day]
    );
    /* Руководство и администраторы — красным в обоих списках. Флаг берём
       и из учётной записи, и из клубного реестра: галочка «Руководство
       клуба» в реестре важнее роли на сайте. Список строится по всем,
       кто был сегодня, поэтому красным остаются и те, кто уже вышел. */
    $admins = presence_staff_labels($day);
    $guestsOnline = presence_guest_online();
    return [
        'date' => $day,
        'online' => $online,
        'admins' => $admins,
        'today' => $today,
        'onlineCount' => count($online),
        'guestsOnline' => $guestsOnline,
        'todayCount' => count($today),
        'onlineMinutes' => (int) (PRESENCE_ONLINE_SECONDS / 60),
        'timezone' => PRESENCE_TZ,
        'updatedAt' => (int) round(microtime(true) * 1000),
    ];
}

$method = request_method();
if ($method !== 'GET' && $method !== 'POST') {
    header('Allow: GET, POST');
    fail('Метод не поддерживается.', 405);
}
header('Cache-Control: no-store');

$day = presence_today();
presence_ensure_table();

if ($method === 'POST') {
    $payload = read_json_body();
    $guestKey = presence_guest_key($payload['guest'] ?? '');
    $user = current_user();
    if ($user) {
        try {
            presence_mark($user, $day);
            presence_guest_clear($guestKey);
        } catch (Throwable $error) {
            /* Присутствие не должно ломать сайт: сводку всё равно отдаём. */
        }
    } elseif ($guestKey !== '') {
        try {
            presence_guest_touch($guestKey);
        } catch (Throwable $error) {
            /* Гостевая отметка тоже не критична. */
        }
    }
}

/* Изредка чистим старые отметки, чтобы таблица не росла бесконечно. */
if (random_int(1, 50) === 1) {
    try {
        $cutoff = gmdate('Y-m-d H:i:s', time() - PRESENCE_KEEP_DAYS * 86400);
        $stmt = db()->prepare('DELETE FROM ' . PRESENCE_TABLE . ' WHERE last_seen < ?');
        $stmt->execute([$cutoff]);
        $guestCutoff = gmdate('Y-m-d H:i:s', time() - GUEST_KEEP_DAYS * 86400);
        $stmt = db()->prepare('DELETE FROM ' . GUEST_TABLE . ' WHERE last_seen < ?');
        $stmt->execute([$guestCutoff]);
    } catch (Throwable $error) {
        /* Не критично. */
    }
}

json_out(presence_stats($day));
