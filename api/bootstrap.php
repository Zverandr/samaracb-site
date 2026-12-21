<?php
/* Общая обвязка API: подключение к MySQL, сессия, JSON, проверка ролей. */
declare(strict_types=1);

define('DIVIZION_APP', true);

$configFile = __DIR__ . '/config.php';
if (!is_file($configFile)) {
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'Не найден api/config.php. Скопируйте config.sample.php и укажите данные базы.'], JSON_UNESCAPED_UNICODE);
    exit;
}

// Буферизуем подключение конфигурации: BOM или пустая строка перед <?php
// не должны попадать в ответ и ломать заголовки JSON.
ob_start();
$GLOBALS['DVZ_CONFIG'] = require $configFile;
ob_end_clean();

function app_config(): array
{
    return $GLOBALS['DVZ_CONFIG'];
}

function app_base_path(): string
{
    $script = isset($_SERVER['SCRIPT_NAME']) ? str_replace('\\', '/', (string) $_SERVER['SCRIPT_NAME']) : '/api/index.php';
    $dir = rtrim(dirname($script), '/');
    if ($dir === '' || $dir === '.') {
        return '/';
    }
    $parent = rtrim(dirname($dir), '/');
    return $parent === '' ? '/' : $parent . '/';
}

function is_https(): bool
{
    if (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off') {
        return true;
    }
    return isset($_SERVER['SERVER_PORT']) && (int) $_SERVER['SERVER_PORT'] === 443;
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    $config = app_config()['db'];
    $port = (int) ($config['port'] ?? 0);
    $dsn = 'mysql:host=' . $config['host'] . ($port > 0 ? ';port=' . $port : '') . ';dbname=' . $config['name'] . ';charset=' . ($config['charset'] ?? 'utf8mb4');
    $pdo = new PDO($dsn, $config['user'], $config['password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    $pdo->exec("SET time_zone = '+00:00'");
    return $pdo;
}

/* Существует ли таблица: нужно, чтобы карточки реестра и учётные визитки
   не занимали одну и ту же папку users/<ПОЗЫВНОЙ>/. */
function db_table_exists(string $table): bool
{
    static $cache = [];
    if (array_key_exists($table, $cache)) {
        return $cache[$table];
    }
    $stmt = db()->prepare('SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ? LIMIT 1');
    $stmt->execute([$table]);
    $cache[$table] = (bool) $stmt->fetchColumn();
    return $cache[$table];
}

function json_out($data, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function fail(string $message, int $status = 400): void
{
    json_out(['error' => $message], $status);
}

function request_method(): string
{
    return strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
}

function require_method(string $method): void
{
    if (request_method() !== strtoupper($method)) {
        header('Allow: ' . strtoupper($method));
        fail('Метод не поддерживается.', 405);
    }
}

function read_json_body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        fail('Некорректный JSON в запросе.', 400);
    }
    return $data;
}

function str_value($value, int $max = 0): string
{
    $text = trim((string) ($value ?? ''));
    if ($max > 0) {
        $text = mb_substr($text, 0, $max, 'UTF-8');
    }
    return $text;
}

function now_utc(): string
{
    return gmdate('Y-m-d H:i:s');
}

function to_ms(?string $value): ?int
{
    if (!$value) {
        return null;
    }
    $stamp = strtotime($value . ' UTC');
    return $stamp === false ? null : $stamp * 1000;
}

function normalize_email(string $email): string
{
    return mb_strtolower(trim($email), 'UTF-8');
}

/* Логин участника — гражданский позывной, у администратора — почта.
   Сравниваем без учёта регистра: почта в нижнем регистре, позывной в верхнем. */
function normalize_login(string $value): string
{
    $text = trim($value);
    if ($text === '') {
        return '';
    }
    return strpos($text, '@') !== false
        ? mb_strtolower($text, 'UTF-8')
        : mb_strtoupper($text, 'UTF-8');
}

function user_default_login(array $row): string
{
    $stored = normalize_login((string) ($row['login'] ?? ''));
    if ($stored !== '') {
        return $stored;
    }
    if (($row['role'] ?? 'member') === 'admin') {
        return normalize_email((string) ($row['email'] ?? ''));
    }
    $callsign = normalize_login((string) ($row['callsign'] ?? ''));
    return $callsign !== '' ? $callsign : normalize_email((string) ($row['email'] ?? ''));
}

/* ---------- Проверка позывных и паролей ---------- */

function bad_word_roots(): array
{
    return [
        'хуй', 'хуя', 'хуе', 'хуи', 'хуйн',
        'пизд', 'распизд', 'пиздец',
        'бляд', 'блят', 'блядь',
        'ебат', 'ебал', 'ебет', 'ебуч', 'ебина', 'заеб', 'наеб', 'отъеб', 'уеб',
        'долбоеб', 'долбоёб',
        'мудак', 'мудил', 'мудозв', 'мудачь',
        'гандон', 'гондон',
        'пидор', 'пидар', 'пидр', 'педик',
        'шлюх', 'сволоч', 'ублюд', 'залуп',
        'мразь', 'мрази', 'дерьм', 'говн', 'жоп',
        'сука', 'суки', 'суке', 'сукой', 'сучар',
        'huy', 'hui', 'pizd', 'blyad', 'blyat', 'ebat', 'ebal', 'mudak',
        'gandon', 'gondon', 'pidor', 'pidar', 'shluh', 'svoloch', 'ublud',
        'dolboeb', 'zalup', 'fuck', 'shit', 'bitch', 'cunt', 'whore', 'slut',
    ];
}

/* Строка без регистра, пробелов и знаков: «ё» считается «е». */
function name_flat(string $value): string
{
    $text = mb_strtolower($value, 'UTF-8');
    $text = str_replace('ё', 'е', $text);
    return (string) preg_replace('/[^a-zа-я0-9]+/u', '', $text);
}

function has_bad_words(string $value): bool
{
    $flat = name_flat($value);
    if ($flat === '') {
        return false;
    }
    foreach (bad_word_roots() as $root) {
        if (mb_strpos($flat, name_flat($root)) !== false) {
            return true;
        }
    }
    return false;
}

/* Классический клубный позывной: «Орёл», «Ягуар», «Ястреб», «Звезда».
   Только буквы, без цифр и нецензурных слов. */
function club_callsign_error(string $value): string
{
    $text = trim((string) preg_replace('/\s+/u', ' ', trim($value)));
    if ($text === '') {
        return 'Придумайте позывной — как к вам обращаться в эфире.';
    }
    $length = mb_strlen($text, 'UTF-8');
    if ($length < 3) {
        return 'Позывной слишком короткий: нужно минимум 3 буквы.';
    }
    if ($length > 24) {
        return 'Позывной слишком длинный: не больше 24 символов.';
    }
    if (preg_match('/\d/u', $text) === 1) {
        return 'В клубном позывном не должно быть цифр: нужны буквы, как «Орёл» или «Ястреб».';
    }
    if (preg_match('/^[\p{Cyrillic}A-Za-z]+(?:[ -][\p{Cyrillic}A-Za-z]+)?$/u', $text) !== 1) {
        return 'В позывном только буквы: одно слово или два через пробел либо дефис.';
    }
    foreach (preg_split('/[ -]/u', $text) ?: [] as $word) {
        if (mb_strlen($word, 'UTF-8') < 2) {
            return 'Каждое слово в позывном — не короче двух букв.';
        }
    }
    if (has_bad_words($text)) {
        return 'Такой позывной не подходит: в нём нецензурное слово. Придумайте другой.';
    }
    $reserved = ['админ', 'администратор', 'модератор', 'дивизион', 'клуб', 'сайт', 'система', 'поддержка', 'admin', 'moderator', 'divizion', 'club', 'site', 'system', 'support', 'www', 'http', 'mail', 'root'];
    if (in_array(name_flat($text), array_map('name_flat', $reserved), true)) {
        return 'Это служебное слово, а не позывной. Придумайте классический позывной.';
    }
    return '';
}

function weak_passwords(): array
{
    return [
        '12345678', '123456789', '1234567890', '12345678901', '87654321',
        '11111111', '00000000', '22222222', '33333333', '12341234',
        'password', 'password1', 'password12', 'password123', 'passw0rd',
        'qwerty', 'qwerty1', 'qwerty12', 'qwerty123', 'qwerty1234',
        'qwertyui', 'qwertyuiop', 'qazwsx', 'qazwsxedc', '1q2w3e4r',
        '1qaz2wsx', 'zaq12wsx', 'abc12345', 'abcd1234', 'abc123456',
        'admin', 'admin123', 'admin1234', 'admin12345', 'administrator',
        'letmein', 'welcome', 'welcome1', 'welcome123', 'iloveyou',
        'monkey', 'dragon', 'football', 'baseball', 'sunshine', 'princess',
        'parol', 'parol123', 'пароль', 'пароль1', 'privet', 'privet123',
        'divizion', 'divizion63', 'samara', 'samara63', 'radio', 'radio123',
        'mumble', 'mumble123', 'ub4hvf', 'r4h', 'r4hab',
    ];
}

/* Простые последовательности внутри пароля: «1234», «abcd», «qwer». */
function password_has_run(string $plain): bool
{
    $length = strlen($plain);
    $run = 1;
    for ($index = 1; $index < $length; $index++) {
        $step = ord($plain[$index]) - ord($plain[$index - 1]);
        if ($step === 1 || $step === -1) {
            $run++;
            if ($run >= 5) {
                return true;
            }
        } else {
            $run = 1;
        }
    }
    $rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1234567890', '0987654321'];
    foreach ($rows as $row) {
        for ($index = 0; $index + 4 <= strlen($row); $index++) {
            if (strpos($plain, substr($row, $index, 4)) !== false) {
                return true;
            }
        }
    }
    return false;
}

/* Пустая строка — пароль подходит. */
function password_error(string $password, array $context = []): string
{
    if ($password === '') {
        return 'Придумайте пароль.';
    }
    if (mb_strlen($password, 'UTF-8') < 8) {
        return 'Пароль должен содержать минимум 8 символов.';
    }
    /* bcrypt принимает не больше 72 байт, поэтому длину считаем в байтах. */
    if (strlen($password) > 72) {
        return 'Пароль — не больше 72 символов.';
    }
    if (preg_match('/\s/u', $password) === 1) {
        return 'Пароль не должен содержать пробелов.';
    }
    $lower = mb_strtolower($password, 'UTF-8');
    $bare = (string) preg_replace('/[0-9!@#$%^&*._-]+$/', '', $lower);
    if (in_array($lower, weak_passwords(), true) ||
        ($bare !== $lower && in_array($bare, weak_passwords(), true))) {
        return 'Этот пароль слишком простой и часто используется. Придумайте другой.';
    }
    if (preg_match('/\p{L}/u', $password) !== 1 || preg_match('/\d/', $password) !== 1) {
        return 'В пароле нужны буквы и хотя бы одна цифра.';
    }
    if (preg_match('/^(.)\1+$/u', $password) === 1) {
        return 'Пароль слишком простой: нужны разные символы.';
    }
    if (preg_match('/(.)\1{3,}/u', $password) === 1) {
        return 'Не повторяйте один и тот же символ больше трёх раз подряд.';
    }
    $flat = (string) preg_replace('/[^a-z0-9]+/', '', $lower);
    if (strlen($flat) >= 4 && password_has_run($flat)) {
        return 'Пароль не должен содержать простые последовательности вроде «1234», «abcd» или «qwerty».';
    }
    foreach (['login', 'email', 'callsign', 'name'] as $field) {
        $value = mb_strtolower(trim((string) ($context[$field] ?? '')), 'UTF-8');
        $value = (string) preg_replace('/\s+/u', '', $value);
        if ($value !== '' && ($lower === $value || $lower === $value . '123' || $lower === $value . '1234')) {
            return 'Пароль не должен повторять логин, почту или позывной.';
        }
    }
    if (has_bad_words($password)) {
        return 'Пароль не должен содержать нецензурные слова.';
    }
    return '';
}


/* Колонки login и is_extended появляются на старых установках без пересоздания таблицы. */
function users_ensure_login_column(): void
{
    static $ready = false;
    if ($ready) {
        return;
    }
    try {
        $check = db()->query("SHOW COLUMNS FROM users LIKE 'login'");
        $loginColumn = $check ? $check->fetch() : null;
        if (!$loginColumn) {
            db()->exec("ALTER TABLE users ADD COLUMN login VARCHAR(190) NOT NULL DEFAULT '' AFTER email");
        } elseif (strtolower((string) ($loginColumn['Type'] ?? '')) !== 'varchar(190)') {
            /* Почта бывает длиннее 64 символов: колонка логина должна её вмещать. */
            db()->exec("ALTER TABLE users MODIFY login VARCHAR(190) NOT NULL DEFAULT ''");
        }
        $check = db()->query("SHOW COLUMNS FROM users LIKE 'is_callsigns_editor'");
        if (!$check || !$check->fetch()) {
            db()->exec("ALTER TABLE users ADD COLUMN is_callsigns_editor TINYINT(1) NOT NULL DEFAULT 0 AFTER is_editor");
        }
        $check = db()->query("SHOW COLUMNS FROM users LIKE 'is_extended'");
        if (!$check || !$check->fetch()) {
            db()->exec("ALTER TABLE users ADD COLUMN is_extended TINYINT(1) NOT NULL DEFAULT 0 AFTER is_callsigns_editor");
        }
        /* Оформление и настройки эфира, выбранные участником. Храним на
           сервере, чтобы они возвращались при следующем визите с любого
           устройства. Пустая тема и NULL-громкость означают «ещё не
           выбирал»: тогда действует общее правило по времени суток. */
        $prefColumns = [
            'theme' => "VARCHAR(8) NOT NULL DEFAULT ''",
            'radio_volume' => 'TINYINT UNSIGNED NULL DEFAULT NULL',
            'radio_channel' => "VARCHAR(32) NOT NULL DEFAULT ''",
        ];
        foreach ($prefColumns as $column => $definition) {
            $check = db()->query("SHOW COLUMNS FROM users LIKE '" . $column . "'");
            if ($check && $check->fetch()) {
                continue;
            }
            db()->exec('ALTER TABLE users ADD COLUMN ' . $column . ' ' . $definition);
        }
        /* «Пользователь сайта» — отдельный тип учётной записи без клубных
           прав. На старых установках значение нужно добавить в ENUM. */
        $check = db()->query("SHOW COLUMNS FROM users LIKE 'role'");
        $roleColumn = $check ? $check->fetch() : null;
        $roleType = strtolower((string) ($roleColumn['Type'] ?? ''));
        if ($roleType !== '' && strpos($roleType, "'site'") === false) {
            db()->exec("ALTER TABLE users MODIFY role ENUM('admin', 'member', 'site') NOT NULL DEFAULT 'member'");
        }
        /* Логин для входа — почтовый ящик. Старые записи переводим один раз:
           после этого условие уже ничего не меняет. */
        db()->exec("UPDATE users SET login = LOWER(email) WHERE email <> '' AND login <> LOWER(email)");
    } catch (Throwable $error) {
        error_log('[divizion] колонки users не созданы: ' . $error->getMessage());
    }
    $ready = true;
}

/* ---------- Сессия ---------- */

function session_start_once(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    $base = app_base_path();
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.cookie_httponly', '1');
    /* Сессия живёт сутки: иначе на хостинге она истекает за 24 минуты,
       и форма входа отвечает «Сессия устарела» на давно открытой странице. */
    ini_set('session.gc_maxlifetime', '86400');
    session_name('dvz_sid');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => $base,
        'domain' => '',
        'secure' => is_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

function csrf_token(): string
{
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
    }
    return (string) $_SESSION['csrf'];
}

function require_csrf(): void
{
    $sent = isset($_SERVER['HTTP_X_CSRF_TOKEN']) ? (string) $_SERVER['HTTP_X_CSRF_TOKEN'] : '';
    $known = $_SESSION['csrf'] ?? '';
    /* Сессия на сервере истекла или браузер пришёл с новой кукой: токена
       ещё нет. Заголовок X-CSRF-Token ставит только свой скрипт (браузер
       не даёт отправить его с чужого сайта), поэтому принимаем его как
       новый токен и не заставляем гостя перезагружать страницу. */
    if ($sent !== '' && $known === '') {
        $_SESSION['csrf'] = $sent;
        return;
    }
    if ($sent === '' || $known === '' || !hash_equals((string) $known, $sent)) {
        header('X-CSRF-Token: ' . csrf_token());
        json_out([
            'error' => 'Сессия устарела. Обновите страницу и попробуйте снова.',
            'csrf' => csrf_token(),
        ], 419);
    }
}

/* ---------- Пользователи и роли ---------- */

function initials_for(string $name): string
{
    $parts = preg_split('/\s+/u', trim($name)) ?: [];
    $letters = '';
    foreach (array_slice($parts, 0, 2) as $part) {
        if ($part !== '') {
            $letters .= mb_substr($part, 0, 1, 'UTF-8');
        }
    }
    return mb_strtoupper($letters !== '' ? $letters : mb_substr(trim($name), 0, 1, 'UTF-8'), 'UTF-8');
}

function color_for(string $email): string
{
    $colors = ['#57e6c1', '#74a9ff', '#ffc46b', '#ff9bb0', '#b9a2ff'];
    $sum = 0;
    $length = mb_strlen($email, 'UTF-8');
    for ($i = 0; $i < $length; $i++) {
        $sum = ($sum + (mb_ord(mb_substr($email, $i, 1, 'UTF-8'), 'UTF-8') * ($i + 1))) % 997;
    }
    return $colors[$sum % count($colors)];
}

function public_user(array $row): array
{
    $isAdmin = ($row['role'] ?? 'member') === 'admin';
    $isSite = ($row['role'] ?? 'member') === 'site';
    return [
        'id' => (int) $row['id'],
        'name' => (string) $row['name'],
        'callsign' => (string) ($row['callsign'] ?? ''),
        'login' => user_default_login($row),
        'email' => (string) $row['email'],
        'initials' => initials_for((string) $row['name']),
        'color' => color_for((string) $row['email']),
        'createdAt' => (int) (to_ms($row['created_at'] ?? null) ?? (time() * 1000)),
        'isDemo' => false,
        'role' => $isAdmin ? 'admin' : ($isSite ? 'site' : 'member'),
        'isLeader' => $isAdmin || (int) ($row['is_leader'] ?? 0) === 1,
        /* «Руководитель клуба» — отдельная должность, не следствие прав
           администратора. Форма показывает именно этот флаг. */
        'isLeaderFlag' => (int) ($row['is_leader'] ?? 0) === 1,
        'isEditor' => (int) ($row['is_editor'] ?? 0) === 1,
        'isCallsignsEditor' => $isAdmin || (int) ($row['is_callsigns_editor'] ?? 0) === 1,
        'isExtended' => $isAdmin || (int) ($row['is_extended'] ?? 0) === 1,
        'isAdmin' => $isAdmin,
        'isSite' => $isSite,
        /* Выбранное оформление и настройки эфира. Пустые значения — ещё
           не выбрано, интерфейс применит общее правило. */
        'theme' => in_array((string) ($row['theme'] ?? ''), ['light', 'dark'], true)
            ? (string) $row['theme'] : '',
        'radioVolume' => isset($row['radio_volume']) && $row['radio_volume'] !== null
            ? max(0, min(100, (int) $row['radio_volume'])) : null,
        'radioChannel' => (string) ($row['radio_channel'] ?? ''),
    ];
}

function current_user(): ?array
{
    static $loaded = false;
    static $user = null;
    if ($loaded) {
        return $user;
    }
    $loaded = true;
    session_start_once();

    if (!empty($_SESSION['uid'])) {
        $stmt = db()->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
        $stmt->execute([(int) $_SESSION['uid']]);
        $row = $stmt->fetch();
        if ($row) {
            $user = public_user($row);
            return $user;
        }
        unset($_SESSION['uid']);
    }

    $remember = isset($_COOKIE['dvz_remember']) ? (string) $_COOKIE['dvz_remember'] : '';
    if ($remember !== '' && strpos($remember, ':') !== false) {
        [$uid, $token] = explode(':', $remember, 2);
        $hash = hash('sha256', $token);
        $stmt = db()->prepare('SELECT user_id FROM remember_tokens WHERE token_hash = ? AND expires_at > ? LIMIT 1');
        $stmt->execute([$hash, now_utc()]);
        $tokenRow = $stmt->fetch();
        if ($tokenRow && (int) $tokenRow['user_id'] === (int) $uid) {
            $stmt = db()->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
            $stmt->execute([(int) $uid]);
            $row = $stmt->fetch();
            if ($row) {
                $_SESSION['uid'] = (int) $row['id'];
                $user = public_user($row);
                return $user;
            }
        }
        clear_remember_cookie();
    }
    return null;
}

function require_user(): array
{
    $user = current_user();
    if (!$user) {
        fail('Нужно войти в клуб.', 401);
    }
    return $user;
}

function require_admin(): array
{
    $user = require_user();
    if (!$user['isAdmin']) {
        fail('Недостаточно прав: действие доступно только администратору.', 403);
    }
    return $user;
}

function require_editor(): array
{
    $user = require_user();
    if (!$user['isAdmin'] && !$user['isEditor'] && !$user['isLeader']) {
        fail('Недостаточно прав: действие доступно редактору, руководству или администратору.', 403);
    }
    return $user;
}

/* Реестр позывных и учётные записи ведут администратор и редактор базы. */
function require_accounts_manager(): array
{
    $user = require_user();
    if (!$user['isAdmin'] && empty($user['isCallsignsEditor'])) {
        fail('Недостаточно прав: реестр и учётные записи ведут администратор и редактор базы позывных.', 403);
    }
    return $user;
}

function require_leader(): array
{
    $user = require_user();
    if (!$user['isLeader']) {
        fail('Раздел доступен только руководителям клуба.', 403);
    }
    return $user;
}

function clear_remember_cookie(): void
{
    if (isset($_COOKIE['dvz_remember'])) {
        setcookie('dvz_remember', '', [
            'expires' => time() - 3600,
            'path' => app_base_path(),
            'secure' => is_https(),
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
        unset($_COOKIE['dvz_remember']);
    }
}

function remember_user(int $userId): void
{
    $token = bin2hex(random_bytes(32));
    $stmt = db()->prepare('INSERT INTO remember_tokens (user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?)');
    $stmt->execute([$userId, hash('sha256', $token), gmdate('Y-m-d H:i:s', time() + 30 * 86400), now_utc()]);
    setcookie('dvz_remember', $userId . ':' . $token, [
        'expires' => time() + 30 * 86400,
        'path' => app_base_path(),
        'secure' => is_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

function forget_remember_token(): void
{
    if (empty($_COOKIE['dvz_remember']) || strpos((string) $_COOKIE['dvz_remember'], ':') === false) {
        clear_remember_cookie();
        return;
    }
    [, $token] = explode(':', (string) $_COOKIE['dvz_remember'], 2);
    $stmt = db()->prepare('DELETE FROM remember_tokens WHERE token_hash = ?');
    $stmt->execute([hash('sha256', $token)]);
    clear_remember_cookie();
}

function login_attempts_exceeded(string $email, string $ip): bool
{
    $stmt = db()->prepare('DELETE FROM login_attempts WHERE attempted_at < ?');
    $stmt->execute([gmdate('Y-m-d H:i:s', time() - 86400)]);
    $stmt = db()->prepare('SELECT COUNT(*) FROM login_attempts WHERE email = ? AND ip = ? AND attempted_at > ?');
    $stmt->execute([$email, $ip, gmdate('Y-m-d H:i:s', time() - 600)]);
    return (int) $stmt->fetchColumn() >= 5;
}

function record_login_failure(string $email, string $ip): void
{
    $stmt = db()->prepare('INSERT INTO login_attempts (email, ip, attempted_at) VALUES (?, ?, ?)');
    $stmt->execute([$email, $ip, now_utc()]);
}

function clear_login_failures(string $email, string $ip): void
{
    $stmt = db()->prepare('DELETE FROM login_attempts WHERE email = ? AND ip = ?');
    $stmt->execute([$email, $ip]);
}

/* ---------- Защита входа от перебора ---------- */

function login_guard_limit(): int
{
    return 20;
}

function login_guard_window(): int
{
    return 1200;
}

function login_guard_block(): int
{
    return 3600;
}

function login_guard_block_long(): int
{
    return 86400;
}

function login_ip_blocks_ensure(): bool
{
    static $state = null;
    if ($state !== null) {
        return $state;
    }
    try {
        db()->exec(
            'CREATE TABLE IF NOT EXISTS login_ip_blocks (
                ip VARCHAR(45) NOT NULL,
                blocked_until DATETIME NOT NULL,
                strikes TINYINT UNSIGNED NOT NULL DEFAULT 1,
                updated_at DATETIME NOT NULL,
                PRIMARY KEY (ip),
                KEY login_ip_blocks_until (blocked_until)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
        $state = true;
    } catch (Throwable $error) {
        $state = false;
    }
    return $state;
}

/* Сколько секунд ещё действует блокировка адреса. 0 — можно пробовать. */
function login_ip_block_remaining(string $ip): int
{
    if ($ip === '' || !login_ip_blocks_ensure()) {
        return 0;
    }
    try {
        $stmt = db()->prepare('SELECT blocked_until FROM login_ip_blocks WHERE ip = ? LIMIT 1');
        $stmt->execute([$ip]);
        $until = $stmt->fetchColumn();
        if ($until === false) {
            return 0;
        }
        $ts = strtotime((string) $until . ' UTC');
        $left = $ts === false ? 0 : $ts - time();
        return $left > 0 ? $left : 0;
    } catch (Throwable $error) {
        return 0;
    }
}

/* Вызывается после неудачной попытки. Возвращает длительность новой
   блокировки в секундах или 0, если порог ещё не достигнут. */
function login_ip_note_failure(string $ip): int
{
    if ($ip === '' || !login_ip_blocks_ensure()) {
        return 0;
    }
    try {
        $stmt = db()->prepare('SELECT COUNT(*) FROM login_attempts WHERE ip = ? AND attempted_at > ?');
        $stmt->execute([$ip, gmdate('Y-m-d H:i:s', time() - login_guard_window())]);
        if ((int) $stmt->fetchColumn() < login_guard_limit()) {
            return 0;
        }

        $strikes = 1;
        $stmt = db()->prepare('SELECT strikes, updated_at FROM login_ip_blocks WHERE ip = ? LIMIT 1');
        $stmt->execute([$ip]);
        $row = $stmt->fetch();
        if ($row) {
            $last = strtotime((string) $row['updated_at'] . ' UTC');
            $recent = $last !== false && (time() - $last) < 86400;
            $strikes = $recent ? ((int) $row['strikes'] + 1) : 1;
        }
        $seconds = $strikes >= 3 ? login_guard_block_long() : login_guard_block();
        $until = gmdate('Y-m-d H:i:s', time() + $seconds);
        if ($row) {
            $stmt = db()->prepare('UPDATE login_ip_blocks SET blocked_until = ?, strikes = ?, updated_at = ? WHERE ip = ?');
            $stmt->execute([$until, $strikes, now_utc(), $ip]);
        } else {
            $stmt = db()->prepare('INSERT INTO login_ip_blocks (ip, blocked_until, strikes, updated_at) VALUES (?, ?, ?, ?)');
            $stmt->execute([$ip, $until, $strikes, now_utc()]);
        }
        /* Попытки не удаляем: они уже вне 20-минутного окна, а администратору
           в панели безопасности нужно видеть, какие учётные записи пытались
           подобрать. Старые записи всё равно чистит login_attempts_exceeded(). */
        return $seconds;
    } catch (Throwable $error) {
        return 0;
    }
}

function login_guard_message(int $seconds): string
{
    if ($seconds >= 3600) {
        $hours = max(1, (int) ceil($seconds / 3600));
        return 'Слишком много неудачных попыток входа с вашего адреса. Повторите через ' . $hours . ' ч.';
    }
    $minutes = max(1, (int) ceil($seconds / 60));
    return 'Слишком много неудачных попыток входа с вашего адреса. Повторите через ' . $minutes . ' мин.';
}

function client_ip(): string
{
    return substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45);
}

/* ---------- Визитки пользователей ---------- */

function user_cards_ensure_table(): void
{
    static $ready = false;
    if ($ready) {
        return;
    }
    db()->exec(
        'CREATE TABLE IF NOT EXISTS user_cards (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            user_id INT UNSIGNED NOT NULL,
            email VARCHAR(190) NOT NULL,
            slug VARCHAR(80) NOT NULL,
            folder VARCHAR(80) NOT NULL DEFAULT \'\',
            name VARCHAR(120) NOT NULL,
            callsign VARCHAR(40) NOT NULL DEFAULT \'\',
            radio VARCHAR(24) NOT NULL DEFAULT \'\',
            mail VARCHAR(80) NOT NULL DEFAULT \'\',
            position VARCHAR(80) NOT NULL DEFAULT \'\',
            joined_at VARCHAR(40) NOT NULL DEFAULT \'\',
            photo VARCHAR(255) NOT NULL DEFAULT \'\',
            bio VARCHAR(600) NOT NULL DEFAULT \'\',
            contacts TEXT NULL,
            visibility VARCHAR(16) NOT NULL DEFAULT \'public\',
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY user_cards_user (user_id),
            UNIQUE KEY user_cards_email (email),
            UNIQUE KEY user_cards_slug (slug)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
    /* Старые установки: колонки folder, radio и mail появляются без пересоздания таблицы. */
    foreach (['folder' => 'VARCHAR(80) NOT NULL DEFAULT \'\' AFTER slug', 'radio' => 'VARCHAR(24) NOT NULL DEFAULT \'\' AFTER callsign', 'mail' => 'VARCHAR(80) NOT NULL DEFAULT \'\' AFTER radio', 'position' => 'VARCHAR(80) NOT NULL DEFAULT \'\' AFTER mail', 'joined_at' => 'VARCHAR(40) NOT NULL DEFAULT \'\' AFTER position'] as $column => $definition) {
        try {
            $check = db()->query("SHOW COLUMNS FROM user_cards LIKE '" . $column . "'");
            if (!$check || !$check->fetch()) {
                db()->exec('ALTER TABLE user_cards ADD COLUMN ' . $column . ' ' . $definition);
                if ($column === 'mail') {
                    db()->exec('UPDATE user_cards SET mail = email WHERE mail = \'\'');
                }
            }
        } catch (Throwable $error) {
            error_log('[divizion] колонка ' . $column . ' не создана: ' . $error->getMessage());
        }
    }
    $ready = true;
}

/* ---------- Папки новостей ----------
   Каждая новость хранит фото и вложения в отдельной папке внутри content:
   content/<название-новости>/файл. В корне сайта папки новостей не создаём:
   там лежат только служебные каталоги сайта. */

function news_folder_letters(): array
{
    return [
        'а' => 'a', 'б' => 'b', 'в' => 'v', 'г' => 'g', 'д' => 'd', 'е' => 'e',
        'ё' => 'e', 'ж' => 'zh', 'з' => 'z', 'и' => 'i', 'й' => 'y', 'к' => 'k',
        'л' => 'l', 'м' => 'm', 'н' => 'n', 'о' => 'o', 'п' => 'p', 'р' => 'r',
        'с' => 's', 'т' => 't', 'у' => 'u', 'ф' => 'f', 'х' => 'h', 'ц' => 'c',
        'ч' => 'ch', 'ш' => 'sh', 'щ' => 'shch', 'ъ' => '', 'ы' => 'y', 'ь' => '',
        'э' => 'e', 'ю' => 'yu', 'я' => 'ya',
    ];
}

function news_folder_base(string $title): string
{
    $value = mb_strtolower(trim($title), 'UTF-8');
    $value = strtr($value, news_folder_letters());
    $value = preg_replace('/[^a-z0-9]+/', '-', $value) ?? '';
    $value = trim($value, '-');
    if (strlen($value) > 60) {
        $value = rtrim(substr($value, 0, 60), '-');
    }
    return $value !== '' ? $value : 'novost-' . gmdate('Ymd-His');
}

function news_folder_valid(string $folder): bool
{
    return $folder !== '' && preg_match('/^[a-z0-9][a-z0-9-]{0,79}$/', $folder) === 1;
}

function news_folder_clean($value): string
{
    $folder = mb_strtolower(trim((string) ($value ?? '')), 'UTF-8');
    return news_folder_valid($folder) ? $folder : '';
}

function news_folder_reserved(string $folder): bool
{
    static $reserved = [
        'api', 'assets', 'content', 'css', 'data', 'downloads', 'filarmonis',
        'js', 'listen', 'radiomap', 'tools', 'uploads', 'users', 'video',
        'chat', 'chat_distrib', 'photos', 'files', 'readme', 'divizion',
        'wp-content', 'wp-includes', 'wp-admin', 'index', 'favicon',
        'news', 'novosti', 'about', 'active', 'museum', 'zhzl', 'frequencies',
        'callsigns', 'srr', 'mumble', 'join', 'leaders', 'pozyvnye', 'kontakty',
        'galereya', 'meropriyatiya', 'online', 'informatsiya-srr',
    ];
    return in_array(mb_strtolower($folder, 'UTF-8'), $reserved, true);
}

function news_folder_root(): string
{
    return dirname(__DIR__) . DIRECTORY_SEPARATOR . 'content';
}

function news_folder_dir(string $folder): string
{
    return news_folder_root() . DIRECTORY_SEPARATOR . $folder;
}

/* Относительный адрес папки новости на сайте: content/<папка>[/<файл>]. */
function news_folder_url(string $folder, string $file = ''): string
{
    $path = 'content/' . $folder;
    return $file !== '' ? $path . '/' . $file : $path;
}

/* Свободное имя папки: не служебная папка сайта, не занята другой новостью. */
function news_folder_unique(string $base, string $current = ''): string
{
    $start = news_folder_valid($base) ? $base : news_folder_base('');
    $slug = $start;
    $index = 2;
    while (true) {
        $taken = news_folder_reserved($slug);
        if (!$taken && $slug !== $current && is_dir(news_folder_dir($slug))) {
            $taken = true;
        }
        if (!$taken) {
            try {
                $stmt = db()->query("SELECT payload FROM news_records WHERE payload LIKE '%\"folder\":%'");
                foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $json) {
                    $payload = json_decode((string) $json, true);
                    if (is_array($payload) && $slug !== $current && news_folder_clean($payload['folder'] ?? '') === $slug) {
                        $taken = true;
                        break;
                    }
                }
            } catch (Throwable $error) {
                /* Без базы всё равно работаем: хватит проверки папки на диске. */
            }
        }
        if (!$taken) {
            return $slug;
        }
        $slug = $start . '-' . $index;
        $index++;
    }
}

function news_folder_ensure(string $folder): bool
{
    if (!news_folder_valid($folder) || news_folder_reserved($folder)) {
        return false;
    }
    $dir = news_folder_dir($folder);
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
        error_log('[divizion] не удалось создать папку новости: ' . $dir);
        return false;
    }
    return true;
}

/* Переименовываем папку, когда заголовок новости поменяли после загрузки файлов. */
function news_folder_move(string $from, string $to): bool
{
    if (!news_folder_valid($from) || !news_folder_valid($to) || $from === $to) {
        return false;
    }
    $fromDir = news_folder_dir($from);
    $toDir = news_folder_dir($to);
    if (!is_dir($fromDir)) {
        return news_folder_ensure($to);
    }
    if (is_dir($toDir)) {
        return false;
    }
    if (!@rename($fromDir, $toDir)) {
        error_log('[divizion] не удалось переименовать папку новости: ' . $fromDir);
        return false;
    }
    return true;
}

function user_card_slug_base(array $row): string
{
    static $letters = [
        'а' => 'a', 'б' => 'b', 'в' => 'v', 'г' => 'g', 'д' => 'd', 'е' => 'e',
        'ё' => 'e', 'ж' => 'zh', 'з' => 'z', 'и' => 'i', 'й' => 'y', 'к' => 'k',
        'л' => 'l', 'м' => 'm', 'н' => 'n', 'о' => 'o', 'п' => 'p', 'р' => 'r',
        'с' => 's', 'т' => 't', 'у' => 'u', 'ф' => 'f', 'х' => 'h', 'ц' => 'c',
        'ч' => 'ch', 'ш' => 'sh', 'щ' => 'shch', 'ъ' => '', 'ы' => 'y', 'ь' => '',
        'э' => 'e', 'ю' => 'yu', 'я' => 'ya',
    ];

    $source = trim((string) ($row['callsign'] ?? ''));
    if ($source === '') {
        $source = trim((string) ($row['name'] ?? ''));
    }
    if ($source === '') {
        $email = (string) ($row['email'] ?? '');
        $source = strpos($email, '@') !== false ? substr($email, 0, strpos($email, '@')) : $email;
    }
    $value = mb_strtolower($source, 'UTF-8');
    $value = strtr($value, $letters);
    $value = preg_replace('/[^a-z0-9]+/', '-', $value) ?? '';
    $value = trim($value, '-');
    if (strlen($value) > 40) {
        $value = rtrim(substr($value, 0, 40), '-');
    }
    return $value !== '' ? $value : 'user';
}

function user_card_slug_unique(string $base, int $excludeUserId = 0): string
{
    $slug = $base !== '' ? $base : 'user';
    $index = 2;
    $stmt = db()->prepare('SELECT 1 FROM user_cards WHERE slug = ? AND user_id <> ? LIMIT 1');
    while (true) {
        $stmt->execute([$slug, $excludeUserId]);
        if (!$stmt->fetchColumn()) {
            return $slug;
        }
        $slug = ($base !== '' ? $base : 'user') . '-' . $index;
        $index++;
    }
}

/* Имя папки визитки — позывной: users/<ПОЗЫВНОЙ>/index.html.
   Гражданские позывные клуба часто кириллицей («Пример»), поэтому переводим
   их в латиницу тем же транслитом, что и слаг: «Пример» → PRIMER. */
function user_card_folder_base(array $row): string
{
    $value = mb_strtoupper(user_card_slug_base($row), 'UTF-8');
    $value = preg_replace('/[^A-Z0-9_-]+/', '-', $value) ?? '';
    $value = trim($value, '-_');
    if (strlen($value) > 40) {
        $value = rtrim(substr($value, 0, 40), '-_');
    }
    return $value !== '' ? $value : 'USER';
}

function user_card_folder_unique(string $base, int $excludeUserId = 0, string $currentFolder = ''): string
{
    $folder = $base !== '' ? $base : 'USER';
    $index = 2;
    $member = null;
    if (db_table_exists('member_cards')) {
        $member = db()->prepare('SELECT 1 FROM member_cards WHERE folder = ? LIMIT 1');
    }
    $stmt = db()->prepare('SELECT 1 FROM user_cards WHERE folder = ? AND user_id <> ? LIMIT 1');
    while (true) {
        $stmt->execute([$folder, $excludeUserId]);
        $free = !$stmt->fetchColumn();
        /* Не занимать папку карточки реестра и не перезаписывать чужую
           страницу на диске. Своя текущая папка считается свободной. */
        if ($free && $folder !== $currentFolder) {
            if ($member) {
                $member->execute([$folder]);
                if ($member->fetchColumn()) {
                    $free = false;
                }
            }
            if ($free && user_card_valid_folder($folder) && is_dir(user_card_dir($folder))) {
                $free = false;
            }
        }
        if ($free) {
            return $folder;
        }
        $folder = ($base !== '' ? $base : 'USER') . '-' . $index;
        $index++;
    }
}

function user_card_dir(string $folder): string
{
    return dirname(__DIR__) . DIRECTORY_SEPARATOR . 'users' . DIRECTORY_SEPARATOR . $folder;
}

function user_card_valid_folder(string $folder): bool
{
    return $folder !== '' && preg_match('/^[A-Za-z0-9][A-Za-z0-9_-]{0,78}$/', $folder) === 1;
}

function user_card_html(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/* Версия ассета берётся из index.html, чтобы страница визитки не отдавала старый кэш. */
function user_card_asset_url(string $file): string
{
    $version = '';
    $index = @file_get_contents(dirname(__DIR__) . '/index.html');
    if ($index !== false && $index !== '') {
        $pattern = '#' . preg_quote($file, '#') . '\?v=([A-Za-z0-9._-]+)#';
        if (preg_match($pattern, $index, $match)) {
            $version = (string) $match[1];
        }
    }
    if ($version === '') {
        $path = dirname(__DIR__) . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $file);
        $stamp = is_file($path) ? filemtime($path) : false;
        if ($stamp) {
            $version = (string) $stamp;
        }
    }
    return $file . ($version !== '' ? '?v=' . $version : '');
}

/* Имя на странице визитки: первая буква заглавная, но не всё имя
   заглавными — «Иван», а не «ВИКТОР». */
function card_display_name(string $name): string
{
    $name = trim((string) preg_replace('/\s+/u', ' ', $name));
    if ($name === '') {
        return '';
    }
    if (function_exists('mb_substr')) {
        return mb_strtoupper(mb_substr($name, 0, 1, 'UTF-8'), 'UTF-8')
            . mb_substr($name, 1, null, 'UTF-8');
    }
    return ucfirst($name);
}

/* Страница визитки в папке позывного: белый лист, дышащие буквы
   и радиоволны, как на личной странице Фотона. Данные подтягиваются
   через API; визитка открыта всем и показывает только то, что заполнил
   участник или администратор. */
function user_card_write_page(array $row): bool
{
    $folder = (string) ($row['folder'] ?? '');
    if (!user_card_valid_folder($folder)) {
        return false;
    }
    $dir = user_card_dir($folder);
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
        error_log('[divizion] не удалось создать папку визитки: ' . $dir);
        return false;
    }

    $name = card_display_name((string) ($row['name'] ?? ''));
    $callsign = (string) ($row['callsign'] ?? '');
    $radio = (string) ($row['radio'] ?? '');
    $slug = (string) ($row['slug'] ?? '');

    $root = 'index.html';
    /* Единый стандарт: сначала гражданский (клубный) позывной, затем
       радиолюбительский, затем имя — как в js/card-page.js. */
    $publicTitle = $callsign !== '' ? $callsign : $radio;
    $titleLine = implode(' — ', array_values(array_filter([
        $publicTitle,
        $radio !== '' && $radio !== $publicTitle ? $radio : '',
        $name,
    ], static function ($part) {
        return $part !== '';
    })));
    $title = ($titleLine !== '' ? $titleLine : 'Карточка участника') . ' · Дивизион';
    $description = $titleLine !== ''
        ? 'Карточка участника клуба «Дивизион»: ' . $titleLine . '. Самара.'
        : 'Карточка участника клуба «Дивизион», Самара.';

    $config = [
        'slug' => $slug,
        'callsign' => $callsign,
        'radio' => $radio,
        'account' => true,
        'editUrl' => $root . '#users/' . rawurlencode($slug),
        'catalogUrl' => $root . '#users',
        'loginUrl' => $root . '#login',
        'homeUrl' => $root,
    ];
    $configJson = json_encode($config, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT);
    if ($configJson === false) {
        $configJson = '{}';
    }

    ob_start();
    ?>
<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<base href="../../">
<title><?= user_card_html($title) ?></title>
<meta name="description" content="<?= user_card_html($description) ?>">
<meta name="theme-color" content="#ffffff">
<meta name="color-scheme" content="light">
<meta name="format-detection" content="telephone=no, email=no, address=no">
<link rel="icon" type="image/svg+xml" href="assets/favicon.svg">
<link rel="stylesheet" href="<?= user_card_html(user_card_asset_url('css/member-card.css')) ?>">
<link rel="stylesheet" href="<?= user_card_html(user_card_asset_url('css/card-page.css')) ?>">
</head>
<body class="cp-page">
<main class="cp-shell">
  <div class="cp-stage" id="cp-card" data-slug="<?= user_card_html($slug) ?>">
    <div class="cp-state">Загружаем визитку…</div>
  </div>
</main>

<script>window.DIVIZION_CARD = <?= $configJson ?>;</script>
<script src="<?= user_card_html(user_card_asset_url('js/api.js')) ?>" defer></script>
<script src="<?= user_card_html(user_card_asset_url('js/store.js')) ?>" defer></script>
<script src="<?= user_card_html(user_card_asset_url('js/member-card.js')) ?>" defer></script>
<script src="<?= user_card_html(user_card_asset_url('js/card-page.js')) ?>" defer></script>
</body>
</html>
    <?php
    $html = (string) ob_get_clean();
    return @file_put_contents($dir . DIRECTORY_SEPARATOR . 'index.html', $html, LOCK_EX) !== false;
}

/* Проверка после сохранения: страница визитки действительно лежит на диске.
   Если папку не удалось создать, клиент покажет предупреждение. */
function user_card_page_exists(?array $card): bool
{
    if (!$card) {
        return false;
    }
    $folder = (string) ($card['folder'] ?? '');
    if (!user_card_valid_folder($folder)) {
        return false;
    }
    return is_file(user_card_dir($folder) . DIRECTORY_SEPARATOR . 'index.html');
}

function user_card_fetch(int $userId): ?array
{
    $stmt = db()->prepare('SELECT * FROM user_cards WHERE user_id = ? LIMIT 1');
    $stmt->execute([$userId]);
    $row = $stmt->fetch();
    return $row ?: null;
}

function user_card_fetch_by_slug(string $slug): ?array
{
    $stmt = db()->prepare('SELECT * FROM user_cards WHERE slug = ? LIMIT 1');
    $stmt->execute([$slug]);
    $row = $stmt->fetch();
    return $row ?: null;
}

function user_card_fetch_by_email(string $email): ?array
{
    $stmt = db()->prepare('SELECT * FROM user_cards WHERE email = ? LIMIT 1');
    $stmt->execute([normalize_email($email)]);
    $row = $stmt->fetch();
    return $row ?: null;
}

/* Занят ли радиолюбительский (или гражданский) позывной другой учётной
   записью. Проверяем и визитки, и строки пользователей. */
function user_card_callsign_taken(string $value, int $excludeUserId = 0, string $excludeEmail = ''): bool
{
    $callsign = normalize_login($value);
    if ($callsign === '') {
        return false;
    }
    user_cards_ensure_table();
    $email = normalize_email($excludeEmail);
    $stmt = db()->prepare('SELECT user_id, email FROM user_cards WHERE UPPER(radio) = ? OR UPPER(callsign) = ? LIMIT 5');
    $stmt->execute([$callsign, $callsign]);
    foreach ($stmt->fetchAll() as $row) {
        if ((int) $row['user_id'] === $excludeUserId) {
            continue;
        }
        if ($email !== '' && normalize_email((string) $row['email']) === $email) {
            continue;
        }
        return true;
    }
    $stmt = db()->prepare('SELECT id, email FROM users WHERE UPPER(callsign) = ? LIMIT 5');
    $stmt->execute([$callsign]);
    foreach ($stmt->fetchAll() as $row) {
        if ((int) $row['id'] === $excludeUserId) {
            continue;
        }
        if ($email !== '' && normalize_email((string) $row['email']) === $email) {
            continue;
        }
        return true;
    }
    return false;
}

/* Почта занята другой учётной записью или визиткой. */
function user_card_email_taken(string $email, string $excludeEmail = ''): bool
{
    $value = normalize_email($email);
    if ($value === '') {
        return false;
    }
    $ignore = normalize_email($excludeEmail);
    $stmt = db()->prepare('SELECT email FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$value]);
    $row = $stmt->fetch();
    if ($row && normalize_email((string) $row['email']) !== $ignore) {
        return true;
    }
    user_cards_ensure_table();
    $stmt = db()->prepare('SELECT email, mail FROM user_cards WHERE email = ? OR mail = ? LIMIT 5');
    $stmt->execute([$value, $value]);
    foreach ($stmt->fetchAll() as $card) {
        if ($ignore !== '' && normalize_email((string) $card['email']) === $ignore) {
            continue;
        }
        if (normalize_email((string) $card['mail']) === $value || normalize_email((string) $card['email']) === $value) {
            return true;
        }
    }
    return false;
}

/* Учётная запись с такими данными уже есть — это тот же человек.
   Ищем по почте, гражданскому и радиолюбительскому позывному.
   Возвращает строку users или null. */
function account_identity_match(string $email, string $callsign, string $radio, int $excludeUserId = 0): ?array
{
    $email = normalize_email($email);
    $sign = normalize_login($callsign);
    $radioKey = normalize_login($radio);
    $tries = [];
    if ($email !== '') {
        $tries[] = ['SELECT * FROM users WHERE email = ? AND id <> ? LIMIT 1', [$email, $excludeUserId]];
    }
    if ($sign !== '') {
        $tries[] = [
            'SELECT * FROM users WHERE (UPPER(callsign) = ? OR login = ?) AND id <> ? LIMIT 1',
            [$sign, $sign, $excludeUserId],
        ];
    }
    user_cards_ensure_table();
    if ($radioKey !== '') {
        $tries[] = [
            'SELECT u.* FROM user_cards c INNER JOIN users u ON u.id = c.user_id
             WHERE (UPPER(c.radio) = ? OR UPPER(c.callsign) = ?) AND u.id <> ? LIMIT 1',
            [$radioKey, $radioKey, $excludeUserId],
        ];
    }
    if ($email !== '') {
        $tries[] = [
            'SELECT u.* FROM user_cards c INNER JOIN users u ON u.id = c.user_id
             WHERE (c.email = ? OR c.mail = ?) AND u.id <> ? LIMIT 1',
            [$email, $email, $excludeUserId],
        ];
    }
    foreach ($tries as $try) {
        $stmt = db()->prepare($try[0]);
        $stmt->execute($try[1]);
        $row = $stmt->fetch();
        if ($row) {
            return $row;
        }
    }
    return null;
}

/* Роль участника в клубе для визитки: подпись, а не права доступа. */
function user_card_role(array $row): string
{
    static $cache = [];
    $email = normalize_email((string) ($row['email'] ?? ''));
    if ($email === '') {
        return '';
    }
    if (array_key_exists($email, $cache)) {
        return $cache[$email];
    }
    $stmt = db()->prepare('SELECT role, is_leader, is_editor, is_callsigns_editor FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    $user = $stmt->fetch();
    $role = '';
    if ($user) {
        if (($user['role'] ?? 'member') === 'admin') {
            $role = 'Администратор';
        } elseif (!empty($user['is_leader'])) {
            $role = 'Руководитель клуба';
        } elseif (!empty($user['is_editor'])) {
            $role = 'Редактор новостей';
        } elseif (!empty($user['is_callsigns_editor'])) {
            $role = 'Редактор базы позывных';
        } elseif (($user['role'] ?? 'member') === 'site') {
            $role = 'Пользователь сайта';
        } else {
            $role = 'Участник клуба';
        }
    }
    $cache[$email] = $role;
    return $role;
}

/* Дата регистрации в клубе: храним как YYYY-MM-DD, показываем ДД.ММ.ГГГГ.
   Пустая строка означает «взять дату создания учётной записи». */
function user_card_joined_value(string $raw): string
{
    $raw = trim($raw);
    if ($raw === '') {
        return '';
    }
    if (preg_match('/^(\d{4})[.\/-](\d{1,2})[.\/-](\d{1,2})$/', $raw, $m) === 1) {
        return checkdate((int) $m[2], (int) $m[3], (int) $m[1])
            ? sprintf('%04d-%02d-%02d', (int) $m[1], (int) $m[2], (int) $m[3])
            : '';
    }
    if (preg_match('/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})$/', $raw, $m) === 1) {
        $day = (int) $m[1];
        $month = (int) $m[2];
        $year = (int) $m[3];
        if (checkdate($month, $day, $year)) {
            return sprintf('%04d-%02d-%02d', $year, $month, $day);
        }
    }
    return '';
}

/* Почта участника совпадает с логином, поэтому гостям она не отдаётся.
   Вошедшие участники и администраторы видят её как раньше. */
function viewer_may_see_emails(): bool
{
    static $allowed = null;
    if ($allowed === null) {
        $allowed = current_user() !== null;
    }
    return $allowed;
}

function user_card_public(array $row): array
{
    $joined = '';
    $custom = user_card_joined_value((string) ($row['joined_at'] ?? ''));
    if ($custom !== '') {
        $stamp = strtotime($custom);
        if ($stamp) {
            $joined = date('d.m.Y', $stamp);
        }
    }
    $created = $row['created_at'] ?? null;
    if ($joined === '' && $created) {
        $stamp = strtotime((string) $created);
        if ($stamp) {
            $joined = date('d.m.Y', $stamp);
        }
    }
    /* Дата создания учётной записи на сайте. Каталог карточек передаёт её
       из users.created_at, чтобы в реестре была точная дата регистрации,
       а не время создания/дозаполнения визитки. */
    $registered = $row['user_created_at'] ?? $created;
    $showMail = viewer_may_see_emails();
    return [
        'kind' => 'account',
        'key' => $showMail ? (string) $row['email'] : '',
        'email' => $showMail ? (string) $row['email'] : '',
        'slug' => (string) $row['slug'],
        'folder' => (string) ($row['folder'] ?? ''),
        'page' => ($row['folder'] ?? '') !== '' ? 'users/' . rawurlencode((string) $row['folder']) . '/' : '',
        'name' => (string) $row['name'],
        'callsign' => (string) ($row['callsign'] ?? ''),
        'radio' => (string) ($row['radio'] ?? ''),
        'radioPrev' => '',
        'joinedAt' => $joined,
        'isSk' => false,
        'mail' => $showMail ? (string) ($row['mail'] ?? '') : '',
        'position' => (string) ($row['position'] ?? ''),
        'socials' => [],
        'photo' => (string) ($row['photo'] ?? ''),
        'bio' => (string) ($row['bio'] ?? ''),
        'contacts' => (string) ($row['contacts'] ?? ''),
        'role' => user_card_role($row),
        'visibility' => 'public',
        'registeredAt' => to_ms($registered),
        'createdAt' => to_ms($row['created_at'] ?? null),
        'updatedAt' => to_ms($row['updated_at'] ?? null),
    ];
}

/* Визитка открыта всем: право на просмотр больше не ограничивается. */
function user_card_visibility_ok(array $card, ?array $viewer): bool
{
    return true;
}

/* Создаёт или обновляет визитку и папку users/<ПОЗЫВНОЙ>/ для учётной записи. */
function user_card_sync(array $userRow): ?array
{
    user_cards_ensure_table();
    $userId = (int) ($userRow['id'] ?? 0);
    $email = normalize_email((string) ($userRow['email'] ?? ''));
    if ($userId <= 0 || $email === '') {
        return null;
    }
    $name = (string) ($userRow['name'] ?? '');
    $callsign = (string) ($userRow['callsign'] ?? '');
    $row = user_card_fetch($userId);
    $stamp = now_utc();

    if (!$row) {
        $slug = user_card_slug_unique(user_card_slug_base($userRow), $userId);
        $folder = user_card_folder_unique(user_card_folder_base($userRow), $userId);
        $stmt = db()->prepare('INSERT INTO user_cards (user_id, email, slug, folder, name, callsign, radio, mail, photo, bio, contacts, visibility, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $stmt->execute([$userId, $email, $slug, $folder, $name, $callsign, '', $email, '', '', '', 'public', $stamp, $stamp]);
        $row = user_card_fetch($userId);
        if (!$row) {
            return null;
        }
        user_card_write_page($row);
        return $row;
    }

    $slug = (string) $row['slug'];
    $folder = (string) ($row['folder'] ?? '');
    $oldCallsign = strtoupper(trim((string) ($row['callsign'] ?? '')));
    $newCallsign = strtoupper(trim($callsign));

    /* Папка переезжает, если позывной сменился, её ещё нет или она осталась
       служебной (USER, USER-2) от старой версии с кириллическим позывным. */
    $genericFolder = preg_match('/^USER(?:-\d+)?$/', $folder) === 1;
    if ($folder === '' || $genericFolder || ($oldCallsign !== $newCallsign && $newCallsign !== '')) {
        $preferred = user_card_folder_unique(user_card_folder_base($userRow), $userId, $folder);
        if ($preferred !== $folder) {
            $sourceDir = user_card_dir($folder !== '' ? $folder : (string) $row['slug']);
            $targetDir = user_card_dir($preferred);
            $renamed = !is_dir($sourceDir) || (!is_dir($targetDir) && @rename($sourceDir, $targetDir));
            if ($renamed) {
                $folder = $preferred;
            }
        }
    }

    if ($oldCallsign !== $newCallsign && $newCallsign !== '') {
        $preferredSlug = user_card_slug_unique(user_card_slug_base($userRow), $userId);
        if ($preferredSlug !== $slug) {
            $slug = $preferredSlug;
        }
    }

    $stmt = db()->prepare('UPDATE user_cards SET email = ?, slug = ?, folder = ?, name = ?, callsign = ?, updated_at = ? WHERE user_id = ?');
    $stmt->execute([$email, $slug, $folder, $name, $callsign, $stamp, $userId]);
    $row = user_card_fetch($userId);
    if ($row) {
        user_card_write_page($row);
    }
    return $row ?: null;
}

/* Проверка полей визитки до записи в базу: при ошибке пользователь
   ещё не создан и не изменён, поэтому не остаётся половинчатой записи. */
function user_card_details_error(array $details): string
{
    $radio = (string) ($details['radio'] ?? '');
    $mail = (string) ($details['mail'] ?? '');
    $bio = (string) ($details['bio'] ?? '');
    $position = trim((string) ($details['position'] ?? ''));
    if ($radio !== '' && preg_match('/^[A-Z0-9\/.-]{2,24}$/', $radio) !== 1) {
        return 'Радиолюбительский позывной — латиница, цифры, дефис или дробь.';
    }
    if ($mail !== '' && (mb_strlen($mail, 'UTF-8') > 80 || filter_var($mail, FILTER_VALIDATE_EMAIL) === false)) {
        return 'Проверьте адрес почтового ящика.';
    }
    if (mb_strlen($position, 'UTF-8') > 80) {
        return 'Должность в клубе — не больше 80 символов.';
    }
    if (preg_match('/(?:\+?\d[\s().-]{0,4}){9,}\d/u', $position) === 1) {
        return 'Телефон в должности не указываем.';
    }
    if (mb_strlen($bio, 'UTF-8') > 600) {
        return 'Дополнительная информация — не больше 600 символов.';
    }
    if (preg_match('/(?:\+?\d[\s().-]{0,4}){9,}\d/u', $bio) === 1
        || preg_match('/(?:^|\s)(?:тел|телефон|моб|whatsapp|viber)\.?\s*[:+]?\s*\d/iu', $bio) === 1) {
        return 'Телефон в визитке не указываем: для связи оставьте почтовый ящик.';
    }
    return '';
}

/* Данные визитки из админского редактора пользователя:
   радиолюбительский позывной, почтовый ящик и рассказ о себе. */
function user_card_apply_details(array $userRow, array $details): ?array
{
    $userId = (int) ($userRow['id'] ?? 0);
    if ($userId <= 0) {
        return null;
    }
    $row = user_card_fetch($userId);
    if (!$row) {
        $row = user_card_sync($userRow);
    }
    if (!$row) {
        return null;
    }

    $radio = array_key_exists('radio', $details)
        ? mb_strtoupper(preg_replace('/\s+/', '', trim((string) $details['radio'])) ?? '', 'UTF-8')
        : (string) ($row['radio'] ?? '');
    $mail = array_key_exists('mail', $details)
        ? mb_strtolower(trim((string) $details['mail']), 'UTF-8')
        : (string) ($row['mail'] ?? '');
    $bio = array_key_exists('bio', $details)
        ? trim((string) $details['bio'])
        : (string) ($row['bio'] ?? '');
    $position = array_key_exists('position', $details)
        ? trim((string) $details['position'])
        : (string) ($row['position'] ?? '');
    $joinedRaw = array_key_exists('joinedAt', $details) ? trim((string) $details['joinedAt']) : null;
    $joinedAt = $joinedRaw === null
        ? (string) ($row['joined_at'] ?? '')
        : user_card_joined_value($joinedRaw);
    if ($joinedRaw !== null && $joinedRaw !== '' && $joinedAt === '') {
        fail('Проверьте дату регистрации — нужен формат ДД.ММ.ГГГГ.', 422);
    }

    $error = user_card_details_error(['radio' => $radio, 'mail' => $mail, 'bio' => $bio, 'position' => $position]);
    if ($error !== '') {
        fail($error, 422);
    }

    $stmt = db()->prepare('UPDATE user_cards SET radio = ?, mail = ?, bio = ?, position = ?, joined_at = ?, updated_at = ? WHERE user_id = ?');
    $stmt->execute([$radio, $mail, $bio, $position, $joinedAt, now_utc(), $userId]);
    $updated = user_card_fetch($userId);
    if ($updated) {
        user_card_write_page($updated);
    }
    return $updated ?: null;
}

function user_card_remove(int $userId): void
{
    user_cards_ensure_table();
    $row = user_card_fetch($userId);
    if (!$row) {
        return;
    }
    $folders = [];
    if (user_card_valid_folder((string) ($row['folder'] ?? ''))) {
        $folders[] = (string) $row['folder'];
    }
    /* Старые папки по слагу тоже убираем. */
    if (user_card_valid_folder((string) $row['slug'])) {
        $folders[] = (string) $row['slug'];
    }
    foreach (array_unique($folders) as $folder) {
        $dir = user_card_dir($folder);
        @unlink($dir . DIRECTORY_SEPARATOR . 'index.html');
        @rmdir($dir);
    }
    $photo = ltrim((string) ($row['photo'] ?? ''), '/');
    if (strpos($photo, 'uploads/cards/') === 0) {
        $path = dirname(__DIR__) . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $photo);
        if (is_file($path)) {
            @unlink($path);
        }
    }
    /* Не оставляем в карточке реестра ссылку на удалённый файл. */
    if (strpos($photo, 'uploads/cards/') === 0) {
        member_cards_ensure_table();
        $clear = db()->prepare('UPDATE member_cards SET photo = \'\', updated_at = ? WHERE photo = ?');
        $clear->execute([now_utc(), $photo]);
    }
    $stmt = db()->prepare('DELETE FROM user_cards WHERE user_id = ?');
    $stmt->execute([$userId]);
}

/* Догоняет визитки для учётных записей, созданных до появления раздела. */
function user_cards_backfill(int $limit = 300): void
{
    user_cards_ensure_table();
    $limit = max(1, min($limit, 1000));
    $stmt = db()->query(
        'SELECT u.* FROM users u LEFT JOIN user_cards c ON c.user_id = u.id WHERE c.id IS NULL OR c.folder = \'\' OR c.folder = \'USER\' OR c.folder LIKE \'USER-%\' ORDER BY u.id ASC LIMIT ' . $limit
    );
    foreach ($stmt->fetchAll() as $userRow) {
        try {
            user_card_sync($userRow);
        } catch (Throwable $error) {
            error_log('[divizion] визитка не создана: ' . $error->getMessage());
        }
    }
}

/* Догоняет папки визиток: создаёт index.html, если его нет, и обновляет
   версии css/js после выкладки новых файлов. */
function user_cards_ensure_pages(int $limit = 300): void
{
    user_cards_ensure_table();
    $limit = max(1, min($limit, 1000));
    $expectedCss = user_card_asset_url('css/card-page.css');
    $expectedCardCss = user_card_asset_url('css/member-card.css');
    $expectedJs = user_card_asset_url('js/card-page.js');
    $expectedCardJs = user_card_asset_url('js/member-card.js');
    $stmt = db()->query('SELECT * FROM user_cards ORDER BY id ASC LIMIT ' . $limit);
    foreach ($stmt->fetchAll() as $row) {
        $folder = (string) ($row['folder'] ?? '');
        if (!user_card_valid_folder($folder)) {
            continue;
        }
        $file = user_card_dir($folder) . DIRECTORY_SEPARATOR . 'index.html';
        if (is_file($file)) {
            $html = @file_get_contents($file);
            if ($html !== false
                && strpos($html, $expectedCss) !== false
                && strpos($html, $expectedCardCss) !== false
                && strpos($html, $expectedJs) !== false
                && strpos($html, $expectedCardJs) !== false) {
                continue;
            }
        }
        try {
            user_card_write_page($row);
        } catch (Throwable $error) {
            error_log('[divizion] страница визитки не создана: ' . $error->getMessage());
        }
    }
}

/* ---------- Единые карточки участников клуба ---------- */

/* Карточка участника не привязана к учётной записи: она создаётся для
   каждой строки реестра позывных и живёт в users/<ПОЗЫВНОЙ>/.
   Учётные визитки user_cards остаются для зарегистрированных на сайте. */
function member_cards_ensure_table(): void
{
    static $ready = false;
    if ($ready) {
        return;
    }
    db()->exec(
        'CREATE TABLE IF NOT EXISTS member_cards (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            card_key VARCHAR(80) NOT NULL,
            slug VARCHAR(80) NOT NULL,
            folder VARCHAR(80) NOT NULL,
            source_id VARCHAR(80) NOT NULL DEFAULT \'\',
            name VARCHAR(120) NOT NULL DEFAULT \'\',
            callsign VARCHAR(80) NOT NULL DEFAULT \'\',
            radio VARCHAR(24) NOT NULL DEFAULT \'\',
            radio_prev VARCHAR(24) NOT NULL DEFAULT \'\',
            joined_at VARCHAR(40) NOT NULL DEFAULT \'\',
            position VARCHAR(80) NOT NULL DEFAULT \'\',
            is_sk TINYINT(1) NOT NULL DEFAULT 0,
            is_active TINYINT(1) NOT NULL DEFAULT 0,
            roundtable VARCHAR(16) NOT NULL DEFAULT \'\',
            is_leader TINYINT(1) NOT NULL DEFAULT 0,
            mail VARCHAR(80) NOT NULL DEFAULT \'\',
            socials TEXT NULL,
            photo VARCHAR(255) NOT NULL DEFAULT \'\',
            bio VARCHAR(600) NOT NULL DEFAULT \'\',
            visible TINYINT(1) NOT NULL DEFAULT 1,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY member_cards_key (card_key),
            UNIQUE KEY member_cards_slug (slug),
            UNIQUE KEY member_cards_folder (folder),
            KEY member_cards_source (source_id),
            KEY member_cards_visible (visible)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
    /* Старые установки не знают о полях реестра: активный участник,
       участие в круглых столах и отметка «Руководство клуба». */
    $addedRegistryColumns = false;
    $registryColumns = [
        'is_active' => 'TINYINT(1) NOT NULL DEFAULT 0',
        'roundtable' => 'VARCHAR(16) NOT NULL DEFAULT \'\'',
        'is_leader' => 'TINYINT(1) NOT NULL DEFAULT 0',
    ];
    foreach ($registryColumns as $column => $definition) {
        $check = db()->query("SHOW COLUMNS FROM member_cards LIKE '" . $column . "'");
        if ($check && $check->fetch()) {
            continue;
        }
        db()->exec('ALTER TABLE member_cards ADD COLUMN ' . $column . ' ' . $definition);
        $addedRegistryColumns = true;
    }
    if ($addedRegistryColumns) {
        member_cards_backfill_registry_flags();
    }
    $ready = true;
}

/* Разовая заливка отметок реестра из базового data/callsigns.json, чтобы
   после появления новых колонок не потерялись активные и руководители. */
function member_cards_backfill_registry_flags(): void
{
    $rows = member_cards_registry();
    if (!$rows) {
        return;
    }
    $stmt = db()->prepare('UPDATE member_cards SET is_active = ?, roundtable = ?, is_leader = ? WHERE source_id = ?');
    foreach ($rows as $row) {
        if (!is_array($row)) {
            continue;
        }
        $source = trim((string) ($row['id'] ?? ''));
        if ($source === '') {
            continue;
        }
        $roundtable = (string) ($row['roundtable'] ?? '');
        if (!in_array($roundtable, ['yes', 'rare', 'no'], true)) {
            $roundtable = '';
        }
        $stmt->execute([
            !empty($row['active']) ? 1 : 0,
            $roundtable,
            !empty($row['leader']) ? 1 : 0,
            $source,
        ]);
    }
}

/* Базовый реестр позывных выгружен из js/callsigns.js в data/callsigns.json.
   Сервер не разбирает JavaScript: файл обновляется вместе с реестром. */
function member_cards_registry(): array
{
    static $rows = null;
    if ($rows !== null) {
        return $rows;
    }
    $rows = [];
    $file = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data' . DIRECTORY_SEPARATOR . 'callsigns.json';
    $raw = @file_get_contents($file);
    if ($raw === false || $raw === '') {
        return $rows;
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        return $rows;
    }
    foreach (($data['rows'] ?? []) as $row) {
        if (is_array($row)) {
            $rows[] = $row;
        }
    }
    return $rows;
}

function member_card_position_value(string $value): string
{
    $value = trim(preg_replace('/\s+/u', ' ', $value) ?? '');
    return $value !== '' ? $value : 'Участник Дивизиона';
}

/* «SK - 04.01.2026» — это дата ухода, а не регистрации. Отделяем метку SK,
   чтобы на карточке были и дата, и памятная отметка. */
function member_card_date_parts(string $value): array
{
    $text = trim($value);
    $isSk = preg_match('/^SK\b/iu', $text) === 1;
    if ($isSk) {
        $text = trim(preg_replace('/^SK\s*[-–—:]?\s*/iu', '', $text) ?? '');
    }
    return ['joined' => $text, 'sk' => $isSk];
}

function member_card_key_base(array $row): string
{
    $source = trim((string) ($row['sign'] ?? $row['callsign'] ?? ''));
    if ($source === '') {
        $source = trim((string) ($row['name'] ?? ''));
    }
    if ($source === '') {
        $source = 'member';
    }
    return user_card_slug_base(['callsign' => $source, 'name' => '', 'email' => '']);
}

function member_card_unique(string $base, string $column, int $excludeId = 0): string
{
    $allowed = ['card_key', 'slug', 'folder'];
    if (!in_array($column, $allowed, true)) {
        $column = 'card_key';
    }
    $value = $base !== '' ? $base : 'member';
    $index = 2;
    $stmt = db()->prepare('SELECT 1 FROM member_cards WHERE ' . $column . ' = ? AND id <> ? LIMIT 1');
    while (true) {
        $stmt->execute([$value, $excludeId]);
        $free = !$stmt->fetchColumn();
        if ($free && $column === 'folder' && user_card_valid_folder($value)) {
            if (is_dir(user_card_dir($value))) {
                $free = false;
            }
            if ($free && db_table_exists('user_cards')) {
                $user = db()->prepare('SELECT 1 FROM user_cards WHERE folder = ? LIMIT 1');
                $user->execute([$value]);
                if ($user->fetchColumn()) {
                    $free = false;
                }
            }
        }
        if ($free) {
            return $value;
        }
        $value = ($base !== '' ? $base : 'member') . '-' . $index;
        $index++;
    }
}

function member_card_folder_from_key(string $key): string
{
    $value = mb_strtoupper($key, 'UTF-8');
    $value = preg_replace('/[^A-Z0-9_-]+/', '-', $value) ?? '';
    $value = trim($value, '-_');
    if (strlen($value) > 40) {
        $value = rtrim(substr($value, 0, 40), '-_');
    }
    return $value !== '' ? $value : 'MEMBER';
}

function member_card_fetch_by_key(string $key): ?array
{
    $stmt = db()->prepare('SELECT * FROM member_cards WHERE card_key = ? LIMIT 1');
    $stmt->execute([$key]);
    $row = $stmt->fetch();
    return $row ?: null;
}

function member_card_fetch_by_slug(string $slug): ?array
{
    $stmt = db()->prepare('SELECT * FROM member_cards WHERE slug = ? LIMIT 1');
    $stmt->execute([$slug]);
    $row = $stmt->fetch();
    return $row ?: null;
}

function member_card_fetch(int $id): ?array
{
    $stmt = db()->prepare('SELECT * FROM member_cards WHERE id = ? LIMIT 1');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    return $row ?: null;
}

/* Данные учётной записи автоматически попадают в карточку реестра:
   один и тот же человек не заполняет их дважды. Ищем совпадение по
   радиопозывному, почте или гражданскому позывному и дозаполняем
   пустые поля (фото профиля — всегда главный источник). Так правило
   работает и для новых участников, и для старых, когда данные
   добавились позже. */
function member_cards_sync_account_photos(): int
{
    member_cards_ensure_table();
    user_cards_ensure_table();
    $rows = db()->query(
        "SELECT mc.id, mc.radio, mc.mail, mc.name, mc.position, mc.callsign, mc.photo, mc.updated_at
         FROM member_cards mc
         JOIN user_cards uc ON (
            (mc.radio <> '' AND uc.radio <> '' AND uc.radio = mc.radio)
            OR (mc.mail <> '' AND uc.mail <> '' AND uc.mail = mc.mail)
            OR (mc.callsign <> '' AND uc.callsign <> '' AND uc.callsign = mc.callsign)
         )
         WHERE mc.visible = 1
         GROUP BY mc.id"
    )->fetchAll();
    if (!$rows) {
        return 0;
    }
    $find = db()->prepare(
        "SELECT photo, radio, mail, callsign, name, position, updated_at FROM user_cards
         WHERE (? <> '' AND radio <> '' AND radio = ?)
            OR (? <> '' AND mail <> '' AND mail = ?)
            OR (? <> '' AND callsign <> '' AND callsign = ?)
         ORDER BY updated_at DESC LIMIT 1"
    );
    $save = db()->prepare(
        'UPDATE member_cards SET radio = ?, mail = ?, name = ?, position = ?, photo = ?, updated_at = ? WHERE id = ?'
    );
    $changed = 0;
    foreach ($rows as $row) {
        $radio = (string) ($row['radio'] ?? '');
        $mail = (string) ($row['mail'] ?? '');
        $name = (string) ($row['name'] ?? '');
        $position = (string) ($row['position'] ?? '');
        $callsign = (string) ($row['callsign'] ?? '');
        $find->execute([$radio, $radio, $mail, $mail, $callsign, $callsign]);
        $account = $find->fetch();
        if (!$account) {
            continue;
        }
        $accRadio = (string) ($account['radio'] ?? '');
        $accMail = (string) ($account['mail'] ?? '');
        $accName = (string) ($account['name'] ?? '');
        $accPosition = (string) ($account['position'] ?? '');
        $accPhoto = (string) ($account['photo'] ?? '');
        $accAt = (string) ($account['updated_at'] ?? '');
        $cardAt = (string) ($row['updated_at'] ?? '');
        /* Фото профиля — главный источник: оно всегда расходится по
           карточке, визитке, «Активу» и чату. Если фото в профиле нет,
           уже загруженное фото карточки остаётся как есть. Почту,
           радиопозывной, имя и должность дозаполняем, если в карточке
           их ещё нет. */
        if ($radio === '' && $accRadio !== '') $radio = $accRadio;
        if ($mail === '' && $accMail !== '') $mail = $accMail;
        if ($name === '' && $accName !== '') $name = $accName;
        if ($accPosition !== ''
            && ($position === '' || strtolower($position) === 'участник дивизиона')) {
            $position = $accPosition;
        }
        $photo = $accPhoto !== '' ? $accPhoto : (string) ($row['photo'] ?? '');
        $samePhoto = $photo === (string) ($row['photo'] ?? '');
        $sameFields = $radio === (string) ($row['radio'] ?? '')
            && $mail === (string) ($row['mail'] ?? '')
            && $name === (string) ($row['name'] ?? '')
            && $position === (string) ($row['position'] ?? '');
        if ($samePhoto && $sameFields) {
            continue;
        }
        $stamp = $accAt !== '' ? $accAt : now_utc();
        if ($cardAt !== '' && $stamp <= $cardAt) {
            $stamp = now_utc();
        }
        $save->execute([$radio, $mail, $name, $position, $photo, $stamp, (int) $row['id']]);
        /* Перезаписываем страницу визитки: в ней лежит снимок карточки
           и версии CSS/JS. Иначе старое фото и старый скрипт останутся
           в кеше браузера. */
        $fresh = member_card_fetch((int) $row['id']);
        if ($fresh) {
            member_card_write_page($fresh);
        }
        $changed++;
    }
    return $changed;
}

function member_card_public(array $row): array
{
    $socials = json_decode((string) ($row['socials'] ?? ''), true);
    if (!is_array($socials)) {
        $socials = [];
    }
    $cleanSocials = [];
    foreach (['vk', 'telegram', 'website'] as $network) {
        if (!empty($socials[$network])) {
            $cleanSocials[$network] = (string) $socials[$network];
        }
    }
    $folder = (string) ($row['folder'] ?? '');
    $showMail = viewer_may_see_emails();
    return [
        'id' => (int) $row['id'],
        'kind' => 'member',
        'key' => (string) $row['card_key'],
        'slug' => (string) $row['slug'],
        'folder' => $folder,
        'sourceId' => (string) ($row['source_id'] ?? ''),
        'page' => $folder !== '' ? 'users/' . rawurlencode($folder) . '/' : '',
        'name' => (string) ($row['name'] ?? ''),
        'callsign' => (string) ($row['callsign'] ?? ''),
        'radio' => (string) ($row['radio'] ?? ''),
        'radioPrev' => (string) ($row['radio_prev'] ?? ''),
        'joinedAt' => (string) ($row['joined_at'] ?? ''),
        'position' => member_card_position_value((string) ($row['position'] ?? '')),
        'isSk' => !empty($row['is_sk']),
        'active' => !empty($row['is_active']),
        'roundtable' => (string) ($row['roundtable'] ?? ''),
        'leader' => !empty($row['is_leader']),
        'mail' => $showMail ? (string) ($row['mail'] ?? '') : '',
        'socials' => $cleanSocials,
        'photo' => (string) ($row['photo'] ?? ''),
        'bio' => (string) ($row['bio'] ?? ''),
        /* Роль учётной записи: по ней реестр и визитки отмечают красным
           позывные руководства клуба и администраторов. */
        'role' => user_card_role(['email' => (string) ($row['mail'] ?? '')]),
        'visibility' => 'public',
        'createdAt' => to_ms($row['created_at'] ?? null),
        'updatedAt' => to_ms($row['updated_at'] ?? null),
    ];
}

/* Карточка принадлежит участнику, если совпадает гражданский позывной
   (он же логин участника) или почтовый ящик карточки. */
function member_card_owned_by(array $card, array $viewer): bool
{
    $cardCallsign = normalize_login((string) ($card['callsign'] ?? ''));
    $userCallsign = normalize_login((string) ($viewer['callsign'] ?? ''));
    if ($cardCallsign !== '' && $userCallsign !== '' && $cardCallsign === $userCallsign) {
        return true;
    }
    $cardMail = normalize_email((string) ($card['mail'] ?? ''));
    $userMail = normalize_email((string) ($viewer['email'] ?? ''));
    return $cardMail !== '' && $userMail !== '' && $cardMail === $userMail;
}

function member_card_social_url(string $value, string $network): string
{
    $value = trim($value);
    if ($value === '') {
        return '';
    }
    if ($network === 'telegram' && strpos($value, '@') === 0) {
        $value = 'https://t.me/' . ltrim($value, '@');
    } elseif (preg_match('#^https?://#iu', $value) !== 1) {
        $value = 'https://' . ltrim($value, '/');
    }
    if (filter_var($value, FILTER_VALIDATE_URL) === false) {
        return '';
    }
    $scheme = strtolower((string) parse_url($value, PHP_URL_SCHEME));
    if ($scheme !== 'http' && $scheme !== 'https') {
        return '';
    }
    return $value;
}

function member_card_details_error(array $details): string
{
    $name = trim((string) ($details['name'] ?? ''));
    $callsign = trim((string) ($details['callsign'] ?? ''));
    $radio = trim((string) ($details['radio'] ?? ''));
    $radioPrev = trim((string) ($details['radioPrev'] ?? ''));
    $joined = trim((string) ($details['joinedAt'] ?? ''));
    $position = trim((string) ($details['position'] ?? ''));
    $mail = trim((string) ($details['mail'] ?? ''));
    $bio = trim((string) ($details['bio'] ?? ''));
    if ($callsign === '') {
        return 'Укажите гражданский позывной участника.';
    }
    if (mb_strlen($name, 'UTF-8') > 120 || mb_strlen($callsign, 'UTF-8') > 80) {
        return 'Имя или позывной слишком длинные.';
    }
    if (preg_match('/(?:\+?\d[\s().-]{0,4}){9,}\d/u', $name . ' ' . $callsign) === 1) {
        return 'Телефон в карточке не указываем: для связи оставьте почтовый ящик.';
    }
    foreach ([$radio, $radioPrev] as $value) {
        if ($value !== '' && preg_match('/^[A-Z0-9\/.-]{2,24}$/', $value) !== 1) {
            return 'Радиолюбительский позывной — латиница, цифры, дефис или дробь.';
        }
    }
    if (mb_strlen($position, 'UTF-8') > 80) {
        return 'Должность в клубе — не больше 80 символов.';
    }
    $roundtable = (string) ($details['roundtable'] ?? '');
    if ($roundtable !== '' && !in_array($roundtable, ['yes', 'rare', 'no'], true)) {
        return 'Участие в круглых столах: да, редко или нет.';
    }
    if (preg_match('/(?:\+?\d[\s().-]{0,4}){9,}\d/u', $position) === 1) {
        return 'Телефон в должности не указываем.';
    }
    if ($mail !== '' && (mb_strlen($mail, 'UTF-8') > 80 || filter_var($mail, FILTER_VALIDATE_EMAIL) === false)) {
        return 'Проверьте адрес почтового ящика.';
    }
    if (mb_strlen($bio, 'UTF-8') > 600) {
        return 'Дополнительная информация — не больше 600 символов.';
    }
    if (preg_match('/(?:\+?\d[\s().-]{0,4}){9,}\d/u', $bio) === 1
        || preg_match('/(?:^|\s)(?:тел|телефон|моб|whatsapp|viber)\.?\s*[:+]?\s*\d/iu', $bio) === 1) {
        return 'Телефон в карточке не указываем: для связи оставьте почтовый ящик.';
    }
    foreach (['vk', 'telegram', 'website'] as $network) {
        $value = trim((string) ($details['socials'][$network] ?? ''));
        if ($value !== '' && member_card_social_url($value, $network) === '') {
            return 'Проверьте ссылку на социальную сеть.';
        }
    }
    return '';
}

function member_card_socials_json(array $details): string
{
    $socials = [];
    foreach (['vk', 'telegram', 'website'] as $network) {
        $value = trim((string) ($details['socials'][$network] ?? ''));
        if ($value !== '') {
            $socials[$network] = member_card_social_url($value, $network);
        }
    }
    return json_encode($socials, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '{}';
}

function member_card_write_page(array $row): bool
{
    $folder = (string) ($row['folder'] ?? '');
    if (!user_card_valid_folder($folder)) {
        return false;
    }
    $dir = user_card_dir($folder);
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
        error_log('[divizion] не удалось создать папку карточки: ' . $dir);
        return false;
    }

    $name = card_display_name((string) ($row['name'] ?? ''));
    $callsign = (string) ($row['callsign'] ?? '');
    $radio = (string) ($row['radio'] ?? '');
    $key = (string) ($row['card_key'] ?? '');
    $slug = (string) ($row['slug'] ?? '');
    $pageTitle = $callsign !== '' ? $callsign : $radio;
    $titleLine = implode(' — ', array_values(array_filter([
        $pageTitle,
        $radio !== '' && $radio !== $pageTitle ? $radio : '',
        $name,
    ], static function ($part) {
        return $part !== '';
    })));
    $title = ($titleLine !== '' ? $titleLine : 'Карточка участника') . ' · Дивизион';
    $description = $titleLine !== ''
        ? 'Карточка участника клуба «Дивизион»: ' . $titleLine . '. Самара.'
        : 'Карточка участника клуба «Дивизион», Самара.';

    /* Данные карточки кладём прямо в страницу: она открывается без ожидания
       API, а при недоступном PHP показывает актуальное на момент записи. */
    /* Почту в статичную страницу не встраиваем: её отдаёт API только
       вошедшим, а адрес совпадает с логином. */
    $pageCard = member_card_public($row);
    unset($pageCard['mail']);
    $config = [
        'key' => $key,
        'slug' => $slug,
        'callsign' => $callsign,
        'radio' => $radio,
        'homeUrl' => 'index.html',
        'card' => $pageCard,
    ];
    $configJson = json_encode($config, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT);
    if ($configJson === false) {
        $configJson = '{}';
    }

    ob_start();
    ?>
<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<base href="../../">
<title><?= user_card_html($title) ?></title>
<meta name="description" content="<?= user_card_html($description) ?>">
<meta name="theme-color" content="#ffffff">
<meta name="color-scheme" content="light">
<meta name="format-detection" content="telephone=no, email=no, address=no">
<link rel="icon" type="image/svg+xml" href="assets/favicon.svg">
<link rel="stylesheet" href="<?= user_card_html(user_card_asset_url('css/member-card.css')) ?>">
<link rel="stylesheet" href="<?= user_card_html(user_card_asset_url('css/card-page.css')) ?>">
</head>
<body class="cp-page">
<main class="cp-shell">
  <div class="cp-stage" id="cp-card" data-key="<?= user_card_html($key) ?>" data-slug="<?= user_card_html($slug) ?>">
    <div class="cp-state">Загружаем карточку…</div>
  </div>
</main>

<script>window.DIVIZION_CARD = <?= $configJson ?>;</script>
<script src="<?= user_card_html(user_card_asset_url('js/api.js')) ?>" defer></script>
<script src="<?= user_card_html(user_card_asset_url('js/store.js')) ?>" defer></script>
<script src="<?= user_card_html(user_card_asset_url('js/member-card.js')) ?>" defer></script>
<script src="<?= user_card_html(user_card_asset_url('js/card-page.js')) ?>" defer></script>
</body>
</html>
    <?php
    $html = (string) ob_get_clean();
    return @file_put_contents($dir . DIRECTORY_SEPARATOR . 'index.html', $html, LOCK_EX) !== false;
}

function member_cards_sync_registry(array $rows, int $limit = 1000): int
{
    member_cards_ensure_table();
    /* Первый запуск создаёт до 694 карточек и папок — не даём PHP оборвать работу. */
    @set_time_limit(300);
    @ignore_user_abort(true);
    $created = 0;
    $limit = max(1, min($limit, 1200));
    foreach (array_slice($rows, 0, $limit) as $row) {
        if (!is_array($row)) {
            continue;
        }
        $sign = trim((string) ($row['sign'] ?? $row['callsign'] ?? ''));
        if ($sign === '') {
            continue;
        }
        $sourceId = trim((string) ($row['id'] ?? ''));
        $existing = null;
        if ($sourceId !== '') {
            $stmt = db()->prepare('SELECT * FROM member_cards WHERE source_id = ? LIMIT 1');
            $stmt->execute([$sourceId]);
            $existing = $stmt->fetch() ?: null;
        }
        if (!$existing) {
            $stmt = db()->prepare('SELECT * FROM member_cards WHERE UPPER(callsign) = ? AND name = ? LIMIT 1');
            $stmt->execute([mb_strtoupper($sign, 'UTF-8'), trim((string) ($row['name'] ?? ''))]);
            $existing = $stmt->fetch() ?: null;
            if ($existing && (string) ($existing['source_id'] ?? '') === '' && $sourceId !== '') {
                $stmt = db()->prepare('UPDATE member_cards SET source_id = ? WHERE id = ?');
                $stmt->execute([$sourceId, (int) $existing['id']]);
                $existing = member_card_fetch((int) $existing['id']);
            }
        }
        if ($existing) {
            continue;
        }

        $base = member_card_key_base($row);
        $key = member_card_unique($base, 'card_key');
        $slug = member_card_unique($base, 'slug');
        $folder = member_card_unique(member_card_folder_from_key($key), 'folder');
        $dates = member_card_date_parts((string) ($row['date'] ?? ''));
        $name = trim((string) ($row['name'] ?? ''));
        $radio = mb_strtoupper(trim((string) ($row['radio'] ?? '')), 'UTF-8');
        $mail = normalize_email((string) ($row['email'] ?? ''));
        $position = member_card_position_value((string) ($row['position'] ?? ''));
        $roundtable = (string) ($row['roundtable'] ?? '');
        if (!in_array($roundtable, ['yes', 'rare', 'no'], true)) {
            $roundtable = '';
        }
        $stamp = now_utc();
        $stmt = db()->prepare('INSERT INTO member_cards (card_key, slug, folder, source_id, name, callsign, radio, radio_prev, joined_at, position, is_sk, is_active, roundtable, is_leader, mail, socials, photo, bio, visible, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)');
        $stmt->execute([$key, $slug, $folder, $sourceId, $name, $sign, $radio, '', $dates['joined'], $position, $dates['sk'] ? 1 : 0, !empty($row['active']) ? 1 : 0, $roundtable, !empty($row['leader']) ? 1 : 0, $mail, '{}', '', '', $stamp, $stamp]);
        $createdRow = member_card_fetch_by_key($key);
        if ($createdRow) {
            member_card_write_page($createdRow);
            $created++;
        }
    }
    return $created;
}

/* Учётная запись и карточка клубного реестра — один человек.
   При создании или правке учётной записи обновляем уже существующую
   карточку (по позывному и имени, радиопозывному или почте),
   чтобы в реестре не появлялась вторая запись.
   Дата регистрации в клубе здесь не меняется: это историческая запись,
   её правят только в самой карточке реестра. */
function member_cards_sync_account(array $userRow, array $details = [], bool $syncIdentity = false): int
{
    member_cards_ensure_table();
    $callsign = trim((string) ($userRow['callsign'] ?? ''));
    $name = trim((string) ($userRow['name'] ?? ''));
    if ($callsign === '' || $name === '') {
        return 0;
    }
    $email = normalize_email((string) ($userRow['email'] ?? ''));
    $radio = mb_strtoupper(trim((string) ($details['radio'] ?? '')), 'UTF-8');
    $mail = normalize_email((string) ($details['mail'] ?? $email));
    if ($mail === '') {
        $mail = $email;
    }
    $position = trim((string) ($details['position'] ?? ''));
    $bio = trim((string) ($details['bio'] ?? ''));

    $checks = [
        ['SELECT * FROM member_cards WHERE UPPER(callsign) = UPPER(?) AND name = ? LIMIT 1', [$callsign, $name]],
    ];
    if ($radio !== '') {
        $checks[] = ['SELECT * FROM member_cards WHERE UPPER(radio) = ? LIMIT 1', [$radio]];
    }
    if ($mail !== '') {
        $checks[] = ['SELECT * FROM member_cards WHERE LOWER(mail) = ? LIMIT 1', [$mail]];
    }
    $card = null;
    foreach ($checks as $check) {
        $stmt = db()->prepare($check[0]);
        $stmt->execute($check[1]);
        $card = $stmt->fetch() ?: null;
        if ($card) {
            break;
        }
    }
    if (!$card) {
        return 0;
    }

    $fields = [];
    $params = [];
    /* Позывной и имя меняем, только если такая пара ещё не занята
       другой карточкой: в реестре уникальны «позывной + имя». */
    $pairFree = true;
    $stmt = db()->prepare('SELECT id FROM member_cards WHERE UPPER(callsign) = UPPER(?) AND name = ? AND id <> ? LIMIT 1');
    $stmt->execute([$callsign, $name, (int) $card['id']]);
    if ($stmt->fetchColumn()) {
        $pairFree = false;
    }
    if ($syncIdentity && $pairFree) {
        $fields[] = 'callsign = ?';
        $params[] = $callsign;
        $fields[] = 'name = ?';
        $params[] = $name;
    }
    if ($radio !== '') {
        $fields[] = 'radio = ?';
        $params[] = $radio;
    }
    if ($mail !== '') {
        $fields[] = 'mail = ?';
        $params[] = $mail;
    }
    if ($position !== '') {
        $fields[] = 'position = ?';
        $params[] = member_card_position_value($position);
    }
    if ($bio !== '') {
        $fields[] = 'bio = ?';
        $params[] = $bio;
    }
    /* Отметка «Руководство клуба» в реестре — отображение роли учётной
       записи: сохраняем её вместе с остальными полями. */
    if (array_key_exists('is_leader', $userRow)) {
        $fields[] = 'is_leader = ?';
        $params[] = !empty($userRow['is_leader']) ? 1 : 0;
    }
    /* joined_at намеренно не трогаем: дата регистрации в клубе — священные
       данные карточки. Правка учётки или визитки не должна её переписывать. */
    if (!$fields) {
        return (int) $card['id'];
    }
    $fields[] = 'updated_at = ?';
    $params[] = now_utc();
    $params[] = (int) $card['id'];
    $stmt = db()->prepare('UPDATE member_cards SET ' . implode(', ', $fields) . ' WHERE id = ?');
    $stmt->execute($params);
    $updated = member_card_fetch((int) $card['id']);
    if ($updated) {
        member_card_write_page($updated);
    }
    return (int) $card['id'];
}

/* Обратная связь: правка карточки клубного реестра обновляет и визитку
   участника, если она уже создана. Ищем визитку по радиопозывному,
   почте или паре «позывной + имя». */
function user_cards_sync_member(array $details): int
{
    user_cards_ensure_table();
    $radio = mb_strtoupper(trim((string) ($details['radio'] ?? '')), 'UTF-8');
    $mail = normalize_email((string) ($details['mail'] ?? ''));
    $name = trim((string) ($details['name'] ?? ''));
    $callsign = trim((string) ($details['callsign'] ?? ''));
    $checks = [];
    if ($radio !== '') {
        $checks[] = ['SELECT * FROM user_cards WHERE UPPER(radio) = ? LIMIT 1', [$radio]];
    }
    if ($mail !== '') {
        $checks[] = ['SELECT * FROM user_cards WHERE LOWER(mail) = ? OR email = ? LIMIT 1', [$mail, $mail]];
    }
    if ($callsign !== '' && $name !== '') {
        $checks[] = ['SELECT * FROM user_cards WHERE UPPER(callsign) = UPPER(?) AND name = ? LIMIT 1', [$callsign, $name]];
    }
    $row = null;
    foreach ($checks as $check) {
        $stmt = db()->prepare($check[0]);
        $stmt->execute($check[1]);
        $row = $stmt->fetch() ?: null;
        if ($row) {
            break;
        }
    }
    if (!$row) {
        return 0;
    }

    $fields = [];
    $params = [];
    if ($name !== '') {
        $fields[] = 'name = ?';
        $params[] = $name;
    }
    if ($radio !== '') {
        $fields[] = 'radio = ?';
        $params[] = $radio;
    }
    if ($mail !== '') {
        $fields[] = 'mail = ?';
        $params[] = $mail;
    }
    if (array_key_exists('position', $details)) {
        $fields[] = 'position = ?';
        $params[] = trim((string) $details['position']);
    }
    if (array_key_exists('bio', $details)) {
        $fields[] = 'bio = ?';
        $params[] = trim((string) $details['bio']);
    }
    if (array_key_exists('joinedAt', $details)) {
        $fields[] = 'joined_at = ?';
        $params[] = trim((string) $details['joinedAt']);
    }
    if (!$fields) {
        return (int) $row['user_id'];
    }
    $fields[] = 'updated_at = ?';
    $params[] = now_utc();
    $params[] = (int) $row['user_id'];
    $stmt = db()->prepare('UPDATE user_cards SET ' . implode(', ', $fields) . ' WHERE user_id = ?');
    $stmt->execute($params);
    $updated = user_card_fetch((int) $row['user_id']);
    if ($updated) {
        user_card_write_page($updated);
    }
    return (int) $row['user_id'];
}

/* Обратная связь для имён: карточку реестра могли сохранить в обход
   редактора учётной записи (например, из строки реестра). Чат и шапка
   читают users.name и users.callsign, поэтому подтягиваем их из карточки.
   Это страховка: даже если клиент не отправил запрос к api/users.php,
   имя и позывной останутся одинаковыми во всех разделах. */
function member_cards_sync_user_account(array $card): int
{
    $name = trim((string) ($card['name'] ?? ''));
    $callsign = trim((string) ($card['callsign'] ?? ''));
    $mail = normalize_email((string) ($card['mail'] ?? ''));
    if ($name === '') {
        return 0;
    }

    $user = null;
    if ($mail !== '') {
        $stmt = db()->prepare('SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1');
        $stmt->execute([$mail]);
        $user = $stmt->fetch() ?: null;
    }
    if (!$user && $callsign !== '') {
        $stmt = db()->prepare('SELECT * FROM users WHERE UPPER(callsign) = UPPER(?) LIMIT 1');
        $stmt->execute([$callsign]);
        $user = $stmt->fetch() ?: null;
    }
    if (!$user) {
        return 0;
    }

    $userId = (int) $user['id'];
    $fields = [];
    $params = [];
    if ($name !== (string) ($user['name'] ?? '')) {
        $fields[] = 'name = ?';
        $params[] = $name;
    }
    $newCallsign = $callsign;
    if ($newCallsign !== ''
        && normalize_login($newCallsign) !== normalize_login((string) ($user['callsign'] ?? ''))) {
        /* Не перебиваем позывной, который уже занят другой учётной записью. */
        $stmt = db()->prepare('SELECT id FROM users WHERE UPPER(callsign) = UPPER(?) AND id <> ? LIMIT 1');
        $stmt->execute([$newCallsign, $userId]);
        if (!$stmt->fetchColumn()) {
            $fields[] = 'callsign = ?';
            $params[] = $newCallsign;
        }
    }
    if ($fields) {
        $fields[] = 'updated_at = ?';
        $params[] = now_utc();
        $params[] = $userId;
        $stmt = db()->prepare('UPDATE users SET ' . implode(', ', $fields) . ' WHERE id = ?');
        $stmt->execute($params);
        $stmt = db()->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
        $stmt->execute([$userId]);
        $user = $stmt->fetch() ?: $user;
        /* Имя и позывной в визитке тоже должны совпадать с учётной записью. */
        user_card_sync($user);
    }

    return $userId;
}

function member_cards_ensure_seeded(): void
{
    static $checked = false;
    if ($checked) {
        return;
    }
    $checked = true;
    member_cards_ensure_table();
    $rows = member_cards_registry();
    if (!$rows) {
        return;
    }
    $expected = 0;
    foreach ($rows as $row) {
        if (is_array($row) && trim((string) ($row['sign'] ?? $row['callsign'] ?? '')) !== '') {
            $expected++;
        }
    }
    if ($expected <= 0) {
        return;
    }
    $stmt = db()->query("SELECT COUNT(*) FROM member_cards WHERE source_id <> ''");
    if ((int) $stmt->fetchColumn() < $expected) {
        member_cards_sync_registry($rows, 1200);
    }
    /* Догоняем страницы, которые не успели записаться (таймаут, права):
       понемногу за запрос, чтобы не растягивать ответ. */
    member_cards_ensure_pages(25);
}

/* Создаёт недостающие users/<ПОЗЫВНОЙ>/index.html у видимых карточек.
   Если страница старше свежих css/js страницы карточки, она
   перезаписывается: так после выкладки новые версии и разметка
   доходят до всех визиток. Понемногу за запрос, чтобы не растягивать ответ. */
function member_cards_ensure_pages(int $limit = 25): int
{
    member_cards_ensure_table();
    $limit = max(1, min($limit, 100));
    $fixed = 0;
    $stamp = 0;
    foreach (['js/card-page.js', 'js/member-card.js', 'css/card-page.css', 'css/member-card.css'] as $asset) {
        $path = dirname(__DIR__) . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $asset);
        if (is_file($path)) {
            $stamp = max($stamp, (int) filemtime($path));
        }
    }
    $stmt = db()->query('SELECT * FROM member_cards WHERE visible = 1 ORDER BY id ASC');
    foreach ($stmt as $row) {
        $folder = (string) ($row['folder'] ?? '');
        if (!user_card_valid_folder($folder)) {
            continue;
        }
        $file = user_card_dir($folder) . DIRECTORY_SEPARATOR . 'index.html';
        if (is_file($file) && ($stamp <= 0 || (int) @filemtime($file) >= $stamp)) {
            continue;
        }
        if (member_card_write_page($row)) {
            $fixed++;
        }
        if ($fixed >= $limit) {
            break;
        }
    }
    return $fixed;
}

function member_card_remove_storage(array $row): void
{
    $folder = (string) ($row['folder'] ?? '');
    if (user_card_valid_folder($folder)) {
        $dir = user_card_dir($folder);
        @unlink($dir . DIRECTORY_SEPARATOR . 'index.html');
        @rmdir($dir);
    }
    $photo = ltrim((string) ($row['photo'] ?? ''), '/');
    if ($photo !== '' && strpos($photo, 'uploads/cards/') === 0) {
        $path = dirname(__DIR__) . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $photo);
        if (is_file($path)) {
            @unlink($path);
        }
    }
}

/* ---------- Заявки в клуб ---------- */

function applications_ensure_table(): void
{
    static $ready = false;
    if ($ready) {
        return;
    }
    db()->exec(
        'CREATE TABLE IF NOT EXISTS club_applications (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            name VARCHAR(120) NOT NULL,
            callsign VARCHAR(40) NOT NULL,
            email VARCHAR(190) NOT NULL,
            city VARCHAR(80) NOT NULL DEFAULT \'\',
            about VARCHAR(600) NOT NULL DEFAULT \'\',
            status VARCHAR(16) NOT NULL DEFAULT \'pending\',
            ip VARCHAR(45) NOT NULL DEFAULT \'\',
            created_at DATETIME NOT NULL,
            PRIMARY KEY (id),
            KEY club_applications_email (email),
            KEY club_applications_created (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
    $ready = true;
}

/* Лайки новостей общие для всех: кто именно поставил, видно в открытой
   новости. Статьи живут в JS/БД, поэтому ключ — строковый id новости. */
function news_likes_ensure_table(): void
{
    static $ready = false;
    if ($ready) {
        return;
    }
    db()->exec(
        'CREATE TABLE IF NOT EXISTS news_likes (
            article_id VARCHAR(64) NOT NULL,
            user_id INT UNSIGNED NOT NULL,
            created_at DATETIME NOT NULL,
            PRIMARY KEY (article_id, user_id),
            KEY news_likes_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
    $ready = true;
}

/* Свежая заявка с тем же ящиком не должна дублироваться каждым нажатием. */
function application_recent_duplicate(string $email, string $callsign): bool
{
    $stmt = db()->prepare('SELECT id FROM club_applications WHERE email = ? AND callsign = ? AND created_at >= ? LIMIT 1');
    $stmt->execute([normalize_email($email), $callsign, gmdate('Y-m-d H:i:s', time() - 600)]);
    return (bool) $stmt->fetch();
}

/* ---------- Почта через SMTP Timeweb ---------- */

function mail_settings(): array
{
    $config = app_config();
    $mail = isset($config['mail']) && is_array($config['mail']) ? $config['mail'] : [];
    return array_merge([
        'host' => 'smtp.timeweb.ru',
        'port' => 587,
        'secure' => 'tls',
        'user' => '',
        'password' => '',
        'from' => '',
        'from_name' => 'Дивизион',
        'timeout' => 20,
    ], $mail);
}

function smtp_read_response($socket): array
{
    $lines = [];
    $code = 0;
    while (($line = fgets($socket, 2048)) !== false) {
        $line = rtrim($line, "\r\n");
        $lines[] = $line;
        if (preg_match('/^(\d{3})([ -])/', $line, $match) === 1) {
            $code = (int) $match[1];
            if ($match[2] === ' ') {
                break;
            }
        } else {
            break;
        }
    }
    return ['code' => $code, 'text' => implode("\n", $lines)];
}

function smtp_command($socket, string $command, array $expected): array
{
    if ($command !== '') {
        if (@fwrite($socket, $command . "\r\n") === false) {
            throw new RuntimeException('SMTP: не удалось отправить команду.');
        }
    }
    $response = smtp_read_response($socket);
    if (!in_array((int) $response['code'], $expected, true)) {
        throw new RuntimeException('SMTP: ' . ($response['text'] !== '' ? $response['text'] : 'нет ответа.'));
    }
    return $response;
}

function smtp_open(array $settings, string $hostname)
{
    $host = (string) $settings['host'];
    $port = (int) $settings['port'];
    $secure = strtolower((string) $settings['secure']);
    if ($host === '') {
        throw new RuntimeException('Не задан SMTP-сервер.');
    }
    $scheme = $secure === 'ssl' ? 'ssl' : 'tcp';
    $context = stream_context_create([
        'ssl' => [
            'verify_peer' => true,
            'verify_peer_name' => true,
            'allow_self_signed' => false,
        ],
    ]);
    $errno = 0;
    $errstr = '';
    $socket = @stream_socket_client(
        $scheme . '://' . $host . ':' . $port,
        $errno,
        $errstr,
        (float) $settings['timeout'],
        STREAM_CLIENT_CONNECT,
        $context
    );
    if (!is_resource($socket)) {
        throw new RuntimeException('SMTP: не удалось подключиться к ' . $host . ':' . $port . ($errstr !== '' ? ' (' . $errstr . ')' : '') . '.');
    }
    stream_set_timeout($socket, (int) $settings['timeout']);

    $banner = smtp_read_response($socket);
    if ((int) $banner['code'] !== 220) {
        @fclose($socket);
        throw new RuntimeException('SMTP: сервер не готов к работе.');
    }

    smtp_command($socket, 'EHLO ' . $hostname, [250]);
    if ($secure === 'tls') {
        smtp_command($socket, 'STARTTLS', [220]);
        if (!@stream_socket_enable_crypto($socket, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) {
            @fclose($socket);
            throw new RuntimeException('SMTP: не удалось включить шифрование.');
        }
        smtp_command($socket, 'EHLO ' . $hostname, [250]);
    }
    return $socket;
}

function smtp_auth($socket, array $settings): void
{
    $user = (string) $settings['user'];
    $password = (string) $settings['password'];
    if ($user === '' || $password === '') {
        return;
    }
    smtp_command($socket, 'AUTH LOGIN', [334]);
    smtp_command($socket, base64_encode($user), [334]);
    smtp_command($socket, base64_encode($password), [235]);
}

/* Отправляет текстовое письмо. Ошибки не глотаем: администратор должен
   знать, что пароль не ушёл, и не остаться с закрытым входом. */
function smtp_send_message(string $to, string $subject, string $body, string $replyTo = ''): bool
{
    $settings = mail_settings();
    $from = trim((string) ($settings['from'] !== '' ? $settings['from'] : $settings['user']));
    if (filter_var($from, FILTER_VALIDATE_EMAIL) === false || filter_var($to, FILTER_VALIDATE_EMAIL) === false) {
        throw new RuntimeException('Некорректный адрес почты.');
    }
    if (preg_match('/[\r\n]/', $subject . $replyTo . $from . $to) === 1) {
        throw new RuntimeException('Некорректные данные письма.');
    }

    $hostname = 'samaracb.ru';
    $socket = null;
    try {
        $socket = smtp_open($settings, $hostname);
        smtp_auth($socket, $settings);

        $fromName = trim((string) $settings['from_name']);
        $encodedName = $fromName !== ''
            ? '=?UTF-8?B?' . base64_encode($fromName) . '?= '
            : '';
        $headers = [
            'Date: ' . date('r'),
            'From: ' . $encodedName . '<' . $from . '>',
            'To: <' . $to . '>',
            'Subject: =?UTF-8?B?' . base64_encode($subject) . '?=',
            'Message-ID: <' . bin2hex(random_bytes(12)) . '@samaracb.ru>',
            'MIME-Version: 1.0',
            'Content-Type: text/plain; charset=UTF-8',
            'Content-Transfer-Encoding: 8bit',
        ];
        if ($replyTo !== '' && filter_var($replyTo, FILTER_VALIDATE_EMAIL) !== false) {
            $headers[] = 'Reply-To: <' . $replyTo . '>';
        }
        $text = implode("\r\n", $headers) . "\r\n\r\n" . str_replace("\n", "\r\n", str_replace("\r\n", "\n", $body));
        $text = preg_replace('/^\./m', '..', $text) ?? $text;

        smtp_command($socket, 'MAIL FROM:<' . $from . '>', [250]);
        smtp_command($socket, 'RCPT TO:<' . $to . '>', [250, 251]);
        smtp_command($socket, 'DATA', [354]);
        if (@fwrite($socket, $text . "\r\n.\r\n") === false) {
            throw new RuntimeException('SMTP: не удалось передать письмо.');
        }
        $response = smtp_read_response($socket);
        if ((int) $response['code'] !== 250) {
            throw new RuntimeException('SMTP: письмо не принято (' . $response['code'] . ').');
        }
        try { smtp_command($socket, 'QUIT', [221]); } catch (Throwable $ignored) { /* письмо уже принято */ }
        @fclose($socket);
        return true;
    } catch (Throwable $error) {
        if (is_resource($socket)) {
            @fclose($socket);
        }
        error_log('[divizion] SMTP: ' . $error->getMessage());
        throw $error;
    }
}

function application_send_mail(array $application): bool
{
    $to = 'Divizion@samaracb.ru';
    $subject = 'Заявка в дивизион: ' . (string) $application['callsign'];
    $lines = [
        'Здравствуйте!',
        '',
        'Заявка в дивизион.',
        'Имя: ' . (string) $application['name'],
        'Желаемый позывной: ' . (string) $application['callsign'],
        'Почтовый ящик: ' . (string) $application['email'],
    ];
    if ((string) $application['city'] !== '') {
        $lines[] = 'Откуда: ' . (string) $application['city'];
    }
    if ((string) $application['about'] !== '') {
        $lines[] = 'О себе: ' . (string) $application['about'];
    }
    $lines[] = '';
    $lines[] = 'Позывной проверен на сайте — свободен.';
    $lines[] = 'Дата: ' . gmdate('d.m.Y H:i') . ' UTC';
    $body = implode("\r\n", $lines);
    $headers = [
        'From: Divizion <no-reply@samaracb.ru>',
        'Reply-To: ' . (string) $application['email'],
        'Content-Type: text/plain; charset=UTF-8',
        'MIME-Version: 1.0',
    ];
    $subject = '=?UTF-8?B?' . base64_encode($subject) . '?=';
    return @mail($to, $subject, $body, implode("\r\n", $headers));
}

/* ---------- Ответы с ошибками ---------- */

set_exception_handler(function (Throwable $error): void {
    error_log('[divizion] ' . $error->getMessage());
    if (request_method() !== 'GET' && function_exists('session_status') && session_status() === PHP_SESSION_ACTIVE) {
        // Ничего не выводим в лог клиенту: только общий текст.
    }
    json_out([
        'error' => 'Внутренняя ошибка сервера. Попробуйте позже или сообщите администратору.',
    ], 500);
});
