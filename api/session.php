<?php
/* Вход, регистрация, выход и текущий пользователь. */
declare(strict_types=1);

require __DIR__ . '/bootstrap.php';

require_method($_SERVER['REQUEST_METHOD'] === 'GET' ? 'GET' : 'POST');

if (request_method() === 'GET') {
    users_ensure_login_column();
    json_out([
        'user' => current_user(),
        'csrf' => csrf_token(),
        'registration' => (bool) (app_config()['allow_registration'] ?? true),
    ]);
}

session_start_once();
require_csrf();
$body = read_json_body();
$action = str_value($body['action'] ?? '', 20);

if ($action === 'logout') {
    forget_remember_token();
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', [
            'expires' => time() - 3600,
            'path' => $params['path'],
            'domain' => $params['domain'],
            'secure' => (bool) $params['secure'],
            'httponly' => (bool) $params['httponly'],
            'samesite' => 'Lax',
        ]);
    }
    session_destroy();
    json_out(['user' => null]);
}

/* Оформление и настройки эфира участника: запоминаем выбранные тему,
   громкость и канал, чтобы вернуть их при следующем визите. Гостям
   настройки не сохраняем — для них действует правило по времени суток. */
if ($action === 'prefs') {
    $user = current_user();
    if (!$user) {
        fail('Войдите в клуб, чтобы сохранить настройки.', 401);
    }
    users_ensure_login_column();

    $fields = [];
    $params = [];

    if (array_key_exists('theme', $body)) {
        $theme = str_value($body['theme'], 8);
        if (!in_array($theme, ['light', 'dark'], true)) {
            fail('Неизвестная тема оформления.', 422);
        }
        $fields[] = 'theme = ?';
        $params[] = $theme;
    }

    if (array_key_exists('radioVolume', $body)) {
        $volume = $body['radioVolume'];
        if ($volume === null || $volume === '') {
            $fields[] = 'radio_volume = NULL';
        } else {
            if (!is_numeric($volume)) {
                fail('Громкость эфира должна быть числом от 0 до 100.', 422);
            }
            $fields[] = 'radio_volume = ?';
            $params[] = max(0, min(100, (int) $volume));
        }
    }

    if (array_key_exists('radioChannel', $body)) {
        $channel = str_value($body['radioChannel'], 32);
        $channels = ['3_Repiter', '6_Repiter', '9ка Самара', 'Весь_Эфир'];
        if ($channel !== '' && !in_array($channel, $channels, true)) {
            fail('Неизвестный канал эфира.', 422);
        }
        $fields[] = 'radio_channel = ?';
        $params[] = $channel;
    }

    if ($fields) {
        $params[] = (int) $user['id'];
        $stmt = db()->prepare('UPDATE users SET ' . implode(', ', $fields) . ' WHERE id = ?');
        $stmt->execute($params);
    }

    $stmt = db()->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
    $stmt->execute([(int) $user['id']]);
    json_out(['user' => public_user($stmt->fetch())]);
}

/* Свободен ли позывной, логин или почта. Отдаём только признаки занятости,
   без чужих данных: список учётных записей видит лишь администратор. */
if ($action === 'check') {
    $email = normalize_email(str_value($body['email'] ?? '', 190));
    $login = normalize_login(str_value($body['login'] ?? '', 190));
    $callsign = mb_strtoupper(str_value($body['callsign'] ?? '', 40), 'UTF-8');
    users_ensure_login_column();
    user_cards_ensure_table();

    $emailTaken = $email !== '' && user_card_email_taken($email);
    $callsignTaken = $callsign !== '' && user_card_callsign_taken($callsign);
    $loginTaken = false;
    if ($login !== '') {
        $stmt = db()->prepare('SELECT id FROM users WHERE login = ? OR UPPER(callsign) = ? OR email = ? LIMIT 1');
        $stmt->execute([$login, $login, normalize_email($login)]);
        $loginTaken = (bool) $stmt->fetch();
    }
    if (!$loginTaken && $login !== '') {
        $loginTaken = user_card_callsign_taken($login);
    }
    json_out([
        'email' => ['taken' => $emailTaken, 'message' => $emailTaken ? 'Этот почтовый ящик уже занят. Укажите другой.' : ''],
        'callsign' => ['taken' => $callsignTaken, 'message' => $callsignTaken ? 'Такой позывной уже занят. Придумайте другой.' : ''],
        'login' => ['taken' => $loginTaken, 'message' => $loginTaken ? 'Такой логин уже занят.' : ''],
    ]);
}

if ($action === 'login') {
    $identifier = str_value($body['login'] ?? ($body['email'] ?? ''), 190);
    $email = normalize_email($identifier);
    $login = normalize_login($identifier);
    $password = (string) ($body['password'] ?? '');
    $remember = !empty($body['remember']);
    $ip = client_ip();

    if ($login === '' || $password === '') {
        fail('Укажите логин и пароль.', 422);
    }

    /* Перебор с одного адреса: 20 неудач за 20 минут — блокировка на час,
       повторные серии — на сутки. */
    $blocked = login_ip_block_remaining($ip);
    if ($blocked > 0) {
        fail(login_guard_message($blocked), 429);
    }

    users_ensure_login_column();
    if (login_attempts_exceeded($login, $ip)) {
        fail('Слишком много попыток входа. Подождите 10 минут и попробуйте снова.', 429);
    }

    $stmt = db()->prepare('SELECT * FROM users WHERE email = ? OR login = ? OR UPPER(callsign) = ? LIMIT 1');
    $stmt->execute([$email, $login, $login]);
    $row = $stmt->fetch();
    if (!$row) {
        /* Радиолюбительский позывной хранится в визитке. */
        user_cards_ensure_table();
        $stmt = db()->prepare('SELECT u.* FROM users u JOIN user_cards c ON c.user_id = u.id WHERE UPPER(c.radio) = ? LIMIT 1');
        $stmt->execute([$login]);
        $row = $stmt->fetch();
    }
    if (!$row || !password_verify($password, (string) $row['password_hash'])) {
        record_login_failure($login, $ip);
        $blocked = login_ip_note_failure($ip);
        if ($blocked > 0) {
            fail(login_guard_message($blocked), 429);
        }
        fail('Неверный логин или пароль.', 401);
    }

    clear_login_failures($login, $ip);
    session_regenerate_id(true);
    $_SESSION['uid'] = (int) $row['id'];
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
    if ($remember) {
        remember_user((int) $row['id']);
    } else {
        clear_remember_cookie();
    }
    $stmt = db()->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
    $stmt->execute([(int) $row['id']]);
    json_out(['user' => public_user($stmt->fetch()), 'csrf' => csrf_token()]);
}

if ($action === 'register') {
    if (!(bool) (app_config()['allow_registration'] ?? true)) {
        fail('Самостоятельная регистрация закрыта. Напишите администратору клуба.', 403);
    }
    $name = str_value($body['name'] ?? '', 120);
    $email = normalize_email(str_value($body['email'] ?? '', 190));
    $password = (string) ($body['password'] ?? '');
    $callsign = mb_strtoupper(str_value($body['callsign'] ?? '', 40), 'UTF-8');
    $remember = !empty($body['remember']);

    if (mb_strlen($name, 'UTF-8') < 2) {
        fail('Укажите имя — как к вам обращаться в клубе.', 422);
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        fail('Введите корректный email.', 422);
    }
    if ($callsign === '') {
        fail('Придумайте клубный позывной — как к вам обращаться в эфире.', 422);
    }
    $callsignIssue = club_callsign_error($callsign);
    if ($callsignIssue !== '') {
        fail($callsignIssue, 422);
    }
    $passwordIssue = password_error($password, [
        'email' => $email,
        'login' => $callsign,
        'callsign' => $callsign,
        'name' => $name,
    ]);
    if ($passwordIssue !== '') {
        fail($passwordIssue, 422);
    }
    users_ensure_login_column();
    user_cards_ensure_table();
    if (user_card_email_taken($email)) {
        fail('Аккаунт с таким почтовым ящиком уже существует. Попробуйте войти или укажите другой ящик.', 409);
    }
    if (user_card_callsign_taken($callsign)) {
        fail('Такой позывной уже занят. Придумайте другой.', 409);
    }
    /* Вход на сайт — по почтовому ящику. */
    $login = $email;
    $stmt = db()->prepare('SELECT id FROM users WHERE login = ? OR UPPER(callsign) = ? LIMIT 1');
    $stmt->execute([$login, $login]);
    if ($stmt->fetch()) {
        fail('Такой логин или позывной уже занят. Придумайте другой.', 409);
    }

    $hash = password_hash($password, PASSWORD_DEFAULT);
    $stamp = now_utc();
    $stmt = db()->prepare('INSERT INTO users (name, callsign, login, email, password_hash, role, is_leader, is_editor, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?)');
    $stmt->execute([$name, $callsign, $login, $email, $hash, 'member', $stamp, $stamp]);
    $id = (int) db()->lastInsertId();
    session_regenerate_id(true);
    $_SESSION['uid'] = $id;
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
    if ($remember) {
        remember_user($id);
    }
    $stmt = db()->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
    $stmt->execute([$id]);
    $created = $stmt->fetch();
    if ($created) {
        user_card_sync($created);
    }
    json_out(['user' => public_user($created), 'csrf' => csrf_token()], 201);
}

fail('Неизвестное действие.', 400);
