<?php
/* Счётчик посещений: уникальные гости по IP + параметрам браузера.
   POST засчитывает текущего гостя и возвращает статистику, GET — только статистику.
   Город определяется по IP через ipwho.is и хранится в базе вместе с гостем,
   поэтому городские счётчики не сбрасываются и копятся всё время.
   Визиты из Киева не засчитываются и не показываются. */
declare(strict_types=1);

require __DIR__ . '/bootstrap.php';

const VISITS_TABLE = 'site_visits';
const VISITS_CITIES_TABLE = 'site_visit_cities';
const VISITS_GEO_TABLE = 'site_geo_cache';
const VISITS_TZ = 'Europe/Samara';
const VISITS_GEO_ENDPOINT = 'https://ipwho.is/';
const VISITS_GEO_TTL_DAYS = 30;
const VISITS_GEO_TIMEOUT = 4;
const VISITS_UNKNOWN_CITY = 'Не определён';

function visits_today(): string
{
    return (new DateTimeImmutable('now', new DateTimeZone(VISITS_TZ)))->format('Y-m-d');
}

function visits_column_exists(string $table, string $column): bool
{
    static $cache = [];
    $key = $table . '.' . $column;
    if (array_key_exists($key, $cache)) {
        return $cache[$key];
    }
    $stmt = db()->prepare(
        'SELECT COUNT(*) FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?'
    );
    $stmt->execute([$table, $column]);
    $cache[$key] = (int) $stmt->fetchColumn() > 0;
    return $cache[$key];
}

function visits_ensure_column(string $table, string $column, string $definition): void
{
    if (visits_column_exists($table, $column)) {
        return;
    }
    try {
        db()->exec('ALTER TABLE `' . $table . '` ADD COLUMN `' . $column . '` ' . $definition);
    } catch (Throwable $error) {
        /* Колонку мог добавить параллельный запрос — это не ошибка. */
    }
}

function visits_ensure_table(): void
{
    static $ready = false;
    if ($ready) {
        return;
    }
    $pdo = db();
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS ' . VISITS_TABLE . ' (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            visit_date DATE NOT NULL,
            ip VARCHAR(45) NOT NULL,
            visitor_hash CHAR(64) NOT NULL,
            user_agent VARCHAR(255) NOT NULL DEFAULT \'\',
            city VARCHAR(96) NOT NULL DEFAULT \'\',
            region VARCHAR(120) NOT NULL DEFAULT \'\',
            country VARCHAR(96) NOT NULL DEFAULT \'\',
            country_code CHAR(2) NOT NULL DEFAULT \'\',
            created_at DATETIME NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY site_visits_day_guest (visit_date, visitor_hash),
            KEY site_visits_date (visit_date)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
    /* Старые базы создавались без геоданных — добавляем колонки на месте. */
    visits_ensure_column(VISITS_TABLE, 'city', "VARCHAR(96) NOT NULL DEFAULT ''");
    visits_ensure_column(VISITS_TABLE, 'region', "VARCHAR(120) NOT NULL DEFAULT ''");
    visits_ensure_column(VISITS_TABLE, 'country', "VARCHAR(96) NOT NULL DEFAULT ''");
    visits_ensure_column(VISITS_TABLE, 'country_code', "CHAR(2) NOT NULL DEFAULT ''");

    /* Сводка по городам: копится бесконечно, не зависит от истории визитов. */
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS ' . VISITS_CITIES_TABLE . ' (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            city VARCHAR(96) NOT NULL,
            region VARCHAR(120) NOT NULL DEFAULT \'\',
            country VARCHAR(96) NOT NULL DEFAULT \'\',
            country_code CHAR(2) NOT NULL DEFAULT \'\',
            visitors BIGINT UNSIGNED NOT NULL DEFAULT 0,
            first_seen DATE NOT NULL,
            last_seen DATE NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY site_visit_cities_key (city, region, country_code),
            KEY site_visit_cities_visitors (visitors)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );

    /* Кеш IP → город: не дёргаем внешний сервис на каждого гостя. */
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS ' . VISITS_GEO_TABLE . ' (
            ip VARCHAR(45) NOT NULL,
            city VARCHAR(96) NOT NULL DEFAULT \'\',
            region VARCHAR(120) NOT NULL DEFAULT \'\',
            country VARCHAR(96) NOT NULL DEFAULT \'\',
            country_code CHAR(2) NOT NULL DEFAULT \'\',
            updated_at DATETIME NOT NULL,
            PRIMARY KEY (ip)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
    $ready = true;
}

function visits_clip(string $value, int $max): string
{
    $value = trim((string) preg_replace('/\s+/u', ' ', $value));
    if ($value === '') {
        return '';
    }
    return function_exists('mb_substr') ? mb_substr($value, 0, $max) : substr($value, 0, $max);
}

function visits_is_public_ip(string $ip): bool
{
    return filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) !== false;
}

/* Киев не учитываем и не показываем: ни в счётчиках, ни в списке городов. */
function visits_excluded_needles(): array
{
    return ['киев', 'київ', 'kyiv', 'kiev', 'kiyev', 'kyyiv'];
}

function visits_is_excluded_geo(array $geo): bool
{
    $text = (string) ($geo['city'] ?? '') . ' ' . (string) ($geo['region'] ?? '');
    $text = function_exists('mb_strtolower') ? mb_strtolower($text, 'UTF-8') : strtolower($text);
    foreach (visits_excluded_needles() as $needle) {
        if (strpos($text, $needle) !== false) {
            return true;
        }
    }
    return false;
}

/* Условие для SQL: строки с Киевом не попадают в счётчики и в список городов. */
function visits_sql_geo_filter(): array
{
    $parts = [];
    $params = [];
    foreach (visits_excluded_needles() as $needle) {
        foreach (['city', 'region'] as $column) {
            $parts[] = '`' . $column . '` NOT LIKE ?';
            $params[] = '%' . $needle . '%';
        }
    }
    return ['(' . implode(' AND ', $parts) . ')', $params];
}

function visits_geo_blank(string $city = ''): array
{
    return ['city' => $city, 'region' => '', 'country' => '', 'country_code' => ''];
}

function visits_geo_fetch(string $ip): ?array
{
    if (!function_exists('curl_init')) {
        return null;
    }
    $url = VISITS_GEO_ENDPOINT . rawurlencode($ip) . '?lang=ru';
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => VISITS_GEO_TIMEOUT,
        CURLOPT_CONNECTTIMEOUT => 3,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_USERAGENT => 'samaracb-visits/1.0',
    ]);
    $body = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if (!is_string($body) || $status !== 200) {
        return null;
    }
    $data = json_decode($body, true);
    if (!is_array($data) || empty($data['success'])) {
        return null;
    }
    return [
        'city' => visits_clip((string) ($data['city'] ?? ''), 96),
        'region' => visits_clip((string) ($data['region'] ?? ''), 120),
        'country' => visits_clip((string) ($data['country'] ?? ''), 96),
        'country_code' => strtoupper(visits_clip((string) ($data['country_code'] ?? ''), 2)),
    ];
}

function visits_geo_lookup(string $ip): array
{
    if ($ip === '' || !visits_is_public_ip($ip)) {
        /* Локальная разработка и приватные сети: город не нужен. */
        return visits_geo_blank('Локальная сеть');
    }

    $stmt = db()->prepare(
        'SELECT city, region, country, country_code, updated_at FROM ' . VISITS_GEO_TABLE . ' WHERE ip = ? LIMIT 1'
    );
    $stmt->execute([$ip]);
    $row = $stmt->fetch();
    if ($row) {
        $updated = strtotime((string) $row['updated_at'] . ' UTC');
        if ($updated && time() - $updated < VISITS_GEO_TTL_DAYS * 86400) {
            return [
                'city' => (string) $row['city'],
                'region' => (string) $row['region'],
                'country' => (string) $row['country'],
                'country_code' => (string) $row['country_code'],
            ];
        }
    }

    $geo = visits_geo_fetch($ip);
    if ($geo === null) {
        /* Сервис недоступен — не кешируем, попробуем при следующем визите. */
        return visits_geo_blank();
    }
    $stmt = db()->prepare(
        'INSERT INTO ' . VISITS_GEO_TABLE . ' (ip, city, region, country, country_code, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE city = VALUES(city), region = VALUES(region),
             country = VALUES(country), country_code = VALUES(country_code), updated_at = VALUES(updated_at)'
    );
    $stmt->execute([$ip, $geo['city'], $geo['region'], $geo['country'], $geo['country_code'], now_utc()]);
    return $geo;
}

/* Засчитывает гостя за день. Возвращает true, если это новый уникальный визит. */
function visits_record(string $day, string $ip, string $visitor, string $userAgent): bool
{
    $check = db()->prepare('SELECT 1 FROM ' . VISITS_TABLE . ' WHERE visit_date = ? AND visitor_hash = ? LIMIT 1');
    $check->execute([$day, $visitor]);
    if ($check->fetchColumn()) {
        return false;
    }

    $geo = visits_geo_lookup($ip);
    if (visits_is_excluded_geo($geo)) {
        /* Киев не засчитываем ни в визиты, ни в города. */
        return false;
    }
    $city = $geo['city'] !== '' ? $geo['city'] : VISITS_UNKNOWN_CITY;

    $insert = db()->prepare(
        'INSERT IGNORE INTO ' . VISITS_TABLE . '
            (visit_date, ip, visitor_hash, user_agent, city, region, country, country_code, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    $insert->execute([
        $day,
        $ip,
        $visitor,
        $userAgent,
        $city,
        $geo['region'],
        $geo['country'],
        $geo['country_code'],
        now_utc(),
    ]);
    if ($insert->rowCount() < 1) {
        return false;
    }

    $upsert = db()->prepare(
        'INSERT INTO ' . VISITS_CITIES_TABLE . '
            (city, region, country, country_code, visitors, first_seen, last_seen)
         VALUES (?, ?, ?, ?, 1, ?, ?)
         ON DUPLICATE KEY UPDATE visitors = visitors + 1, last_seen = VALUES(last_seen)'
    );
    $upsert->execute([$city, $geo['region'], $geo['country'], $geo['country_code'], $day, $day]);
    return true;
}

function visits_stats(string $day): array
{
    [$geoFilter, $geoParams] = visits_sql_geo_filter();

    $stmt = db()->prepare('SELECT COUNT(*) FROM ' . VISITS_TABLE . ' WHERE visit_date = ? AND ' . $geoFilter);
    $stmt->execute(array_merge([$day], $geoParams));
    $today = (int) $stmt->fetchColumn();

    $stmt = db()->prepare('SELECT COUNT(*) FROM ' . VISITS_TABLE . ' WHERE ' . $geoFilter);
    $stmt->execute($geoParams);
    $total = (int) $stmt->fetchColumn();

    /* С какого дня ведётся статистика: самая ранняя дата визита. */
    $stmt = db()->prepare('SELECT MIN(visit_date) FROM ' . VISITS_TABLE . ' WHERE ' . $geoFilter);
    $stmt->execute($geoParams);
    $since = (string) ($stmt->fetchColumn() ?: '');

    $stmt = db()->prepare(
        'SELECT city, region, country, country_code, visitors
         FROM ' . VISITS_CITIES_TABLE . '
         WHERE ' . $geoFilter . '
         ORDER BY visitors DESC, city ASC
         LIMIT 200'
    );
    $stmt->execute($geoParams);
    $rows = $stmt->fetchAll();
    $cities = [];
    $known = 0;
    $oblast = 0;
    $oblastCountry = 'Российская Федерация';
    $oblastCode = 'RU';
    foreach ($rows as $row) {
        $count = (int) $row['visitors'];
        $known += $count;
        $region = (string) $row['region'];
        $regionLower = function_exists('mb_strtolower')
            ? mb_strtolower($region, 'UTF-8')
            : strtolower($region);
        /* Все города Самарской области показываем одной строкой. */
        if (strpos($regionLower, 'самарская область') !== false) {
            if ($oblast === 0) {
                $oblastCountry = (string) $row['country'];
                $oblastCode = (string) $row['country_code'];
            }
            $oblast += $count;
            continue;
        }
        $cities[] = [
            'city' => (string) $row['city'],
            'region' => $region,
            'country' => (string) $row['country'],
            'countryCode' => (string) $row['country_code'],
            'visitors' => $count,
        ];
    }
    if ($oblast > 0) {
        $cities[] = [
            'city' => 'Самарская область',
            'region' => 'Самарская область',
            'country' => $oblastCountry,
            'countryCode' => $oblastCode,
            'visitors' => $oblast,
        ];
    }
    /* После объединения порядок по числу визитов нужно пересчитать. */
    usort($cities, function (array $a, array $b): int {
        if ($a['visitors'] === $b['visitors']) {
            return strcmp($a['city'], $b['city']);
        }
        return $b['visitors'] <=> $a['visitors'];
    });

    return [
        'date' => $day,
        'visitors' => $today,
        'total' => $total,
        'since' => $since !== '' ? $since : null,
        /* Визиты до появления геоданных: показываем отдельной строкой. */
        'unknown' => max(0, $total - $known),
        'cities' => $cities,
        'timezone' => VISITS_TZ,
        'updatedAt' => (int) round(microtime(true) * 1000),
    ];
}

$method = request_method();
if ($method !== 'GET' && $method !== 'POST') {
    header('Allow: GET, POST');
    fail('Метод не поддерживается.', 405);
}

$day = visits_today();
visits_ensure_table();

if ($method === 'POST') {
    $ip = client_ip() !== '' ? client_ip() : '0.0.0.0';
    $userAgent = substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255);
    $language = substr((string) ($_SERVER['HTTP_ACCEPT_LANGUAGE'] ?? ''), 0, 120);
    $visitor = hash('sha256', $ip . '|' . $userAgent . '|' . $language);

    try {
        visits_record($day, $ip, $visitor, $userAgent);
    } catch (Throwable $error) {
        /* Счётчик не должен ломать страницу: статистику всё равно отдаём. */
    }
}

json_out(visits_stats($day));
