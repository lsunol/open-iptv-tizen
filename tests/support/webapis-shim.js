/* Shim de webapis.avplay para escritorio/e2e (T-03). ES2018, script clásico.
 * Imita la máquina de estados real de AVPlay: NONE -> IDLE -> READY -> PLAYING/PAUSED, y lanza
 * InvalidStateError (code 11) si se llama a un método en un estado inválido. Sin vídeo real.
 * Inspirado en el shim de https://github.com/iTzFaisal/perfect-iptv (MIT); reescrito desde cero.
 *
 * Inspección: window.__avplay.{state, log, instances, opened, reset(), tick(ms), fail(err), config}
 *  - instances: sesiones abiertas ahora mismo (state != NONE); opened: total de open() históricos.
 *  - config.prepareDelay (ms, 30), config.autoTick (true: avanza el tiempo con timer real cada 250 ms),
 *    config.duration (ms; por defecto 20000 para .m3u8, 60000 en el resto).
 * prepareAsync falla (errorCallback + listener.onerror) si la URL contiene "fail".
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory; }
  else { factory(root); }
}(typeof self !== 'undefined' ? self : this, function install(win) {
  'use strict';
  var STATES = { NONE: 'NONE', IDLE: 'IDLE', READY: 'READY', PLAYING: 'PLAYING', PAUSED: 'PAUSED' };
  var TICK_MS = 250;

  var S = {
    state: STATES.NONE, url: null, listener: {}, time: 0, duration: 0, timer: null, pending: null,
    log: [], opened: 0, config: { prepareDelay: 30, autoTick: true, duration: null }, rect: null,
  };

  function record(call, args, extra) {
    var e = { t: Date.now(), call: call, args: args || [], state: S.state };
    if (extra) e.note = extra;
    S.log.push(e);
    return e;
  }
  function InvalidStateError(call) {
    var e = new Error('InvalidStateError: ' + call + ' no permitido en estado ' + S.state);
    e.name = 'InvalidStateError'; e.code = 11; e.type = 'InvalidStateError';
    return e;
  }
  function need(call, allowed) {
    if (allowed.indexOf(S.state) < 0) { record(call, [], 'THROW InvalidStateError'); throw InvalidStateError(call); }
  }
  function emit(name, a, b) {
    var f = S.listener && S.listener[name];
    if (typeof f === 'function') { try { f(a, b); } catch (e) { record('listener-error:' + name, [], String(e)); } }
  }
  function stopTimer() { if (S.timer) { clearInterval(S.timer); S.timer = null; } }
  function cancelPending() { if (S.pending) { clearTimeout(S.pending); S.pending = null; } }
  function startTimer() {
    stopTimer();
    if (S.config.autoTick) S.timer = setInterval(function () { tick(TICK_MS); }, TICK_MS);
  }
  function tick(ms) {
    if (S.state !== STATES.PLAYING) return;
    S.time = Math.min(S.duration, S.time + ms);
    emit('oncurrentplaytime', S.time);
    if (S.time >= S.duration) {
      stopTimer();
      record('streamcompleted');
      emit('onstreamcompleted');
    }
  }
  function cb(fn, arg) { if (typeof fn === 'function') fn(arg); }

  var avplay = {
    open: function (url) {
      record('open', [url]); need('open', [STATES.NONE]);
      S.url = String(url); S.state = STATES.IDLE; S.time = 0; S.opened++; S.rect = null;
      S.listener = {};
    },
    close: function () {
      record('close');
      cancelPending(); stopTimer();
      S.state = STATES.NONE; S.url = null; S.time = 0; S.listener = {};
    },
    setListener: function (l) { record('setListener', [Object.keys(l || {})]); need('setListener', [STATES.IDLE, STATES.READY, STATES.PLAYING, STATES.PAUSED]); S.listener = l || {}; },
    setDisplayRect: function (x, y, w, h) { record('setDisplayRect', [x, y, w, h]); need('setDisplayRect', [STATES.IDLE, STATES.READY, STATES.PLAYING, STATES.PAUSED]); S.rect = [x, y, w, h]; },
    setDisplayMethod: function (m) { record('setDisplayMethod', [m]); need('setDisplayMethod', [STATES.IDLE, STATES.READY, STATES.PLAYING, STATES.PAUSED]); },
    setStreamingProperty: function (k, v) { record('setStreamingProperty', [k]); need('setStreamingProperty', [STATES.IDLE]); },
    setTimeoutForBuffering: function (ms) { record('setTimeoutForBuffering', [ms]); need('setTimeoutForBuffering', [STATES.IDLE, STATES.READY]); },
    prepare: function () { record('prepare'); need('prepare', [STATES.IDLE]); if (/fail/i.test(S.url)) throw new Error('PLAYER_ERROR_CONNECTION_FAILED'); S.state = STATES.READY; S.duration = durationFor(S.url); },
    prepareAsync: function (ok, err) {
      record('prepareAsync', [S.url && S.url.replace(/\/\/[^\/]*@/, '//***@')]); need('prepareAsync', [STATES.IDLE]);
      var url = S.url;
      S.pending = setTimeout(function () {
        S.pending = null;
        if (S.state !== STATES.IDLE || S.url !== url) return;
        if (/fail/i.test(url)) {
          record('prepare-error');
          var e = new Error('PLAYER_ERROR_CONNECTION_FAILED'); e.name = 'PLAYER_ERROR_CONNECTION_FAILED';
          cb(err, e); emit('onerror', 'PLAYER_ERROR_CONNECTION_FAILED');
          return;
        }
        S.state = STATES.READY; S.duration = durationFor(url);
        record('prepare-success');
        cb(ok);
      }, S.config.prepareDelay);
    },
    play: function () {
      record('play'); need('play', [STATES.READY, STATES.PAUSED]);
      S.state = STATES.PLAYING;
      emit('onbufferingstart'); emit('onbufferingcomplete');
      startTimer();
    },
    pause: function () { record('pause'); need('pause', [STATES.PLAYING]); S.state = STATES.PAUSED; stopTimer(); },
    stop: function () { record('stop'); need('stop', [STATES.IDLE, STATES.READY, STATES.PLAYING, STATES.PAUSED]); cancelPending(); stopTimer(); S.state = STATES.IDLE; S.time = 0; },
    seekTo: function (ms, ok, err) { record('seekTo', [ms]); need('seekTo', [STATES.READY, STATES.PLAYING, STATES.PAUSED]); S.time = Math.max(0, Math.min(S.duration, ms)); cb(ok); },
    jumpForward: function (ms, ok, err) { record('jumpForward', [ms]); need('jumpForward', [STATES.READY, STATES.PLAYING, STATES.PAUSED]); S.time = Math.min(S.duration, S.time + ms); cb(ok); },
    jumpBackward: function (ms, ok, err) { record('jumpBackward', [ms]); need('jumpBackward', [STATES.READY, STATES.PLAYING, STATES.PAUSED]); S.time = Math.max(0, S.time - ms); cb(ok); },
    getState: function () { return S.state; },
    getCurrentTime: function () { need('getCurrentTime', [STATES.IDLE, STATES.READY, STATES.PLAYING, STATES.PAUSED]); return S.time; },
    getDuration: function () { need('getDuration', [STATES.READY, STATES.PLAYING, STATES.PAUSED]); return S.duration; },
    getStreamingProperty: function () { return ''; },
    suspend: function () { record('suspend'); },
    restore: function () { record('restore'); },
  };

  function durationFor(url) {
    if (S.config.duration) return S.config.duration;
    return /\.m3u8(\?|$)/i.test(url) ? 20000 : 60000;
  }

  var inspect = {
    get state() { return S.state; },
    get url() { return S.url; },
    get log() { return S.log; },
    get instances() { return S.state === STATES.NONE ? 0 : 1; },
    get opened() { return S.opened; },
    get time() { return S.time; },
    get rect() { return S.rect; },
    config: S.config,
    tick: tick,
    // Simula un error de reproducción en curso (dispara listener.onerror).
    fail: function (err) { record('simulated-error', [err]); emit('onerror', err || 'PLAYER_ERROR_UNKNOWN'); },
    reset: function () { cancelPending(); stopTimer(); S.state = STATES.NONE; S.url = null; S.listener = {}; S.time = 0; S.log.length = 0; S.opened = 0; S.rect = null; S.config.prepareDelay = 30; S.config.autoTick = true; S.config.duration = null; },
    STATES: STATES,
  };

  win.webapis = win.webapis || {};
  win.webapis.avplay = avplay;
  win.__avplay = inspect;
  return { avplay: avplay, inspect: inspect };
}));
