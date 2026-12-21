<?php
/* Загрузка фотографий и вложений новостей на сервер. */
declare(strict_types=1);

require __DIR__ . '/bootstrap.php';

$user = require_editor();
require_method('POST');
require_csrf();

if (!isset($_FILES['file'])) {
    $length = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
    if ($length > 0) {
        fail('Сервер не принял файл: возможно, он больше лимита хостинга (upload_max_filesize / post_max_size).', 413);
    }
    fail('Файл не выбран.', 422);
}

$file = $_FILES['file'];
if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
    $messages = [
        UPLOAD_ERR_INI_SIZE => 'Файл больше лимита upload_max_filesize на сервере.',
        UPLOAD_ERR_FORM_SIZE => 'Файл больше разрешённого размера.',
        UPLOAD_ERR_PARTIAL => 'Файл загрузился не полностью. Попробуйте снова.',
        UPLOAD_ERR_NO_FILE => 'Файл не выбран.',
        UPLOAD_ERR_NO_TMP_DIR => 'На сервере нет временной папки для загрузок.',
        UPLOAD_ERR_CANT_WRITE => 'Сервер не смог записать файл на диск.',
        UPLOAD_ERR_EXTENSION => 'Загрузка остановлена расширением PHP.',
    ];
    fail($messages[(int) ($file['error'] ?? UPLOAD_ERR_NO_FILE)] ?? 'Не удалось загрузить файл.', 422);
}

$name = str_value($file['name'] ?? 'file', 200);
$size = (int) ($file['size'] ?? 0);
$tmp = (string) ($file['tmp_name'] ?? '');
$extension = strtolower(pathinfo($name, PATHINFO_EXTENSION));
$config = app_config()['uploads'] ?? [];

$finfo = new finfo(FILEINFO_MIME_TYPE);
$mime = $finfo->file($tmp) ?: 'application/octet-stream';

$imageTypes = [
    'image/jpeg' => 'jpg',
    'image/png' => 'png',
    'image/webp' => 'webp',
    'image/gif' => 'gif',
];
$audioExt = ['mp3', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'wav', 'flac', 'weba'];
$videoExt = ['mp4', 'm4v', 'webm', 'ogv', 'mov', 'mkv'];
$audioMime = ['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/wav', 'audio/x-wav', 'audio/flac', 'audio/webm', 'application/ogg'];
$videoMime = ['video/mp4', 'video/webm', 'video/ogg', 'video/quicktime', 'video/x-matroska', 'application/octet-stream'];

$kind = '';
$destExt = '';
$maxBytes = 0;

if (isset($imageTypes[$mime])) {
    $kind = 'image';
    $destExt = $imageTypes[$mime];
    $maxBytes = (int) ($config['max_image_bytes'] ?? 12 * 1024 * 1024);
} elseif ($mime === 'application/pdf' || $extension === 'pdf') {
    if ($mime !== 'application/pdf') {
        fail('Файл не похож на PDF.', 422);
    }
    $kind = 'pdf';
    $destExt = 'pdf';
    $maxBytes = (int) ($config['max_pdf_bytes'] ?? 25 * 1024 * 1024);
} elseif (in_array($extension, $audioExt, true) || in_array($mime, $audioMime, true)) {
    $kind = 'audio';
    $destExt = in_array($extension, $audioExt, true) ? $extension : 'mp3';
    $maxBytes = (int) ($config['max_audio_bytes'] ?? 100 * 1024 * 1024);
} elseif (in_array($extension, $videoExt, true) || in_array($mime, $videoMime, true)) {
    $kind = 'video';
    $destExt = in_array($extension, $videoExt, true) ? $extension : 'mp4';
    $maxBytes = (int) ($config['max_video_bytes'] ?? 100 * 1024 * 1024);
} else {
    fail('Подойдут фотографии JPEG, PNG, WebP, GIF, аудио, видео или PDF.', 422);
}

if ($size <= 0) {
    fail('Файл пустой.', 422);
}
if ($size > $maxBytes) {
    fail('Файл больше ' . round($maxBytes / 1024 / 1024) . ' МБ.', 413);
}

/* Фото и вложения новости складываем в отдельную папку внутри content.
   Клиент присылает уже выбранную папку (при правке новости) либо заголовок,
   из которого папка получает имя. */
$requested = news_folder_clean($_POST['folder'] ?? '');
if ($requested !== '' && !news_folder_reserved($requested)) {
    $folder = $requested;
} else {
    $title = trim((string) ($_POST['title'] ?? ''));
    $folder = news_folder_unique(news_folder_base($title));
}
if (!news_folder_ensure($folder)) {
    fail('Не удалось создать папку новости в content. Проверьте права на папку content.', 500);
}

$targetDir = news_folder_dir($folder);
$baseName = bin2hex(random_bytes(8));
$fileName = $baseName . '.' . $destExt;
$target = $targetDir . '/' . $fileName;
if (!move_uploaded_file($tmp, $target)) {
    fail('Не удалось сохранить файл на сервере.', 500);
}
@chmod($target, 0644);

$url = news_folder_url($folder, $fileName);
$type = $kind === 'image' ? $mime : ($kind === 'pdf' ? 'application/pdf' : $mime);

json_out([
    'id' => 'file-' . $baseName,
    'name' => $name,
    'type' => $type,
    'size' => $size,
    'kind' => $kind,
    'folder' => $folder,
    'url' => $url,
], 201);
