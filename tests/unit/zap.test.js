'use strict';
const test = require('node:test');
const assert = require('node:assert');
const zap = require('../../app/js/lib/zap.js');
const xtream = require('../../app/js/lib/xtream.js');

test('wrapIndex: circular en ambos sentidos y lista vacía', () => {
  assert.strictEqual(zap.wrapIndex(0, 3, 1), 1);
  assert.strictEqual(zap.wrapIndex(2, 3, 1), 0);
  assert.strictEqual(zap.wrapIndex(0, 3, -1), 2);
  assert.strictEqual(zap.wrapIndex(1, 3, -1), 0);
  assert.strictEqual(zap.wrapIndex(0, 1, 1), 0);
  assert.strictEqual(zap.wrapIndex(0, 0, 1), -1);
});

test('liveFormat: solo URLs /live/<u>/<p>/<id>.<fmt>', () => {
  assert.strictEqual(zap.liveFormat('http://h:80/live/u/p/12.m3u8'), 'm3u8');
  assert.strictEqual(zap.liveFormat('http://h/live/u/p/12.TS?x=1'), 'ts');
  assert.strictEqual(zap.liveFormat('http://h/movie/u/p/12.mp4'), null);
  assert.strictEqual(zap.liveFormat('http://h/stream.m3u8'), null);
  assert.strictEqual(zap.liveFormat(''), null);
});

test('retryUrl (AC-20): intercambia m3u8<->ts una sola vez', () => {
  const r = zap.retryUrl('http://h/live/u/p/12.m3u8', ['m3u8']);
  assert.deepStrictEqual(r, { url: 'http://h/live/u/p/12.ts', format: 'ts' });
  assert.strictEqual(zap.retryUrl('http://h/live/u/p/12.ts', ['m3u8', 'ts']), null);
  assert.deepStrictEqual(zap.retryUrl('http://h/live/u/p/12.ts', ['ts']), { url: 'http://h/live/u/p/12.m3u8', format: 'm3u8' });
  assert.strictEqual(zap.retryUrl('http://h/live/u/p/12.m3u8?a=1', ['m3u8']).url, 'http://h/live/u/p/12.ts?a=1');
});

test('retryUrl: no aplica a URLs que no son Xtream live (M3U, VOD)', () => {
  assert.strictEqual(zap.retryUrl('http://h/canal.m3u8', ['m3u8']), null);
  assert.strictEqual(zap.retryUrl('http://h/movie/u/p/3.mp4', []), null);
  assert.strictEqual(zap.retryUrl('', []), null);
});

test('retryUrl usa la política nextFormat de xtream y concuerda con las URLs de liveUrl', () => {
  const calls = [];
  const client = xtream.create({ http: () => Promise.reject(new Error('x')), server: 'http://h:80', username: 'u', password: 'p' });
  const url = client.liveUrl('7', 'm3u8');
  const r = zap.retryUrl(url, ['m3u8']);
  assert.strictEqual(r.url, client.liveUrl('7', 'ts'));
  assert.strictEqual(r.format, xtream.nextFormat('m3u8', ['m3u8']));
  assert.strictEqual(calls.length, 0);
});

test('findChannel localiza por id (string/number) en cualquier grupo', () => {
  const a = { id: '1', name: 'A' }, b = { id: '2', name: 'B' }, c = { id: 3, name: 'C' };
  const model = { channels: [a, b, c], groups: [{ name: 'g1', channels: [a, b] }, { name: 'g2', channels: [c] }] };
  const f = zap.findChannel(model, '3');
  assert.strictEqual(f.channel, c); assert.strictEqual(f.groupIndex, 1); assert.strictEqual(f.index, 0); assert.strictEqual(f.list, model.groups[1].channels);
  assert.strictEqual(zap.findChannel(model, '2').index, 1);
  assert.strictEqual(zap.findChannel(model, '99'), null);
  assert.strictEqual(zap.findChannel(null, '1'), null);
});

test('OVERLAY_MS ≤ 5000 (AC-16) y statusText', () => {
  assert.ok(zap.OVERLAY_MS <= 5000);
  assert.strictEqual(zap.statusText('loading'), 'Cargando…');
  assert.strictEqual(zap.statusText('playing'), 'Reproduciendo');
});

test('formatTime / progressPct / SEEK_MS (VOD, AC-26)', () => {
  assert.strictEqual(zap.formatTime(0), '0:00');
  assert.strictEqual(zap.formatTime(65000), '1:05');
  assert.strictEqual(zap.formatTime(3725000), '1:02:05');
  assert.strictEqual(zap.formatTime(-5), '0:00');
  assert.strictEqual(zap.formatTime(NaN), '0:00');
  assert.strictEqual(zap.progressPct(50, 200), 25);
  assert.strictEqual(zap.progressPct(300, 200), 100);
  assert.strictEqual(zap.progressPct(10, 0), 0);
  assert.strictEqual(zap.SEEK_MS, 10000);
});
