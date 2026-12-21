






(function () {
  var KEY = 'dvz.page.build.v1';
  var checking = false;

  function remember(value) {
    try {
      window.sessionStorage.setItem(KEY, value);
    } catch (error) {
       
    }
  }

  function remembered() {
    try {
      return window.sessionStorage.getItem(KEY);
    } catch (error) {
      return null;
    }
  }

  function check() {
    if (checking || document.visibilityState === 'hidden') return;
    if (!window.fetch || location.protocol.indexOf('http') !== 0) return;
    checking = true;
    window.fetch('/', { method: 'HEAD', cache: 'no-store', credentials: 'same-origin' })
      .then(function (response) {
        if (!response || !response.ok) return;
        var stamp = Date.parse(response.headers.get('last-modified') || '');
        if (!stamp) return;
        var previous = remembered();
        remember(String(stamp));
        if (previous && Number(previous) !== stamp) window.location.reload();
      })
      .catch(function () {})
      .then(function () {
        checking = false;
      });
  }

  check();
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) check();
  });
})();
