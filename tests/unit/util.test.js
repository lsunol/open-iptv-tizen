'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const u = require('../../app/js/lib/util.js');

test('fold: minúsculas y sin acentos', () => {
  assert.equal(u.fold('Canción ÁÉÍÓÚ Ñandú'), 'cancion aeiou nandu');
  assert.equal(u.fold(null), '');
  assert.equal(u.fold(undefined), '');
  assert.equal(u.fold(123), '123');
});

test('base64 UTF-8: ida y vuelta con acentos, emoji y CJK', () => {
  for (const s of ['', 'a', 'ab', 'abc', 'Telediario 15:00 — ñ é', 'Fútbol ⚽ 😀', '日本語']) {
    assert.equal(u.b64DecodeUtf8(u.b64EncodeUtf8(s)), s);
    assert.equal(u.b64EncodeUtf8(s), Buffer.from(s, 'utf8').toString('base64'));
  }
});

test('b64DecodeUtf8: decodifica datos de Node, url-safe y sin relleno; inválido -> ""', () => {
  assert.equal(u.b64DecodeUtf8(Buffer.from('Informativos ñ', 'utf8').toString('base64')), 'Informativos ñ');
  assert.equal(u.b64DecodeUtf8('SGk'), 'Hi');
  assert.equal(u.b64DecodeUtf8(Buffer.from('é>>??ñ', 'utf8').toString('base64url')), 'é>>??ñ');
  assert.equal(u.b64DecodeUtf8('4pyT'), '✓');
  assert.equal(u.b64DecodeUtf8('***'), '');
  assert.equal(u.b64DecodeUtf8(null), '');
});

test('uid: único y con prefijo', () => {
  const ids = new Set();
  for (let i = 0; i < 1000; i++) ids.add(u.uid('s_'));
  assert.equal(ids.size, 1000);
  assert.ok([...ids][0].startsWith('s_'));
});

test('hashId: estable y distinto para entradas distintas', () => {
  assert.equal(u.hashId('http://a/1'), u.hashId('http://a/1'));
  assert.notEqual(u.hashId('http://a/1'), u.hashId('http://a/2'));
});

test('clamp', () => {
  assert.equal(u.clamp(5, 0, 3), 3);
  assert.equal(u.clamp(-1, 0, 3), 0);
  assert.equal(u.clamp(2, 0, 3), 2);
});
