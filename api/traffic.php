<?php
/* Баллы пробок Яндекса для карточки «Яндекс Карты» в разделе «Онлайн».
   Источник — export.yandex.ru/bar/reginfo.xml (регион 51, Самара).
   Прямой запрос из браузера невозможен: у источника нет CORS-заголовков.
   Ответ кешируется на 2 минуты, чтобы не дёргать Яндекс на каждого гостя. */
declare(strict_types=1);

const TRAFFIC_REGION = 51;
const TRAFFIC_CACHE_TTL = 120;
const TRAFFIC_SOURCE = 'https://export.yandex.ru/bar/reginfo.xml?region=51';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex');

function traffic_json($data, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function traffic_fetch(string $url): ?string
{
    if (function_exists('curl_init')) {
        $handle = curl_init($url);
        curl_setopt_array($handle, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_CONNECTTIMEOUT => 3,
            CURLOPT_TIMEOUT => 5,
            CURLOPT_USERAGENT => 'Mozilla/5.0 (compatible; DivizionSite/1.0)',
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
        ]);
        $body = curl_exec($handle);
        $code = (int) curl_getinfo($handle, CURLINFO_HTTP_CODE);
        curl_close($handle);
        if (is_string($body) && $body !== '' && $code >= 200 && $code < 300) {
            return $body;
        }
    }

    $context = stream_context_create([
        'http' => [
            'timeout' => 5,
            'user_agent' => 'Mozilla/5.0 (compatible; DivizionSite/1.0)',
            'ignore_errors' => true,
        ],
        'ssl' => [
            'verify_peer' => true,
            'verify_peer_name' => true,
        ],
    ]);
    $body = @file_get_contents($url, false, $context);
    return is_string($body) && $body !== '' ? $body : null;
}

$cacheFile = sys_get_temp_dir() . '/dvz-traffic-' . TRAFFIC_REGION . '.json';
if (is_file($cacheFile) && time() - (int) filemtime($cacheFile) < TRAFFIC_CACHE_TTL) {
    $cached = @file_get_contents($cacheFile);
    if (is_string($cached) && $cached !== '') {
        echo $cached;
        exit;
    }
}

$xml = traffic_fetch(TRAFFIC_SOURCE);
if ($xml === null) {
    traffic_json(['error' => 'traffic unavailable'], 502);
}

$score = null;
$icon = '';
$hint = '';
$time = '';

if (preg_match('~<level>\s*(\d+)\s*</level>~', $xml, $match)) {
    $score = (int) $match[1];
}
if (preg_match('~<icon>\s*([a-z]+)\s*</icon>~', $xml, $match)) {
    $icon = $match[1];
}
if (preg_match('~<hint\s+lang="ru">(.*?)</hint>~s', $xml, $match)) {
    $hint = trim(html_entity_decode(strip_tags($match[1]), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
}
if (preg_match('~<time>\s*([^<]+?)\s*</time>~', $xml, $match)) {
    $time = trim($match[1]);
}

if ($score === null) {
    traffic_json(['error' => 'traffic unavailable'], 502);
}

$payload = [
    'score' => $score,
    'icon' => $icon,
    'hint' => $hint,
    'time' => $time,
    'region' => TRAFFIC_REGION,
    'source' => 'yandex',
];
$json = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
if ($json === false) {
    traffic_json(['error' => 'traffic encode failed'], 500);
}
@file_put_contents($cacheFile, $json, LOCK_EX);

echo $json;
