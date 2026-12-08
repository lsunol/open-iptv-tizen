'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const nodeHttp = require('http');
const { pathToFileURL } = require('url');
const xtream = require('../../app/js/lib/xtream.js');

const ROOT = path.join(__dirname, '..', '..');
const FX = path.join(ROOT, 'tests', 'fixtures', 'xtream');
const fx = (n) => fs.readFileSync(path.join(FX, n), 'utf8').replace(/\{\{BASE(_HOST|_PORT)?\}\}/g, 'x');
const BASE = 'http://srv.test:8080';
const PW = ['s3', 'cret'].join(''); // construido en runtime: no es un secreto real

// http inyectado sobre fixtures; registra las URLs pedidas.
function fixtureHttp(respond) {
  const calls = [];
  const map = {
    '': 'auth.json', get_live_categories: 'live_categories.json', get_live_streams: 'live_streams.json',
    get_vod_categories: 'vod_categories.json', get_vod_streams: 'vod_streams.json',
    get_series_categories: 'series_categories.json', get_series: 'series.json', get_series_info: 'series_info.json'
  };
  const fn = (url, o) => {
    calls.push({ url, o });
    if (respond) return respond(url, o);
    const q = new URL(url).searchParams;
    return Promise.resolve({ status: 200, body: fx(map[q.get('action') || '']) });
  };
  fn.calls = calls;
  return fn;
}
const canned = (status, body) => fixtureHttp(() => Promise.resolve({ status, body }));
const mk = (http, extra) => xtream.create(Object.assign({ server: BASE + '/', username: 'demo', password: 'demo', http }, extra));
const rejects = (p, code) => assert.rejects(p, (e) => { assert.strictEqual(e.name, 'XtreamError'); assert.strictEqual(e.code, code); return true; });

test('auth ok: normaliza user_info y elige m3u8', async () => {
  const http = fixtureHttp();
  const a = await mk(http).auth();
  assert.strictEqual(a.status, 'Active');
  assert.deepStrictEqual(a.allowedFormats, ['m3u8', 'ts']);
  assert.strictEqual(a.format, 'm3u8');
  assert.strictEqual(http.calls[0].url, BASE + '/player_api.php?username=demo&password=demo');
  assert.strictEqual(http.calls[0].o.timeout, 20000);
});

test('auth: auth:0 -> AUTH; HTTP 401 -> AUTH; cuenta no activa -> AUTH', async () => {
  await rejects(mk(canned(200, '{"user_info":{"auth":0}}')).auth(), 'AUTH');
  await rejects(mk(canned(401, '')).auth(), 'AUTH');
  await rejects(mk(canned(200, '{"user_info":{"auth":1,"status":"Expired"}}')).auth(), 'AUTH');
});

test('respuestas inesperadas -> BAD_RESPONSE (HTML, JSON inválido, sin user_info, 500, no lista)', async () => {
  await rejects(mk(canned(200, '<!doctype html><h1>portal</h1>')).auth(), 'BAD_RESPONSE');
  await rejects(mk(canned(200, '{"user_info": {"auth": 1')).auth(), 'BAD_RESPONSE');
  await rejects(mk(canned(200, '{}')).auth(), 'BAD_RESPONSE');
  await rejects(mk(canned(500, 'Internal')).auth(), 'BAD_RESPONSE');
  await rejects(mk(canned(404, 'x')).liveStreams(), 'BAD_RESPONSE');
  await rejects(mk(canned(200, '{"a":1}')).liveStreams(), 'BAD_RESPONSE');
  await rejects(mk(canned(200, '{"a":1}')).seriesInfo(1), 'BAD_RESPONSE');
  assert.deepStrictEqual(await mk(canned(200, '[]')).liveStreams(), []);
  assert.deepStrictEqual(await mk(canned(200, '{}')).vodCategories(), []);
});

test('NETWORK y TIMEOUT desde el http inyectado; mensajes sin credenciales', async () => {
  const net = new Error('connect ECONNREFUSED http://demo:' + PW + '@srv.test/player_api.php?username=demo&password=' + PW);
  await assert.rejects(mk(fixtureHttp(() => Promise.reject(net)), { password: PW }).auth(), (e) => {
    assert.strictEqual(e.code, 'NETWORK');
    assert.ok(e.message.indexOf(PW) < 0, e.message);
    return true;
  });
  const t = Object.assign(new Error('timeout'), { code: 'TIMEOUT' });
  await rejects(mk(fixtureHttp(() => Promise.reject(t))).auth(), 'TIMEOUT');
});

test('BAD_RESPONSE no filtra credenciales aunque vengan en el cuerpo', async () => {
  const body = '<html>error en http://demo:' + PW + '@x/ password=' + PW + '</html>';
  await assert.rejects(mk(canned(200, body), { password: PW }).auth(), (e) => e.message.indexOf(PW) < 0);
});

test('categorías normalizadas (live/vod/series)', async () => {
  const c = mk(fixtureHttp());
  const live = await c.liveCategories();
  assert.deepStrictEqual(live[0], { id: '1', name: 'General' });
  assert.strictEqual(live.length, 3);
  assert.ok((await c.vodCategories()).length > 0);
  assert.ok((await c.seriesCategories()).length > 0);
});

test('live: URL m3u8 si allowed incluye m3u8; ts si solo ts', async () => {
  const c = mk(fixtureHttp());
  await c.auth();
  const l = await c.liveStreams();
  assert.strictEqual(l[0].name, 'Canal Uno');
  assert.strictEqual(l[0].id, '1');
  assert.strictEqual(l[0].url, BASE + '/live/demo/demo/1.m3u8');
  assert.strictEqual(c.liveUrl(1, 'ts'), BASE + '/live/demo/demo/1.ts');
  const tsOnly = mk(canned(200, '{"user_info":{"auth":1,"status":"Active","allowed_output_formats":["ts"]}}'));
  assert.strictEqual((await tsOnly.auth()).format, 'ts');
  assert.strictEqual(tsOnly.liveUrl(5), BASE + '/live/demo/demo/5.ts');
});

test('live: filtra por category_id en la petición', async () => {
  const http = fixtureHttp();
  await mk(http).liveStreams('2');
  assert.match(http.calls[0].url, /action=get_live_streams&category_id=2$/);
});

test('vod (AC-25): URL /movie/u/p/id.ext con la extensión del contenedor', async () => {
  const c = mk(fixtureHttp());
  const v = await c.vodStreams();
  assert.strictEqual(v[0].name, 'Película de prueba');
  assert.strictEqual(v[0].url, BASE + '/movie/demo/demo/100.mp4');
  assert.strictEqual(c.movieUrl(7), BASE + '/movie/demo/demo/7.mp4');
});

test('series e info: temporadas ordenadas y URL /series/u/p/id.ext', async () => {
  const c = mk(fixtureHttp());
  const s = await c.series();
  assert.strictEqual(s[0].id, '200');
  assert.strictEqual(s[0].kind, 'series');
  const info = await c.seriesInfo(200);
  assert.strictEqual(info.seasons[0].number, 1);
  assert.strictEqual(info.seasons[0].episodes.length, 2);
  assert.strictEqual(info.seasons[0].episodes[0].url, BASE + '/series/demo/demo/201.mp4');
});

test('credenciales con caracteres especiales se codifican', async () => {
  const http = fixtureHttp();
  const c = mk(http, { username: 'a b', password: 'p&=/' });
  await c.auth();
  assert.ok(http.calls[0].url.endsWith('username=a%20b&password=p%26%3D%2F'));
  assert.strictEqual(c.liveUrl(1, 'ts'), BASE + '/live/a%20b/p%26%3D%2F/1.ts');
});

test('servidor inválido o falta http', () => {
  assert.throws(() => xtream.create({ server: 'ftp://x', http() {} }), (e) => e.code === 'BAD_RESPONSE');
  assert.throws(() => xtream.create({ server: BASE }), TypeError);
});

test('nextFormat (AC-20): reintenta una sola vez con el otro formato', () => {
  assert.strictEqual(xtream.nextFormat('m3u8'), 'ts');
  assert.strictEqual(xtream.nextFormat('ts'), 'm3u8');
  assert.strictEqual(xtream.nextFormat('m3u8', ['m3u8', 'ts']), null);
  assert.strictEqual(xtream.nextFormat('ts', ['ts']), 'm3u8');
  assert.strictEqual(xtream.nextFormat('mkv'), null);
  const tried = ['m3u8'];
  const second = xtream.nextFormat('m3u8', tried); tried.push(second);
  assert.strictEqual(second, 'ts');
  assert.strictEqual(xtream.nextFormat(second, tried), null);
});

// --- integración contra el mock server en puerto efímero ---
function nodeFetch(url) {
  return new Promise((resolve, reject) => {
    const req = nodeHttp.get(url, (res) => {
      const ch = []; res.on('data', (d) => ch.push(d));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(ch).toString('utf8') }));
    });
    req.on('error', reject);
  });
}

test('mock server: auth, listas y fallos (html, badjson, 500, credenciales malas)', async () => {
  const mod = await import(pathToFileURL(path.join(ROOT, 'tools', 'mock-server.mjs')).href);
  const server = mod.createMockServer({});
  const addr = await mod.listen(server, 0, '127.0.0.1');
  try {
    const host = 'http://127.0.0.1:' + addr.port;
    const cl = (p, u, pw) => xtream.create({ server: host + p, username: u || 'demo', password: pw || 'demo', http: nodeFetch });
    const ok = cl('/xtream');
    assert.strictEqual((await ok.auth()).format, 'm3u8');
    assert.ok((await ok.liveStreams()).length > 0);
    assert.ok((await ok.vodStreams()).length > 0);
    assert.ok((await ok.seriesInfo(200)).seasons.length > 0);
    await rejects(cl('/xtream', 'bad', 'bad').auth(), 'AUTH');
    await rejects(cl('/fail/html').auth(), 'BAD_RESPONSE');
    await rejects(cl('/fail/badjson').auth(), 'BAD_RESPONSE');
    await rejects(cl('/fail/500').auth(), 'BAD_RESPONSE');
  } finally { server.closeAllConnections(); server.close(); }
});
