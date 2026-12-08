'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..', '..');
let ctx;

function get(p, headers) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port: ctx.port, path: p, headers: headers || {} }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { const buf = Buffer.concat(chunks); resolve({ status: res.statusCode, headers: res.headers, buf, text: buf.toString('utf8') }); });
    });
    req.on('error', reject);
  });
}
const json = (r) => JSON.parse(r.text);
const X = '/xtream/player_api.php?username=demo&password=demo';

test.before(async () => {
  const mod = await import(pathToFileURL(path.join(ROOT, 'tools', 'mock-server.mjs')).href);
  const media = fs.mkdtempSync(path.join(os.tmpdir(), 'iptv-media-'));
  fs.mkdirSync(path.join(media, 'hls'));
  fs.writeFileSync(path.join(media, 'hls', 'index.m3u8'), '#EXTM3U\n#EXTINF:4,\nseg0.ts\n#EXT-X-ENDLIST\n');
  fs.writeFileSync(path.join(media, 'hls', 'seg0.ts'), Buffer.from('0123456789'));
  fs.writeFileSync(path.join(media, 'vod.mp4'), Buffer.from('0123456789'));
  const server = mod.createMockServer({ mediaDir: media });
  const addr = await mod.listen(server, 0, '127.0.0.1');
  ctx = { server, port: addr.port, media };
});
test.after(() => { ctx.server.closeAllConnections(); ctx.server.close(); fs.rmSync(ctx.media, { recursive: true, force: true }); });

test('puerto efímero y estático de app/ + shim de webapis', async () => {
  assert.ok(ctx.port > 0);
  const shim = await get('/$WEBAPIS/webapis/webapis.js');
  assert.strictEqual(shim.status, 200);
  assert.match(shim.headers['content-type'], /javascript/);
  assert.match(shim.text, /avplay/);
  assert.strictEqual((await get('/../package.json')).status, 404);
  assert.strictEqual((await get('/%2e%2e/%2e%2e/package.json')).status, 404);
  assert.strictEqual((await get('/no-existe.html')).status, 404);
});

test('xtream: auth demo/demo ok, bad/bad auth:0, {{BASE}} sustituido', async () => {
  const ok = json(await get(X));
  assert.strictEqual(ok.user_info.auth, 1);
  assert.deepStrictEqual(ok.user_info.allowed_output_formats, ['m3u8', 'ts']);
  assert.strictEqual(ok.server_info.url, '127.0.0.1');
  assert.strictEqual(ok.server_info.port, String(ctx.port));
  const bad = json(await get('/xtream/player_api.php?username=bad&password=bad'));
  assert.strictEqual(bad.user_info.auth, 0);
  const badAct = json(await get('/xtream/player_api.php?username=bad&password=bad&action=get_live_streams'));
  assert.strictEqual(badAct.user_info.auth, 0);
});

test('xtream: categorías, streams, filtro por categoría, vod, series, epg base64', async () => {
  const cats = json(await get(X + '&action=get_live_categories'));
  assert.ok(cats.length >= 2 && cats[0].category_name);
  const live = json(await get(X + '&action=get_live_streams'));
  assert.ok(live.length >= 4);
  assert.match(live[0].stream_icon, new RegExp('^http://127\.0\.0\.1:' + ctx.port + '/'));
  const c1 = json(await get(X + '&action=get_live_streams&category_id=2'));
  assert.ok(c1.length >= 1 && c1.every((s) => s.category_id === '2'));
  assert.ok(json(await get(X + '&action=get_vod_categories')).length > 0);
  const vod = json(await get(X + '&action=get_vod_streams'));
  assert.strictEqual(vod[0].container_extension, 'mp4');
  assert.ok(json(await get(X + '&action=get_vod_info&vod_id=100')).movie_data);
  assert.ok(json(await get(X + '&action=get_series_categories')).length > 0);
  assert.ok(json(await get(X + '&action=get_series'))[0].series_id);
  assert.ok(json(await get(X + '&action=get_series_info&series_id=200')).episodes['1'].length > 0);
  const epg = json(await get(X + '&action=get_short_epg&stream_id=1'));
  assert.strictEqual(Buffer.from(epg.epg_listings[0].title, 'base64').toString('utf8'), 'Telediario');
});

test('m3u: ficheros con {{BASE}} sustituido, BOM+CRLF, vacío, malformado, 404', async () => {
  const s = await get('/m3u/simple.m3u');
  assert.strictEqual(s.status, 200);
  assert.ok(s.text.startsWith('#EXTM3U'));
  assert.ok(s.text.includes('http://127.0.0.1:' + ctx.port + '/live/demo/demo/1.m3u8'));
  assert.ok(!s.text.includes('{{'));
  const b = await get('/m3u/bom-crlf.m3u');
  assert.deepStrictEqual([...b.buf.slice(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.ok(b.text.includes('\r\n'));
  assert.strictEqual((await get('/m3u/empty.m3u')).text, '');
  assert.ok(!(await get('/m3u/malformed.m3u')).text.startsWith('#EXTM3U'));
  for (const f of ['attrs.m3u', 'vod-mixed.m3u']) assert.strictEqual((await get('/m3u/' + f)).status, 200);
  assert.strictEqual((await get('/m3u/nope.m3u')).status, 404);
});

test('big: 5000 canales en m3u y en xtream', async () => {
  const m = await get('/big/live.m3u');
  assert.strictEqual(m.text.split('\n').filter((l) => l.startsWith('#EXTINF')).length, 5000);
  const all = json(await get('/big/player_api.php?username=demo&password=demo&action=get_live_streams'));
  assert.strictEqual(all.length, 5000);
});

test('fail: 404, 500, badjson, html y slow', async () => {
  assert.strictEqual((await get('/fail/404')).status, 404);
  assert.strictEqual((await get('/fail/500')).status, 500);
  const bj = await get('/fail/badjson');
  assert.strictEqual(bj.status, 200);
  assert.throws(() => JSON.parse(bj.text));
  const h = await get('/fail/html');
  assert.match(h.headers['content-type'], /text\/html/);
  const t0 = Date.now();
  const sl = await get('/fail/slow?ms=250');
  assert.ok(Date.now() - t0 >= 240);
  assert.strictEqual(sl.status, 200);
});

test('cors: por defecto *, cors=0 sin cabeceras, preflight OPTIONS', async () => {
  assert.strictEqual((await get('/m3u/simple.m3u')).headers['access-control-allow-origin'], '*');
  assert.strictEqual((await get('/m3u/simple.m3u?cors=1')).headers['access-control-allow-origin'], '*');
  assert.strictEqual((await get('/m3u/simple.m3u?cors=0')).headers['access-control-allow-origin'], undefined);
  assert.strictEqual((await get(X + '&cors=0')).headers['access-control-allow-origin'], undefined);
  const st = await new Promise((resolve) => {
    http.request({ host: '127.0.0.1', port: ctx.port, path: '/m3u/simple.m3u', method: 'OPTIONS' }, (r) => { r.resume(); resolve(r); }).end();
  });
  assert.strictEqual(st.statusCode, 204);
  assert.strictEqual(st.headers['access-control-allow-origin'], '*');
});

test('streams: m3u8 reescrito a absolutas, ts, mp4 con Range, credenciales erróneas 401', async () => {
  const pl = await get('/live/demo/demo/1.m3u8');
  assert.strictEqual(pl.status, 200);
  assert.ok(pl.text.includes('http://127.0.0.1:' + ctx.port + '/media/hls/seg0.ts'));
  assert.strictEqual((await get('/media/hls/seg0.ts')).status, 200);
  assert.strictEqual((await get('/live/demo/demo/1.ts')).status, 200);
  const mp4 = await get('/movie/demo/demo/100.mp4');
  assert.strictEqual(mp4.status, 200);
  assert.strictEqual(mp4.headers['accept-ranges'], 'bytes');
  const part = await get('/movie/demo/demo/100.mp4', { Range: 'bytes=2-4' });
  assert.strictEqual(part.status, 206);
  assert.strictEqual(part.text, '234');
  assert.strictEqual(part.headers['content-range'], 'bytes 2-4/10');
  assert.strictEqual((await get('/series/demo/demo/200.mp4')).status, 200);
  assert.strictEqual((await get('/live/bad/bad/1.m3u8')).status, 401);
});

test('streams sin media generada: 503 con pista', async () => {
  const mod = await import(pathToFileURL(path.join(ROOT, 'tools', 'mock-server.mjs')).href);
  const srv = mod.createMockServer({ mediaDir: path.join(ctx.media, 'nada') });
  const addr = await mod.listen(srv, 0, '127.0.0.1');
  const r = await new Promise((resolve) => http.get({ host: '127.0.0.1', port: addr.port, path: '/live/demo/demo/1.m3u8' }, (res) => { let t = ''; res.on('data', (c) => (t += c)); res.on('end', () => resolve({ s: res.statusCode, t })); }));
  srv.close();
  assert.strictEqual(r.s, 503);
  assert.match(r.t, /gen-media/);
});
