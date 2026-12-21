<?php
/* Визитки пользователей: каталог, чтение по slug/email и сохранение текста.
   Визитка открыта всем: гость видит только то, что заполнил участник или администратор. */
declare(strict_types=1);

require __DIR__ . '/bootstrap.php';

user_cards_ensure_table();

function card_can_edit(array $viewer, array $card): bool
{
    return !empty($viewer['isAdmin']);
}

function card_find_or_sync(string $email): ?array
{
    $card = user_card_fetch_by_email($email);
    if ($card) {
        return $card;
    }
    $stmt = db()->prepare('SELECT * FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    $user = $stmt->fetch();
    if (!$user) {
        return null;
    }
    return user_card_sync($user);
}

/* Радиопозывной и почта визитки не должны повторять чужие данные. */
function card_details_conflict(array $details, array $card): string
{
    $userId = (int) ($card['user_id'] ?? 0);
    $email = normalize_email((string) ($card['email'] ?? ''));
    $radio = (string) ($details['radio'] ?? '');
    $mail = normalize_email((string) ($details['mail'] ?? ''));
    if ($radio !== '' && user_card_callsign_taken($radio, $userId, $email)) {
        return 'Этот радиолюбительский позывной уже занят другим участником.';
    }
    if ($mail !== '' && user_card_email_taken($mail, $email)) {
        return 'Этот почтовый ящик уже указан у другого участника.';
    }
    return '';
}

if (request_method() === 'GET') {
    $viewer = current_user();
    $slug = str_value($_GET['slug'] ?? '', 80);
    $email = normalize_email(str_value($_GET['email'] ?? '', 190));

    if ($email !== '') {
        if (!$viewer) {
            fail('Нужно войти в клуб.', 401);
        }
        $isOwner = normalize_email((string) $viewer['email']) === $email;
        if (!$isOwner && empty($viewer['isAdmin'])) {
            fail('Недостаточно прав для этой визитки.', 403);
        }
        $card = card_find_or_sync($email);
        json_out(['card' => $card ? user_card_public($card) : null]);
    }

    if ($slug !== '') {
        $card = user_card_fetch_by_slug($slug);
        if (!$card) {
            json_out(['card' => null, 'locked' => false]);
        }
        json_out(['card' => user_card_public($card)]);
    }

    /* Каталог открыт всем: показываем все визитки. */
    user_cards_backfill();
    user_cards_ensure_pages();
    /* Вместе с визиткой отдаём дату создания учётной записи: по ней
       реестр сортирует участников «сначала новые». */
    $stmt = db()->query(
        'SELECT c.*, u.created_at AS user_created_at
         FROM user_cards c
         LEFT JOIN users u ON u.id = c.user_id
         ORDER BY c.name ASC'
    );
    $cards = [];
    foreach ($stmt->fetchAll() as $row) {
        $cards[] = user_card_public($row);
    }
    json_out(['cards' => $cards]);
}

require_method('POST');
$viewer = require_user();
require_csrf();
$body = read_json_body();
$action = str_value($body['action'] ?? '', 20);
$email = normalize_email(str_value($body['email'] ?? '', 190));
if ($email === '') {
    fail('Не указан пользователь.', 422);
}
$card = card_find_or_sync($email);
if (!$card) {
    fail('Пользователь не найден.', 404);
}

/* Участник правит только свою строку реестра: имя, радиолюбительский
   позывной и должность. Почта и гражданский позывной — учётные данные. */
if ($action === 'saveOwn') {
    $owner = normalize_email((string) ($viewer['email'] ?? ''));
    if ($owner === '' || $owner !== $email) {
        fail('Можно изменить только свою запись.', 403);
    }
    $name = str_value($body['name'] ?? '', 60);
    $radio = mb_strtoupper(preg_replace('/\s+/', '', trim((string) ($body['radio'] ?? ''))) ?? '', 'UTF-8');
    $position = trim((string) ($body['position'] ?? ''));
    if (mb_strlen($name, 'UTF-8') < 2) {
        fail('Укажите имя — как к вам обращаться в клубе.', 422);
    }
    if (has_bad_words($name)) {
        fail('В имени нецензурное слово. Укажите настоящее имя.', 422);
    }
    $detailsError = user_card_details_error(['radio' => $radio, 'mail' => (string) ($card['mail'] ?? ''), 'bio' => '', 'position' => $position]);
    if ($detailsError !== '') {
        fail($detailsError, 422);
    }
    $conflict = card_details_conflict(['radio' => $radio], $card);
    if ($conflict !== '') {
        fail($conflict, 409);
    }
    $stmt = db()->prepare('UPDATE users SET name = ?, updated_at = ? WHERE email = ?');
    $stmt->execute([$name, now_utc(), $email]);
    $stmt = db()->prepare('UPDATE user_cards SET name = ?, radio = ?, position = ?, updated_at = ? WHERE user_id = ?');
    $stmt->execute([$name, $radio, $position, now_utc(), (int) $card['user_id']]);
    $card = user_card_fetch((int) $card['user_id']) ?? $card;
    user_card_write_page($card);
    $stmt = db()->prepare('SELECT * FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    $updatedUser = $stmt->fetch();
    if ($updatedUser) {
        /* Правка визитки обновляет и строку клубного реестра. */
        member_cards_sync_account($updatedUser, ['radio' => $radio, 'position' => $position], true);
    }
    json_out(['user' => $updatedUser ? public_user($updatedUser) : null, 'card' => user_card_public($card)]);
}

/* Своё фото участник убирает сам — проверка владельца внутри removePhoto. */
if ($action !== 'removePhoto' && !card_can_edit($viewer, $card)) {
    fail('Недостаточно прав для этой визитки.', 403);
}

if ($action === 'save') {
    $bio = trim((string) ($body['bio'] ?? ''));
    /* Позывные, почту и должность визитки меняет администратор. */
    $radio = strtoupper(preg_replace('/\s+/', '', trim((string) ($body['radio'] ?? ''))) ?? '');
    $mail = strtolower(trim((string) ($body['mail'] ?? '')));
    $position = trim((string) ($body['position'] ?? ''));
    $joinedRaw = array_key_exists('joinedAt', $body) ? trim((string) ($body['joinedAt'] ?? '')) : null;
    /* Пустое поле не стирает уже записанную дату визитки: правим другие
       поля — прежнее значение остаётся. */
    $joinedAt = ($joinedRaw === null || $joinedRaw === '')
        ? (string) ($card['joined_at'] ?? '')
        : user_card_joined_value($joinedRaw);
    if ($joinedRaw !== null && $joinedRaw !== '' && $joinedAt === '') {
        fail('Проверьте дату регистрации — нужен формат ДД.ММ.ГГГГ.', 422);
    }
    if (mb_strlen($bio, 'UTF-8') > 600) {
        fail('Свободная информация — не больше 600 символов.', 422);
    }
    if (preg_match('/(?:\+?\d[\s().-]{0,4}){9,}\d/u', $bio) === 1
        || preg_match('/(?:^|\s)(?:тел|телефон|моб|whatsapp|viber)\.?\s*[:+]?\s*\d/iu', $bio) === 1) {
        fail('Телефон в визитке не указываем: для связи оставьте почтовый ящик.', 422);
    }
    $detailsError = user_card_details_error(['radio' => $radio, 'mail' => $mail, 'bio' => $bio, 'position' => $position]);
    if ($detailsError !== '') {
        fail($detailsError, 422);
    }
    $conflict = card_details_conflict(['radio' => $radio, 'mail' => $mail], $card);
    if ($conflict !== '') {
        fail($conflict, 409);
    }
    $stmt = db()->prepare('UPDATE user_cards SET bio = ?, radio = ?, mail = ?, position = ?, joined_at = ?, visibility = \'public\', updated_at = ? WHERE user_id = ?');
    $stmt->execute([$bio, $radio, $mail, $position, $joinedAt, now_utc(), (int) $card['user_id']]);
    $card = user_card_fetch((int) $card['user_id']) ?? $card;
    user_card_write_page($card);
    /* Та же правка сразу обновляет карточку клубного реестра. */
    member_cards_sync_account($card, [
        'radio' => $radio,
        'mail' => $mail,
        'bio' => $bio,
        'position' => $position,
    ], true);
    json_out(['card' => user_card_public($card)]);
}

if ($action === 'removePhoto') {
    $owner = normalize_email((string) ($viewer['email'] ?? ''));
    if ($owner === '' || ($owner !== normalize_email((string) ($card['email'] ?? '')) && empty($viewer['isAdmin']))) {
        fail('Убрать фото можно только в своей визитке.', 403);
    }
    $photo = ltrim((string) ($card['photo'] ?? ''), '/');
    if (strpos($photo, 'uploads/cards/') === 0) {
        $path = dirname(__DIR__) . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $photo);
        if (is_file($path)) {
            @unlink($path);
        }
    }
    $stmt = db()->prepare('UPDATE user_cards SET photo = \'\', updated_at = ? WHERE user_id = ?');
    $stmt->execute([now_utc(), (int) $card['user_id']]);
    /* Копию аватарки в карточке реестра тоже убираем, если она была
       перенесена из учётной записи. */
    if (strpos($photo, 'uploads/cards/card-') === 0) {
        member_cards_ensure_table();
        $clear = db()->prepare('UPDATE member_cards SET photo = \'\', updated_at = ? WHERE photo = ?');
        $clear->execute([now_utc(), $photo]);
    }
    $card = user_card_fetch((int) $card['user_id']) ?? $card;
    json_out(['card' => user_card_public($card)]);
}

fail('Неизвестное действие.', 400);
