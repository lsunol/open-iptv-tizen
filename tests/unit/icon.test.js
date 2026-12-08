'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const APP = path.join(__dirname, '..', '..', 'app');

test('icono del lanzador: PNG 512x512 (cuadrado: el lanzador de la QN95A dibuja el icono en un recuadro cuadrado) sin canal alfa y declarado en config.xml', () => {
  const b = fs.readFileSync(path.join(APP, 'icon.png'));
  assert.equal(b.toString('latin1', 1, 4), 'PNG');
  assert.equal(b.readUInt32BE(16), 512);
  assert.equal(b.readUInt32BE(20), 512);
  assert.equal(b[25], 2, 'color type 2 = RGB (sin transparencia)');
  const cfg = fs.readFileSync(path.join(APP, 'config.xml'), 'utf8');
  assert.match(cfg, /<icon src="icon\.png"/);
  assert.match(cfg, /<name>Open IPTV<\/name>/);
});
