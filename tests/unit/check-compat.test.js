'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.resolve(__dirname, '../..');
const TOOL = path.join(ROOT, 'tools/check-compat.mjs');
const FIX = path.join(ROOT, 'tests/fixtures/compat');
let mod;
test.before(async () => { mod = await import(require('node:url').pathToFileURL(TOOL).href); });

function rules(file) {
  return new Set(mod.scanSource(file, fs.readFileSync(path.join(FIX, path.basename(file)), 'utf8')).map((v) => v.rule));
}

test('detecta cada patrón JS prohibido', () => {
  const r = rules('bad.js');
  for (const id of ['optional-chaining', 'nullish', 'replaceAll', 'at', 'hasOwn', 'structuredClone',
    'abortsignal-timeout', 'import-export', 'private-field']) assert.ok(r.has(id), 'falta ' + id);
});

test('detecta cada patrón CSS prohibido', () => {
  const r = rules('bad.css');
  for (const id of ['gap', 'inset', 'aspect-ratio', 'is-where-has']) assert.ok(r.has(id), 'falta ' + id);
});

test('no hay falsos positivos en comentarios, strings, regex, ternarios ni CSS válido', () => {
  assert.deepEqual(mod.scanSource('good.js', fs.readFileSync(path.join(FIX, 'good.js'), 'utf8')), []);
  assert.deepEqual(mod.scanSource('good.css', fs.readFileSync(path.join(FIX, 'good.css'), 'utf8')), []);
});

test('html: escanea scripts/estilos inline y <script type=module>', () => {
  const v = mod.scanSource('x.html', '<html>\n<script type="module">var a = b?.c;</script>\n<style>.a{gap:1px}</style></html>');
  const ids = v.map((x) => x.rule);
  assert.ok(ids.includes('module-script') && ids.includes('optional-chaining') && ids.includes('gap'));
  assert.equal(v.find((x) => x.rule === 'optional-chaining').line, 2);
});

test('CLI: exit 1 sobre fixtures prohibidos', () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'compat-'));
  fs.copyFileSync(path.join(FIX, 'bad.js'), path.join(dir, 'bad.js'));
  const r = spawnSync(process.execPath, [TOOL, dir], { encoding: 'utf8' });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /optional-chaining/);
});

test('CLI: exit 0 sobre app/', () => {
  const r = spawnSync(process.execPath, [TOOL], { encoding: 'utf8', cwd: ROOT });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
