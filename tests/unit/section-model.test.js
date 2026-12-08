'use strict';
const test = require('node:test');
const assert = require('node:assert');
const model = require('../../app/js/lib/section-model.js');

function xtreamHttp(nStreams) {
  return async (url) => {
    const q = new URL(url).searchParams;
    const a = q.get('action');
    if (!a) return { status: 200, body: JSON.stringify({ user_info: { auth: 1, status: 'Active', allowed_output_formats: ['m3u8', 'ts'] } }) };
    if (a === 'get_live_categories') return { status: 200, body: JSON.stringify([{ category_id: '7', category_name: 'Deportes' }, { category_id: '3', category_name: 'Cine' }, { category_id: '9', category_name: 'Vacía' }]) };
    if (a === 'get_live_streams') {
      const out = [];
      for (let i = 1; i <= nStreams; i++) out.push({ stream_id: i, name: 'Canal ' + i, category_id: i % 2 ? '3' : '7' });
      out.push({ stream_id: 999, name: 'Huérfano', category_id: '55' });
      return { status: 200, body: JSON.stringify(out) };
    }
    throw new Error('acción inesperada ' + a);
  };
}
const SRC = { id: 's1', type: 'xtream', server: 'http://x.test', username: 'demo', password: 'demo' };

test('loadLive Xtream: nombres de categoría, orden de categorías, vacías fuera, huérfanos en Sin grupo', async () => {
  const m = await model.loadLive(SRC, { http: xtreamHttp(4) });
  assert.deepStrictEqual(m.groups.map((g) => g.name + ':' + g.count), ['Deportes:2', 'Cine:2', 'Sin grupo:1']);
  assert.strictEqual(m.channels.length, 5);
  assert.strictEqual(m.channels[0].group, 'Cine');
  assert.strictEqual(m.channels[0].num, 1);
});

test('loadLive M3U: solo live, grupos en orden, id y num asignados', async () => {
  const body = '#EXTM3U\n#EXTINF:-1 group-title="B",Uno\nhttp://a/1.m3u8\n#EXTINF:-1 group-title="A",Dos\nhttp://a/2.m3u8\n' +
    '#EXTINF:-1 group-title="A",Peli\nhttp://a/movie/u/p/3.mp4\n';
  const m = await model.loadLive({ id: 'm', type: 'm3u', url: 'http://a/l.m3u' }, { http: async () => ({ status: 200, body }) });
  assert.deepStrictEqual(m.groups.map((g) => g.name), ['B', 'A']);
  assert.strictEqual(m.channels.length, 2);
  assert.ok(m.channels.every((c) => c.id && c.num));
});

test('loadLive errores: sin fuente, HTTP, vacío, auth', async () => {
  await assert.rejects(model.loadLive(null, {}), (e) => e.code === 'NO_SOURCE');
  await assert.rejects(model.loadLive({ id: 'm', type: 'm3u', url: 'http://a' }, { http: async () => ({ status: 500, body: '' }) }), (e) => e.code === 'HTTP');
  await assert.rejects(model.loadLive({ id: 'm', type: 'm3u', url: 'http://a' }, { http: async () => ({ status: 200, body: '' }) }), (e) => e.code === 'EMPTY');
  await assert.rejects(model.loadLive(SRC, { http: async () => ({ status: 200, body: '{"user_info":{"auth":0}}' }) }), (e) => e.code === 'AUTH');
});

test('viewFor: grupo, búsqueda ≥2 letras sin acentos/mayúsculas, 1 letra = sin filtro', async () => {
  const m = await model.loadLive(SRC, { http: xtreamHttp(10) });
  let v = model.viewFor(m, 1, '');
  assert.strictEqual(v.mode, 'group'); assert.strictEqual(v.group.name, 'Cine');
  v = model.viewFor(m, 1, 'c');
  assert.strictEqual(v.mode, 'group');
  v = model.viewFor(m, 0, 'CANAL 1');
  assert.strictEqual(v.mode, 'search');
  assert.deepStrictEqual(v.items.map((c) => c.name), ['Canal 1', 'Canal 10']);
  v = model.viewFor(m, 0, 'huerfano');
  assert.deepStrictEqual(v.items.map((c) => c.group), ['Sin grupo']);
  assert.strictEqual(model.viewFor(m, 0, 'zzzz').items.length, 0);
});

test('5 000 canales: carga + agrupación + búsqueda rápidas', async () => {
  const t0 = Date.now();
  const m = await model.loadLive(SRC, { http: xtreamHttp(5000) });
  const v = model.viewFor(m, 0, 'canal 49');
  assert.ok(m.channels.length === 5001 && v.items.length > 0);
  assert.ok(Date.now() - t0 < 1500);
});

test('sourceKey cambia con los datos de conexión', () => {
  assert.notStrictEqual(model.sourceKey(SRC), model.sourceKey(Object.assign({}, SRC, { password: 'x' })));
  assert.strictEqual(model.sourceKey(null), '');
});

test('loadVod Xtream (AC-25): get_vod_*, categorías, URL /movie/u/p/id.ext, sin llamar a live', async () => {
  const calls = [];
  const http = async (url) => {
    const a = new URL(url).searchParams.get('action');
    calls.push(a);
    if (!a) return { status: 200, body: JSON.stringify({ user_info: { auth: 1, status: 'Active' } }) };
    if (a === 'get_vod_categories') return { status: 200, body: JSON.stringify([{ category_id: '1', category_name: 'Acción' }, { category_id: '2', category_name: 'Drama' }]) };
    if (a === 'get_vod_streams') return { status: 200, body: JSON.stringify([
      { stream_id: 10, name: 'Peli A', category_id: '2', container_extension: 'mkv' },
      { stream_id: 11, name: 'Peli B', category_id: '1' }]) };
    throw new Error('acción inesperada ' + a);
  };
  const m = await model.load(SRC, 'vod', { http });
  assert.deepStrictEqual(m.groups.map((g) => g.name + ':' + g.count), ['Acción:1', 'Drama:1']);
  assert.strictEqual(m.channels.find((c) => c.id === '10').url, 'http://x.test/movie/demo/demo/10.mkv');
  assert.strictEqual(m.channels.find((c) => c.id === '11').url, 'http://x.test/movie/demo/demo/11.mp4');
  assert.ok(m.channels.every((c) => c.kind === 'vod' && c.num));
  assert.ok(!calls.some((a) => /live/.test(a || '')));
  assert.strictEqual(model.viewFor(m, 0, 'peli b').items.length, 1);
});

test('loadVod M3U: solo entradas vod; sin VOD → modelo vacío', async () => {
  const body = '#EXTM3U\n#EXTINF:-1 group-title="B",Uno\nhttp://a/1.m3u8\n#EXTINF:-1 group-title="Cine",Peli\nhttp://a/movie/u/p/3.mp4\n';
  const src = { id: 'm', type: 'm3u', url: 'http://a/l.m3u' };
  const m = await model.loadVod(src, { http: async () => ({ status: 200, body }) });
  assert.deepStrictEqual(m.channels.map((c) => c.name), ['Peli']);
  assert.deepStrictEqual(m.groups.map((g) => g.name), ['Cine']);
  const none = await model.loadVod(src, { http: async () => ({ status: 200, body: '#EXTM3U\n#EXTINF:-1,Uno\nhttp://a/1.m3u8\n' }) });
  assert.strictEqual(none.channels.length, 0);
});
