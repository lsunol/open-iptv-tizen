'use strict';
const test = require('node:test');
const assert = require('node:assert');
const logo = require('../../app/js/lib/logo.js');
const sources = require('../../app/js/ui/screen-sources.js');
const comps = require('../../app/js/ui/components.js');

test('logo: iniciales', () => {
  assert.strictEqual(logo.initials('La 1 HD'), 'L1');
  assert.strictEqual(logo.initials('Antena3'), 'AN');
  assert.strictEqual(logo.initials('|ES| MY LIVE'), 'ML');
  assert.strictEqual(logo.initials(''), '?');
  assert.strictEqual(logo.initials('***'), '?');
  assert.strictEqual(logo.initials('ñandú tv'), 'ÑT');
});

test('logo: hue estable y en rango; degradado con hsl', () => {
  assert.strictEqual(logo.hue('Canal'), logo.hue('Canal'));
  for (const n of ['', 'a', 'Telecinco', 'x'.repeat(500)]) { const h = logo.hue(n); assert(h >= 0 && h < 360); }
  assert(/^linear-gradient\(135deg,hsl\(\d+,55%,42%\),hsl\(\d+,55%,32%\)\)$/.test(logo.gradient('Canal')));
});

test('logo: solo URLs http(s) son utilizables', () => {
  assert(logo.usableUrl('http://h/a.png') && logo.usableUrl(' HTTPS://h/a.png'));
  for (const u of ['', null, undefined, 'javascript:1', 'data:image/png;base64,AA', '/rel.png']) assert(!logo.usableUrl(u));
});

// Caja falsa mínima (sin DOM) para probar paint: respaldo, carga correcta y reutilización de la fila.
function fakeBox() {
  const kids = [];
  const box = {
    style: {}, textContent: '', classes: new Set(),
    classList: { add(c) { box.classes.add(c); }, remove(c) { box.classes.delete(c); } }, get firstChild() { return kids[0] || null; },
    removeChild(k) { kids.splice(kids.indexOf(k), 1); }, appendChild(k) { kids.push(k); }, kids
  };
  return box;
}
function withImage(fn) {
  const made = [];
  global.Image = function () { made.push(this); };
  try { fn(made); } finally { delete global.Image; }
}

test('logo.paint: sin URL deja iniciales; con URL las mantiene hasta onload; onerror conserva iniciales', () => {
  withImage((made) => {
    const b = fakeBox();
    logo.paint(b, 'La 1', '');
    assert.strictEqual(b.textContent, 'L1'); assert.strictEqual(made.length, 0);
    logo.paint(b, 'La 1', 'http://h/l.png');
    assert.strictEqual(b.textContent, 'L1'); assert.strictEqual(made[0].src, 'http://h/l.png');
    made[0].onerror && made[0].onerror();
    assert.strictEqual(b.textContent, 'L1');
    made[0].onload();
    assert.strictEqual(b.textContent, ''); assert.strictEqual(b.kids[0], made[0]); assert.strictEqual(b.style.background, ''); assert(b.classes.has('has-img'));
  });
});

test('logo.paint: una carga tardía no pisa a la fila reutilizada para otro canal', () => {
  withImage((made) => {
    const b = fakeBox();
    logo.paint(b, 'Uno', 'http://h/1.png');
    logo.paint(b, 'Dos', '');
    made[0].onload();
    assert.strictEqual(b.textContent, 'DO'); assert.strictEqual(b.kids.length, 0); assert(!b.classes.has('has-img'));
  });
});

test('savedMessage: "y activa" solo si la fuente nueva es la activa (P1-5)', () => {
  const src = { id: 'b', name: 'Nueva' };
  assert.strictEqual(sources.savedMessage(false, { activeId: 'b' }, src, ''), 'Fuente añadida y activa: Nueva');
  assert.strictEqual(sources.savedMessage(false, { activeId: 'a' }, src, ''), 'Fuente añadida: Nueva');
  assert.strictEqual(sources.savedMessage(false, { activeId: 'a' }, src, '3 canales'), 'Fuente añadida: Nueva (3 canales)');
  assert.strictEqual(sources.savedMessage(true, { activeId: 'a' }, src, ''), 'Fuente actualizada');
});

// DOM falso mínimo para el modal
function fakeDoc() {
  function node(tag) {
    return { tag, className: '', children: [], textContent: '', type: '', listeners: {}, setAttribute() {},
      appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
      addEventListener(n, f) { this.listeners[n] = f; } };
  }
  const root = node('div');
  return { createElement: node, getElementById: (id) => (id === 'modal-root' ? root : null), root };
}

test('modal: button con danger añade la clase danger y conserva primary', () => {
  const doc = fakeDoc();
  const c = comps.createComponents({ doc, focus: { pushScope() {}, popScope() {} }, router: { openModal() {}, closeModal() {} } });
  c.modal({ title: 't', buttons: [{ label: 'Cancelar' }, { label: 'Borrar', primary: true, danger: true }] });
  const dlg = doc.root.children[0].children[0];
  const row = dlg.children[dlg.children.length - 1];
  assert.strictEqual(row.children[0].className, 'btn focusable');
  assert.strictEqual(row.children[1].className, 'btn focusable primary danger');
});
