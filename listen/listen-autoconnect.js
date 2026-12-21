// Автоматический вход в канал «Весь_Эфир» после загрузки mumble-web.
// Клиент открывается без диалогов: логин уже передан в URL, остаётся нажать
// «Join Conference» и войти в нужный канал двойным щелчком.
(function () {
  'use strict';

  var info = window.__dvzListen || {};
  var channelName = info.channel || 'Весь_Эфир';
  var guest = info.guest || 'web01';

  var started = false;
  var joined = false;
  var connectedPosted = false;
  var connectingPosted = false;
  var joinSeen = false;
  var errorReported = false;
  var pollTimer = 0;
  var missCount = 0;
  var unlockButton = null;

  function post(status, extra) {
    var payload = {
      source: 'dvz-listen',
      status: status,
      guest: guest,
      channel: channelName
    };

    if (extra) {
      Object.keys(extra).forEach(function (key) {
        payload[key] = extra[key];
      });
    }

    try {
      window.parent.postMessage(payload, '*');
    } catch (error) {
      /* родительское окно уже закрыто */
    }
  }

  function isVisible(element) {
    return Boolean(element && (element.offsetWidth || element.offsetHeight || element.getClientRects().length));
  }

  function findJoinButton() {
    return document.querySelector('.join-dialog .dialog-submit') ||
      document.querySelector('input[value="Join Conference"]');
  }

  function visibleDialog(selector) {
    var dialog = document.querySelector(selector);
    if (!dialog) return false;
    if (dialog.style.display === 'none') return false;
    return Boolean(dialog.offsetWidth || dialog.offsetHeight || dialog.getClientRects().length);
  }

  function joinPending() {
    // В теме сайта диалог входа скрыт через CSS, поэтому размеры элемента
    // проверить нельзя — ориентируемся на состояние Knockout-модели.
    if (window.mumbleUi && window.mumbleUi.connectDialog &&
        typeof window.mumbleUi.connectDialog.visible === 'function') {
      return window.mumbleUi.connectDialog.visible();
    }

    return Boolean(findJoinButton()) && !document.querySelector('.channel-root');
  }

  function findChannel() {
    var channels = document.querySelectorAll('.channel');

    for (var i = 0; i < channels.length; i += 1) {
      var label = channels[i].querySelector('.channel-name');
      if (label && label.textContent.indexOf(channelName) !== -1) return channels[i];
    }

    return null;
  }

  function expandBranches() {
    var branches = document.querySelectorAll('.branch-closed');

    for (var i = 0; i < branches.length; i += 1) {
      if (!isVisible(branches[i])) continue;
      try {
        branches[i].click();
      } catch (error) {
        /* ветка могла исчезнуть после перерисовки */
      }
    }
  }

  function clickJoin() {
    var button = findJoinButton();
    if (!button) return false;

    if (!connectingPosted) {
      connectingPosted = true;
      post('connecting');
    }

    try {
      button.click();
    } catch (error) {
      var form = button.form;
      if (form) {
        try {
          form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        } catch (submitError) {
          /* диалог сам покажет ошибку */
        }
      }
    }

    return true;
  }

  function markJoined() {
    if (joined) return;

    joined = true;
    clearInterval(pollTimer);
    post('joined');
    window.setTimeout(checkAudio, 900);
  }

  function enterChannel() {
    if (joined) return;

    var channel = findChannel();
    if (!channel) {
      expandBranches();
      return;
    }

    var rect = channel.getBoundingClientRect();
    if (!rect.width && !rect.height) {
      expandBranches();
      return;
    }

    try {
      channel.dispatchEvent(new MouseEvent('dblclick', {
        bubbles: true,
        cancelable: true,
        view: window
      }));
    } catch (error) {
      var fallback = document.createEvent('MouseEvents');
      fallback.initMouseEvent('dblclick', true, true, window, 0, 0, 0, 0, 0,
        false, false, false, false, 0, null);
      channel.dispatchEvent(fallback);
    }

    window.setTimeout(function () {
      if (joined) return;

      var current = findChannel();
      if (current && current.classList.contains('currentChannel')) {
        markJoined();
        return;
      }

      enterChannel.attempts = (enterChannel.attempts || 0) + 1;
      if (enterChannel.attempts < 8) enterChannel();
    }, 650);
  }

  function showUnlock() {
    if (unlockButton) return;

    unlockButton = document.createElement('button');
    unlockButton.type = 'button';
    unlockButton.className = 'listen-unlock';
    unlockButton.textContent = 'Включить звук';
    unlockButton.addEventListener('click', function () {
      window.__dvzResumeAudio();
      removeUnlock();
      post('audio-on');
    });

    document.body.appendChild(unlockButton);
  }

  function removeUnlock() {
    if (!unlockButton) return;
    unlockButton.remove();
    unlockButton = null;
  }

  function checkAudio() {
    var contexts = window.__dvzAudioContexts || [];
    var suspended = contexts.some(function (context) {
      return context && context.state === 'suspended';
    });

    if (!suspended) {
      removeUnlock();
      return;
    }

    showUnlock();
    post('needs-gesture');
  }

  function checkError() {
    if (errorReported) return;

    var dialog = document.querySelector('.error-dialog');
    if (!dialog) return;

    var reason = dialog.querySelector('.connect-error-reason');
    var text = (reason && reason.textContent ? reason.textContent : dialog.textContent || '').trim();
    if (!text) return;

    // Knockout скрывает диалог через inline display: none.
    if (dialog.style.display === 'none') return;

    errorReported = true;
    clearInterval(pollTimer);
    post('error', { message: text });
  }

  function poll() {
    if (joined) return;

    checkError();
    if (joined || errorReported) return;

    if (!started) {
      // Кликаем по кнопке входа, пока диалог не закроется. Повтор нужен,
      // если первый клик пришёлся до привязки обработчиков Knockout.
      if (joinPending()) {
        joinSeen = true;
        clickJoin();
        return;
      }

      if (joinSeen || visibleDialog('.connect-dialog') || document.querySelector('.channel-root')) {
        started = true;
        if (!connectingPosted) {
          connectingPosted = true;
          post('connecting');
        }
      }

      return;
    }

    if (document.querySelector('.channel-root .channel')) {
      if (!connectedPosted) {
        connectedPosted = true;
        post('connected');
      }
      enterChannel();
    }
  }

  function startDisconnectWatch() {
    window.setInterval(function () {
      if (!joined) return;

      if (document.querySelector('.channel-root .channel')) {
        missCount = 0;
        return;
      }

      missCount += 1;
      if (missCount < 3) return;

      joined = false;
      post('disconnected');
    }, 2000);
  }

  function start() {
    post('ready');
    pollTimer = window.setInterval(poll, 250);

    // Отдельного таймаута загрузки нет: страница сама покажет ошибку и кнопку
    // «Повторить», если клиент не успел подключиться за отведённое время.

    startDisconnectWatch();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
}());
