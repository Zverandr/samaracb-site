 
(function () {
  'use strict';

  var host = window.location.hostname;
  var isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';

  window.DIVIZION_LISTEN = {
    channel: 'Весь_Эфир',
    guestPrefix: 'web',
    guestDigits: 2,
    gateway: {
       
      host: isLocal ? '127.0.0.1' : 'mumble.samaracb.ru',
      port: isLocal ? 64737 : 443
    },
    radio: {
      host: 'srvzvr.ru',
      port: 64739,
       
      secure: true,
      channels: [
        { name: '3_Repiter', label: 'R3', short: 'R3', hint: 'Репитер 3' },
        { name: '6_Repiter', label: 'R6', short: 'R6', hint: 'Репитер 6' },
        { name: '9ка Самара', label: '9-ка', short: '9-ка', hint: 'Девятка' },
        { name: 'Весь_Эфир', label: 'Весь эфир', short: 'Весь', hint: 'Общий канал' }
      ]
    },
    mumble: {
      host: 'm.samarasdr.com',
      port: 64738
    },
    divizionStream: {
      direct: 'http://srvzvr.ru:8000/stream.mp3',
      secure: 'https://srvzvr.ru:64739/icecast/stream.mp3',
      statusDirect: 'http://srvzvr.ru:8000/api/status',
      statusSecure: 'https://srvzvr.ru:64739/icecast/api/status'
    },
    downloadUrl: 'https://www.mumble.info/downloads/',
     
    webAppUrl: 'https://srvzvr.ru:64739/index.html?mini=1',
     
    connectTimeout: 60000
  };
}());
