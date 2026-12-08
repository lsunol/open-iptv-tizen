'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const m3u = require('../../app/js/lib/m3u.js');

const fx = (n) => fs.readFileSync(path.join(__dirname, '../fixtures/m3u', n), 'utf8').replace(/\{\{BASE\}\}/g, 'http://h');

test('simple: campos y orden', () => {
  const r = m3u.parse(fx('simple.m3u'));
  assert.equal(r.channels.length, 3);
  const c = r.channels[0];
  assert.equal(c.name, 'Canal Uno');
  assert.equal(c.tvgId, 'uno');
  assert.equal(c.tvgName, 'Canal Uno');
  assert.equal(c.logo, 'http://h/logo/uno.png');
  assert.equal(c.group, 'General');
  assert.equal(c.url, 'http://h/live/demo/demo/1.m3u8');
  assert.equal(c.kind, 'live');
  assert.deepEqual(r.channels.map((x) => x.group), ['General', 'General', 'Noticias']);
});

test('BOM + CRLF', () => {
  const r = m3u.parse(fx('bom-crlf.m3u'));
  assert.equal(r.channels.length, 2);
  assert.equal(r.channels[0].name, 'Canal BOM');
  assert.equal(r.channels[1].url, 'http://h/live/demo/demo/2.m3u8');
  assert.ok(!/\r/.test(r.channels[1].url));
});

test('atributos: comas, comillas, sin grupo, chno, epg', () => {
  const r = m3u.parse(fx('attrs.m3u'));
  assert.equal(r.epgUrl, 'http://h/epg.xml');
  assert.equal(r.channels.length, 4);
  assert.equal(r.channels[0].tvgName, 'Canción, Acción');
  assert.equal(r.channels[0].name, 'Canción, Acción HD');
  assert.equal(r.channels[0].group, 'Música, Ocio');
  assert.equal(r.channels[1].name, 'Deportes "Plus"');
  assert.equal(r.channels[1].chno, '7');
  assert.equal(r.channels[1].tvgId, '');
  assert.equal(r.channels[2].group, m3u.NO_GROUP);
  assert.equal(r.channels[2].name, 'Sin grupo ni atributos');
  assert.equal(r.channels[3].group, 'Comillas simples');
});

test('vod vs live', () => {
  const r = m3u.parse(fx('vod-mixed.m3u'));
  assert.deepEqual(r.channels.map((x) => x.kind), ['live', 'vod', 'vod', 'vod']);
  assert.equal(m3u.classify('http://h/x/y.mkv?a=1'), 'vod');
  assert.equal(m3u.classify('http://h/x/y.avi'), 'vod');
  assert.equal(m3u.classify('http://h/canal/1.ts'), 'live');
  assert.equal(m3u.classify('http://h/stream.m3u8'), 'live');
});

test('vacío y sin cabecera -> error tipado', () => {
  for (const input of [fx('empty.m3u'), '', '  \r\n ', null, undefined]) {
    assert.throws(() => m3u.parse(input), (e) => e.name === 'M3uError' && e.code === 'EMPTY');
  }
  assert.throws(() => m3u.parse(fx('malformed.m3u')), (e) => e.code === 'NO_HEADER');
  assert.throws(() => m3u.parse('<html>x</html>'), (e) => e.code === 'NO_HEADER');
});

test('entradas sin URL, comentarios y #EXTVLCOPT se descartan/ignoran', () => {
  const t = '#EXTM3U\n\n#EXTINF:-1,Sin URL\n#EXTINF:-1 group-title="G",Con URL\n#EXTVLCOPT:http-user-agent=x\n# comentario\nhttp://h/1.m3u8\nhttp://h/huerfana.m3u8\n#EXTINF:-1,Final sin url\n';
  const r = m3u.parse(t);
  assert.equal(r.channels.length, 1);
  assert.equal(r.channels[0].name, 'Con URL');
  assert.equal(r.channels[0].group, 'G');
});

test('cabecera sola -> lista vacía sin error', () => {
  assert.deepEqual(m3u.parse('#EXTM3U').channels, []);
});

test('5000 entradas en <500 ms', () => {
  let t = '#EXTM3U\n';
  for (let i = 0; i < 5000; i++) t += '#EXTINF:-1 tvg-id="c' + i + '" tvg-logo="http://h/l' + i + '.png" group-title="G' + (i % 20) + '",Canal ' + i + '\nhttp://h/live/u/p/' + i + '.m3u8\n';
  const t0 = Date.now();
  const r = m3u.parse(t);
  const dt = Date.now() - t0;
  assert.equal(r.channels.length, 5000);
  assert.ok(dt < 500, 'tardó ' + dt + ' ms');
});
