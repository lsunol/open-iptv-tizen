'use strict';
const test = require('node:test');
const assert = require('node:assert');
const poster = require('../../app/js/lib/poster.js');

function node(tag) {
  return { tag, className: '', style: {}, children: [], textContent: '', attrs: {},
    appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
    removeChild(c) { this.children.splice(this.children.indexOf(c), 1); return c; },
    get firstChild() { return this.children[0] || null; },
    removeAttribute(k) { delete this.attrs[k]; } };
}
// Reloj y rAF manuales; Image falsa que dispara onload cuando se le asigna src y se llama a load().
function env() {
  const timers = []; const imgs = [];
  const doc = { createElement: node, defaultView: { Image: function () { const i = node('img'); imgs.push(i); return i; } } };
  const o = { doc, delay: 120, icon: (n) => { const s = node('svg'); s.className = 'i-' + n; return s; },
    setTimeout: (f) => { timers.push(f); return timers.length; },
    clearTimeout: (id) => { timers[id - 1] = null; },
    raf: (f) => f() };
  return { o, timers, imgs, run: () => timers.splice(0).forEach((f) => f && f()) };
}

test('pinta el respaldo al instante (degradado + icono film + iniciales) y no pide la imagen todavía', () => {
  const { o, timers, imgs } = env();
  const box = node('span');
  poster.paint(box, 'Ciudad en Llamas', 'http://x/p.jpg', o);
  const fb = box.children[0];
  assert.strictEqual(fb.className, 'poster-fb');
  assert.match(fb.style.background, /^linear-gradient/);
  assert.strictEqual(fb.children[0].className, 'i-film');
  assert.strictEqual(fb.children[1].textContent, 'CE');
  assert.strictEqual(imgs.length, 0);
  assert.strictEqual(timers.length, 1);
});

test('tras el retardo crea la imagen y, al cargar, la añade con la clase .on', () => {
  const e = env();
  const box = node('span');
  poster.paint(box, 'Eco', ' http://x/p.jpg ', e.o);
  e.run();
  assert.strictEqual(e.imgs.length, 1);
  assert.strictEqual(e.imgs[0].src, 'http://x/p.jpg');
  e.imgs[0].onload();
  assert.strictEqual(box.children[1], e.imgs[0]);
  assert.strictEqual(e.imgs[0].className, 'poster-img on');
});

test('si el nodo se recicla antes del retardo, la petición se cancela', () => {
  const e = env();
  const box = node('span');
  poster.paint(box, 'Uno', 'http://x/1.jpg', e.o);
  poster.paint(box, 'Dos', 'http://x/2.jpg', e.o);   // reciclado
  e.run();
  assert.strictEqual(e.imgs.length, 1, 'solo la última película pide imagen');
  assert.strictEqual(e.imgs[0].src, 'http://x/2.jpg');
});

test('un onload tardío de una película anterior se ignora; clear libera la imagen', () => {
  const e = env();
  const box = node('span');
  poster.paint(box, 'Uno', 'http://x/1.jpg', e.o);
  e.run();
  const old = e.imgs[0];
  const oldLoad = old.onload;
  poster.paint(box, 'Dos', null, e.o);
  assert.strictEqual(old.onload, null);
  oldLoad();                                           // llega tarde
  assert.strictEqual(box.children.length, 1, 'solo el respaldo de la película nueva');
  assert.strictEqual(box.children[0].children[1].textContent, 'DO');
  poster.paint(box, 'Tres', 'http://x/3.jpg', e.o);
  e.run();
  const img = e.imgs[1]; img.attrs.src = 'x';
  poster.clear(box);
  assert.strictEqual(img.attrs.src, undefined, 'removeAttribute(src) al reciclar');
  assert.strictEqual(box.children.length, 0);
});

test('sin URL usable (vacía o no http) no se programa ninguna carga; onerror deja el respaldo', () => {
  const e = env();
  const box = node('span');
  poster.paint(box, 'A', '', e.o);
  poster.paint(box, 'B', 'ftp://x/a.jpg', e.o);
  assert.strictEqual(e.timers.length, 0);
  poster.paint(box, 'C', 'https://x/c.jpg', e.o);
  e.run();
  e.imgs[0].onerror && e.imgs[0].onerror();
  assert.strictEqual(box.children.length, 1);
});
