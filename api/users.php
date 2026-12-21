<?php
/* Пользователи: список, выдача ролей, создание, изменение и удаление.
   Список и правка данных — администратор и редактор базы позывных,
   роли и удаление — только администратор. */
declare(strict_types=1);

require __DIR__ . '/bootstrap.php';

$manager = require_accounts_manager();
$isAdminManager = !empty($manager['isAdmin']);
users_ensure_login_column();

function admin_count(): int
{
    return (int) db()->query('SELECT COUNT(*) FROM users WHERE role = "admin"')->fetchColumn();
}

/* Логин, почта и позывные должны однозначно находить учётную запись. */
function login_taken(string $login, string $email, int $excludeId = 0): bool
{
    $stmt = db()->prepare('SELECT id FROM users WHERE (email = ? OR login = ? OR UPPER(callsign) = ?) AND id <> ? LIMIT 1');
    $stmt->execute([$email, $login, $login, $excludeId]);
    if ($stmt->fetch()) {
        return true;
    }
    user_cards_ensure_table();
    $stmt = db()->prepare('SELECT user_id FROM user_cards WHERE (UPPER(radio) = ? OR UPPER(callsign) = ?) AND user_id <> ? LIMIT 1');
    $stmt->execute([$login, $login, $excludeId]);
    return (bool) $stmt->fetch();
}

/* Позывной и почта из редактора визитки не должны повторять чужие данные. */
function user_card_details_conflict(array $details, string $email, int $excludeId = 0): string
{
    $radio = (string) ($details['radio'] ?? '');
    $mail = (string) ($details['mail'] ?? '');
    if ($radio !== '' && user_card_callsign_taken($radio, $excludeId, $email)) {
        return 'Этот радиолюбительский позывной уже занят другим участником.';
    }
    if ($mail !== '' && user_card_email_taken($mail, $email)) {
        return 'Этот почтовый ящик уже указан у другого участника.';
    }
    return '';
}

if (request_method() === 'GET') {
    $stmt = db()->query('SELECT * FROM users ORDER BY role = "admin" DESC, is_leader DESC, is_editor DESC, is_callsigns_editor DESC, name ASC');
    $users = array_map('public_user', $stmt->fetchAll());
    json_out(['users' => $users]);
}

require_method('POST');
require_csrf();
$body = read_json_body();
$action = str_value($body['action'] ?? '', 20);

/* Поля визитки из общего редактора: радиопозывной, почта и рассказ. */
function user_card_details_from_body(array $body): array
{
    $details = [
        'radio' => mb_strtoupper(preg_replace('/\s+/', '', trim((string) ($body['radio'] ?? ''))) ?? '', 'UTF-8'),
        'mail' => mb_strtolower(trim((string) ($body['mail'] ?? '')), 'UTF-8'),
        'bio' => trim((string) ($body['bio'] ?? '')),
        'position' => trim((string) ($body['position'] ?? '')),
    ];
    /* Дату регистрации в клубе присылает единая форма участника. */
    if (array_key_exists('joinedAt', $body)) {
        $details['joinedAt'] = trim((string) ($body['joinedAt'] ?? ''));
    }
    return $details;
}

if ($action === 'create') {
    $name = str_value($body['name'] ?? '', 120);
    $email = normalize_email(str_value($body['email'] ?? '', 190));
    $newEmail = $email;
    $password = (string) ($body['password'] ?? '');
    $callsign = str_value($body['callsign'] ?? '', 40);
    $isAdmin = $isAdminManager && !empty($body['isAdmin']);
    $isLeader = $isAdminManager && !empty($body['isLeader']);
    $isEditor = $isAdminManager && !empty($body['isEditor']);
    $isCallsignsEditor = $isAdminManager && !empty($body['isCallsignsEditor']);
    $isExtended = $isAdminManager && !empty($body['isExtended']);
    /* «Пользователь сайта» — учётная запись без клубных прав: лайки,
       личный кабинет и своя почта. Администратор всегда главнее.
       Редактор базы может создавать только обычные учётные записи. */
    $isSite = $isAdminManager && !empty($body['isSite']);
    $role = $isAdmin ? 'admin' : ($isSite ? 'site' : 'member');
    /* Логин для входа — почтовый ящик участника. */
    $login = $newEmail;
    $details = user_card_details_from_body($body);
    $detailsError = user_card_details_error($details);
    if ($detailsError !== '') {
        fail($detailsError, 422);
    }

    if (mb_strlen($name, 'UTF-8') < 2) {
        fail('Укажите имя — как к вам обращаться в клубе.', 422);
    }
    if ($callsign === '') {
        fail('Укажите гражданский позывной.', 422);
    }
    if (has_bad_words($name)) {
        fail('В имени нецензурное слово. Укажите настоящее имя.', 422);
    }
    $callsignIssue = club_callsign_error($callsign);
    if ($callsignIssue !== '') {
        fail($callsignIssue, 422);
    }
    /* Один человек — одна учётная запись. Если почта, гражданский или
       радиолюбительский позывной уже есть в базе, это та же запись:
       обновляем её ниже, а не создаём вторую. */
    $existingAccount = account_identity_match($email, $callsign, (string) ($details['radio'] ?? ''));
    $existingId = $existingAccount ? (int) $existingAccount['id'] : 0;
    $existingEmail = $existingAccount ? normalize_email((string) ($existingAccount['email'] ?? '')) : '';
    $detailsConflict = user_card_details_conflict($details, $existingAccount ? $existingEmail : $email, $existingId);
    if ($detailsConflict !== '') {
        fail($detailsConflict, 409);
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        fail('Введите корректный почтовый ящик.', 422);
    }
    $passwordIssue = password_error($password, [
        'email' => $email,
        'login' => $login !== '' ? $login : $callsign,
        'callsign' => $callsign,
        'name' => $name,
    ]);
    if ($passwordIssue !== '') {
        fail($passwordIssue, 422);
    }
    if (mb_strlen($login, 'UTF-8') < 2 || mb_strlen($login, 'UTF-8') > 190
        || preg_match('/^[\p{L}0-9@._+\-]+$/u', $login) !== 1) {
        fail('Проверьте почтовый ящик: он же служит логином для входа.', 422);
    }
    if (user_card_email_taken($newEmail, $existingEmail)) {
        fail('Пользователь с таким почтовым ящиком уже существует.', 409);
    }
    if (user_card_callsign_taken($callsign, $existingId, $existingEmail)) {
        fail('Такой позывной уже занят. Придумайте другой.', 409);
    }
    if (login_taken($login, $newEmail, $existingId)) {
        fail('Такой логин или позывной уже занят.', 409);
    }
    if ($existingId > 0) {
        /* Найдена существующая запись — правим её общим блоком обновления. */
        $body['userId'] = $existingId;
        $body['newEmail'] = $email;
        $body['email'] = $email;
        $action = 'update';
    } else {
    $stamp = now_utc();
    $stmt = db()->prepare('INSERT INTO users (name, callsign, login, email, password_hash, role, is_leader, is_editor, is_callsigns_editor, is_extended, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    $stmt->execute([
        $name,
        $callsign,
        $login,
        $newEmail,
        password_hash($password, PASSWORD_DEFAULT),
        $role,
        $isLeader ? 1 : 0,
        $isEditor ? 1 : 0,
        $isCallsignsEditor ? 1 : 0,
        $isExtended ? 1 : 0,
        $stamp,
        $stamp,
    ]);
    $id = (int) db()->lastInsertId();
    $stmt = db()->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
    $stmt->execute([$id]);
    $created = $stmt->fetch();
    $cardPage = false;
    if ($created) {
        /* Визитка создаётся сразу: папка users/<ПОЗЫВНОЙ>/ появляется на хостинге. */
        $card = user_card_sync($created);
        if ($card) {
            $card = user_card_apply_details($created, $details) ?: $card;
        }
        /* Если человек уже есть в реестре, карточка обновляется, а не дублируется. */
        member_cards_sync_account($created, $details);
        $cardPage = user_card_page_exists($card);
    }
    json_out([
        'user' => public_user($created),
        'cardPage' => $cardPage,
    ], 201);
    }
}

/* Пользователя ищем по неизменяемому ID, а почту оставляем запасным
   ключом для старых клиентов. Почта может меняться, ID — нет. */
$userId = (int) ($body['userId'] ?? $body['id'] ?? 0);
$email = normalize_email(str_value($body['email'] ?? '', 190));
if ($email === '' && $userId <= 0) {
    fail('Не указан пользователь.', 422);
}
if ($userId > 0) {
    $stmt = db()->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
    $stmt->execute([$userId]);
} else {
    $stmt = db()->prepare('SELECT * FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
}
$row = $stmt->fetch();
if (!$row) {
    fail('Пользователь не найден.', 404);
}
$rowId = (int) $row['id'];
/* «Старая» почта для проверок занятости — всегда текущая из базы. */
$email = normalize_email((string) ($row['email'] ?? ''));
$isSelf = $rowId === (int) $manager['id'];
$isAdminRow = ($row['role'] ?? 'member') === 'admin';
if ($isAdminRow && !$isAdminManager) {
    fail('Учётную запись администратора может менять только администратор.', 403);
}

if ($action === 'setLeader' || $action === 'setEditor' || $action === 'setCallsignsEditor' || $action === 'setExtended') {
    if (!$isAdminManager) {
        fail('Роли выдаёт только администратор.', 403);
    }
    if ($isAdminRow) {
        fail('Роли администратора изменить нельзя.', 400);
    }
    $value = !empty($body['value']) ? 1 : 0;
    $column = $action === 'setLeader' ? 'is_leader'
        : ($action === 'setEditor' ? 'is_editor'
        : ($action === 'setCallsignsEditor' ? 'is_callsigns_editor' : 'is_extended'));
    $stmt = db()->prepare('UPDATE users SET ' . $column . ' = ?, updated_at = ? WHERE id = ?');
    $stmt->execute([$value, now_utc(), $rowId]);
    $row[$column] = $value;
    json_out(['user' => public_user($row)]);
}

if ($action === 'update') {
    $name = str_value($body['name'] ?? '', 120);
    $newEmail = normalize_email(str_value($body['newEmail'] ?? ($body['email'] ?? ''), 190));
    $password = (string) ($body['password'] ?? '');
    $callsign = str_value($body['callsign'] ?? '', 40);
    if ($isAdminManager) {
        $isAdmin = !empty($body['isAdmin']);
        $isLeader = !empty($body['isLeader']);
        $isEditor = !empty($body['isEditor']);
        $isCallsignsEditor = !empty($body['isCallsignsEditor']);
        $isExtended = !empty($body['isExtended']);
        $isSite = !empty($body['isSite']);
        $role = $isAdmin ? 'admin' : ($isSite ? 'site' : 'member');
    } else {
        /* Редактор базы меняет данные участника, но не его права. */
        $isAdmin = false;
        $isLeader = (int) ($row['is_leader'] ?? 0) === 1;
        $isEditor = (int) ($row['is_editor'] ?? 0) === 1;
        $isCallsignsEditor = (int) ($row['is_callsigns_editor'] ?? 0) === 1;
        $isExtended = (int) ($row['is_extended'] ?? 0) === 1;
        $isSite = ($row['role'] ?? 'member') === 'site';
        $role = $isSite ? 'site' : 'member';
    }
    /* Логин для входа — почтовый ящик участника. */
    $login = $newEmail;
    $details = user_card_details_from_body($body);
    $detailsError = user_card_details_error($details);
    if ($detailsError !== '') {
        fail($detailsError, 422);
    }

    if (mb_strlen($name, 'UTF-8') < 2) {
        fail('Укажите имя — как к вам обращаться в клубе.', 422);
    }
    if ($callsign === '') {
        fail('Укажите гражданский позывной.', 422);
    }
    if (has_bad_words($name)) {
        fail('В имени нецензурное слово. Укажите настоящее имя.', 422);
    }
    $callsignChanged = normalize_login($callsign) !== normalize_login((string) ($row['callsign'] ?? ''));
    if ($callsignChanged) {
        $callsignIssue = club_callsign_error($callsign);
        if ($callsignIssue !== '') {
            fail($callsignIssue, 422);
        }
    }
    $detailsConflict = user_card_details_conflict($details, $email, $rowId);
    if ($detailsConflict !== '') {
        fail($detailsConflict, 409);
    }
    if (!filter_var($newEmail, FILTER_VALIDATE_EMAIL)) {
        fail('Введите корректный почтовый ящик.', 422);
    }
    if ($password !== '') {
        $passwordIssue = password_error($password, [
            'email' => $newEmail,
            'login' => $login,
            'callsign' => $callsign,
            'name' => $name,
        ]);
        if ($passwordIssue !== '') {
            fail($passwordIssue, 422);
        }
    }
    if ($isAdminManager && $isSelf && !$isAdmin) {
        fail('Нельзя снять права администратора с самого себя.', 400);
    }
    if ($isAdminManager && $isAdminRow && !$isAdmin && admin_count() <= 1) {
        fail('В системе должен остаться хотя бы один администратор.', 400);
    }
    if (mb_strlen($login, 'UTF-8') < 2 || mb_strlen($login, 'UTF-8') > 190
        || preg_match('/^[\p{L}0-9@._+\-]+$/u', $login) !== 1) {
        fail('Проверьте почтовый ящик: он же служит логином для входа.', 422);
    }
    if (user_card_email_taken($newEmail, $email)) {
        fail('Пользователь с таким почтовым ящиком уже существует.', 409);
    }
    if ($callsignChanged && user_card_callsign_taken($callsign, $rowId, $email)) {
        fail('Такой позывной уже занят. Придумайте другой.', 409);
    }
    if (login_taken($login, $newEmail, $rowId)) {
        fail('Такой логин или позывной уже занят.', 409);
    }

    $fields = 'name = ?, callsign = ?, login = ?, email = ?, role = ?, is_leader = ?, is_editor = ?, is_callsigns_editor = ?, is_extended = ?, updated_at = ?';
    $params = [
        $name,
        $callsign,
        $login,
        $newEmail,
        $role,
        $isLeader ? 1 : 0,
        $isEditor ? 1 : 0,
        $isCallsignsEditor ? 1 : 0,
        $isExtended ? 1 : 0,
        now_utc(),
    ];
    if ($password !== '') {
        $fields .= ', password_hash = ?';
        $params[] = password_hash($password, PASSWORD_DEFAULT);
    }
    $params[] = $rowId;
    $stmt = db()->prepare('UPDATE users SET ' . $fields . ' WHERE id = ?');
    $stmt->execute($params);

    if ($password !== '') {
        $stmt = db()->prepare('DELETE FROM remember_tokens WHERE user_id = ?');
        $stmt->execute([$rowId]);
    }

    $stmt = db()->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
    $stmt->execute([$rowId]);
    $updated = $stmt->fetch();
    $cardPage = false;
    if ($updated) {
        /* Сохраняем поля визитки и перегенерируем её страницу при смене позывного. */
        $card = user_card_sync($updated);
        if ($card) {
            $card = user_card_apply_details($updated, $details) ?: $card;
        }
        /* Правка учётной записи обновляет и её карточку в реестре. */
        member_cards_sync_account($updated, $details, true);
        $cardPage = user_card_page_exists($card);
    }
    json_out([
        'user' => public_user($updated),
        'cardPage' => $cardPage,
    ]);
}

if ($action === 'remove') {
    if (!$isAdminManager) {
        fail('Удаляет учётные записи только администратор.', 403);
    }
    if ($isSelf) {
        fail('Нельзя удалить собственную учётную запись.', 400);
    }
    if ($isAdminRow && admin_count() <= 1) {
        fail('В системе должен остаться хотя бы один администратор.', 400);
    }
    user_card_remove($rowId);
    $stmt = db()->prepare('DELETE FROM users WHERE id = ?');
    $stmt->execute([$rowId]);
    json_out(['user' => public_user($row)]);
}

fail('Неизвестное действие.', 400);
