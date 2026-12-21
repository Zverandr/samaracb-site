












(function () {
  'use strict';

  var KEY = 'dvz.radio.lock.v1';
  var CHANNEL = 'dvz.radio.lock';
  var LEASE = 12000;
  var RENEW = 4000;

  var id = Math.random().toString(36).slice(2) + Date.now().toString(36);
  var owned = false;
  var timer = 0;
  var lostHandler = null;
  var bc = null;

  var storageOk = (function () {
    try {
      var probe = 'dvz.radio.lock.probe';
      window.localStorage.setItem(probe, '1');
      window.localStorage.removeItem(probe);
      return true;
    } catch (error) {
      return false;
    }
  }());

  function read() {
    if (!storageOk) return null;

    try {
      var raw = window.localStorage.getItem(KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || typeof data.id !== 'string' || typeof data.until !== 'number') return null;
      return data;
    } catch (error) {
      return null;
    }
  }

  function alive(data) {
    return Boolean(data && data.until > Date.now());
  }

  function isBusy() {
    var data = read();
    return Boolean(alive(data) && data.id !== id);
  }

  function mine() {
    var data = read();
    return Boolean(alive(data) && data.id === id);
  }

  function write() {
    if (!storageOk) return;

    try {
      window.localStorage.setItem(KEY, JSON.stringify({
        id: id,
        until: Date.now() + LEASE
      }));
    } catch (error) {
       
    }
  }

  function clear() {
    if (!storageOk) return;

    var data = read();
    if (!data || data.id !== id) return;

    try {
      window.localStorage.removeItem(KEY);
    } catch (error) {
       
    }
  }

  function post(type) {
    if (!bc) return;

    try {
      bc.postMessage({ type: type, id: id });
    } catch (error) {
       
    }
  }

  function lost() {
    if (!owned) return;

    owned = false;
    window.clearInterval(timer);
    timer = 0;

    if (typeof lostHandler === 'function') {
      try {
        lostHandler();
      } catch (error) {
         
      }
    }
  }

  function beat() {
    if (!owned) return;

    if (mine()) write();
    else lost();
  }

  function acquire(options) {
    var steal = Boolean(options && options.steal);

     
    if (!storageOk) {
      owned = true;
      return true;
    }

    if (isBusy()) {
      if (!steal) return false;
       
      post('stop');
    }

    owned = true;
    write();
    post('start');

    window.clearInterval(timer);
    timer = window.setInterval(beat, RENEW);
    return true;
  }

  function release() {
    var wasOwned = owned;
    owned = false;
    window.clearInterval(timer);
    timer = 0;

    

    if (!wasOwned) return;

    clear();
    post('stop');
  }

  if (typeof window.BroadcastChannel === 'function') {
    try {
      bc = new window.BroadcastChannel(CHANNEL);
      bc.onmessage = function (event) {
        var message = event.data || {};
        if (!message || message.id === id) return;

        if (message.type === 'stop') {
          lost();
          return;
        }

        

        if (message.type === 'start') {
          var data = read();
          if (data && data.id !== id) lost();
        }
      };
    } catch (error) {
      bc = null;
    }
  }

   
  window.addEventListener('storage', function (event) {
    if (event.key !== KEY) return;
    if (event.newValue === null) return;

    var data = read();
    if (data && data.id !== id) lost();
  });

  window.addEventListener('pagehide', release);

  window.DivizionRadioLock = {
    id: id,
    supported: storageOk,
    isBusy: isBusy,
    acquire: acquire,
    release: release,
    owns: function () { return owned; },
    onLost: function (handler) { lostHandler = handler; }
  };
})();
