<?php
/* Заявка в клуб: проверка придуманного позывного, почты и логина,
   сохранение обращения и письмо руководству на Divizion@samaracb.ru.
   Доступ на сайт выдаётся только после решения руководства клуба. */
declare(strict_types=1);

require __DIR__ . '/bootstrap.php';

require_method('POST');
session_start_once();
require_csrf();
$body = read_json_body();
$action = str_value($body['action'] ?? '', 20);

users_ensure_login_column();
user_cards_ensure_table();
applications_ensure_table();

function application_login_taken(string $login): bool
{
    $value = normalize_login($login);
    if ($value === '') {
        return false;
    }
    $stmt = db()->prepare('SELECT id FROM users WHERE login = ? OR UPPER(callsign) = ? OR email = ? LIMIT 1');
    $stmt->execute([$value, $value, normalize_email($value)]);
    if ($stmt->fetch()) {
        return true;
    }
    return user_card_callsign_taken($value);
}

/* Свободны ли позывной, почта и логин. Отдаём только признаки занятости:
   чужие логины и адреса гостю не показываем. */
if ($action === 'check') {
    $email = normalize_email(str_value($body['email'] ?? '', 190));
    $callsign = mb_strtoupper(str_value($body['callsign'] ?? '', 40), 'UTF-8');
    $login = str_value($body['login'] ?? '', 190);

    $callsignIssue = $callsign !== '' ? club_callsign_error($callsign) : '';
    $emailTaken = $email !== '' && user_card_email_taken($email);
    $callsignTaken = $callsign !== '' && $callsignIssue === '' && user_card_callsign_taken($callsign);
    $loginTaken = $login !== '' && application_login_taken($login);

    json_out([
        'email' => [
            'taken' => $emailTaken,
            'message' => $emailTaken ? 'Этот почтовый ящик уже занят. Укажите другой или войдите в клуб.' : '',
        ],
        'callsign' => [
            'taken' => $callsignTaken,
            'error' => $callsignIssue,
            'message' => $callsignIssue !== ''
                ? $callsignIssue
                : ($callsignTaken ? 'Такой позывной уже занят. Придумайте другой.' : ''),
        ],
        'login' => [
            'taken' => $loginTaken,
            'message' => $loginTaken ? 'Такой логин уже занят.' : '',
        ],
    ]);
}

if ($action === 'apply') {
    $name = str_value($body['name'] ?? '', 120);
    $callsignRaw = str_value($body['callsign'] ?? '', 40);
    $email = normalize_email(str_value($body['email'] ?? '', 190));
    $city = str_value($body['city'] ?? '', 80);
    $about = str_value($body['about'] ?? '', 600);

    if (mb_strlen($name, 'UTF-8') < 2) {
        fail('Укажите имя — как к вам обращаться в клубе.', 422);
    }
    if (has_bad_words($name)) {
        fail('В имени нецензурное слово. Укажите настоящее имя.', 422);
    }
    if ($email === '') {
        fail('Укажите почтовый ящик: без него руководство клуба не сможет ответить.', 422);
    }
    if (filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
        fail('Введите корректный почтовый ящик.', 422);
    }
    $callsignIssue = club_callsign_error($callsignRaw);
    if ($callsignIssue !== '') {
        fail($callsignIssue, 422);
    }
    $callsign = mb_strtoupper(trim((string) preg_replace('/\s+/u', ' ', $callsignRaw)), 'UTF-8');
    if (preg_match('/(?:\+?\d[\s().-]{0,4}){9,}\d/u', $about) === 1
        || preg_match('/(?:^|\s)(?:тел|телефон|моб|whatsapp|viber)\.?\s*[:+]?\s*\d/iu', $about) === 1) {
        fail('Телефон в заявке не нужен: для связи достаточно почтового ящика.', 422);
    }
    if (user_card_email_taken($email)) {
        fail('Этот почтовый ящик уже занят. Укажите другой или войдите в клуб.', 409);
    }
    if (user_card_callsign_taken($callsign)) {
        fail('Такой позывной уже занят. Придумайте другой.', 409);
    }

    $application = [
        'name' => $name,
        'callsign' => $callsign,
        'email' => $email,
        'city' => $city,
        'about' => $about,
    ];

    /* Повторное нажатие не должно плодить одинаковые заявки. */
    if (!application_recent_duplicate($email, $callsign)) {
        $stmt = db()->prepare(
            'INSERT INTO club_applications (name, callsign, email, city, about, status, ip, created_at)
             VALUES (?, ?, ?, ?, ?, \'pending\', ?, ?)'
        );
        $stmt->execute([$name, $callsign, $email, $city, $about, client_ip(), now_utc()]);
    }

    $mailSent = application_send_mail($application);
    $subject = 'Заявка в дивизион: ' . $callsign;
    $lines = [
        'Здравствуйте!',
        '',
        'Заявка в дивизион.',
        'Имя: ' . $name,
        'Желаемый позывной: ' . $callsign,
        'Почтовый ящик: ' . $email,
    ];
    if ($city !== '') {
        $lines[] = 'Откуда: ' . $city;
    }
    if ($about !== '') {
        $lines[] = 'О себе: ' . $about;
    }
    $lines[] = '';
    $lines[] = 'Позывной проверен на сайте — свободен.';
    $lines[] = 'Прошу рассмотреть заявку и выдать доступ на сайт.';

    json_out([
        'application' => $application,
        'mailSent' => $mailSent,
        'mailto' => 'mailto:Divizion@samaracb.ru?subject=' . rawurlencode($subject)
            . '&body=' . rawurlencode(implode("\r\n", $lines)),
    ], 201);
}

fail('Неизвестное действие.', 400);
