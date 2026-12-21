 
(function () {
  'use strict';

  const categories = {
    efir: { label: 'Эфир' },
    events: { label: 'Встречи' },
    club: { label: 'Клуб' },
    reports: { label: 'Отчёты' },
    video: { label: 'Видео' }
  };

   
  const VK_DUPLICATES = [
    'vk-15853',
    'vk-15849',
    'vk-15841',
    'vk-15840',
    'vk-15828'
  ];

   
  const VK_HIDDEN = [
    'vk-15667'
  ];

  const vkNews = (window.VK_NEWS || []).filter(function (item) {
    return VK_DUPLICATES.indexOf(item.id) === -1 && VK_HIDDEN.indexOf(item.id) === -1;
  });

  const news = (window.ARCHIVE_NEWS || []).concat(window.VIDEO_NEWS || []).concat(vkNews).concat(window.WP_NEWS || []);

  news.sort(function (a, b) {
    return String(b.date).localeCompare(String(a.date));
  });

  const events = [
    {
      id: 'ev-round-table',
      day: '24',
      month: 'ноя',
      weekday: 'вторник',
      title: 'Круглый стол на R3 или R6',
      description: 'Зимняя эксплуатация техники: что взять с собой в выезд и как подготовить станцию к холодам.',
      time: '20:00',
      place: 'В эфире · R3 или R6',
      type: 'online',
      typeLabel: 'Онлайн',
      note: 'Свободный доступ'
    },
    {
      id: 'ev-birthday',
      day: '28',
      month: 'ноя',
      weekday: 'суббота',
      title: 'День именинника в ДОСААФ',
      description: 'Тёплая встреча для ноябрьских именинников и всех, кто соскучился по живому общению.',
      time: '19:00',
      place: 'Самара, Аэродромная, 40а, каб. 309',
      type: 'offline',
      typeLabel: 'Офлайн',
      note: 'Приходите с хорошим настроением'
    },
    {
      id: 'ev-station',
      day: '05',
      month: 'дек',
      weekday: 'суббота',
      title: 'Выезд на коллективную радиостанцию',
      description: 'Продолжение знакомства с «СЭК им. Мачнева»: практика в эфире и работа с наставником.',
      time: '10:00',
      place: 'СЭК им. Мачнева · сбор у входа',
      type: 'offline',
      typeLabel: 'Офлайн',
      note: 'Осталось 12 мест'
    }
  ];

  window.DIVIZION = {
    categories: categories,
    news: news,
    events: events
  };
})();
