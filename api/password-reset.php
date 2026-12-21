<?php
/* Сброс пароля администратором: генерирует новый пароль, меняет его
   в учётной записи и отправляет письмо на почту участника. Только администратор. */
declare(strict_types=1);

require __DIR__ . '/bootstrap.php';

require_method('POST');
session_start_once();
require_csrf();
$admin = require_admin();
users_ensure_login_column();

$body = read_json_body();
$email = normalize_email(str_value($body['email'] ?? '', 190));
if ($email === '' || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
    fail('Укажите корректный почтовый ящик участника.', 422);
}

$stmt = db()->prepare('SELECT * FROM users WHERE email = ? LIMIT 1');
$stmt->execute([$email]);
$user = $stmt->fetch();
if (!$user) {
    fail('Участник с такой почтой не найден.', 404);
}

/* Самый главный администратор остаётся неприкосновенным: если его ящик
   недоступен, сброс пароля закроет единственный полный доступ. */
if ((string) ($user['email'] ?? '') === 'admin@divizion.ru') {
    fail('Пароль основной учётной записи администратора не сбрасываем.', 400);
}

function reset_password_generate(string $email, string $name, string $callsign): string
{
    $upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    $lower = 'abcdefghijkmnopqrstuvwxyz';
    $digits = '23456789';
    $all = $upper . $lower . $digits;
    for ($attempt = 0; $attempt < 20; $attempt++) {
        $chars = [
            $upper[random_int(0, strlen($upper) - 1)],
            $lower[random_int(0, strlen($lower) - 1)],
            $digits[random_int(0, strlen($digits) - 1)],
        ];
        while (count($chars) < 14) {
            $chars[] = $all[random_int(0, strlen($all) - 1)];
        }
        shuffle($chars);
        $password = implode('', $chars);
        if (password_error($password, [
            'email' => $email,
            'login' => $email,
            'name' => $name,
            'callsign' => $callsign,
        ]) === '') {
            return $password;
        }
    }
    throw new RuntimeException('Не удалось подобрать пароль.');
}

$password = reset_password_generate(
    $email,
    (string) ($user['name'] ?? ''),
    (string) ($user['callsign'] ?? '')
);
$name = trim((string) ($user['name'] ?? ''));
$login = $email;

$site = 'https://samaracb.ru';
$lines = [
    'Здравствуйте' . ($name !== '' ? ', ' . $name : '') . '!',
    '',
    'Администратор клуба «Дивизион» сбросил пароль для входа на сайт.',
    '',
    'Логин: ' . $login,
    'Новый пароль: ' . $password,
    '',
    'Войти: ' . $site . '/#login',
    '',
    'После входа пароль можно сменить в личном кабинете.',
    'Если вы не просили сбросить пароль, сообщите администратору клуба.',
    '',
    'Дивизион',
    $site,
];
$subject = 'Новый пароль для входа на samaracb.ru';
$text = implode("\r\n", $lines);

/* Сначала письмо, потом запись в базу: если почта не ушла, старый пароль
   остаётся рабочим и участник не теряет доступ. */
try {
    smtp_send_message($email, $subject, $text, 'robot@samaracb.ru');
} catch (Throwable $error) {
    fail('Не удалось отправить письмо на ' . $email . '. Пароль не изменён. Попробуйте позже.', 502);
}

$hash = password_hash($password, PASSWORD_DEFAULT);
$stmt = db()->prepare('UPDATE users SET password_hash = ?, login = ?, updated_at = ? WHERE id = ?');
$stmt->execute([$hash, $login, now_utc(), (int) $user['id']]);

/* Старые сессии и «запомнить меня» больше не должны действовать. */
$stmt = db()->prepare('DELETE FROM remember_tokens WHERE user_id = ?');
$stmt->execute([(int) $user['id']]);

json_out([
    'ok' => true,
    'email' => $email,
    'login' => $login,
    'mailed' => true,
]);
