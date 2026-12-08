'use strict';
// UX v2 (F4): modal con iconos en botones, y reproductor (overlay v2: logo, estado ▶/⏸, thumb, pause-badge, bloque de carga).
const test = require('node:test');
const assert = require('node:assert');
const comps = require('../../app/js/ui/components.js');
const screenPlayer = require('../../app/js/ui/screen-player.js');

function fakeEl(tag, cls, text) {
  const e = { tag, children: [], style: {}, hidden: false, textContent: text || '', attrs: {}, parentNode: null, className: cls || '',
    classList: { add(c) { e.className += ' ' + c; } },
    get firstChild() { return e.children[0] || null; },
    appendChild(c) { c.parentNode = e; e.children.push(c); return c; },
    removeChild(c) { e.children = e.children.filter((x) => x !== c); c.parentNode = null; },
    setAttribute(k, v) { e.attrs[k] = v; if (k === 'class') e.className = v; }, setAttributeNS(n, k, v) { e.attrs[k] = v; }, addEventListener() {} };
  return e;
}
const cls = (e) => (e.className || '').split(' ');
const find = (n, c) => { if (cls(n).indexOf(c) >= 0) return n; for (const k of n.children) { const r = find(k, c); if (r) return r; } return null; };

function setup(kind) {
  const handlers = {};
  const p = { state: 'idle', time: 0, dur: 100000,
    on(n, cb) { handlers[n] = cb; return () => {}; }, open() { p.state = 'playing'; }, play() { p.state = 'playing'; }, pause() { p.state = 'paused'; },
    seekBy() { return true; }, close() {}, getState: () => p.state, getTime: () => p.time, getDuration: () => p.dur };
  global.window = { Iptv: { player: { createPlayer: () => p } } };
  const painted = [];
  const ctx = {
    ui: { el: fakeEl, icon: (n) => fakeEl('svg', 'i', 'icon:' + n), loading: { track: (x) => x }, errorView: (o) => { const e = fakeEl('err'); e.opts = o; return e; } },
    logoLib: { paint: (box, name) => painted.push(name) },
    focus: { enter() {} }, store: { saveLastChannel() {} }
  };
  const list = [{ id: '1', name: 'Canal 1', group: 'Deportes', num: 7, url: 'http://x/live/u/p/1.m3u8' }];
  const inst = screenPlayer.create(ctx)({ list, index: 0, kind, sourceId: 's' }, { back() {} });
  inst.onShow();
  return { inst, p, handlers, painted };
}

test('modal: el icono de un botón se pasa a button(); sin icono la clase sigue siendo exacta', () => {
  const nodes = {};
  const doc = {
    createElement: (t) => fakeEl(t), createElementNS: (ns, t) => fakeEl(t), createTextNode: (t) => ({ text: String(t) }),
    getElementById: (id) => nodes[id] || null
  };
  nodes['modal-root'] = fakeEl('div');
  const ui = comps.createComponents({ doc, focus: { pushScope() {}, popScope() {} }, router: { openModal() {}, closeModal() {} } });
  ui.modal({ title: 'T', buttons: [{ label: 'Cancelar' }, { label: 'Borrar', icon: 'trash-2', primary: true, danger: true }] });
  const row = nodes['modal-root'].children[0].children[0].children.slice(-1)[0];
  assert.strictEqual(row.children[0].className, 'btn focusable');
  assert.strictEqual(row.children[0].children.length, 0);
  assert.ok(cls(row.children[1]).indexOf('danger') >= 0);
  assert.strictEqual(row.children[1].children[0].className, 'i');
});

test('player directo: logo del canal pintado, badge EN DIRECTO y sin barra ni botón de estado', () => {
  const { inst, painted } = setup('live');
  assert.deepStrictEqual(painted, ['Canal 1']);
  assert.ok(find(inst.el, 'badge-live'));
  assert.strictEqual(find(inst.el, 'po-state'), null);
  assert.strictEqual(find(inst.el, 'pause-badge'), null);
  assert.strictEqual(find(inst.el, 'po-num').textContent, '7');
});

test('player VOD: thumb sigue al progreso; ⏸ al reproducir y ▶ al pausar; pause-badge presente', () => {
  const { inst, p, handlers } = setup('vod');
  assert.ok(find(inst.el, 'pause-badge'), 'pause-badge');
  handlers.state('playing');
  const st = find(inst.el, 'po-state');
  assert.strictEqual(st.children[0].textContent, 'icon:pause');
  p.time = 40000; handlers.time(40000);
  assert.strictEqual(find(inst.el, 'po-bar-thumb').style.left, '40%');
  assert.strictEqual(find(inst.el, 'po-bar-fill').style.width, '40%');
  p.state = 'paused'; handlers.state('paused');
  assert.strictEqual(inst.el.attrs['data-state'], 'paused');
  assert.strictEqual(st.children[0].textContent, 'icon:play');
  assert.strictEqual(find(inst.el, 'badge-live'), null);
});

test('player: tras 300 ms de carga aparece .player-center y se retira al reproducir (AC-33)', async () => {
  const { inst, p, handlers } = setup('live');
  p.state = 'loading'; // open() fake pasa a playing: forzamos carga pendiente
  assert.strictEqual(find(inst.el, 'player-center'), null);
  await new Promise((r) => setTimeout(r, 350));
  const pc = find(inst.el, 'player-center');
  assert.ok(pc, 'player-center tras 300 ms');
  assert.strictEqual(find(pc, 'pc-sub').textContent, 'Conectando con el canal…');
  handlers.state('playing');
  assert.strictEqual(find(inst.el, 'player-center'), null);
  inst.destroy();
});
