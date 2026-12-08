'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createStore, memoryStorage, PREFIX } = require('../../app/js/adapters/storage.js');
const sources = require('../../app/js/lib/sources.js');

const XT = { type: 'xtream', name: 'X', server: 'http://h.com', username: 'usr', password: 'secretpw' };

test('persiste fuentes y activa tras "recargar" (nuevo store sobre mismo backend) — AC-10', () => {
  const be = memoryStorage();
  const a = createStore({ storage: be });
  const r = sources.add(sources.add(sources.emptyState(), XT).state, { type: 'm3u', name: 'M', url: 'http://a.com/l.m3u' });
  const act = sources.setActive(r.state, r.source.id).state;
  assert.equal(a.saveSources(act), true);
  const b = createStore({ storage: be });
  assert.deepEqual(b.loadSources(), act);
  assert.equal(b.warnings.length, 0);
  assert.equal(be.getItem(PREFIX + 'schema'), '1');
});
test('vacío -> defaults sin aviso', () => {
  const st = createStore({ storage: memoryStorage() });
  assert.deepEqual(st.loadSources(), sources.emptyState());
  assert.equal(st.loadLastChannel(), null);
  assert.equal(st.warnings.length, 0);
});
test('JSON corrupto -> defaults + aviso, sin excepción — AC-11', () => {
  const be = memoryStorage();
  be.setItem(PREFIX + 'schema', '1');
  be.setItem(PREFIX + 'sources', '{no json');
  be.setItem(PREFIX + 'lastChannel', '[[');
  const warns = [];
  const st = createStore({ storage: be, onWarning: (m) => warns.push(m) });
  assert.deepEqual(st.loadSources(), sources.emptyState());
  assert.equal(st.loadLastChannel(), null);
  assert.equal(warns.length, 2);
  assert.equal(be.getItem(PREFIX + 'sources'), null);
});
test('forma inválida y entradas malas -> descarta con aviso', () => {
  const be = memoryStorage();
  be.setItem(PREFIX + 'schema', '1');
  be.setItem(PREFIX + 'sources', JSON.stringify({ sources: [{ id: 'a', type: 'm3u', name: 'ok', url: 'http://a.com' }, { id: 'b' }] }));
  const st = createStore({ storage: be });
  assert.equal(st.loadSources().sources.length, 1);
  assert.equal(st.warnings.length, 1);
  be.setItem(PREFIX + 'sources', '"hola"');
  assert.deepEqual(st.loadSources(), sources.emptyState());
});
test('versión de esquema desconocida -> defaults + aviso', () => {
  const be = memoryStorage();
  be.setItem(PREFIX + 'schema', '99');
  be.setItem(PREFIX + 'sources', JSON.stringify({ sources: [{ id: 'a', type: 'm3u', name: 'ok', url: 'http://a.com' }] }));
  const st = createStore({ storage: be });
  assert.deepEqual(st.loadSources(), sources.emptyState());
  assert.equal(st.warnings.length, 1);
  assert.equal(be.getItem(PREFIX + 'schema'), '1');
});
test('datos sin schema -> aviso; instalación nueva -> sin aviso', () => {
  const be = memoryStorage();
  be.setItem(PREFIX + 'sources', '{}');
  const st = createStore({ storage: be });
  assert.equal(st.warnings.length, 1);
  assert.equal(createStore({ storage: memoryStorage() }).warnings.length, 0);
});
test('lastChannel guardado no contiene credenciales — AC-23/AC-32', () => {
  const be = memoryStorage();
  const st = createStore({ storage: be });
  assert.equal(st.saveLastChannel('s1', 'live', { id: 7, name: 'La 1', url: 'http://h/live/user/pass/7.m3u8', username: 'usr', password: 'secretpw' }), true);
  const raw = be.getItem(PREFIX + 'lastChannel');
  assert.ok(!/secretpw|usr|pass|http/.test(raw), raw);
  assert.deepEqual(createStore({ storage: be }).loadLastChannel(), { sourceId: 's1', kind: 'live', id: '7', name: 'La 1' });
  st.clearLastChannel();
  assert.equal(st.loadLastChannel(), null);
  assert.equal(st.saveLastChannel('', 'live', { id: 1 }), false);
});
test('lastChannel en disco con campos extra se sanea al leer', () => {
  const be = memoryStorage();
  be.setItem(PREFIX + 'schema', '1');
  be.setItem(PREFIX + 'lastChannel', JSON.stringify({ sourceId: 's', kind: 'live', id: 'x', name: 'n', password: 'pw' }));
  assert.deepEqual(createStore({ storage: be }).loadLastChannel(), { sourceId: 's', kind: 'live', id: 'x', name: 'n' });
});
test('sin localStorage -> fallback en memoria y funciona', () => {
  const st = createStore();
  assert.equal(st.isPersistent(), false);
  const a = sources.add(sources.emptyState(), XT);
  assert.equal(st.saveSources(a.state), true);
  assert.deepEqual(st.loadSources(), a.state);
});
test('backend que lanza (cuota/privado) no lanza; avisa sin credenciales', () => {
  const bad = { getItem() { throw new Error('boom'); }, setItem() { throw new Error('quota http://u:pass@h'); }, removeItem() { throw new Error('x'); } };
  const st = createStore({ storage: bad });
  assert.deepEqual(st.loadSources(), sources.emptyState());
  assert.equal(st.saveSources(sources.emptyState()), false);
  assert.ok(st.warnings.length > 0);
  assert.ok(!st.warnings.join().includes('pass'));
});
