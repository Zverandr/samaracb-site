<?php
/* Фото визитки и аватарка: центр-кроп 200×200, JPEG не больше 150 КБ.
   Своё фото меняет владелец, чужое — администратор. */
declare(strict_types=1);

require __DIR__ . '/bootstrap.php';

user_cards_ensure_table();
require_method('POST');
$viewer = require_user();
require_csrf();

$email = normalize_email(str_value($_POST['email'] ?? '', 190));
if ($email === '') {
    fail('Не указан пользователь.', 422);
}
$card = user_card_fetch_by_email($email);
if (!$card) {
    $stmt = db()->prepare('SELECT * FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    $user = $stmt->fetch();
    $card = $user ? user_card_sync($user) : null;
}
if (!$card) {
    fail('Пользователь не найден.', 404);
}
$isOwner = normalize_email((string) $viewer['email']) === $email;
if (!$isOwner && empty($viewer['isAdmin'])) {
    fail('Недостаточно прав для этой визитки.', 403);
}
if (!isset($_FILES['photo']) || !is_array($_FILES['photo'])) {
    fail('Фото не загружено.', 422);
}
$file = $_FILES['photo'];
if ((int) ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
    fail('Не удалось загрузить фото. Попробуйте ещё раз.', 422);
}
$tmp = (string) ($file['tmp_name'] ?? '');
$size = (int) ($file['size'] ?? 0);
if ($tmp === '' || !is_uploaded_file($tmp)) {
    fail('Фото не загружено.', 422);
}
if ($size <= 0 || $size > 12 * 1024 * 1024) {
    fail('Исходное фото должно быть не больше 12 МБ.', 422);
}

$info = @getimagesize($tmp);
if (!$info || empty($info[0]) || empty($info[1])) {
    fail('Подойдёт изображение: JPEG, PNG или WebP.', 422);
}
$width = (int) $info[0];
$height = (int) $info[1];
$mime = (string) ($info['mime'] ?? '');
if (!in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true)) {
    fail('Подойдёт изображение: JPEG, PNG или WebP.', 422);
}
if ($width * $height > 40000000) {
    fail('Слишком большое изображение. Уменьшите его и попробуйте снова.', 422);
}

$dir = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'uploads' . DIRECTORY_SEPARATOR . 'cards';
if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
    fail('Не удалось подготовить папку для фото. Сообщите администратору.', 500);
}
$filename = 'card-' . (int) $card['user_id'] . '.jpg';
$path = $dir . DIRECTORY_SEPARATOR . $filename;

if (!function_exists('imagecreatetruecolor')) {
    /* Без GD принимаем только готовый JPEG 200×200 в пределах лимита. */
    if ($mime !== 'image/jpeg' || $width !== 200 || $height !== 200 || $size > 150 * 1024) {
        fail('На сервере не установлено расширение GD. Загрузите JPEG ровно 200×200 до 150 КБ.', 422);
    }
    if (!@move_uploaded_file($tmp, $path)) {
        fail('Не удалось сохранить фото. Сообщите администратору.', 500);
    }
} else {
    $source = @imagecreatefromstring((string) file_get_contents($tmp));
    if (!$source) {
        fail('Не удалось прочитать изображение.', 422);
    }

    /* Поворачиваем по EXIF, чтобы портреты не лежали на боку. */
    if (function_exists('exif_read_data')) {
        $exif = @exif_read_data($tmp);
        $orientation = (int) ($exif['Orientation'] ?? 0);
        if ($orientation === 3 || $orientation === 6 || $orientation === 8) {
            $angle = $orientation === 3 ? 180 : ($orientation === 6 ? -90 : 90);
            $rotated = @imagerotate($source, $angle, 0);
            if ($rotated) {
                imagedestroy($source);
                $source = $rotated;
            }
        }
    }

    $srcWidth = imagesx($source);
    $srcHeight = imagesy($source);
    $side = min($srcWidth, $srcHeight);
    $sx = (int) round(($srcWidth - $side) / 2);
    $sy = (int) round(($srcHeight - $side) / 2);

    $canvas = imagecreatetruecolor(200, 200);
    $white = imagecolorallocate($canvas, 242, 244, 247);
    imagefilledrectangle($canvas, 0, 0, 200, 200, $white);
    imagecopyresampled($canvas, $source, 0, 0, $sx, $sy, 200, 200, $side, $side);
    imagedestroy($source);

    $written = false;
    foreach ([90, 86, 82, 78, 74, 70, 65, 60, 55, 50, 45, 40, 35] as $quality) {
        ob_start();
        imagejpeg($canvas, null, $quality);
        $data = (string) ob_get_clean();
        if ($data !== '' && strlen($data) <= 150 * 1024) {
            $written = @file_put_contents($path, $data, LOCK_EX) !== false;
            break;
        }
    }
    imagedestroy($canvas);
    if (!$written) {
        fail('Не удалось уложить фото в 150 КБ. Выберите изображение попроще.', 422);
    }
}

$relative = 'uploads/cards/' . $filename;
$stmt = db()->prepare('UPDATE user_cards SET photo = ?, updated_at = ? WHERE user_id = ?');
$stmt->execute([$relative, now_utc(), (int) $card['user_id']]);
member_cards_sync_account_photos();
$card = user_card_fetch((int) $card['user_id']) ?? $card;
json_out(['card' => user_card_public($card)]);
