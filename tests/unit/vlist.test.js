'use strict';
const test = require('node:test');
const assert = require('node:assert');
const vlist = require('../../app/js/ui/vlist.js');

// DOM mínimo: lo justo para vlist.
function fakeEl(tag) {
  const attrs = {};
  return { tag, style: {}, className: '', hidden: false, children: [], listeners: {}, _attrs: attrs,
    setAttribute(k, v) { attrs[k] = v; }, getAttribute(k) { return attrs[k]; }, removeAttribute(k) { delete attrs[k]; },
    appendChild(c) { this.children.push(c); return c; }, addEventListener(t, f) { this.listeners[t] = f; } };
}
const doc = { createElement: fakeEl, activeElement: null };
function make(count, extra) {
  const focused = [];
  const focus = { focusEl(e) { focused.push(e); doc.activeElement = e; return true; } };
  const seen = [];
  const o = Object.assign({ doc, focus, name: 't', visible: 5, rowHeight: 50,
    fill(row, i) { row.text = 'r' + i; }, onActive(i) { seen.push(i); }, onEdge(a) { seen.push(a); } }, extra);
  const v = vlist.create(o);
  v.setCount(count, 0);
  return { v, focused, seen };
}

test('nunca crea más nodos que `visible`, sea cual sea el total', () => {
  const { v } = make(5000);
  assert.strictEqual(v.nodeCount(), 5);
  assert.strictEqual(v.el.children.length, 5);
  assert.deepStrictEqual(v.rows().map((r) => r.text), ['r0', 'r1', 'r2', 'r3', 'r4']);
});

test('menos elementos que filas: las sobrantes quedan ocultas', () => {
  const { v } = make(2);
  assert.deepStrictEqual(v.rows().map((r) => r.hidden), [false, false, true, true, true]);
});

test('DOWN/UP mueven por índice, hacen scroll de ventana y enfocan la fila correcta', () => {
  const { v, focused, seen } = make(5000);
  for (let i = 0; i < 7; i++) assert.ok(v.el._onKey('DOWN'));
  assert.strictEqual(v.index(), 7);
  assert.strictEqual(v.start(), 3);
  assert.strictEqual(v.rows()[0].text, 'r3');
  assert.strictEqual(focused[focused.length - 1], v.rows()[4]);
  assert.strictEqual(seen[seen.length - 1], 7);
  v.el._onKey('UP');
  assert.strictEqual(v.index(), 6);
});

test('UP en el primero avisa onEdge; CH_DOWN pagina; DOWN en el último no se sale', () => {
  const { v, seen } = make(20);
  v.el._onKey('UP');
  assert.strictEqual(seen[seen.length - 1], 'UP');
  v.el._onKey('CH_DOWN');
  assert.strictEqual(v.index(), 4);
  for (let i = 0; i < 40; i++) v.el._onKey('DOWN');
  assert.strictEqual(v.index(), 19);
  assert.strictEqual(v.rows()[v.index() - v.start()].text, 'r19');
});

test('sin elementos: no consume teclas; setCount recorta el índice restaurado', () => {
  const { v } = make(0);
  assert.strictEqual(v.el._onKey('DOWN'), false);
  v.setCount(100, 500);
  assert.strictEqual(v.index(), 99);
});

test('click selecciona y llama onSelect con el índice de la fila', () => {
  let sel = -1;
  const { v } = make(100, { onSelect(i) { sel = i; } });
  v.rows()[2].listeners.click({ currentTarget: v.rows()[2] });
  assert.strictEqual(sel, 2);
  assert.strictEqual(v.index(), 2);
});

test('setIndex + currentRow: la fila actual muestra el canal del índice (vuelta del reproductor, AC-18)', () => {
  const { v } = make(5000);
  v.setIndex(42);
  assert.strictEqual(v.index(), 42);
  assert.strictEqual(v.currentRow().text, 'r42');
  assert.strictEqual(v.currentRow().hidden, false);
});
