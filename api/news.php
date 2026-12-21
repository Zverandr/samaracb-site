<?php
/* Новости: общие правки, новые материалы и удаление. Базовые новости лежат в js. */
declare(strict_types=1);

require __DIR__ . '/bootstrap.php';

const NEWS_SECTIONS = ['home', 'news', 'about', 'museum', 'zhzl', 'frequencies', 'callsigns', 'join'];
const NEWS_CATEGORIES = ['efir', 'events', 'club', 'reports'];
const NEWS_TITLE_LIMIT = 300;
const NEWS_EXCERPT_LIMIT = 1200;
const NEWS_HTML_LIMIT = 400000;
const NEWS_ARRAY_LIMIT = 9;

function bool_value($value): int
{
    return !empty($value) ? 1 : 0;
}

function clean_url($value): string
{
    $url = trim((string) ($value ?? ''));
    if ($url === '') {
        return '';
    }
    if (strlen($url) > 2000) {
        fail('Слишком длинная ссылка в новости.', 422);
    }
    if (preg_match('#^https?://#i', $url)) {
        return $url;
    }
    if (preg_match('#^[a-z0-9._~\-/]+$#i', $url) && strpos($url, '//') === false) {
        return $url;
    }
    fail('Некорректная ссылка в новости.', 422);
}

function news_folder_reurl(string $url, string $from, string $to): string
{
    /* Ссылки могут быть как старыми (<папка>/файл), так и новыми
       (content/<папка>/файл) — поддерживаем оба вида. */
    foreach (['content/' . $from . '/', $from . '/'] as $prefix) {
        if (strpos($url, $prefix) === 0) {
            return news_folder_url($to) . '/' . substr($url, strlen($prefix));
        }
    }
    return $url;
}

/* Папка новости внутри content: создаём при сохранении и переименовываем,
   если заголовок поменяли уже после загрузки фотографий и файлов. */
function news_folder_apply(array $patch, ?array $existing): array
{
    $current = news_folder_clean($patch['folder'] ?? '');
    if ($current === '' && $existing) {
        $current = news_folder_clean($existing['folder'] ?? '');
    }
    if ($current !== '' && news_folder_reserved($current)) {
        $current = '';
    }

    $desired = news_folder_base((string) ($patch['title'] ?? ''));
    $folder = $current;
    if ($folder === '') {
        $folder = news_folder_unique($desired);
    } elseif ($desired !== $folder && !news_folder_reserved($desired)) {
        $target = news_folder_unique($desired, $folder);
        if ($target !== $folder && news_folder_move($folder, $target)) {
            $patch['image'] = news_folder_reurl((string) ($patch['image'] ?? ''), $folder, $target);
            if (!empty($patch['images']) && is_array($patch['images'])) {
                $patch['images'] = array_map(function ($url) use ($folder, $target) {
                    return news_folder_reurl((string) $url, $folder, $target);
                }, $patch['images']);
            }
            if (!empty($patch['media']) && is_array($patch['media'])) {
                foreach ($patch['media'] as &$item) {
                    if (is_array($item)) {
                        $item['url'] = news_folder_reurl((string) ($item['url'] ?? ''), $folder, $target);
                    }
                }
                unset($item);
            }
            $folder = $target;
        }
    }

    if (!news_folder_ensure($folder)) {
        /* Текст новости важнее папки: если корень сайта закрыт для записи,
           сохраняем запись без папки, а не теряем весь материал. */
        $folder = '';
    }
    $patch['folder'] = $folder;
    return $patch;
}

function news_state(?array $user): array
{
    $stmt = db()->query('SELECT * FROM news_records ORDER BY updated_at ASC');
    $edits = [];
    $added = [];
    $removed = [];
    foreach ($stmt->fetchAll() as $row) {
        $payload = json_decode((string) $row['payload'], true);
        if (!is_array($payload)) {
            continue;
        }
        $leadersOnly = !empty($payload['leadersOnly']);
        $membersOnly = !empty($payload['membersOnly']);
        if ($leadersOnly && !($user && $user['isLeader'])) {
            continue;
        }
        if ($membersOnly && !$user) {
            continue;
        }
        if ((int) $row['is_removed'] === 1) {
            if ((int) $row['is_base'] === 1) {
                $removed[] = (string) $row['id'];
            }
            continue;
        }
        if ((int) $row['is_base'] === 1) {
            $edits[(string) $row['id']] = $payload;
        } else {
            $added[] = $payload;
        }
    }
    return [
        'edits' => (object) $edits,
        'added' => $added,
        'removed' => $removed,
    ];
}

function normalize_patch(array $input, array $user): array
{
    $title = str_value($input['title'] ?? '', NEWS_TITLE_LIMIT);
    $date = str_value($input['date'] ?? '', 10);
    $section = str_value($input['section'] ?? 'news', 20);
    $category = str_value($input['category'] ?? 'club', 20);

    if (mb_strlen($title, 'UTF-8') < 3) {
        fail('Заголовок новости слишком короткий.', 422);
    }
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
        fail('Укажите дату в формате ГГГГ-ММ-ДД.', 422);
    }
    if (!in_array($section, NEWS_SECTIONS, true)) {
        fail('Неизвестный раздел сайта.', 422);
    }
    if (!in_array($category, NEWS_CATEGORIES, true)) {
        $category = 'club';
    }

    $excerpt = str_value($input['excerpt'] ?? '', NEWS_EXCERPT_LIMIT);
    $html = (string) ($input['html'] ?? '');
    if (strlen($html) > NEWS_HTML_LIMIT) {
        fail('Текст новости слишком большой.', 422);
    }

    $body = $input['body'] ?? [];
    if (!is_array($body)) {
        $body = [];
    }
    if (count($body) > 500) {
        fail('Слишком много абзацев в новости.', 422);
    }
    $normalizedBody = [];
    foreach ($body as $block) {
        if (!is_array($block)) {
            continue;
        }
        $type = str_value($block['type'] ?? 'p', 20);
        if ($type !== 'p') {
            continue;
        }
        $text = (string) ($block['text'] ?? '');
        if (strlen($text) > 50000) {
            fail('Абзац новости слишком длинный.', 422);
        }
        if (trim($text) !== '') {
            $normalizedBody[] = ['type' => 'p', 'text' => $text];
        }
    }

    $images = [];
    if (isset($input['images']) && is_array($input['images'])) {
        foreach (array_slice($input['images'], 0, NEWS_ARRAY_LIMIT) as $image) {
            $clean = clean_url($image);
            if ($clean !== '') {
                $images[] = $clean;
            }
        }
    }

    $media = [];
    if (isset($input['media']) && is_array($input['media'])) {
        foreach (array_slice($input['media'], 0, 4) as $item) {
            if (!is_array($item)) {
                continue;
            }
            $kind = str_value($item['kind'] ?? '', 10);
            if (!in_array($kind, ['audio', 'video', 'pdf'], true)) {
                continue;
            }
            $url = clean_url($item['url'] ?? '');
            if ($url === '') {
                continue;
            }
            $media[] = [
                'id' => str_value($item['id'] ?? ('server-' . bin2hex(random_bytes(6))), 80),
                'name' => str_value($item['name'] ?? 'Файл', 200),
                'type' => str_value($item['type'] ?? '', 120),
                'size' => max(0, (int) ($item['size'] ?? 0)),
                'kind' => $kind,
                'url' => $url,
            ];
        }
    }

    $leadersOnly = bool_value($input['leadersOnly'] ?? false);
    $membersOnly = bool_value($input['membersOnly'] ?? false);
    if ($leadersOnly) {
        $membersOnly = 0;
    }
    if (!$user['isAdmin']) {
        // Ограничения доступа к новостям задаёт только администратор.
        $leadersOnly = 0;
        $membersOnly = 0;
    }

    return [
        'title' => $title,
        'date' => $date,
        'dateLabel' => str_value($input['dateLabel'] ?? '', 80),
        'section' => $section,
        'category' => $category,
        'membersOnly' => $membersOnly,
        'leadersOnly' => $leadersOnly,
        'excerpt' => $excerpt,
        'body' => $normalizedBody,
        'html' => $html,
        'readTime' => str_value($input['readTime'] ?? '', 20),
        'folder' => news_folder_clean($input['folder'] ?? ''),
        'image' => clean_url($input['image'] ?? ''),
        'images' => $images,
        'media' => $media,
        'video' => clean_url($input['video'] ?? ''),
        'poster' => clean_url($input['poster'] ?? ''),
        'source' => clean_url($input['source'] ?? ''),
        'art' => str_value($input['art'] ?? '', 30),
        'color' => str_value($input['color'] ?? '', 20),
        'color2' => str_value($input['color2'] ?? '', 20),
        'likes' => max(0, (int) ($input['likes'] ?? 0)),
    ];
}

function response_state(string $id): void
{
    $user = current_user();
    json_out([
        'id' => $id,
        'state' => news_state($user),
        'canCreate' => $user && ($user['isAdmin'] || $user['isEditor']),
        'canEdit' => $user && $user['isAdmin'],
    ]);
}

$user = current_user();

if (request_method() === 'GET') {
    $state = news_state($user);
    $state['canCreate'] = $user && ($user['isAdmin'] || $user['isEditor']);
    $state['canEdit'] = $user && $user['isAdmin'];
    json_out($state);
}

require_method('POST');
require_csrf();
$body = read_json_body();
$action = str_value($body['action'] ?? '', 20);
$id = str_value($body['id'] ?? '', 64);
$isBase = !empty($body['base']);

if ($action === 'save') {
    $editor = require_editor();
    if ($id !== '' && !$editor['isAdmin']) {
        fail('Редактор может только создавать новые записи.', 403);
    }

    $patch = normalize_patch(is_array($body['patch'] ?? null) ? $body['patch'] : [], $editor);

    if ($id !== '' && !$isBase) {
        $stmt = db()->prepare('SELECT * FROM news_records WHERE id = ? LIMIT 1');
        $stmt->execute([$id]);
        $existing = $stmt->fetch();
        if (!$existing || (int) $existing['is_base'] === 1) {
            fail('Запись не найдена или недоступна для редактирования.', 404);
        }
        $existingPayload = json_decode((string) $existing['payload'], true);
        $patch = news_folder_apply($patch, is_array($existingPayload) ? $existingPayload : null);
        $patch['id'] = $id;
        $stmt = db()->prepare('UPDATE news_records SET payload = ?, is_removed = 0, updated_by = ?, updated_at = ? WHERE id = ?');
        $stmt->execute([json_encode($patch, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), (int) $editor['id'], now_utc(), $id]);
        response_state($id);
    }

    if ($isBase) {
        if ($id === '') {
            fail('Не указана новость для редактирования.', 422);
        }
        $existingPayload = null;
        $stmt = db()->prepare('SELECT payload FROM news_records WHERE id = ? LIMIT 1');
        $stmt->execute([$id]);
        $raw = $stmt->fetchColumn();
        if ($raw) {
            $decoded = json_decode((string) $raw, true);
            if (is_array($decoded)) {
                $existingPayload = $decoded;
            }
        }
        $patch = news_folder_apply($patch, $existingPayload);
        $patch['id'] = $id;
        $sql = 'INSERT INTO news_records (id, payload, is_base, is_removed, created_by, updated_by, created_at, updated_at)
                VALUES (?, ?, 1, 0, NULL, ?, ?, ?)
                ON DUPLICATE KEY UPDATE payload = VALUES(payload), is_removed = 0, updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)';
        $stmt = db()->prepare($sql);
        $stmt->execute([$id, json_encode($patch, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), (int) $editor['id'], now_utc(), now_utc()]);
        response_state($id);
    }

    $patch = news_folder_apply($patch, null);
    $newId = 'db-news-' . bin2hex(random_bytes(6));
    $patch['id'] = $newId;
    $patch['createdAt'] = time() * 1000;
    $stmt = db()->prepare('INSERT INTO news_records (id, payload, is_base, is_removed, created_by, updated_by, created_at, updated_at) VALUES (?, ?, 0, 0, ?, ?, ?, ?)');
    $stmt->execute([$newId, json_encode($patch, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), (int) $editor['id'], (int) $editor['id'], now_utc(), now_utc()]);
    response_state($newId);
}

if ($action === 'delete') {
    $admin = require_admin();
    if ($id === '') {
        fail('Не указана новость.', 422);
    }
    if ($isBase) {
        $sql = 'INSERT INTO news_records (id, payload, is_base, is_removed, created_by, updated_by, created_at, updated_at)
                VALUES (?, ?, 1, 1, NULL, ?, ?, ?)
                ON DUPLICATE KEY UPDATE is_removed = 1, payload = VALUES(payload), updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)';
        $stmt = db()->prepare($sql);
        $stmt->execute([$id, json_encode(new stdClass(), JSON_UNESCAPED_UNICODE), (int) $admin['id'], now_utc(), now_utc()]);
    } else {
        $stmt = db()->prepare('DELETE FROM news_records WHERE id = ? AND is_base = 0');
        $stmt->execute([$id]);
    }
    response_state($id);
}

fail('Неизвестное действие.', 400);
