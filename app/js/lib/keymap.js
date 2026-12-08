/* keymap: keyCode/tecla -> acción lógica (puro, sin DOM). AC-30. ES2018.
 * mapKey(ev, opts) -> acción | null. ev = { keyCode, key?, target? }; opts.inInput fuerza el contexto de texto.
 * Dentro de un input/textarea/select: Backspace, Espacio, letras y dígitos NO se traducen (null);
 * flechas, Enter, Escape y teclas de TV (10009, multimedia...) sí.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.keymap = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ACTIONS = {
    37: 'LEFT', 38: 'UP', 39: 'RIGHT', 40: 'DOWN',
    13: 'OK',
    10009: 'BACK', 27: 'BACK',
    427: 'CH_UP', 428: 'CH_DOWN', 33: 'CH_UP', 34: 'CH_DOWN',
    10252: 'PLAY_PAUSE', 415: 'PLAY', 19: 'PAUSE', 413: 'STOP',
    412: 'RW', 417: 'FF',
    403: 'RED', 404: 'GREEN', 405: 'YELLOW', 406: 'BLUE',
    114: 'YELLOW' // F3 (escritorio): atajo de Buscar
  };
  // Solo escritorio y que escribiendo texto no deben actuar.
  var TEXT_SENSITIVE = { 8: 'BACK', 32: 'PLAY_PAUSE', 83: 'STOP' };

  function isTextTarget(t) {
    if (!t || !t.tagName) return false;
    var n = String(t.tagName).toUpperCase();
    if (n === 'TEXTAREA' || n === 'SELECT') return true;
    if (n === 'INPUT') {
      var ty = String(t.type || 'text').toLowerCase();
      return ['button', 'checkbox', 'radio', 'submit', 'reset', 'image', 'file', 'range', 'color'].indexOf(ty) === -1;
    }
    return !!t.isContentEditable;
  }

  function digitOf(code) {
    if (code >= 48 && code <= 57) return code - 48;
    if (code >= 96 && code <= 105) return code - 96;
    return -1;
  }

  function mapKey(ev, opts) {
    if (!ev) return null;
    var code = ev.keyCode;
    if (code === undefined || code === null) code = ev.which;
    var inInput = opts && opts.inInput !== undefined ? !!opts.inInput : isTextTarget(ev.target);
    if (ev.ctrlKey || ev.altKey || ev.metaKey) return null;
    if (Object.prototype.hasOwnProperty.call(ACTIONS, code)) return ACTIONS[code];
    if (inInput) return null;
    if (Object.prototype.hasOwnProperty.call(TEXT_SENSITIVE, code)) return TEXT_SENSITIVE[code];
    var d = digitOf(code);
    if (d >= 0) return 'DIGIT_' + d;
    return null;
  }

  return { mapKey: mapKey, isTextTarget: isTextTarget, ACTIONS: ACTIONS };
}));
