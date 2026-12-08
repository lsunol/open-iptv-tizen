/* player: interfaz común + factory + utilidades compartidas por los adaptadores (T-14). ES2018.
 * Interfaz: open({url,kind,title}), play(), pause(), stop(), close() (idempotente), seekBy(ms), getState(),
 *   getTime(), getDuration(), setRect(x,y,w,h), on(evento, cb) -> off().
 * Estados: idle|loading|playing|paused|ended|error. Eventos: state(s), time(ms), error({code,message}), ended, buffering(bool).
 * Códigos de error: OPEN_FAILED, PREPARE_FAILED, PREPARE_TIMEOUT (15 s), PLAYBACK_ERROR, NETWORK.
 * createPlayer(env?) env = { avplay, document, setTimeout, clearTimeout } (inyectable en tests).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(root, true); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.player = factory(root, false); }
}(typeof self !== 'undefined' ? self : this, function (root, isNode) {
  'use strict';

  var ERR = {
    OPEN_FAILED: 'OPEN_FAILED', PREPARE_FAILED: 'PREPARE_FAILED', PREPARE_TIMEOUT: 'PREPARE_TIMEOUT',
    PLAYBACK_ERROR: 'PLAYBACK_ERROR', NETWORK: 'NETWORK'
  };
  var STATE = { IDLE: 'idle', LOADING: 'loading', PLAYING: 'playing', PAUSED: 'paused', ENDED: 'ended', ERROR: 'error' };
  var PREPARE_TIMEOUT_MS = 15000;
  var RECT = { x: 0, y: 0, w: 1920, h: 1080 };

  function createEmitter() {
    var map = {};
    return {
      on: function (name, cb) {
        if (typeof cb !== 'function') return function () {};
        (map[name] = map[name] || []).push(cb);
        return function () { var l = map[name] || []; var i = l.indexOf(cb); if (i >= 0) l.splice(i, 1); };
      },
      emit: function (name, a) {
        var l = (map[name] || []).slice();
        for (var i = 0; i < l.length; i++) { try { l[i](a); } catch (e) { /* un listener roto no rompe al player */ } }
      }
    };
  }

  function makeError(code, message) { return { code: code, message: message || code }; }

  // Mapea el error nativo (string/Error de avplay o MediaError de <video>) a un código propio.
  // phase: 'open' | 'prepare' | 'playback'
  function mapError(raw, phase) {
    var s = '';
    if (raw && typeof raw === 'object') s = String(raw.name || raw.message || raw.type || '');
    else if (raw != null) s = String(raw);
    var network = /CONNECTION|NETWORK|TIMEOUT|DNS|NOT_FOUND|SERVER/i.test(s);
    if (phase === 'open') return makeError(ERR.OPEN_FAILED, s);
    if (network) return makeError(ERR.NETWORK, s);
    return makeError(phase === 'prepare' ? ERR.PREPARE_FAILED : ERR.PLAYBACK_ERROR, s);
  }

  function dep(name, key) {
    if (isNode) return require('./' + name + '.js');
    return root.Iptv && root.Iptv[key];
  }

  function hasAvplay(env) {
    if (env && 'avplay' in env) return !!env.avplay;
    return !!(typeof webapis !== 'undefined' && webapis && webapis.avplay);
  }

  function createPlayer(env) {
    if (hasAvplay(env)) return dep('player-avplay', 'playerAvplay').createAvplayPlayer(env);
    return dep('player-html5', 'playerHtml5').createHtml5Player(env);
  }

  return {
    ERR: ERR, STATE: STATE, PREPARE_TIMEOUT_MS: PREPARE_TIMEOUT_MS, RECT: RECT,
    createEmitter: createEmitter, makeError: makeError, mapError: mapError, createPlayer: createPlayer
  };
}));
