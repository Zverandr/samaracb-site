<?php
/* Скопируйте этот файл в config.php и укажите данные базы MySQL с хостинга. */
return [
    'db' => [
        'host' => 'localhost',
        /* Порт MySQL. Если хостинг выдал нестандартный (например, 3307), укажите его; иначе оставьте 0. */
        'port' => 0,
        'name' => 'divizion63',
        'user' => 'divizion63',
        'password' => '',
        'charset' => 'utf8mb4',
    ],
    /* Самостоятельная регистрация участников отключена: аккаунты создаёт администратор. */
    'allow_registration' => false,
    /* Почтовый робот для писем с новыми паролями. Укажите ящик и пароль. */
    'mail' => [
        'host' => 'smtp.timeweb.ru',
        'port' => 587,
        'secure' => 'tls',
        'user' => 'robot@example.ru',
        'password' => '',
        'from' => 'robot@example.ru',
        'from_name' => 'Дивизион',
        'timeout' => 20,
    ],
    /* Папка для загруженных фотографий, аудио, видео и PDF. */
    'uploads' => [
        'dir' => dirname(__DIR__) . '/uploads',
        'url' => 'uploads',
        'max_image_bytes' => 12 * 1024 * 1024,
        'max_audio_bytes' => 100 * 1024 * 1024,
        'max_pdf_bytes' => 25 * 1024 * 1024,
        'max_video_bytes' => 100 * 1024 * 1024,
    ],
];
