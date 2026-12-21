

(function () {
  'use strict';

  function ready(callback) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', callback);
    } else {
      callback();
    }
  }

  function setHidden(element, hidden) {
    if (element) element.hidden = Boolean(hidden);
  }

  function setError(element, message) {
    if (!element) return;
    element.textContent = message || '';
    element.hidden = !message;
  }

   
  if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('chat/sw.js').catch(function () {
         
      });
    });
  }

  ready(function () {
    var Store = window.DivizionStore;
    var Chat = window.DivizionChat;
    if (!Store) return;

    var loginWrap = document.getElementById('chat-login');
    var loginForm = document.getElementById('chat-login-form');
    var loginInput = document.getElementById('chat-login-user');
    var passwordInput = document.getElementById('chat-login-pass');
    var loginButton = document.getElementById('chat-login-submit');
    var loginError = document.getElementById('chat-login-error');
    var rememberInput = loginForm ? loginForm.querySelector('input[name="remember"]') : null;
    var logoutButton = document.getElementById('chat-logout');
    var settingsPanel = document.getElementById('chat-settings');
    var settingsButtons = Array.prototype.slice.call(document.querySelectorAll('[data-chat-settings]'));

    /* Открыто только одно меню за раз: сообщаем остальным модулям
       (смайлики, реакции, эфир), что открылись настройки. */
    var MENU_EVENT = 'dvz-menu-open';
    function announceMenu(name) {
      try {
        document.dispatchEvent(new CustomEvent(MENU_EVENT, { detail: { menu: name } }));
      } catch (error) {
        var event = document.createEvent('CustomEvent');
        event.initCustomEvent(MENU_EVENT, false, false, { menu: name });
        document.dispatchEvent(event);
      }
    }

    function setSettingsOpen(open) {
      if (!settingsPanel) return;
      if (open) announceMenu('chat-settings');
      settingsPanel.hidden = !open;
      settingsButtons.forEach(function (button) {
        button.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      if (open) placeSettingsPanel();
    }

    /* Меню настроек открывается из карточки участника — ставим его прямо
       под шестерёнкой, рядом с кнопкой. */
    function placeSettingsPanel() {
      if (!settingsPanel || settingsPanel.hidden) return;
      var gear = document.querySelector('.chat-me-settings');
      if (!gear) return;
      var rect = gear.getBoundingClientRect();
      var panelW = settingsPanel.offsetWidth || 280;
      var top = Math.max(8, Math.round(rect.bottom + 8));
      settingsPanel.style.position = 'fixed';
      settingsPanel.style.top = top + 'px';
      if (window.innerWidth <= 760) {
        settingsPanel.style.left = '8px';
        settingsPanel.style.right = '8px';
        settingsPanel.style.width = 'auto';
        settingsPanel.style.maxHeight = Math.max(200, window.innerHeight - top - 8) + 'px';
        return;
      }
      var left = Math.max(8, Math.min(Math.round(rect.right - panelW), window.innerWidth - panelW - 8));
      settingsPanel.style.left = left + 'px';
      settingsPanel.style.right = 'auto';
      settingsPanel.style.width = panelW + 'px';
      settingsPanel.style.maxHeight = Math.max(200, window.innerHeight - top - 8) + 'px';
    }

    settingsButtons.forEach(function (button) {
      button.addEventListener('click', function (event) {
        event.stopPropagation();
        setSettingsOpen(settingsPanel ? settingsPanel.hidden : false);
      });
    });

    function applyUserPrefs(user) {
      if (!user) return;
      if (Chat && Chat.setTheme && (user.theme === 'dark' || user.theme === 'light')) {
        Chat.setTheme(user.theme);
      }
      if (Chat && Chat.setChatBg) {
        Chat.setChatBg(['default', 'light', 'mist', 'gray', 'dark', 'graphite', 'black'].indexOf(user.chatBg) !== -1
          ? user.chatBg : 'default');
      }
      if (Chat && Chat.setChatScale) {
        Chat.setChatScale(['100', '120', '140'].indexOf(String(user.chatScale)) !== -1
          ? String(user.chatScale) : '100');
      }
      if (window.__dvzChatRadio && typeof window.__dvzChatRadio.applyPrefs === 'function') {
        window.__dvzChatRadio.applyPrefs({
          volume: user.radioVolume,
          channel: user.radioChannel
        });
      }
    }

    function showLogin() {
      setHidden(loginWrap, false);
      setHidden(document.getElementById('chat-modal'), true);
      setSettingsOpen(false);
      if (logoutButton) logoutButton.hidden = true;
      try { if (loginInput) loginInput.focus(); } catch (error) {   }
    }

    function showChat(user) {
      setHidden(loginWrap, true);
      setError(loginError, '');
      setSettingsOpen(false);
      if (logoutButton) logoutButton.hidden = false;
      applyUserPrefs(user);
      if (Chat && Chat.open) Chat.open();
    }

    if (loginForm) {
      loginForm.addEventListener('submit', function (event) {
        event.preventDefault();
        if (!loginInput || !passwordInput || loginButton.dataset.busy === '1') return;
        var login = String(loginInput.value || '').trim();
        var password = String(passwordInput.value || '');
        if (login === '' || password === '') {
          setError(loginError, 'Укажите логин и пароль.');
          return;
        }
        loginButton.dataset.busy = '1';
        loginButton.disabled = true;
        loginButton.textContent = 'Входим…';
        setError(loginError, '');
        Store.login(login, password, rememberInput ? rememberInput.checked : true).then(function (user) {
          if (!user) throw new Error('Не удалось войти. Проверьте логин и пароль.');
          if (passwordInput) passwordInput.value = '';
          showChat(user);
        }).catch(function (error) {
          setError(loginError, error && error.message ? String(error.message) : 'Неверный логин или пароль.');
          if (passwordInput) {
            passwordInput.select();
          }
        }).finally(function () {
          loginButton.dataset.busy = '0';
          loginButton.disabled = false;
          loginButton.textContent = 'Войти';
        });
      });
    }

    if (logoutButton) {
      logoutButton.addEventListener('click', function () {
        if (logoutButton.dataset.busy === '1') return;
        logoutButton.dataset.busy = '1';
        logoutButton.disabled = true;
        if (Chat && Chat.close) Chat.close();
        

        var Api = window.DivizionApi;
        if (Api && Api.isOnline && Api.isOnline() && Api.post) {
          Api.post('api/session.php', { action: 'logout' }).catch(function () {
             
          }).then(function () {
            window.location.reload();
          });
          return;
        }
        Store.logout();
        window.location.reload();
      });
    }

    Store.init().then(function (user) {
      if (user) showChat(user);
      else showLogin();
    }).catch(function () {
      showLogin();
      setError(loginError, 'Сервер чата недоступен. Попробуйте обновить страницу.');
    });

    



    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') setSettingsOpen(false);
    });

    window.addEventListener('resize', function () {
      if (settingsPanel && !settingsPanel.hidden) placeSettingsPanel();
    });

     
    document.addEventListener('pointerdown', function (event) {
      if (!settingsPanel || settingsPanel.hidden) return;
      if (settingsPanel.contains(event.target)) return;
      if (event.target.closest && event.target.closest('[data-chat-settings]')) return;
      setSettingsOpen(false);
    });

    /* Открытие другого меню (смайлики, реакции, эфир) закрывает настройки. */
    document.addEventListener(MENU_EVENT, function (event) {
      var menu = event && event.detail ? event.detail.menu : '';
      if (!menu || menu === 'chat-settings') return;
      setSettingsOpen(false);
    });
  });
})();
