/* player-avplay: adaptador de la interfaz player sobre webapis.avplay (T-14). ES2018.
 * Respeta la máquina de estados real de AVPlay (NONE->IDLE->READY->PLAYING/PAUSED): nunca llama a un método
 * en un estado inválido, siempre stop()+close() al salir, y un solo open() vivo a la vez.
 * Secuencia: open -> setListener -> setDisplayRect(0,0,1920,1080) -> prepareAsync -> play.
 * env = { avplay, document, setTimeout, clearTimeout, timeoutMs }.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(require('./player.js')); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.playerAvplay = factory(root.Iptv.player); }
}(typeof self !== 'undefined' ? self : this, function (P) {
  'use strict';
  var ERR = P.ERR, ST = P.STATE;

  function createAvplayPlayer(env) {
    env = env || {};
    var av = env.avplay || (typeof webapis !== 'undefined' && webapis && webapis.avplay);
    var doc = 'document' in env ? env.document : (typeof document !== 'undefined' ? document : null);
    var setT = env.setTimeout || function (f, ms) { return setTimeout(f, ms); };
    var clearT = env.clearTimeout || function (h) { clearTimeout(h); };
    var timeoutMs = env.timeoutMs || P.PREPARE_TIMEOUT_MS;
    var em = P.createEmitter();

    var state = ST.IDLE;
    var session = 0;          // se incrementa en cada open/teardown; invalida callbacks viejos
    var live = false;         // hay un avplay.open() vivo
    var timer = null;
    var kind = 'live';
    var time = 0;
    var rect = { x: P.RECT.x, y: P.RECT.y, w: P.RECT.w, h: P.RECT.h };
    var objEl = null;

    function nstate() { try { return av.getState(); } catch (e) { return 'NONE'; } }
    function inStates(list) { return list.indexOf(nstate()) >= 0; }
    function setState(s) { if (state !== s) { state = s; em.emit('state', s); } }
    function clearTimer() { if (timer != null) { clearT(timer); timer = null; } }
    function setBody(on) {
      try { if (doc && doc.body && doc.body.classList) doc.body.classList[on ? 'add' : 'remove']('playing'); } catch (e) { /* noop */ }
    }
    function ensureObject() {
      try {
        if (doc && !objEl && doc.createElement && doc.body && !doc.querySelector('object[type="application/avplayer"]')) {
          objEl = doc.createElement('object');
          objEl.setAttribute('type', 'application/avplayer');
          objEl.style.cssText = 'position:absolute;left:0;top:0;width:1920px;height:1080px;z-index:-1';
          doc.body.appendChild(objEl);
        }
      } catch (e) { objEl = null; }
    }
    function dropObject() {
      try { if (objEl && objEl.parentNode) objEl.parentNode.removeChild(objEl); } catch (e) { /* noop */ }
      objEl = null;
    }

    // stop()+close() seguros e idempotentes. No toca el estado lógico.
    function teardown() {
      session++;
      clearTimer();
      if (nstate() !== 'NONE') {
        try { av.stop(); } catch (e) { /* ya parado */ }
        try { av.close(); } catch (e2) { /* noop */ }
      }
      live = false;
      time = 0;
      setBody(false);
    }

    function fail(err) {
      if (state === ST.ERROR && !live) return;     // deduplica (errorCallback + onerror)
      teardown();
      setState(ST.ERROR);
      em.emit('error', err);
    }

    function applyRect() {
      if (live && inStates(['IDLE', 'READY', 'PLAYING', 'PAUSED'])) {
        try { av.setDisplayRect(rect.x, rect.y, rect.w, rect.h); } catch (e) { /* noop */ }
      }
    }

    function open(opts) {
      teardown();                                   // nunca dos sesiones: cierra antes de abrir
      kind = opts && opts.kind === 'vod' ? 'vod' : 'live';
      var url = opts && opts.url;
      if (!url) { setState(ST.ERROR); em.emit('error', P.makeError(ERR.OPEN_FAILED, 'URL vacía')); return; }
      setState(ST.LOADING);
      var my = session;
      ensureObject();
      try {
        av.open(String(url));
        live = true;
        av.setListener(listener(my));
        rect = { x: P.RECT.x, y: P.RECT.y, w: P.RECT.w, h: P.RECT.h };
        av.setDisplayRect(rect.x, rect.y, rect.w, rect.h);
      } catch (e) {
        fail(P.mapError(e, 'open'));
        return;
      }
      setBody(true);
      timer = setT(function () {
        timer = null;
        if (my !== session) return;
        fail(P.makeError(ERR.PREPARE_TIMEOUT, 'prepareAsync > ' + timeoutMs + ' ms'));
      }, timeoutMs);
      try {
        av.prepareAsync(function () { onPrepared(my); }, function (err) { if (my === session) fail(P.mapError(err, 'prepare')); });
      } catch (e2) {
        if (my === session) fail(P.mapError(e2, 'prepare'));
      }
    }

    function onPrepared(my) {
      if (my !== session) return;                   // sesión cancelada (stop/close/otro open)
      clearTimer();
      if (nstate() !== 'READY') return;
      try { av.play(); } catch (e) { fail(P.mapError(e, 'playback')); return; }
      setState(ST.PLAYING);
    }

    function listener(my) {
      return {
        onbufferingstart: function () { if (my === session) em.emit('buffering', true); },
        onbufferingcomplete: function () { if (my === session) em.emit('buffering', false); },
        oncurrentplaytime: function (ms) { if (my === session) { time = Number(ms) || 0; em.emit('time', time); } },
        onstreamcompleted: function () {
          if (my !== session) return;
          setState(ST.ENDED);
          em.emit('ended');
        },
        onerror: function (type) {
          if (my !== session) return;
          fail(P.mapError(type, state === ST.LOADING ? 'prepare' : 'playback'));
        },
        onevent: function () {}, onsubtitlechange: function () {}, ondrmevent: function () {}
      };
    }

    function play() {
      if (!live || !inStates(['READY', 'PAUSED'])) return false;
      try { av.play(); } catch (e) { fail(P.mapError(e, 'playback')); return false; }
      setState(ST.PLAYING);
      return true;
    }
    function pause() {
      if (!live || !inStates(['PLAYING'])) return false;
      try { av.pause(); } catch (e) { fail(P.mapError(e, 'playback')); return false; }
      setState(ST.PAUSED);
      return true;
    }
    function stop() {
      teardown();
      setState(ST.IDLE);
    }
    function close() {
      teardown();
      dropObject();
      setState(ST.IDLE);
    }
    function seekBy(ms) {
      if (kind !== 'vod' || !live || !inStates(['READY', 'PLAYING', 'PAUSED']) || !ms) return false;
      try {
        if (ms > 0) av.jumpForward(ms, function () {}, function () {});
        else av.jumpBackward(-ms, function () {}, function () {});
      } catch (e) { return false; }
      return true;
    }
    function getTime() {
      if (live && inStates(['IDLE', 'READY', 'PLAYING', 'PAUSED'])) { try { return av.getCurrentTime(); } catch (e) { /* usa el último */ } }
      return time;
    }
    function getDuration() {
      if (live && inStates(['READY', 'PLAYING', 'PAUSED'])) { try { return av.getDuration(); } catch (e) { /* noop */ } }
      return 0;
    }
    function setRect(x, y, w, h) { rect = { x: x, y: y, w: w, h: h }; applyRect(); }

    return {
      open: open, play: play, pause: pause, stop: stop, close: close, seekBy: seekBy,
      getState: function () { return state; }, getTime: getTime, getDuration: getDuration, setRect: setRect,
      on: em.on, kind: 'avplay'
    };
  }

  return { createAvplayPlayer: createAvplayPlayer };
}));
