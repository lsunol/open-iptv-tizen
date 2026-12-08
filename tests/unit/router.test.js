'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createRouter, EXIT_MSG } = require('../../app/js/ui/router.js');

function setup(extra) {
  const log = [], toasts = [];
  let t = 1000, exits = 0;
  const router = createRouter(Object.assign({
    host: { show: (r) => log.push('show:' + r.name), hide: (r) => log.push('hide:' + r.name), destroy: (r) => log.push('destroy:' + r.name) },
    toast: (m) => toasts.push(m), exit: () => { exits++; }, now: () => t,
  }, extra));
  ['home', 'a', 'b'].forEach((n) => router.register(n, () => ({ onShow() { log.push('onShow:' + n); } })));
  return { router, log, toasts, tick: (ms) => { t += ms; }, exits: () => exits };
}

test('push/pop mantienen la pila y llaman al host', () => {
  const s = setup();
  s.router.push('home'); s.router.push('a');
  assert.strictEqual(s.router.depth(), 2);
  s.router.pop();
  assert.deepStrictEqual(s.log, ['onShow:home', 'show:home', 'hide:home', 'onShow:a', 'show:a', 'destroy:a', 'onShow:home', 'show:home']);
});

test('Atrás en pantalla no raíz sube un nivel y NUNCA sale de la app', () => {
  const s = setup();
  s.router.push('home'); s.router.push('a'); s.router.push('b');
  assert.strictEqual(s.router.back(), 'pop');
  assert.strictEqual(s.router.back(), 'pop');
  assert.strictEqual(s.exits(), 0);
  assert.strictEqual(s.router.current().name, 'home');
});

test('Atrás en Inicio: aviso y salida solo con la segunda pulsación en 2 s', () => {
  const s = setup();
  s.router.push('home');
  assert.strictEqual(s.router.back(), 'warn');
  assert.deepStrictEqual(s.toasts, [EXIT_MSG]);
  assert.strictEqual(s.exits(), 0);
  s.tick(1500);
  assert.strictEqual(s.router.back(), 'exit');
  assert.strictEqual(s.exits(), 1);
});

test('Atrás en Inicio: segunda pulsación tardía solo reinicia el aviso', () => {
  const s = setup();
  s.router.push('home');
  s.router.back(); s.tick(2500);
  assert.strictEqual(s.router.back(), 'warn');
  assert.strictEqual(s.exits(), 0);
  assert.strictEqual(s.toasts.length, 2);
});

test('un modal abierto captura Atrás antes que la pantalla', () => {
  const s = setup();
  s.router.push('home');
  let closed = 0;
  s.router.openModal({ close() { closed++; } });
  assert.strictEqual(s.router.back(), 'modal');
  assert.strictEqual(closed, 1);
  assert.strictEqual(s.router.modalCount(), 0);
  assert.strictEqual(s.toasts.length, 0);
});

test('onBack de la pantalla que devuelve true consume Atrás (subnivel)', () => {
  const s = setup();
  let level = 1;
  s.router.register('lvl', () => ({ onBack() { if (level > 0) { level--; return true; } return false; } }));
  s.router.push('home'); s.router.push('lvl');
  assert.strictEqual(s.router.back(), 'screen');
  assert.strictEqual(s.router.back(), 'pop');
  assert.strictEqual(s.router.current().name, 'home');
});

test('push/replace/reset cierran los modales abiertos; pantalla desconocida lanza', () => {
  const s = setup();
  s.router.push('home');
  let closed = 0;
  s.router.openModal({ close() { closed++; } });
  s.router.push('a');
  assert.strictEqual(closed, 1);
  s.router.replace('b');
  assert.strictEqual(s.router.current().name, 'b');
  assert.strictEqual(s.router.depth(), 2);
  s.router.reset('home');
  assert.strictEqual(s.router.depth(), 1);
  assert.throws(() => s.router.push('nope'), /no registrada/);
});
