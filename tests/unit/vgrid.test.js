'use strict';
const test = require('node:test');
const assert = require('node:assert');
const vgrid = require('../../app/js/ui/vgrid.js');

// DOM mínimo: lo justo para vgrid.
function fakeEl(tag) {
  const attrs = {};
  return { tag, style: {}, className: '', hidden: false, children: [], listeners: {}, _attrs: attrs, scrollTop: 0, scrollLeft: 0,
    setAttribute(k, v) { attrs[k] = v; }, getAttribute(k) { return attrs[k]; }, removeAttribute(k) { delete attrs[k]; },
    appendChild(c) { this.children.push(c); return c; }, addEventListener(t, f) { this.listeners[t] = f; } };
}
const doc = { createElement: fakeEl, activeElement: null };
function make(count, extra, index) {
  const focused = [];
  const focus = { focusEl(e) { focused.push(e); doc.activeElement = e; return true; } };
  const seen = [], fills = [];
  const g = vgrid.create(Object.assign({ doc, focus, name: 'channels', cols: 5, visibleRows: 2, rowHeight: 446, colWidth: 272,
    fill(card, i) { card.text = 'p' + i; fills.push(i); }, onActive(i) { seen.push(i); }, onEdge(a) { seen.push(a); } }, extra));
  g.setCount(count, index || 0);
  return { g, focused, seen, fills };
}
const visibleIdx = (g) => g.rows().filter((r) => !r.hidden).map((r) => Number(r.getAttribute('data-index'))).sort((a, b) => a - b);

test('targetIndex: ←/→ ±1, ↑/↓ ±cols, bordes y última fila incompleta', () => {
  const t = (a, i, n) => vgrid.targetIndex(a, i, n, 5, 2);
  assert.strictEqual(t('RIGHT', 0, 13), 1);
  assert.strictEqual(t('RIGHT', 4, 13), 5);          // pasa a la fila siguiente
  assert.strictEqual(t('RIGHT', 12, 13), -1);        // en la última: no hace nada
  assert.deepStrictEqual(t('LEFT', 5, 13), { edge: 'LEFT' });  // col 0 → sale hacia categorías
  assert.strictEqual(t('LEFT', 7, 13), 6);
  assert.deepStrictEqual(t('UP', 3, 13), { edge: 'UP' });  // fila 0 → buscador
  assert.strictEqual(t('UP', 8, 13), 3);
  assert.strictEqual(t('DOWN', 2, 13), 7);
  assert.strictEqual(t('DOWN', 9, 13), 12);          // fila incompleta: va a la última tarjeta
  assert.strictEqual(t('DOWN', 12, 13), -1);         // ya en la última fila
  assert.strictEqual(t('CH_DOWN', 3, 13), 12);       // página = 2 filas, con clamp
  assert.strictEqual(t('CH_UP', 12, 13), 2);
  assert.strictEqual(t('CH_UP', 2, 13), 0);
});

test('windowFirstRow: mantiene la fila del foco dentro de las filas visibles', () => {
  assert.strictEqual(vgrid.windowFirstRow(0, 1, 2, 10), 0);
  assert.strictEqual(vgrid.windowFirstRow(0, 2, 2, 10), 1);
  assert.strictEqual(vgrid.windowFirstRow(3, 2, 2, 10), 2);
  assert.strictEqual(vgrid.windowFirstRow(8, 9, 2, 10), 8);
  assert.strictEqual(vgrid.windowFirstRow(5, 0, 2, 1), 0);
});

test('con 5 000 elementos nunca hay más de 20 nodos; solo las filas de la ventana (±1) están visibles', () => {
  const { g } = make(5000);
  assert.strictEqual(g.nodeCount(), 20);
  assert.strictEqual(g.el.children[0].children.length, 20);
  assert.deepStrictEqual(visibleIdx(g), Array.from({ length: 15 }, (_, i) => i)); // filas 0..2 (sin fila previa)
  for (let i = 0; i < 40; i++) g.el._onKey('DOWN');
  assert.strictEqual(g.index(), 200);
  assert.strictEqual(g.firstRow(), 39);
  const v = visibleIdx(g);
  assert.ok(v.length <= 20 && v[0] === 190 && v[v.length - 1] === 209, `ventana ${v[0]}..${v[v.length - 1]}`);
  assert.strictEqual(g.nodeCount(), 20);
});

test('desplaza el contenedor con translateY(-fila*446) y posiciona cada tarjeta por columna/fila', () => {
  const { g } = make(100);
  const grid = g.el.children[0];
  assert.strictEqual(grid.style.transform, 'translateY(0px)');
  for (let i = 0; i < 3; i++) g.el._onKey('DOWN'); // fila 3 → ventana empieza en la 2
  assert.strictEqual(grid.style.transform, 'translateY(-892px)');
  const card = g.currentRow();
  assert.strictEqual(card.style.left, '0px');
  assert.strictEqual(card.style.top, '1338px');
});

test('→/↓ enfocan la tarjeta correcta y avisan onActive; ← en columna 0 y ↑ en fila 0 avisan onEdge', () => {
  const { g, focused, seen } = make(13);
  g.el._onKey('RIGHT');
  assert.strictEqual(g.index(), 1);
  assert.strictEqual(focused[focused.length - 1], g.currentRow());
  assert.strictEqual(seen[seen.length - 1], 1);
  g.el._onKey('DOWN');
  assert.strictEqual(g.index(), 6);
  g.el._onKey('LEFT'); g.el._onKey('LEFT');
  assert.strictEqual(g.index(), 5);
  assert.ok(g.el._onKey('LEFT'));
  assert.strictEqual(seen[seen.length - 1], 'LEFT');
  g.el._onKey('UP');
  assert.strictEqual(g.index(), 0);
  g.el._onKey('UP');
  assert.strictEqual(seen[seen.length - 1], 'UP');
  assert.strictEqual(g.index(), 0);
});

test('última fila incompleta: ↓ va a la última tarjeta y CH± pagina', () => {
  const { g } = make(13, {}, 9);
  g.el._onKey('DOWN');
  assert.strictEqual(g.index(), 12);
  g.el._onKey('DOWN');
  assert.strictEqual(g.index(), 12);
  g.el._onKey('CH_UP');
  assert.strictEqual(g.index(), 2);
  g.el._onKey('CH_DOWN');
  assert.strictEqual(g.index(), 12);
});

test('fill solo se invoca cuando el nodo cambia de elemento; setCount fuerza el repintado', () => {
  const { g, fills } = make(100);
  const n0 = fills.length;
  g.paint();
  assert.strictEqual(fills.length, n0, 'repintar sin cambios no vuelve a rellenar');
  g.el._onKey('RIGHT');
  assert.strictEqual(fills.length, n0, 'moverse dentro de la ventana no rellena');
  g.setCount(50, 0);
  assert.ok(fills.length > n0, 'setCount rellena de nuevo');
});

test('setCount con menos elementos oculta nodos; 0 elementos → índice -1 y las teclas no se consumen', () => {
  const { g } = make(7);
  assert.strictEqual(g.rows().filter((r) => !r.hidden).length, 7);
  g.setCount(0);
  assert.strictEqual(g.index(), -1);
  assert.strictEqual(g.rows().filter((r) => !r.hidden).length, 0);
  assert.strictEqual(g.el._onKey('DOWN'), false);
  assert.strictEqual(g.currentRow(), null);
});

test('setCount recuerda el índice dado y la ventana lo contiene', () => {
  const { g } = make(100, {}, 47);
  assert.strictEqual(g.index(), 47);
  assert.strictEqual(g.firstRow(), 8);                  // fila 9 con 2 filas visibles
  assert.ok(g.currentRow() && g.currentRow().getAttribute('data-index') === '47');
});

test('setIndex (zapping) recoloca la ventana sin mover el foco; otras teclas no se consumen', () => {
  const { g, focused } = make(100);
  const n = focused.length;
  g.setIndex(60);
  assert.strictEqual(g.index(), 60);
  assert.strictEqual(g.firstRow(), 11);
  assert.strictEqual(focused.length, n);
  assert.strictEqual(g.el._onKey('ENTER'), false);
});

test('click selecciona la tarjeta y avisa onSelect', () => {
  const sel = [];
  const { g } = make(30, { onSelect(i) { sel.push(i); } });
  const card = g.rows().filter((r) => !r.hidden)[7];
  card.listeners.click({ currentTarget: card });
  assert.deepStrictEqual(sel, [Number(card.getAttribute('data-index'))]);
  assert.strictEqual(g.index(), sel[0]);
});
