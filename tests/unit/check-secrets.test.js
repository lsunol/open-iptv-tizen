'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const TOOL = path.join(ROOT, 'tools/check-secrets.mjs');
let mod;
test.before(async () => { mod = await import(require('node:url').pathToFileURL(TOOL).href); });

// Valores ficticios montados por partes para no marcar este fichero.
const U = 'al' + 'ice', P = 's3' + 'cret';

test('detecta user:pass@, query y rutas Xtream con credenciales', () => {
  assert.equal(mod.scanText('a', 'x http://' + U + ':' + P + '@h/').length, 1);
  assert.equal(mod.scanText('a', 'http://h/p.php?username=' + U + '&password=' + P).length, 2);
  assert.equal(mod.scanText('a', 'http://h/live/' + U + '/' + P + '/1.ts').length, 1);
  assert.equal(mod.scanText('a', '-----BEGIN ' + 'PRIVATE KEY-----').length, 1);
});

test('permite credenciales de prueba y placeholders', () => {
  const ok = [
    'http://h/p.php?username=demo&password=demo',
    'http://h/live/demo/demo/1.ts',
    'http://h/live/<u>/<p>/1.ts',
    'http://h/live/***/***/1.ts',
    '?password=***',
    'http://h/movie/{{U}}/{{P}}/1.mp4',
    'http://h/p.php?username=bad&password=bad',
  ];
  for (const t of ok) assert.deepEqual(mod.scanText('a', t), [], t);
});

test('marca ficheros prohibidos (.p12, .env.local, .tv-token, .wgt)', () => {
  for (const f of ['cert/a.p12', '.env.local', '.tv-token', 'x/y.wgt']) assert.equal(mod.scanFileName(f).length, 1, f);
  assert.equal(mod.scanFileName('app/index.html').length, 0);
});

test('CLI: el repo está limpio (exit 0)', () => {
  const r = spawnSync(process.execPath, [TOOL], { encoding: 'utf8', cwd: ROOT });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
