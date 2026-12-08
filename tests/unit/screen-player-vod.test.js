'use strict';
// Pantalla del reproductor en modo VOD (AC-26) con DOM y player falsos.
const test = require('node:test');
const assert = require('node:assert');
const screenPlayer = require('../../app/js/ui/screen-player.js');

function fakeEl(tag) {
  const e = { tag, children: [], style: {}, hidden: false, textContent: '', attrs: {}, classList: { add() {} }, parentNode: null,
    appendChild(c) { c.parentNode = e; e.children.push(c); return c; },
    removeChild(c) { e.children = e.children.filter((x) => x !== c); c.parentNode = null; },
    setAttribute(k, v) { e.attrs[k] = v; } };
  return e;
}

function setup(kind) {
  const handlers = {};
  const calls = [];
  const p = {
    state: 'idle', time: 0, dur: 100000,
    on(n, cb) { handlers[n] = cb; return () => {}; },
    open(o) { calls.push(['open', o.url, o.kind]); p.state = 'playing'; },
    play() { calls.push(['play']); p.state = 'playing'; },
    pause() { calls.push(['pause']); p.state = 'paused'; },
    seekBy(ms) { calls.push(['seekBy', ms]); return true; },
    close() { calls.push(['close']); },
    getState: () => p.state, getTime: () => p.time, getDuration: () => p.dur,
  };
  global.window = { Iptv: { player: { createPlayer: () => p } } };
  const backs = [];
  const ctx = {
    ui: { el: (t, c, txt) => { const e = fakeEl(t); if (txt) e.textContent = txt; return e; },
      loading: { track: (pr) => pr }, errorView: () => fakeEl('err') },
    focus: { enter() {} }, store: { saveLastChannel() {} },
  };
  const list = [{ id: '1', name: 'Peli 1', url: 'http://x/movie/u/p/1.mp4' }, { id: '2', name: 'Peli 2', url: 'http://x/movie/u/p/2.mp4' }];
  const inst = screenPlayer.create(ctx)({ list, index: 0, kind, sourceId: 's' }, { back: () => backs.push(1) });
  inst.onShow();
  return { inst, p, calls, handlers, backs };
}

test('VOD: ←/→ y RW/FF llaman a seekBy ±10 s; OK alterna pausa; ↑/↓ no hace zapping', () => {
  const { inst, p, calls } = setup('vod');
  assert.ok(inst.onKey('RIGHT')); assert.ok(inst.onKey('FF'));
  assert.ok(inst.onKey('LEFT')); assert.ok(inst.onKey('RW'));
  assert.deepStrictEqual(calls.filter((c) => c[0] === 'seekBy').map((c) => c[1]), [10000, 10000, -10000, -10000]);
  inst.onKey('OK'); assert.strictEqual(p.state, 'paused');
  inst.onKey('OK'); assert.strictEqual(p.state, 'playing');
  inst.onKey('PLAY_PAUSE'); assert.strictEqual(p.state, 'paused');
  inst.onKey('UP'); inst.onKey('DOWN'); inst.onKey('CH_UP');
  assert.strictEqual(calls.filter((c) => c[0] === 'open').length, 1);
});

test('VOD: el overlay muestra tiempo/duración y barra de progreso; fin de stream vuelve atrás', () => {
  const { inst, p, handlers, backs } = setup('vod');
  p.time = 25000; p.dur = 100000; handlers.time(25000);
  const texts = []; (function walk(e) { texts.push(e.textContent); e.children.forEach(walk); })(inst.el);
  assert.ok(texts.includes('0:25 / 1:40'), texts.join('|'));
  let fillW; (function walk(e) { if (e.style.width) fillW = e.style.width; e.children.forEach(walk); })(inst.el);
  assert.strictEqual(fillW, '25%');
  handlers.ended();
  assert.strictEqual(backs.length, 1);
});

test('Directo: ←/→ no saltan, ended no vuelve atrás, ↑ hace zapping', () => {
  const { inst, calls, handlers, backs } = setup('live');
  inst.onKey('RIGHT'); inst.onKey('LEFT');
  assert.strictEqual(calls.filter((c) => c[0] === 'seekBy').length, 0);
  handlers.ended && handlers.ended();
  assert.strictEqual(backs.length, 0);
  inst.onKey('UP');
  assert.strictEqual(calls.filter((c) => c[0] === 'open').length, 2);
});
