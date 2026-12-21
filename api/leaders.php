<?php
/* Закрытый раздел «Руководство клуба»: темы, отметки, голосования, комментарии. */
declare(strict_types=1);

require __DIR__ . '/bootstrap.php';

$user = require_leader();

function leaders_topics(): array
{
    $pdo = db();
    $topics = $pdo->query(
        'SELECT t.*, u.name AS author_name, u.email AS author_email, c.name AS closed_by_name
         FROM leaders_topics t
         JOIN users u ON u.id = t.author_id
         LEFT JOIN users c ON c.id = t.closed_by
         ORDER BY t.created_at DESC, t.id DESC'
    )->fetchAll();

    $acks = [];
    foreach ($pdo->query('SELECT a.*, u.name AS user_name, u.email AS user_email FROM leaders_acks a JOIN users u ON u.id = a.user_id')->fetchAll() as $row) {
        $acks[(int) $row['topic_id']][] = $row;
    }
    $votes = [];
    foreach ($pdo->query('SELECT v.*, u.name AS user_name, u.email AS user_email FROM leaders_votes v JOIN users u ON u.id = v.user_id')->fetchAll() as $row) {
        $votes[(int) $row['topic_id']][] = $row;
    }
    $comments = [];
    foreach ($pdo->query('SELECT c.*, u.name AS user_name, u.email AS user_email FROM leaders_comments c JOIN users u ON u.id = c.user_id ORDER BY c.created_at ASC, c.id ASC')->fetchAll() as $row) {
        $comments[(int) $row['topic_id']][] = $row;
    }

    $result = [];
    foreach ($topics as $topic) {
        $topicId = (int) $topic['id'];
        $ackMap = [];
        foreach ($acks[$topicId] ?? [] as $ack) {
            $ackMap[(string) $ack['user_email']] = [
                'name' => (string) $ack['user_name'],
                'at' => to_ms($ack['created_at']),
            ];
        }
        $voteMap = [];
        foreach ($votes[$topicId] ?? [] as $vote) {
            $voteMap[(string) $vote['user_email']] = [
                'value' => (string) $vote['choice'],
                'name' => (string) $vote['user_name'],
                'at' => to_ms($vote['updated_at']),
            ];
        }
        $commentList = [];
        foreach ($comments[$topicId] ?? [] as $comment) {
            $commentList[] = [
                'id' => 'c-' . (int) $comment['id'],
                'email' => (string) $comment['user_email'],
                'name' => (string) $comment['user_name'],
                'at' => to_ms($comment['created_at']),
                'text' => (string) $comment['body'],
            ];
        }
        $result[] = [
            'id' => (string) $topicId,
            'title' => (string) $topic['title'],
            'body' => (string) $topic['body'],
            'authorEmail' => (string) $topic['author_email'],
            'authorName' => (string) $topic['author_name'],
            'createdAt' => to_ms($topic['created_at']),
            'status' => $topic['status'] === 'closed' ? 'closed' : 'open',
            'closedAt' => to_ms($topic['closed_at']),
            'closedBy' => $topic['closed_by_name'] ? (string) $topic['closed_by_name'] : null,
            'acks' => (object) $ackMap,
            'votes' => (object) $voteMap,
            'comments' => $commentList,
        ];
    }
    return $result;
}

function topic_row(int $id): ?array
{
    $stmt = db()->prepare('SELECT * FROM leaders_topics WHERE id = ? LIMIT 1');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    return $row ?: null;
}

function respond_topics(int $status = 200): void
{
    json_out(['topics' => leaders_topics()], $status);
}

if (request_method() === 'GET') {
    respond_topics();
}

require_method('POST');
require_csrf();
$body = read_json_body();
$action = str_value($body['action'] ?? '', 20);
$topicId = (int) ($body['topicId'] ?? 0);

if ($action === 'create') {
    $title = str_value($body['title'] ?? '', 200);
    $text = str_value($body['body'] ?? '', 20000);
    if (mb_strlen($title, 'UTF-8') < 3) {
        fail('Укажите тему — хотя бы 3 символа.', 422);
    }
    if (mb_strlen($text, 'UTF-8') < 3) {
        fail('Добавьте описание: что нужно решить или обсудить.', 422);
    }
    $stmt = db()->prepare('INSERT INTO leaders_topics (title, body, author_id, status, created_at, updated_at) VALUES (?, ?, ?, "open", ?, ?)');
    $stmt->execute([$title, $text, (int) $user['id'], now_utc(), now_utc()]);
    respond_topics(201);
}

if ($topicId <= 0) {
    fail('Не указана тема.', 422);
}
$topic = topic_row($topicId);
if (!$topic) {
    fail('Тема не найдена.', 404);
}
$isClosed = $topic['status'] === 'closed';

if ($action === 'ack') {
    if ($isClosed) {
        fail('Тема закрыта: отметки больше не принимаются.', 409);
    }
    $stmt = db()->prepare('DELETE FROM leaders_acks WHERE topic_id = ? AND user_id = ?');
    $stmt->execute([$topicId, (int) $user['id']]);
    if ($stmt->rowCount() === 0) {
        $stmt = db()->prepare('INSERT INTO leaders_acks (topic_id, user_id, created_at) VALUES (?, ?, ?)');
        $stmt->execute([$topicId, (int) $user['id'], now_utc()]);
    }
    respond_topics();
}

if ($action === 'vote') {
    if ($isClosed) {
        fail('Голосование закрыто.', 409);
    }
    $choice = str_value($body['choice'] ?? '', 20);
    if (!in_array($choice, ['for', 'against', 'abstain', 'discuss'], true)) {
        fail('Неизвестный вариант голоса.', 422);
    }
    $stmt = db()->prepare(
        'INSERT INTO leaders_votes (topic_id, user_id, choice, updated_at) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE choice = VALUES(choice), updated_at = VALUES(updated_at)'
    );
    $stmt->execute([$topicId, (int) $user['id'], $choice, now_utc()]);
    respond_topics();
}

if ($action === 'comment') {
    if ($isClosed) {
        fail('Обсуждение закрыто.', 409);
    }
    $text = str_value($body['text'] ?? '', 5000);
    if (mb_strlen($text, 'UTF-8') < 2) {
        fail('Комментарий слишком короткий.', 422);
    }
    $stmt = db()->prepare('INSERT INTO leaders_comments (topic_id, user_id, body, created_at) VALUES (?, ?, ?, ?)');
    $stmt->execute([$topicId, (int) $user['id'], $text, now_utc()]);
    respond_topics(201);
}

if ($action === 'close' || $action === 'reopen') {
    if ((int) $topic['author_id'] !== (int) $user['id'] && !$user['isAdmin']) {
        fail('Закрывать и открывать тему может автор или администратор.', 403);
    }
    if ($action === 'close') {
        $stmt = db()->prepare('UPDATE leaders_topics SET status = "closed", closed_at = ?, closed_by = ?, updated_at = ? WHERE id = ?');
        $stmt->execute([now_utc(), (int) $user['id'], now_utc(), $topicId]);
    } else {
        $stmt = db()->prepare('UPDATE leaders_topics SET status = "open", closed_at = NULL, closed_by = NULL, updated_at = ? WHERE id = ?');
        $stmt->execute([now_utc(), $topicId]);
    }
    respond_topics();
}

if ($action === 'delete') {
    if ((int) $topic['author_id'] !== (int) $user['id'] && !$user['isAdmin']) {
        fail('Удалить тему может автор или администратор.', 403);
    }
    if (!$isClosed) {
        fail('Сначала закройте тему. Удалить можно только закрытую.', 409);
    }
    $stmt = db()->prepare('DELETE FROM leaders_topics WHERE id = ?');
    $stmt->execute([$topicId]);
    respond_topics();
}

fail('Неизвестное действие.', 400);
