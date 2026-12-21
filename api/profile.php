<?php
/* Личный кабинет участника: смена своей почты и своего пароля.
   Почта и пароль меняются только с текущим паролем. Только для вошедших. */
declare(strict_types=1);

require __DIR__ . '/bootstrap.php';

require_method('POST');
session_start_once();
require_csrf();
$me = require_user();
users_ensure_login_column();
user_cards_ensure_table();

$body = read_json_body();
$action = str_value($body['action'] ?? '', 20);
$password = (string) ($body['password'] ?? '');

$stmt = db()->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
$stmt->execute([(int) $me['id']]);
$row = $stmt->fetch();
if (!$row) {
    fail('Учётная запись не найдена.', 404);
}
if ($password === '' || !password_verify($password, (string) $row['password_hash'])) {
    fail('Текущий пароль указан неверно.', 403);
}

if ($action === 'email') {
    $newEmail = normalize_email(str_value($body['email'] ?? '', 190));
    $oldEmail = normalize_email((string) $row['email']);
    if ($newEmail === '' || filter_var($newEmail, FILTER_VALIDATE_EMAIL) === false) {
        fail('Введите корректный почтовый ящик.', 422);
    }
    if (mb_strlen($newEmail, 'UTF-8') > 190) {
        fail('Почтовый ящик слишком длинный.', 422);
    }
    if ($newEmail === $oldEmail) {
        json_out(['ok' => true, 'email' => $oldEmail, 'user' => public_user($row)]);
    }
    if (user_card_email_taken($newEmail, $oldEmail)) {
        fail('Этот почтовый ящик уже указан у другого участника.', 409);
    }

    /* Логин для входа — почта. Если он совпадал со старой почтой,
       переносим его вместе с ней, иначе оставляем прежний. */
    $login = trim((string) ($row['login'] ?? ''));
    if ($login === '' || strtolower($login) === $oldEmail) {
        $login = $newEmail;
    }
    $stmt = db()->prepare('SELECT id FROM users WHERE login = ? AND id <> ? LIMIT 1');
    $stmt->execute([$login, (int) $row['id']]);
    if ($stmt->fetch()) {
        fail('Этот логин уже занят другой учётной записью.', 409);
    }
    $stmt = db()->prepare('UPDATE users SET email = ?, login = ?, updated_at = ? WHERE id = ?');
    $stmt->execute([$newEmail, $login, now_utc(), (int) $row['id']]);

    $stmt = db()->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
    $stmt->execute([(int) $row['id']]);
    $fresh = $stmt->fetch() ?: $row;
    /* Визитка и её папка подтягивают новую почту. */
    try {
        $stmt = db()->prepare("UPDATE user_cards SET mail = ? WHERE user_id = ? AND (mail = ? OR mail = '')");
        $stmt->execute([$newEmail, (int) $row['id'], $oldEmail]);
        user_card_sync($fresh);
    } catch (Throwable $error) {
        /* Почта уже изменена; визитку догонит следующий запрос. */
    }
    json_out([
        'ok' => true,
        'email' => $newEmail,
        'login' => $login,
        'user' => public_user($fresh),
    ]);
}

if ($action === 'password') {
    $newPassword = (string) ($body['new_password'] ?? '');
    $repeat = (string) ($body['new_password_confirm'] ?? '');
    $issue = password_error($newPassword, [
        'email' => normalize_email((string) $row['email']),
        'login' => trim((string) ($row['login'] ?? '')),
        'name' => trim((string) ($row['name'] ?? '')),
        'callsign' => trim((string) ($row['callsign'] ?? '')),
    ]);
    if ($issue !== '') {
        fail($issue, 422);
    }
    if (!hash_equals($newPassword, $repeat)) {
        fail('Пароли не совпадают.', 422);
    }
    if (password_verify($newPassword, (string) $row['password_hash'])) {
        fail('Новый пароль совпадает с текущим. Придумайте другой.', 422);
    }

    $stmt = db()->prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?');
    $stmt->execute([password_hash($newPassword, PASSWORD_DEFAULT), now_utc(), (int) $row['id']]);
    /* Старые «запомнить меня» больше не действуют; текущая сессия остаётся. */
    $stmt = db()->prepare('DELETE FROM remember_tokens WHERE user_id = ?');
    $stmt->execute([(int) $row['id']]);

    json_out(['ok' => true, 'changed' => true]);
}

fail('Неизвестное действие.', 400);
