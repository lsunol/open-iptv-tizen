'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createList } = require('../../app/js/lib/nav.js');

test('clamp en los extremos', () => {
  const l = createList({ count: 3, visible: 2 });
  assert.equal(l.index, 0);
  assert.equal(l.prev(), false);
  assert.equal(l.index, 0);
  l.next(); l.next();
  assert.equal(l.next(), false);
  assert.equal(l.index, 2);
});

test('wrap', () => {
  const l = createList({ count: 3, visible: 2, wrap: true });
  assert.equal(l.prev(), true);
  assert.equal(l.index, 2);
  assert.equal(l.next(), true);
  assert.equal(l.index, 0);
  l.move(-4);
  assert.equal(l.index, 2);
});

test('page up/down con clamp y ventana visible', () => {
  const l = createList({ count: 25, visible: 10 });
  l.page(1);
  assert.equal(l.index, 10);
  assert.deepEqual(l.windowRange(), { start: 1, end: 11 });
  l.page(1); l.page(1);
  assert.equal(l.index, 24);
  assert.deepEqual(l.windowRange(), { start: 15, end: 25 });
  l.page(-1);
  assert.equal(l.index, 14);
  assert.ok(l.index >= l.start && l.index < l.start + 10);
  l.home();
  assert.equal(l.start, 0);
  l.end();
  assert.equal(l.index, 24);
});

test('la ventana sigue al índice sin saltos', () => {
  const l = createList({ count: 20, visible: 5 });
  for (let i = 0; i < 5; i++) l.next();
  assert.equal(l.start, 1);
  assert.deepEqual(l.windowRange(), { start: 1, end: 6 });
  l.move(-5);
  assert.equal(l.start, 0);
});

test('recordar índice al volver', () => {
  const l = createList({ count: 50, visible: 10 });
  l.setIndex(33);
  l.remember('grupo-a');
  l.setIndex(2);
  assert.equal(l.restore('grupo-a'), true);
  assert.equal(l.index, 33);
  assert.ok(l.index >= l.start && l.index < l.start + 10);
  assert.equal(l.restore('otro'), false);
});

test('lista vacía y cambio de tamaño', () => {
  const l = createList({ count: 0 });
  assert.equal(l.index, -1);
  assert.equal(l.next(), false);
  assert.equal(l.page(1), false);
  assert.deepEqual(l.windowRange(), { start: 0, end: 0 });
  l.setCount(5);
  assert.equal(l.index, 0);
  l.setIndex(4);
  l.setCount(2);
  assert.equal(l.index, 1);
  l.setCount(0);
  assert.equal(l.index, -1);
});
