<?php
/* Единые карточки участников клуба из реестра позывных.
   Каждая карточка живёт в users/<ПОЗЫВНОЙ>/, фото — 200×200 до 150 КБ.
   Администратор создаёт, удаляет и меняет любые карточки, участник —
   только свою (без гражданского позывного и метки SK). */
declare(strict_types=1);

require __DIR__ . '/bootstrap.php';

member_cards_ensure_table();

function member_card_payload(array $body): array
{
    $socials = $body['socials'] ?? [];
    if (!is_array($socials)) {
        $socials = [];
    }
    return [
        'name' => trim(preg_replace('/\s+/u', ' ', (string) ($body['name'] ?? '')) ?? ''),
        'callsign' => trim(preg_replace('/\s+/u', ' ', (string) ($body['callsign'] ?? '')) ?? ''),
        'radio' => mb_strtoupper(preg_replace('/\s+/u', '', trim((string) ($body['radio'] ?? ''))) ?? '', 'UTF-8'),
        'radioPrev' => mb_strtoupper(preg_replace('/\s+/u', '', trim((string) ($body['radioPrev'] ?? ''))) ?? '', 'UTF-8'),
        'joinedAt' => trim((string) ($body['joinedAt'] ?? '')),
        'position' => trim(preg_replace('/\s+/u', ' ', (string) ($body['position'] ?? '')) ?? ''),
        'mail' => normalize_email((string) ($body['mail'] ?? '')),
        'bio' => trim((string) ($body['bio'] ?? '')),
        'isSk' => !empty($body['isSk']),
        'active' => !empty($body['active']),
        'roundtable' => in_array((string) ($body['roundtable'] ?? ''), ['yes', 'rare', 'no'], true)
            ? (string) $body['roundtable']
            : '',
        'leader' => !empty($body['leader']),
        'sourceId' => str_value((string) ($body['sourceId'] ?? ''), 80),
        'socials' => [
            'vk' => trim((string) ($socials['vk'] ?? '')),
            'telegram' => trim((string) ($socials['telegram'] ?? '')),
            'website' => trim((string) ($socials['website'] ?? '')),
        ],
    ];
}

if (request_method() === 'GET') {
    member_cards_ensure_seeded();
    member_cards_sync_account_photos();
    $key = str_value($_GET['key'] ?? '', 80);
    $slug = str_value($_GET['slug'] ?? '', 80);
    if ($key !== '') {
        $card = member_card_fetch_by_key($key);
        json_out(['card' => $card && !empty($card['visible']) ? member_card_public($card) : null]);
    }
    if ($slug !== '') {
        $card = member_card_fetch_by_slug($slug);
        json_out(['card' => $card && !empty($card['visible']) ? member_card_public($card) : null]);
    }
    /* Лёгкий список памятных SK-звёзд для заставки: только позывные,
       без фото и остальных полей карточки. */
    if (isset($_GET['sk'])) {
        $names = [];
        $stmt = db()->query('SELECT callsign FROM member_cards WHERE visible = 1 AND is_sk = 1 ORDER BY callsign ASC');
        foreach ($stmt->fetchAll() as $row) {
            $call = trim((string) ($row['callsign'] ?? ''));
            if ($call !== '') {
                $names[] = $call;
            }
        }
        json_out(['names' => $names, 'total' => count($names)]);
    }
    $stmt = db()->query('SELECT * FROM member_cards WHERE visible = 1 ORDER BY callsign ASC, name ASC');
    $cards = [];
    foreach ($stmt->fetchAll() as $row) {
        $cards[] = member_card_public($row);
    }
    /* Строки, удалённые администратором: базовый реестр лежит в статичном
       callsigns.js, поэтому клиенту нужно знать, какие базовые строки
       больше не показывать. */
    $removed = [];
    $hidden = db()->query("SELECT source_id FROM member_cards WHERE visible = 0 AND source_id <> ''");
    foreach ($hidden->fetchAll() as $row) {
        $removed[] = (string) $row['source_id'];
    }
    json_out(['cards' => $cards, 'removed' => $removed]);
}

require_method('POST');
$viewer = require_user();
$isAdmin = !empty($viewer['isAdmin']);
$canManage = $isAdmin || !empty($viewer['isCallsignsEditor']);
require_csrf();
$body = read_json_body();
$action = str_value($body['action'] ?? '', 20);
$key = str_value($body['key'] ?? '', 80);

if ($action === 'sync') {
    if (!$canManage) {
        fail('Синхронизирует карточки администратор клуба или редактор базы позывных.', 403);
    }
    $rows = $body['rows'] ?? [];
    if (!is_array($rows)) {
        fail('Не передан список позывных.', 422);
    }
    $created = member_cards_sync_registry($rows, 1200);
    json_out(['created' => $created]);
}

if ($action === 'save') {
    $details = member_card_payload($body);
    $error = member_card_details_error($details);
    if ($error !== '') {
        fail($error, 422);
    }
    $card = $key !== '' ? member_card_fetch_by_key($key) : null;
    if ($key !== '' && !$card) {
        fail('Карточка не найдена.', 404);
    }
    /* Участник меняет только свою карточку; новые создают администратор
       и редактор базы позывных. */
    if (!$canManage && (!$card || !member_card_owned_by($card, $viewer))) {
        fail($card ? 'Менять можно только свою карточку.' : 'Создать карточку может администратор клуба или редактор базы позывных.', 403);
    }
    if ($card && !$canManage) {
        /* Гражданский позывной, метку SK и отметки реестра меняет только
           администратор. */
        $details['callsign'] = (string) $card['callsign'];
        $details['isSk'] = !empty($card['is_sk']);
        $details['active'] = !empty($card['is_active']);
        $details['roundtable'] = (string) ($card['roundtable'] ?? '');
        $details['leader'] = !empty($card['is_leader']);
        $details['sourceId'] = (string) ($card['source_id'] ?? '');
    }
    /* Один человек — одна карточка. Если карточка этого человека уже есть
       (по позывному и имени, почте или радиопозывному), обновляем её,
       а не создаём дубль. */
    if (!$card) {
        $checks = [
            ['SELECT * FROM member_cards WHERE UPPER(callsign) = UPPER(?) AND name = ? LIMIT 1', [$details['callsign'], $details['name']]],
        ];
        if ($details['mail'] !== '') {
            $checks[] = ['SELECT * FROM member_cards WHERE LOWER(mail) = LOWER(?) LIMIT 1', [$details['mail']]];
        }
        if ($details['radio'] !== '') {
            $checks[] = ['SELECT * FROM member_cards WHERE UPPER(radio) = UPPER(?) LIMIT 1', [$details['radio']]];
        }
        foreach ($checks as $check) {
            $dupeStmt = db()->prepare($check[0]);
            $dupeStmt->execute($check[1]);
            $dupeRow = $dupeStmt->fetch() ?: null;
            if ($dupeRow) {
                $card = $dupeRow;
                break;
            }
        }
    }
    $stamp = now_utc();
    if ($card) {
        /* Дата регистрации в клубе — историческая запись. Пустое поле при
           правке других данных её не стирает; меняется она только явным
           вводом новой даты. */
        if (trim((string) $details['joinedAt']) === '') {
            $details['joinedAt'] = (string) ($card['joined_at'] ?? '');
        }
        $stmt = db()->prepare('UPDATE member_cards SET name = ?, callsign = ?, radio = ?, radio_prev = ?, joined_at = ?, position = ?, is_sk = ?, is_active = ?, roundtable = ?, is_leader = ?, mail = ?, socials = ?, bio = ?, visible = 1, updated_at = ? WHERE id = ?');
        $stmt->execute([
            $details['name'],
            $details['callsign'],
            $details['radio'],
            $details['radioPrev'],
            $details['joinedAt'],
            member_card_position_value($details['position']),
            $details['isSk'] ? 1 : 0,
            $details['active'] ? 1 : 0,
            $details['roundtable'],
            $details['leader'] ? 1 : 0,
            $details['mail'],
            member_card_socials_json($details),
            $details['bio'],
            $stamp,
            (int) $card['id'],
        ]);
        /* Старые карточки могли быть созданы до реестра: запоминаем
           источник строки, чтобы правки с разных устройств попадали в неё. */
        if ((string) ($card['source_id'] ?? '') === '' && $details['sourceId'] !== '') {
            $stmt = db()->prepare('UPDATE member_cards SET source_id = ? WHERE id = ?');
            $stmt->execute([$details['sourceId'], (int) $card['id']]);
        }
        $card = member_card_fetch((int) $card['id']);
    } else {
        $keyBase = member_card_key_base(['sign' => $details['callsign'], 'name' => $details['name']]);
        $newKey = member_card_unique($keyBase, 'card_key');
        $slug = member_card_unique($keyBase, 'slug');
        $folder = member_card_unique(member_card_folder_from_key($newKey), 'folder');
        $stmt = db()->prepare('INSERT INTO member_cards (card_key, slug, folder, source_id, name, callsign, radio, radio_prev, joined_at, position, is_sk, is_active, roundtable, is_leader, mail, socials, photo, bio, visible, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, \'\', ?, 1, ?, ?)');
        $stmt->execute([
            $newKey,
            $slug,
            $folder,
            $details['sourceId'],
            $details['name'],
            $details['callsign'],
            $details['radio'],
            $details['radioPrev'],
            $details['joinedAt'],
            member_card_position_value($details['position']),
            $details['isSk'] ? 1 : 0,
            $details['active'] ? 1 : 0,
            $details['roundtable'],
            $details['leader'] ? 1 : 0,
            $details['mail'],
            member_card_socials_json($details),
            $details['bio'],
            $stamp,
            $stamp,
        ]);
        $card = member_card_fetch_by_key($newKey);
    }
    if (!$card) {
        fail('Не удалось сохранить карточку.', 500);
    }
    member_card_write_page($card);
    /* Реестр — главный источник имени и позывного. Правка строки сразу
       обновляет учётную запись, поэтому чат, шапка и админка показывают
       то же, что и реестр, без ручной синхронизации. */
    member_cards_sync_user_account($card);
    /* Та же правка сразу обновляет визитку участника, если она есть. */
    user_cards_sync_member([
        'name' => $details['name'],
        'callsign' => $details['callsign'],
        'radio' => $details['radio'],
        'mail' => $details['mail'],
        'position' => $details['position'],
        'bio' => $details['bio'],
        'joinedAt' => $details['joinedAt'],
    ]);
    json_out(['card' => member_card_public($card), 'pageReady' => user_card_page_exists($card)]);
}

if ($action === 'syncAccounts') {
    if (!$canManage) {
        fail('Синхронизировать учётные записи может администратор или редактор реестра.', 403);
    }
    /* Приводим учётные записи к реестру: имя и позывной берутся из карточек. */
    $rows = db()->query('SELECT * FROM member_cards WHERE visible = 1')->fetchAll();
    $accounts = 0;
    foreach ($rows as $cardRow) {
        if (member_cards_sync_user_account($cardRow) > 0) {
            $accounts++;
        }
    }
    json_out(['cards' => count($rows), 'accounts' => $accounts]);
}

if ($action === 'removePhoto') {
    $card = $key !== '' ? member_card_fetch_by_key($key) : null;
    if (!$card) {
        fail('Карточка не найдена.', 404);
    }
    if (!$canManage && !member_card_owned_by($card, $viewer)) {
        fail('Убрать фото можно только у своей карточки.', 403);
    }
    $photo = ltrim((string) ($card['photo'] ?? ''), '/');
    if ($photo !== '' && strpos($photo, 'uploads/cards/') === 0) {
        $path = dirname(__DIR__) . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $photo);
        if (is_file($path)) {
            @unlink($path);
        }
    }
    $stmt = db()->prepare('UPDATE member_cards SET photo = \'\', updated_at = ? WHERE id = ?');
    $stmt->execute([now_utc(), (int) $card['id']]);
    $card = member_card_fetch((int) $card['id']) ?? $card;
    json_out(['card' => member_card_public($card)]);
}

if ($action === 'remove') {
    if (!$isAdmin) {
        fail('Карточку удаляет администратор клуба.', 403);
    }
    $card = $key !== '' ? member_card_fetch_by_key($key) : null;
    if (!$card) {
        fail('Карточка не найдена.', 404);
    }
    member_card_remove_storage($card);
    $stmt = db()->prepare('UPDATE member_cards SET visible = 0, updated_at = ? WHERE id = ?');
    $stmt->execute([now_utc(), (int) $card['id']]);
    json_out(['removed' => true]);
}

fail('Неизвестное действие.', 400);
