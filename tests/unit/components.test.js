'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createLoadingTracker } = require('../../app/js/ui/components.js');
const home = require('../../app/js/ui/screen-home.js');

function fakeTimers() {
  let now = 0, id = 0; const q = new Map();
  return {
    setTimeout: (fn, ms) => { q.set(++id, { fn, at: now + ms }); return id; },
    clearTimeout: (i) => q.delete(i),
    advance(ms) { now += ms; for (const [i, t] of [...q]) if (t.at <= now) { q.delete(i); t.fn(); } },
  };
}
function mk(tm, ev) {
  return createLoadingTracker({ show: () => ev.push('show'), hide: () => ev.push('hide'), setTimeout: tm.setTimeout, clearTimeout: tm.clearTimeout });
}

test('loading: no aparece si la carga termina antes de 300 ms', async () => {
  const tm = fakeTimers(); const ev = [];
  const l = mk(tm, ev);
  await l.track(Promise.resolve(1));
  tm.advance(1000);
  assert.deepStrictEqual(ev, []);
});

test('loading: aparece tras 300 ms y desaparece al fallar', async () => {
  const tm = fakeTimers(); const ev = [];
  const l = mk(tm, ev);
  let rej; const p = l.track(new Promise((_, r) => { rej = r; }));
  tm.advance(299); assert.deepStrictEqual(ev, []);
  tm.advance(1); assert.deepStrictEqual(ev, ['show']); assert.ok(l.isVisible());
  rej(new Error('x'));
  await assert.rejects(p);
  assert.deepStrictEqual(ev, ['show', 'hide']);
  assert.strictEqual(l.pending(), 0);
});

test('loading: cargas concurrentes ocultan solo al terminar la última', async () => {
  const tm = fakeTimers(); const ev = [];
  const l = mk(tm, ev);
  let r1, r2;
  const p1 = l.track(new Promise((r) => { r1 = r; }));
  const p2 = l.track(new Promise((r) => { r2 = r; }));
  tm.advance(300); r1(); await p1;
  assert.deepStrictEqual(ev, ['show']);
  r2(); await p2;
  assert.deepStrictEqual(ev, ['show', 'hide']);
});

test('menú de Inicio: Continuar solo con último canal; orden y contador de fuentes', () => {
  const a = home.menuModel({ lastChannel: null, sourceCount: 1 });
  assert.deepStrictEqual(a.map((i) => i.id), ['live', 'vod', 'series', 'sources']);
  assert.strictEqual(a[3].hint, '1 fuente');
  const b = home.menuModel({ lastChannel: { name: 'La 1' }, sourceCount: 2 });
  assert.strictEqual(b[0].id, 'continue');
  assert.strictEqual(b[0].label, 'Continuar: La 1');
  assert.strictEqual(b[4].hint, '2 fuentes');
});
