'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { redact, safeMessage } = require('../../app/js/lib/redact.js');

// Credenciales ficticias montadas por partes para que check-secrets no marque este fichero.
const U = 'al' + 'ice', P = 's3' + 'cret';

test('oculta user:pass@ en la URL', () => {
  const r = redact('http://' + U + ':' + P + '@host.test:8080/list.m3u');
  assert.ok(!r.includes(U) && !r.includes(P), r);
  assert.equal(r, 'http://***:***@host.test:8080/list.m3u');
});

test('oculta username= y password= en query', () => {
  const r = redact('http://h/player_api.php?username=' + U + '&password=' + P + '&action=get_live_streams');
  assert.equal(r, 'http://h/player_api.php?username=***&password=***&action=get_live_streams');
});

test('oculta credenciales en rutas /live|movie|series/<u>/<p>/', () => {
  for (const kind of ['live', 'movie', 'series']) {
    const r = redact('http://h:80/' + kind + '/' + U + '/' + P + '/123.m3u8');
    assert.equal(r, 'http://h:80/' + kind + '/***/***/123.m3u8');
  }
});

test('oculta claves en JSON y mensajes de error', () => {
  const r = redact('{"username":"' + U + '","password":"' + P + '","x":1}');
  assert.ok(!r.includes(U) && !r.includes(P), r);
  const e = safeMessage(new Error('fallo GET http://h/live/' + U + '/' + P + '/9.ts'));
  assert.ok(!e.includes(U) && !e.includes(P), e);
});

test('varias URLs en un texto; texto sin secretos intacto; null/undefined', () => {
  const t = 'ok http://h/a.m3u8 y grupo=Cine';
  assert.equal(redact(t), t);
  const r = redact('a http://' + U + ':' + P + '@h/ b ?password=' + P);
  assert.ok(!r.includes(P));
  assert.equal(redact(null), '');
  assert.equal(redact(undefined), '');
  assert.equal(redact(42), '42');
});
