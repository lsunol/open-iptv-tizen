'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { mapKey } = require('../../app/js/lib/keymap.js');
const keys = require('../../app/js/adapters/keys.js');

const m = (keyCode, extra) => mapKey(Object.assign({ keyCode }, extra));

test('keyCodes de mando TV -> acciones', () => {
  const t = { 37: 'LEFT', 38: 'UP', 39: 'RIGHT', 40: 'DOWN', 13: 'OK', 10009: 'BACK', 427: 'CH_UP', 428: 'CH_DOWN',
    10252: 'PLAY_PAUSE', 415: 'PLAY', 19: 'PAUSE', 413: 'STOP', 412: 'RW', 417: 'FF',
    403: 'RED', 404: 'GREEN', 405: 'YELLOW', 406: 'BLUE' };
  for (const k of Object.keys(t)) assert.equal(m(Number(k)), t[k], k);
});

test('equivalentes de escritorio', () => {
  assert.equal(m(27), 'BACK');
  assert.equal(m(8), 'BACK');
  assert.equal(m(33), 'CH_UP');
  assert.equal(m(34), 'CH_DOWN');
  assert.equal(m(32), 'PLAY_PAUSE');
  assert.equal(m(83), 'STOP');
  assert.equal(m(114), 'YELLOW');
});

test('dígitos (fila y teclado numérico)', () => {
  assert.equal(m(48), 'DIGIT_0');
  assert.equal(m(57), 'DIGIT_9');
  assert.equal(m(101), 'DIGIT_5');
});

test('Backspace/Espacio/letras/dígitos dentro de un input no disparan acciones; Escape y flechas sí', () => {
  const inp = { target: { tagName: 'INPUT', type: 'text' } };
  assert.equal(m(8, inp), null);
  assert.equal(m(32, inp), null);
  assert.equal(m(83, inp), null);
  assert.equal(m(49, inp), null);
  assert.equal(m(27, inp), 'BACK');
  assert.equal(m(10009, inp), 'BACK');
  assert.equal(m(37, inp), 'LEFT');
  assert.equal(m(13, inp), 'OK');
  assert.equal(m(8, { target: { tagName: 'TEXTAREA' } }), null);
  assert.equal(m(8, { target: { tagName: 'INPUT', type: 'checkbox' } }), 'BACK');
  assert.equal(m(8, { target: { tagName: 'DIV' } }), 'BACK');
  assert.equal(mapKey({ keyCode: 8 }, { inInput: true }), null);
});

test('teclas desconocidas, modificadores y entradas inválidas -> null', () => {
  assert.equal(m(65), null);
  assert.equal(m(27, { ctrlKey: true }), null);
  assert.equal(mapKey(null), null);
  assert.equal(mapKey({}), null);
  assert.equal(mapKey({ which: 13 }), 'OK');
});

test('keys.registerKeys: sin tizen no lanza', () => {
  assert.deepEqual(keys.registerKeys({ tizen: undefined }), { registered: [], failed: [], supported: false });
  assert.equal(keys.registerKeys({ tizen: {} }).supported, false);
  assert.doesNotThrow(() => keys.registerKeys());
});

test('keys.registerKeys: usa registerKeyBatch con multimedia, CH, colores y 0-9', () => {
  let got;
  const r = keys.registerKeys({ tizen: { tvinputdevice: { registerKeyBatch(n) { got = n; } } } });
  for (const n of ['MediaPlay', 'MediaPause', 'MediaPlayPause', 'MediaStop', 'MediaRewind', 'MediaFastForward',
    'ChannelUp', 'ChannelDown', 'ColorF2Yellow', '0', '9']) assert.ok(got.includes(n), n);
  assert.equal(r.registered.length, got.length);
  assert.ok(r.supported);
});

test('keys.registerKeys: si batch lanza cae a registerKey y tolera fallos', () => {
  const seen = [];
  const r = keys.registerKeys({ tizen: { tvinputdevice: {
    registerKeyBatch() { throw new Error('x'); },
    registerKey(n) { if (n === 'ChannelUp') throw new Error('no'); seen.push(n); } } } });
  assert.deepEqual(r.failed, ['ChannelUp']);
  assert.equal(seen.length, keys.KEY_NAMES.length - 1);
});
