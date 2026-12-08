#!/usr/bin/env node
/**
 * Capturas de la IMPLEMENTACIÓN real de F4 (reproductor, fuentes, modal, toasts, estados) a 1920x1080 -> docs/ux/shots/impl-{30..35,40..46,50..52,60,61}-*.png,
 * para compararlas con v2-30..35, v2-40..46, v2-50..52 y v2-60..61. Xtream/M3U falsos propios en un puerto local.
 * Uso: node docs/ux/capture-impl-f23.mjs [--cdp-port 9334] [--tag xx]   (Chrome de escritorio propio; nunca la TV)
 */
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHarness } from '../../tests/e2e/harness.mjs';
import { openApp, goMenu, focusInfo, waitSectionReady, waitScreen, waitFor, sleep } from '../../tests/e2e/common.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, 'shots');
mkdirSync(OUT, { recursive: true });
const pi = process.argv.indexOf('--cdp-port');
const ti = process.argv.indexOf('--tag');
const TAG = ti > 0 ? '-' + process.argv[ti + 1] : '';

/* ---------- Xtream falso (datos del prototipo) ---------- */
const GROUPS = [['Deportes', 42], ['Noticias', 18], ['Cine y series', 63], ['Infantil', 24], ['Documentales', 31], ['Música', 27], ['Internacional', 120], ['Autonómicos', 12], ['Reality', 14], ['Local', 9]];
const HEAD = [[101, 'Liga Total 1 HD', 'LT1', '#d6342a'], [102, 'Liga Total 2', null], [103, 'Golazo TV', 'GZ', '#0a7d4a'], [104, 'Motor Sport 24', null], [105, 'Tenis Plus', 'T+', '#1f5fbf'],
  [106, 'Baloncesto Arena', null], [107, 'Ciclismo en Directo', null], [108, 'Rugby Mundial', 'RM', '#6b2fa0'], [109, 'eSports Arena', null], [110, 'Deporte Aventura', null]];
const EXTRA = [[212, 'Liga de Campeones HD', 'LC', '#0f3d91', 'Internacional'], [213, 'Resumen Liga TV', null, '', 'Noticias'], [318, 'Liga Femenina Plus', null, '', 'Deportes'],
  [319, 'Liga Hockey', null, '', 'Deportes'], [402, 'Radio Liga FM', null, '', 'Música']];
const MOVIES = [['Ciudad en Llamas', 1, '7.4'], ['El Último Faro', 2, '8.1'], ['Noche de Neón', 3, '6.9'], ['Tierra Salvaje', 4, ''], ['Código Rojo', 5, '7.0'],
  ['Mar de Sal', 6, '7.8'], ['Los Insomnes', 7, ''], ['La Cena del Jueves', 0, '6.2'], ['Horizonte', 8, '7.5'], ['Frontera', 9, ''],
  ['Eco', 10, '8.3'], ['Sombra Azul', 11, '7.1'], ['La Casa Vacía', 12, '6.6']];
const VGROUPS = [['Todas', 213], ['Acción', 34], ['Comedia', 41], ['Drama', 52], ['Terror', 18], ['Ciencia ficción', 22], ['Animación', 16], ['Documental', 14], ['Estrenos', 9], ['Clásicos', 7]];
const logoSvg = (t, c) => `<svg xmlns="http://www.w3.org/2000/svg" width="184" height="116"><text x="92" y="76" text-anchor="middle" font-family="Arial" font-weight="800" font-size="58" fill="${c}">${t}</text></svg>`;

const mode = { delay: 0, vodEmpty: false, failFirst: false, apiDelay: 0 };
const live = [];
let num = 1;
GROUPS.forEach(([g, n], gi) => {
  for (let k = 0; k < n; k++) {
    const h = gi === 0 && k < HEAD.length ? HEAD[k] : null;
    live.push({ num: h ? h[0] : 1000 + num, name: h ? h[1] : `Canal ${g} ${k + 1}`, stream_type: 'live', stream_id: num, stream_icon: h && h[2] ? `BASE/logo/${h[2]}.svg` : '', category_id: String(gi + 1) });
    num++;
  }
});
EXTRA.forEach(([n, name, t, , g]) => live.push({ num: n, name, stream_type: 'live', stream_id: num++, stream_icon: t ? `BASE/logo/${t}.svg` : '', category_id: String(GROUPS.findIndex((x) => x[0] === g) + 1) }));
const vod = MOVIES.map(([name, p, r], i) => ({ num: i + 1, name, stream_type: 'movie', stream_id: 500 + i, stream_icon: p ? `BASE/poster/${p}.svg` : '', rating: r, category_id: '1', container_extension: 'mp4' }));

const server = createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const base = 'http://127.0.0.1:' + server.address().port;
  const cors = { 'Access-Control-Allow-Origin': '*' };
  const sub = (o) => JSON.parse(JSON.stringify(o).split('BASE').join(base));
  const json = (o) => { res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors)); res.end(JSON.stringify(o)); };
  const done = (fn) => (mode.delay ? setTimeout(fn, mode.delay) : fn());
  let m;
  if ((m = u.pathname.match(/^\/logo\/(.+)\.svg$/))) {
    const all = HEAD.concat(EXTRA).filter((c) => c[2]);
    const c = all.find((x) => x[2] === m[1]);
    res.writeHead(200, Object.assign({ 'Content-Type': 'image/svg+xml' }, cors)); res.end(logoSvg(c[2], c[3])); return;
  }
  if ((m = u.pathname.match(/^\/poster\/(\d+)\.svg$/))) {
    res.writeHead(200, Object.assign({ 'Content-Type': 'image/svg+xml' }, cors)); res.end(readFileSync(resolve(HERE, 'v2/img/poster-' + m[1] + '.svg'))); return;
  }
  if (u.pathname === '/m3u/list.m3u') { res.writeHead(200, Object.assign({ 'Content-Type': 'text/plain' }, cors)); res.end('#EXTM3U\n#EXTINF:-1 group-title="Cine",Canal Uno\nhttp://x/1.m3u8\n#EXTINF:-1 group-title="Cine",Canal Dos\nhttp://x/2.m3u8\n#EXTINF:-1 group-title="Noticias",Canal Tres\nhttp://x/3.m3u8\n'); return; }
  if (u.pathname !== '/player_api.php') { res.writeHead(404, cors); res.end(); return; }
  if (mode.apiDelay) { return setTimeout(() => json({ user_info: { auth: 1, status: 'Active' }, server_info: {} }), mode.apiDelay); }
  if (u.searchParams.get('username') !== 'demo') return json({ user_info: { auth: 0 } });
  const act = u.searchParams.get('action');
  if (!act) return json({ user_info: { auth: 1, status: 'Active' }, server_info: {} });
  if (act === 'get_live_categories') return json(GROUPS.map(([n], i) => ({ category_id: String(i + 1), category_name: n, parent_id: 0 })));
  if (act === 'get_live_streams') return done(() => json(sub(mode.failFirst ? live.map((c, i) => (i === 0 ? Object.assign({}, c, { stream_id: 'fail1' }) : c)) : live)));
  if (act === 'get_vod_categories') return json(mode.vodEmpty ? [] : [{ category_id: '1', category_name: 'Todas', parent_id: 0 }].concat(VGROUPS.slice(1).map(([n], i) => ({ category_id: String(i + 2), category_name: n, parent_id: 0 }))));
  if (act === 'get_vod_streams') return done(() => json(mode.vodEmpty ? [] : sub(vod)));
  return json([]);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port;
const SRC = { id: 'xt-demo', type: 'xtream', name: 'Xtream Demo', server: BASE, username: 'demo', password: 'demo' };
const BAD = { id: 'xt-bad', type: 'xtream', name: 'Roto', server: 'http://127.0.0.1:1', username: 'demo', password: 'demo' };

const h = await createHarness({ cdpPort: pi > 0 ? parseInt(process.argv[pi + 1], 10) : 9334 });
async function shot(name) {
  console.log('    foco:', JSON.stringify((await focusInfo(h)).name));
  await sleep(500); // transiciones de foco (180 ms) + carga diferida de pósters (120 ms) y fundido
  const ses = await h.cdp.send('Target.attachToTarget', { targetId: h.targetId, flatten: true });
  const sid = ses.sessionId;
  try {
    await h.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false }, sid);
    await sleep(150);
    const r = await h.cdp.send('Page.captureScreenshot', { format: 'png' }, sid);
    writeFileSync(resolve(OUT, 'impl-' + name + TAG + '.png'), Buffer.from(r.data, 'base64'));
    await h.cdp.send('Emulation.clearDeviceMetricsOverride', {}, sid);
  } finally { await h.cdp.send('Target.detachFromTarget', { sessionId: sid, targetId: h.targetId }).catch(() => {}); }
  console.log('  shot impl-' + name + TAG);
}
const press = async (k, n = 1) => { for (let i = 0; i < n; i++) await h.press(k); };
const open = (src) => openApp(h, { sources: [src], activeId: src.id });
const M3U = { id: 'm3u-demo', type: 'm3u', name: 'Pruebas M3U', url: BASE + '/m3u/list.m3u' };
const openMany = (list, active) => openApp(h, { sources: list, activeId: active });
const scene = (css) => h.eval(`document.querySelectorAll('object').forEach((o) => { o.style.display = 'none'; }); document.body.style.background = ${JSON.stringify(css)}; true`);
const SCENE = 'radial-gradient(900px 500px at 70% 30%, #f6c978 0%, rgba(246,201,120,0) 60%), linear-gradient(180deg, #2c4f7c 0%, #6a7fa8 45%, #2a3650 46%, #141b2a 100%)';
const LIGHT = 'linear-gradient(180deg, #fbe9b8 0%, #f1f4fb 50%, #aacbe9 100%)';
// typeText pierde '.' y ':' → se rellenan los campos por DOM (value + evento input), como si se hubiera tecleado.
async function fillForm(vals) {
  const keys = ['name', 'server', 'username', 'password'];
  for (let i = 0; i < vals.length; i++) {
    await h.eval(`(() => { const i = document.querySelector('[data-field="${keys[i]}"]'); i.value = ${JSON.stringify(vals[i])}; i.dispatchEvent(new Event('input')); return true; })()`);
  }
}
async function waitPlaying() { await waitFor(h, () => h.eval(`window.__avplay && window.__avplay.state === 'PLAYING'`), 8000, 'PLAYING'); }

try {
  // ---- Reproductor
  await open(SRC); await goMenu(h, 'live'); await waitSectionReady(h);
  await press('ArrowRight'); await press('Enter'); await waitScreen(h, 'player'); await waitPlaying(); await scene(SCENE); await sleep(300); await shot('30-player-live');
  await scene(LIGHT); await shot('31-player-live-claro');
  // VOD
  await open(SRC); await h.eval(`window.__avplay.config.duration = 6480000; window.__avplay.config.autoTick = false; true`);
  await goMenu(h, 'vod'); await waitSectionReady(h); await press('ArrowRight'); await press('Enter'); await waitScreen(h, 'player'); await waitPlaying();
  await h.eval(`window.__avplay.tick(2530000); true`); await scene(SCENE); await sleep(500); await shot('32-player-vod');
  await press('Enter'); await scene(SCENE); await sleep(400); await shot('33-player-vod-pausa');
  // cargando
  await open(SRC); await h.eval(`window.__avplay.config.prepareDelay = 20000; true`);
  await goMenu(h, 'live'); await waitSectionReady(h); await press('ArrowRight'); await press('Enter'); await waitScreen(h, 'player'); await sleep(900);
  await scene('#05070a'); await shot('34-player-cargando');
  // error
  mode.failFirst = true;
  await open(SRC); await goMenu(h, 'live'); await waitSectionReady(h); await press('ArrowRight'); await press('Enter'); await waitScreen(h, 'player');
  await waitFor(h, () => h.eval(`!!document.querySelector('.error-view')`), 10000, 'error'); await scene('#05070a'); await sleep(300); await shot('35-player-error');
  mode.failFirst = false;

  // ---- Fuentes
  await openMany([M3U, SRC], M3U.id); await h.eval(`window.__iptv.summaries['m3u-demo'] = { channels: 3, groups: 2 }; window.__iptv.summaries['xt-demo'] = { channels: 1111, groups: 12 }; true`);
  await goMenu(h, 'sources'); await sleep(300); await shot('40-fuentes-lista');
  await press('Enter'); await sleep(300); await shot('42-fuente-detalle');
  await press('ArrowDown'); await press('Enter'); await sleep(400); await shot('50-modal-borrar'); await press('Escape'); await sleep(200); await press('Escape'); await sleep(300);;
  await h.eval(`window.__iptv.ui.toast('Fuente añadida: Pruebas M3U (3 canales · 2 grupos)', 6000, 'ok'); true`); await sleep(400); await shot('51-toast-ok');
  await h.eval(`window.__iptv.ui.toast('No se pudo cargar la fuente: tiempo de espera agotado', 6000, 'error'); true`); await sleep(400); await shot('52-toast-error');
  await openApp(h, { sources: [], activeId: null }); await sleep(500); await shot('41-fuentes-vacio');
  // formulario Xtream
  await press('ArrowDown'); await press('Enter'); await sleep(300);
  await fillForm(['Mi proveedor', BASE, 'demo', 'demo']); await press('ArrowDown', 2); await sleep(200); await shot('43-form-xtream');
  mode.apiDelay = 6000; await press('ArrowDown', 2); console.log('    pre-enter:', JSON.stringify((await focusInfo(h)).name)); await press('Enter'); await sleep(900); console.log('    state:', await h.eval(`document.querySelector('.screen-sources') ? document.querySelector('.screen-sources').getAttribute('data-view') + ' loading=' + document.getElementById('loading').className : 'none'`)); await shot('45-form-comprobando');
  mode.apiDelay = 0;
  await openApp(h, { sources: [], activeId: null }); await press('ArrowDown'); await press('Enter'); await sleep(300);
  await press('ArrowDown', 4); await press('Enter'); await sleep(400); await shot('44-form-xtream-error');
  await openApp(h, { sources: [], activeId: null }); await press('ArrowDown'); await press('Enter'); await sleep(300);
  await fillForm(['Mal', BASE, 'bad', 'bad']); await press('ArrowDown', 4); await press('Enter'); await sleep(1500); await shot('46-fuentes-credenciales');

  // ---- Series y carga global
  await open(SRC); await goMenu(h, 'series'); await sleep(400); await shot('60-series-proximamente');
  await open(SRC); await h.eval(`document.getElementById('loading').className = 'loading visible'; document.querySelector('#loading .loading-text').textContent = 'Cargando canales…'; true`); await sleep(300); await shot('61-carga-global');
} finally { await h.close(); server.close(); }
