'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { checkSource, describeError, summaryText } = require('../../app/js/lib/source-check.js');

const M3U = '#EXTM3U\n#EXTINF:-1 group-title="A",Uno\nhttp://x/1\n#EXTINF:-1 group-title="B",Dos\nhttp://x/2\n#EXTINF:-1 group-title="A",Tres\nhttp://x/3\n';
const m3u = { type: 'm3u', name: 'n', url: 'http://h/list.m3u' };
const xt = { type: 'xtream', name: 'n', server: 'http://h', username: 'demo', password: 'secretpw' };
const ok = (body, status = 200) => () => Promise.resolve({ status, body });

test('m3u ok: resumen de canales y grupos', async () => {
  const r = await checkSource(m3u, { http: ok(M3U) });
  assert.deepStrictEqual(r, { ok: true, summary: { channels: 3, groups: 2 } });
  assert.strictEqual(summaryText(r.summary), '3 canales · 2 grupos');
});

test('m3u: HTTP 404, HTML, vacío, sin canales, red y timeout', async () => {
  let r = await checkSource(m3u, { http: ok('x', 404) });
  assert.strictEqual(r.ok, false); assert.match(r.error.message, /HTTP 404/);
  r = await checkSource(m3u, { http: ok('<html>hola</html>') });
  assert.strictEqual(r.error.code, 'NO_HEADER');
  r = await checkSource(m3u, { http: ok('  ') });
  assert.strictEqual(r.error.code, 'EMPTY');
  r = await checkSource(m3u, { http: ok('#EXTM3U\n') });
  assert.strictEqual(r.error.code, 'EMPTY');
  r = await checkSource(m3u, { http: () => Promise.reject(Object.assign(new Error('x'), { code: 'NETWORK' })) });
  assert.strictEqual(r.error.code, 'NETWORK');
  r = await checkSource(m3u, { http: () => Promise.reject(Object.assign(new Error('x'), { code: 'TIMEOUT' })) });
  assert.strictEqual(r.error.code, 'TIMEOUT');
});

function xtHttp(authOk) {
  return (url) => {
    if (/action=get_live_categories/.test(url)) return Promise.resolve({ status: 200, body: '[{"category_id":"1","category_name":"A"},{"category_id":"2","category_name":"B"}]' });
    if (/action=get_live_streams/.test(url)) return Promise.resolve({ status: 200, body: '[{"stream_id":1,"name":"x","category_id":"1"}]' });
    return Promise.resolve({ status: 200, body: JSON.stringify({ user_info: { auth: authOk ? 1 : 0, status: 'Active' } }) });
  };
}

test('xtream ok y credenciales malas', async () => {
  let r = await checkSource(xt, { http: xtHttp(true) });
  assert.deepStrictEqual(r, { ok: true, summary: { channels: 1, groups: 2 } });
  r = await checkSource(xt, { http: xtHttp(false) });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.error.message, 'Usuario o contraseña incorrectos');
});

test('xtream: HTML, caída y mensajes sin credenciales', async () => {
  let r = await checkSource(xt, { http: ok('<html></html>') });
  assert.strictEqual(r.error.code, 'BAD_RESPONSE'); assert.match(r.error.message, /HTML/);
  r = await checkSource(xt, { http: () => Promise.reject(new Error('fallo http://h/p?' + ['pass', 'word=secretpw'].join(''))) });
  assert.strictEqual(r.error.code, 'NETWORK');
  assert.ok(!JSON.stringify(r).includes('secretpw'));
  r = await checkSource(xt, { http: ok('x', 500) });
  assert.strictEqual(r.error.code, 'BAD_RESPONSE');
});

test('describeError nunca lanza con entradas raras', () => {
  assert.strictEqual(describeError(null).ok, false);
  assert.strictEqual(describeError(undefined).error.code, 'BAD_RESPONSE');
});

const ss = require('../../app/js/ui/screen-sources.js');

test('screen-sources: displayHost oculta ruta, query y credenciales', () => {
  assert.strictEqual(ss.displayHost('HTTP://' + ['u', 'x'].join(':') + '@Host.tv:8080/get.php?q=1'), 'http://Host.tv:8080');
  assert.strictEqual(ss.displayHost('basura'), '');
});

test('screen-sources: connectionChanged solo si cambia URL/servidor/usuario/contraseña', () => {
  const m = { type: 'm3u', name: 'a', url: 'http://h/l.m3u' };
  assert.strictEqual(ss.connectionChanged(m, { url: ' http://h/l.m3u ', name: 'otro' }), false);
  assert.strictEqual(ss.connectionChanged(m, { url: 'http://h/m.m3u' }), true);
  const x = { type: 'xtream', server: 'http://h', username: 'u', password: 'p' };
  assert.strictEqual(ss.connectionChanged(x, { server: 'http://h/', username: 'u', password: 'p' }), false);
  assert.strictEqual(ss.connectionChanged(x, { server: 'http://h', username: 'u', password: 'p2' }), true);
});
