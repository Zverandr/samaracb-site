-- Схема базы данных сайта «Дивизион» (samaracb.ru).
-- Только структура: таблицы создаются пустыми, данных в дампе нет.
-- Кодировка utf8mb4, движок InnoDB. Импорт: mysql -u USER -p DB_NAME < api/schema.sql

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS=0;
SET SQL_MODE='NO_AUTO_VALUE_ON_ZERO';

DROP TABLE IF EXISTS `club_applications`;
CREATE TABLE `club_applications` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `callsign` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `email` varchar(190) COLLATE utf8mb4_unicode_ci NOT NULL,
  `city` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `about` varchar(600) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `status` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'pending',
  `ip` varchar(45) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `created_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `club_applications_email` (`email`),
  KEY `club_applications_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
DROP TABLE IF EXISTS `leaders_acks`;
CREATE TABLE `leaders_acks` (
  `topic_id` int unsigned NOT NULL,
  `user_id` int unsigned NOT NULL,
  `created_at` datetime NOT NULL,
  PRIMARY KEY (`topic_id`,`user_id`),
  KEY `leaders_acks_user` (`user_id`),
  CONSTRAINT `leaders_acks_topic` FOREIGN KEY (`topic_id`) REFERENCES `leaders_topics` (`id`) ON DELETE CASCADE,
  CONSTRAINT `leaders_acks_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
DROP TABLE IF EXISTS `leaders_comments`;
CREATE TABLE `leaders_comments` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `topic_id` int unsigned NOT NULL,
  `user_id` int unsigned NOT NULL,
  `body` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `leaders_comments_topic` (`topic_id`,`created_at`),
  KEY `leaders_comments_user` (`user_id`),
  CONSTRAINT `leaders_comments_topic` FOREIGN KEY (`topic_id`) REFERENCES `leaders_topics` (`id`) ON DELETE CASCADE,
  CONSTRAINT `leaders_comments_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
DROP TABLE IF EXISTS `leaders_topics`;
CREATE TABLE `leaders_topics` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `title` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `body` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `author_id` int unsigned NOT NULL,
  `status` enum('open','closed') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'open',
  `closed_at` datetime DEFAULT NULL,
  `closed_by` int unsigned DEFAULT NULL,
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `leaders_topics_status` (`status`,`created_at`),
  KEY `leaders_topics_author` (`author_id`),
  KEY `leaders_topics_closed_by` (`closed_by`),
  CONSTRAINT `leaders_topics_author` FOREIGN KEY (`author_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `leaders_topics_closed_by` FOREIGN KEY (`closed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
DROP TABLE IF EXISTS `leaders_votes`;
CREATE TABLE `leaders_votes` (
  `topic_id` int unsigned NOT NULL,
  `user_id` int unsigned NOT NULL,
  `choice` enum('for','against','abstain','discuss') COLLATE utf8mb4_unicode_ci NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`topic_id`,`user_id`),
  KEY `leaders_votes_user` (`user_id`),
  CONSTRAINT `leaders_votes_topic` FOREIGN KEY (`topic_id`) REFERENCES `leaders_topics` (`id`) ON DELETE CASCADE,
  CONSTRAINT `leaders_votes_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
DROP TABLE IF EXISTS `login_attempts`;
CREATE TABLE `login_attempts` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `email` varchar(190) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ip` varchar(45) COLLATE utf8mb4_unicode_ci NOT NULL,
  `attempted_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `login_attempts_lookup` (`email`,`ip`,`attempted_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
DROP TABLE IF EXISTS `login_ip_blocks`;
CREATE TABLE `login_ip_blocks` (
  `ip` varchar(45) COLLATE utf8mb4_unicode_ci NOT NULL,
  `blocked_until` datetime NOT NULL,
  `strikes` tinyint unsigned NOT NULL DEFAULT '1',
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`ip`),
  KEY `login_ip_blocks_until` (`blocked_until`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
DROP TABLE IF EXISTS `member_cards`;
CREATE TABLE `member_cards` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `card_key` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `slug` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `folder` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `source_id` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `name` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `callsign` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `radio` varchar(24) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `radio_prev` varchar(24) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `joined_at` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `position` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `is_sk` tinyint(1) NOT NULL DEFAULT '0',
  `mail` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `socials` text COLLATE utf8mb4_unicode_ci,
  `photo` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `bio` varchar(600) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `visible` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT '0',
  `roundtable` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `is_leader` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  UNIQUE KEY `member_cards_key` (`card_key`),
  UNIQUE KEY `member_cards_slug` (`slug`),
  UNIQUE KEY `member_cards_folder` (`folder`),
  UNIQUE KEY `uniq_member_key` (`card_key`),
  UNIQUE KEY `uniq_member_person` (`callsign`,`name`),
  KEY `member_cards_source` (`source_id`),
  KEY `member_cards_visible` (`visible`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
DROP TABLE IF EXISTS `news_likes`;
CREATE TABLE `news_likes` (
  `article_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` int unsigned NOT NULL,
  `created_at` datetime NOT NULL,
  PRIMARY KEY (`article_id`,`user_id`),
  KEY `news_likes_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
DROP TABLE IF EXISTS `news_records`;
CREATE TABLE `news_records` (
  `id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `payload` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `is_base` tinyint(1) NOT NULL DEFAULT '0',
  `is_removed` tinyint(1) NOT NULL DEFAULT '0',
  `created_by` int unsigned DEFAULT NULL,
  `updated_by` int unsigned DEFAULT NULL,
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `news_records_base` (`is_base`,`is_removed`),
  KEY `news_records_created_by` (`created_by`),
  KEY `news_records_updated_by` (`updated_by`),
  CONSTRAINT `news_records_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `news_records_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
DROP TABLE IF EXISTS `remember_tokens`;
CREATE TABLE `remember_tokens` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int unsigned NOT NULL,
  `token_hash` char(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `expires_at` datetime NOT NULL,
  `created_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `remember_tokens_hash` (`token_hash`),
  KEY `remember_tokens_user` (`user_id`),
  CONSTRAINT `remember_tokens_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
DROP TABLE IF EXISTS `site_geo_cache`;
CREATE TABLE `site_geo_cache` (
  `ip` varchar(45) COLLATE utf8mb4_unicode_ci NOT NULL,
  `city` varchar(96) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `region` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `country` varchar(96) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `country_code` char(2) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`ip`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
DROP TABLE IF EXISTS `site_guest_presence`;
CREATE TABLE `site_guest_presence` (
  `guest_key` char(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `last_seen` datetime NOT NULL,
  PRIMARY KEY (`guest_key`),
  KEY `site_guest_last` (`last_seen`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
DROP TABLE IF EXISTS `site_presence`;
CREATE TABLE `site_presence` (
  `user_id` int unsigned NOT NULL,
  `email` varchar(190) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `callsign` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `name` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `last_seen` datetime NOT NULL,
  `seen_date` date NOT NULL,
  PRIMARY KEY (`user_id`),
  KEY `site_presence_seen` (`seen_date`),
  KEY `site_presence_last` (`last_seen`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
DROP TABLE IF EXISTS `site_visit_cities`;
CREATE TABLE `site_visit_cities` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `city` varchar(96) COLLATE utf8mb4_unicode_ci NOT NULL,
  `region` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `country` varchar(96) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `country_code` char(2) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `visitors` bigint unsigned NOT NULL DEFAULT '0',
  `first_seen` date NOT NULL,
  `last_seen` date NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `site_visit_cities_key` (`city`,`region`,`country_code`),
  KEY `site_visit_cities_visitors` (`visitors`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
DROP TABLE IF EXISTS `site_visits`;
CREATE TABLE `site_visits` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `visit_date` date NOT NULL,
  `ip` varchar(45) COLLATE utf8mb4_unicode_ci NOT NULL,
  `visitor_hash` char(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_agent` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `created_at` datetime NOT NULL,
  `city` varchar(96) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `region` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `country` varchar(96) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `country_code` char(2) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  PRIMARY KEY (`id`),
  UNIQUE KEY `site_visits_day_guest` (`visit_date`,`visitor_hash`),
  KEY `site_visits_date` (`visit_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
DROP TABLE IF EXISTS `user_cards`;
CREATE TABLE `user_cards` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int unsigned NOT NULL,
  `email` varchar(190) COLLATE utf8mb4_unicode_ci NOT NULL,
  `slug` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `folder` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `name` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `callsign` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `radio` varchar(24) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `mail` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `position` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `joined_at` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `photo` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `bio` varchar(600) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `contacts` text COLLATE utf8mb4_unicode_ci,
  `visibility` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'members',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `user_cards_user` (`user_id`),
  UNIQUE KEY `user_cards_email` (`email`),
  UNIQUE KEY `user_cards_slug` (`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
DROP TABLE IF EXISTS `users`;
CREATE TABLE `users` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `callsign` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `email` varchar(190) COLLATE utf8mb4_unicode_ci NOT NULL,
  `login` varchar(190) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `password_hash` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `role` enum('admin','member','site') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'member',
  `is_leader` tinyint(1) NOT NULL DEFAULT '0',
  `is_editor` tinyint(1) NOT NULL DEFAULT '0',
  `is_callsigns_editor` tinyint(1) NOT NULL DEFAULT '0',
  `is_extended` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  `theme` varchar(8) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `radio_volume` tinyint unsigned DEFAULT NULL,
  `radio_channel` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  PRIMARY KEY (`id`),
  UNIQUE KEY `users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS=1;
