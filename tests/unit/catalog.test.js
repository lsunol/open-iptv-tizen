'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const c = require('../../app/js/lib/catalog.js');
const m3u = require('../../app/js/lib/m3u.js');

const chans = [
  { name: 'La 1', group: 'TDT' }, { name: 'Canción TV', group: 'Música' },
  { name: 'La 2', group: 'TDT' }, { name: 'ÁNCORA Sport', group: 'Deportes' },
  { name: 'Radio', group: 'Música' }, { name: 'Sin', group: '' }
];

test('group: orden de primera aparición, orden interno y contadores', () => {
  const g = c.group(chans);
  assert.deepEqual(g.map(x => [x.name, x.count]), [['TDT', 2], ['Música', 2], ['Deportes', 1], ['Sin grupo', 1]]);
  assert.deepEqual(g[0].channels.map(x => x.name), ['La 1', 'La 2']);
  assert.deepEqual(c.group(null), []);
});

test('group: usa el modelo del parser M3U', () => {
  const r = m3u.parse('#EXTM3U\n#EXTINF:-1 group-title="A",x\nhttp://h/1\n#EXTINF:-1,y\nhttp://h/2\n#EXTINF:-1 group-title="A",z\nhttp://h/3\n');
  const g = c.group(r.channels);
  assert.deepEqual(g.map(x => [x.name, x.count]), [['A', 2], ['Sin grupo', 1]]);
});

test('search: insensible a mayúsculas y acentos, conserva grupo y orden', () => {
  assert.deepEqual(c.search(chans, 'CANCION').map(x => x.name), ['Canción TV']);
  assert.deepEqual(c.search(chans, 'ancora')[0].group, 'Deportes');
  assert.deepEqual(c.search(chans, 'la ').map(x => x.name), ['La 1', 'La 2']);
  assert.deepEqual(c.search(chans, 'zzz'), []);
});

test('search: menos de 2 caracteres -> null (sin filtro)', () => {
  assert.equal(c.search(chans, ''), null);
  assert.equal(c.search(chans, 'a'), null);
  assert.equal(c.search(chans, ' a '), null);
  assert.equal(c.search(chans, null), null);
  assert.equal(c.search(chans, 'la').length, 2);
});

test('window: casos límite', () => {
  assert.deepEqual(c.window(0, 0, 60), { start: 0, end: 0, offset: 0 });
  assert.deepEqual(c.window(10, 5, 60), { start: 0, end: 10, offset: 0 });
  assert.equal(c.window(5000, -3, 60).start, 0);
  const last = c.window(5000, 99999, 60);
  assert.equal(last.end, 5000);
  assert.equal(last.end - last.start, 60);
});

test('window (AC-14): 5000 canales, ≤60 nodos, contiene el índice y es estable', () => {
  let changes = 0, prev = null;
  for (let i = 0; i < 5000; i++) {
    const w = c.window(5000, i, 60);
    assert.ok(w.end - w.start <= 60);
    assert.ok(w.start <= i && i < w.end, 'índice ' + i);
    assert.ok(w.start >= 0 && w.end <= 5000);
    if (prev && prev.start !== w.start) changes++;
    prev = w;
  }
  assert.ok(changes <= 5000 / 30 + 1, 'cambios de rango: ' + changes);
  assert.deepEqual(c.window(5000, 100, 60), c.window(5000, 100, 60));
});

test('window: tamaños pequeños siguen conteniendo el índice', () => {
  for (const size of [1, 2, 3, 7]) {
    for (let i = 0; i < 50; i++) {
      const w = c.window(50, i, size);
      assert.ok(w.start <= i && i < w.end && w.end - w.start === size);
    }
  }
});
