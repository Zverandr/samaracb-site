// Настройки встроенного клиента Mumble для сайта «Дивизион».
// Логин, адрес шлюза и канал приходят из js/listen-config.js через параметры URL.
(function () {
  'use strict';

  var config = window.mumbleWebConfig;
  if (!config) return;

  config.defaults.joinDialog = true;
  config.defaults.theme = 'MetroMumbleLight';
  config.defaults.username = 'web01';
  config.defaults.password = '';
  config.defaults.token = '';
  config.defaults.avatarurl = '';

  config.settings.showAvatars = 'never';
  config.settings.voiceMode = 'ptt';
  config.settings.userCountInChannelName = true;
}());
