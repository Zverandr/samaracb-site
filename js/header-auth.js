 
(function () {
  'use strict';

  const link = document.getElementById('header-auth-link');
  const Store = window.DivizionStore || null;
  if (!link || !Store) return;

  const label = link.querySelector('span');
  const icon = link.querySelector('svg');
  const iconUse = link.querySelector('use');

  function render(user) {
    const loggedIn = Boolean(user);
    const isAdmin = Boolean(loggedIn && user.isAdmin);
    const name = isAdmin ? 'Администратор' : (user && (user.name || user.callsign) ? (user.name || user.callsign) : 'Личный кабинет');
    if (label) label.textContent = loggedIn ? name : 'Войти';
    if (icon) icon.style.display = loggedIn ? 'none' : '';
    link.setAttribute('href', loggedIn ? 'index.html#profile' : 'index.html#login');
    link.setAttribute('aria-label', loggedIn ? name + ' — личный кабинет' : 'Войти в аккаунт');
    link.setAttribute('title', loggedIn ? name : 'Войти в аккаунт');
    link.classList.toggle('is-auth-user', loggedIn);
    if (iconUse) iconUse.setAttribute('href', loggedIn ? '#i-user' : '#i-lock');
  }

  render(typeof Store.getUser === 'function' ? Store.getUser() : null);

  if (typeof Store.init === 'function') {
    Store.init().then(function (user) {
      render(user);
    }).catch(function () {   });
  }

  if (typeof Store.onChange === 'function') {
    Store.onChange(function (user) { render(user); });
  }
}());
