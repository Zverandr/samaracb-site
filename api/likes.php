<?php
/* Лайки новостей: общие для всех посетителей.
   GET  — кто поставил лайки (без почты, только имя и позывной).
   POST — переключить свой лайк; нужен вход и CSRF-токен. */
declare(strict_types=1);

require __DIR__ . '/bootstrap.php';

news_likes_ensure_table();

function likes_public_user(array $row): array
{
    return [
        'id' => (int) $row['id'],
        'name' => (string) ($row['name'] ?? ''),
        'callsign' => (string) ($row['callsign'] ?? ''),
        'staff' => ($row['role'] ?? '') === 'admin' || !empty($row['is_leader']),
    ];
}

function likes_all(): array
{
    $stmt = db()->query(
        'SELECT l.article_id, u.id, u.name, u.callsign, u.role, u.is_leader
         FROM news_likes l
         JOIN users u ON u.id = l.user_id
         ORDER BY l.article_id ASC, l.created_at ASC, u.id ASC'
    );
    $map = [];
    foreach ($stmt as $row) {
        $id = (string) $row['article_id'];
        if (!isset($map[$id])) {
            $map[$id] = [];
        }
        $map[$id][] = likes_public_user($row);
    }
    return $map;
}

function likes_for_article(string $articleId): array
{
    $stmt = db()->prepare(
        'SELECT u.id, u.name, u.callsign, u.role, u.is_leader
         FROM news_likes l
         JOIN users u ON u.id = l.user_id
         WHERE l.article_id = ?
         ORDER BY l.created_at ASC, u.id ASC'
    );
    $stmt->execute([$articleId]);
    $out = [];
    foreach ($stmt as $row) {
        $out[] = likes_public_user($row);
    }
    return $out;
}

if (request_method() === 'GET') {
    /* Пустая карта должна оставаться объектом, а не массивом. */
    json_out(['likes' => (object) likes_all()]);
}

require_method('POST');
session_start_once();
require_csrf();
$me = require_user();
$body = read_json_body();
$action = str_value($body['action'] ?? '', 20);
if ($action !== 'toggle') {
    fail('Неизвестное действие.', 400);
}

$articleId = trim((string) ($body['article'] ?? ''));
if ($articleId === ''
    || mb_strlen($articleId, 'UTF-8') > 64
    || preg_match('/^[A-Za-z0-9._:-]+$/', $articleId) !== 1) {
    fail('Неизвестная новость.', 422);
}

$userId = (int) $me['id'];
$stmt = db()->prepare('SELECT 1 FROM news_likes WHERE article_id = ? AND user_id = ? LIMIT 1');
$stmt->execute([$articleId, $userId]);
$exists = (bool) $stmt->fetch();
if ($exists) {
    $stmt = db()->prepare('DELETE FROM news_likes WHERE article_id = ? AND user_id = ?');
    $stmt->execute([$articleId, $userId]);
    $liked = false;
} else {
    $stmt = db()->prepare('INSERT INTO news_likes (article_id, user_id, created_at) VALUES (?, ?, ?)');
    $stmt->execute([$articleId, $userId, now_utc()]);
    $liked = true;
}

json_out([
    'liked' => $liked,
    'article' => $articleId,
    'likes' => likes_for_article($articleId),
]);
