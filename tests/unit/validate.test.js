'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const v = require('../../app/js/lib/validate.js');

test('isHttpUrl: acepta http(s) con host', () => {
  for (const u of ['http://a.com', 'https://a.com/x.m3u?y=1', 'http://192.0.2.2:8080/get.php', ' https://h ']) assert.equal(v.isHttpUrl(u), true, u);
});
test('isHttpUrl: rechaza sin esquema, otros esquemas, sin host, espacios', () => {
  for (const u of ['', 'a.com', 'ftp://a.com', 'file:///x', 'http://', 'http:///x', 'http://:80', 'http://a b.com', null, undefined, 5]) assert.equal(v.isHttpUrl(u), false, String(u));
});
test('validateSource m3u: vacíos y URL mala', () => {
  let r = v.validateSource({ type: 'm3u', name: '', url: '' });
  assert.equal(r.ok, false);
  assert.ok(r.errors.name && r.errors.url);
  r = v.validateSource({ type: 'm3u', name: 'x', url: 'ftp://a' });
  assert.deepEqual(Object.keys(r.errors), ['url']);
  assert.equal(v.validateSource({ type: 'm3u', name: 'x', url: 'http://a.com/l.m3u' }).ok, true);
});
test('validateSource xtream: requiere server, usuario y contraseña', () => {
  const r = v.validateSource({ type: 'xtream', name: ' ', server: 'a.com', username: '', password: '' });
  assert.deepEqual(Object.keys(r.errors).sort(), ['name', 'password', 'server', 'username']);
  assert.equal(v.validateSource({ type: 'xtream', name: 'n', server: 'http://a.com:80', username: 'u', password: 'p' }).ok, true);
});
test('validateSource: tipo inválido o entrada vacía no lanza', () => {
  assert.equal(v.validateSource({ type: 'x' }).ok, false);
  assert.equal(v.validateSource().ok, false);
});
