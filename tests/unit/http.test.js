'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createHttp } = require('../../app/js/adapters/http.js');
const xtream = require('../../app/js/lib/xtream.js');

function fakeXhr(behavior) {
  return function FakeXhr() {
    const x = this;
    x.open = (m, u) => { x.method = m; x.url = u; };
    x.send = () => setImmediate(() => behavior(x));
    x.abort = () => { x.aborted = true; if (x.onabort) x.onabort(); };
  };
}

test('resuelve {status, body} con respuesta 200', async () => {
  const http = createHttp({ XMLHttpRequest: fakeXhr((x) => { x.status = 200; x.responseText = '{"a":1}'; x.onload(); }) });
  assert.deepStrictEqual(await http('http://h/x', { timeout: 1000 }), { status: 200, body: '{"a":1}' });
});

test('un 404 resuelve con status (lo interpreta el cliente)', async () => {
  const http = createHttp({ XMLHttpRequest: fakeXhr((x) => { x.status = 404; x.responseText = 'no'; x.onload(); }) });
  assert.strictEqual((await http('http://h/x', { timeout: 1000 })).status, 404);
});

test('error de red -> code NETWORK', async () => {
  const http = createHttp({ XMLHttpRequest: fakeXhr((x) => x.onerror()) });
  await assert.rejects(http('http://h/x', { timeout: 1000 }), (e) => e.code === 'NETWORK');
});

test('ontimeout -> code TIMEOUT', async () => {
  const http = createHttp({ XMLHttpRequest: fakeXhr((x) => x.ontimeout()) });
  await assert.rejects(http('http://h/x', { timeout: 1000 }), (e) => e.code === 'TIMEOUT' && e.name === 'TimeoutError');
});

test('temporizador propio: si el XHR no responde, TIMEOUT y abort()', async () => {
  let inst;
  const F = function () { inst = this; this.open = () => {}; this.send = () => {}; this.abort = () => { this.aborted = true; }; };
  const http = createHttp({ XMLHttpRequest: F });
  await assert.rejects(http('http://h/x', { timeout: 30 }), (e) => e.code === 'TIMEOUT');
  assert.strictEqual(inst.aborted, true);
  assert.strictEqual(inst.timeout, 30);
});

test('sin XMLHttpRequest -> NETWORK; excepción en open -> NETWORK', async () => {
  await assert.rejects(createHttp({ XMLHttpRequest: null })('http://h', {}), (e) => e.code === 'NETWORK');
  const Bad = function () { this.open = () => { throw new Error('boom'); }; };
  await assert.rejects(createHttp({ XMLHttpRequest: Bad })('http://h', {}), (e) => e.code === 'NETWORK');
});

test('encaja con xtream.js: TIMEOUT/NETWORK se tipan y el mensaje no filtra credenciales', async () => {
  const mk = (b) => xtream.create({ server: 'http://srv.test', username: 'demo', password: 'secretpw', timeout: 50,
    http: createHttp({ XMLHttpRequest: fakeXhr(b) }) });
  await assert.rejects(mk((x) => x.ontimeout()).auth(), (e) => e.code === 'TIMEOUT');
  await assert.rejects(mk((x) => x.onerror()).auth(), (e) => e.code === 'NETWORK' && !/secretpw/.test(e.message));
});
