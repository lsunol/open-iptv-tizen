#!/usr/bin/env node
/**
 * Capturas UX de todas las pantallas/estados a 1920x1080 con el mock (revisión UX).
 * Uso: node docs/ux/capture-shots.mjs [--cdp-port 9333]
 * Solo teclas para navegar (las fuentes se siembran en localStorage, como hacen los e2e).
 * Salida: docs/ux/shots/*.png (ignorado por git). No toca app/ ni la TV (usa un Chrome de escritorio propio).
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHarness } from '../../tests/e2e/harness.mjs';
import { openApp, goMenu, waitSectionReady, waitScreen, waitFor, sourcesFor, sleep } from '../../tests/e2e/common.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, 'shots');
const PROTO = process.argv.indexOf('--proto') > 0;   // inyecta docs/ux/proto/proto.css sobre el DOM real (prefijo p-)
const PROTO_CSS = PROTO ? readFileSync(resolve(HERE, 'proto', 'proto.css'), 'utf8') : '';
mkdirSync(OUT, { recursive: true });
const portArg = process.argv.indexOf('--cdp-port');
const cdpPort = portArg > 0 ? parseInt(process.argv[portArg + 1], 10) : 9333;

const h = await createHarness({ cdpPort });
const S = sourcesFor(h.mockBaseUrl);
const base = h.mockBaseUrl;
const SRC = {
  m3u: S.m3uPlayer,
  xt: S.xtream,
  big: { id: 'big-xt', type: 'xtream', name: 'Lista 5000 (Xtream)', server: base + '/big', username: 'demo', password: 'demo' },
  f404: { id: 'f404', type: 'm3u', name: 'Lista rota', url: base + '/fail/404' },
  slow: { id: 'slow', type: 'm3u', name: 'Lista lenta', url: base + '/fail/slow?ms=4000' }
};
const done = [];
async function open(o) {
  await openApp(h, o);
  if (PROTO) await h.eval('(() => { document.querySelectorAll("link[rel=stylesheet]").forEach(l => { l.disabled = true; }); var st = document.createElement("style"); st.id = "proto-css"; st.textContent = ' + JSON.stringify(PROTO_CSS) + '; document.head.appendChild(st); return true; })()');
}
async function shot(name) {
  await sleep(250);
  const ses = await h.cdp.send('Target.attachToTarget', { targetId: h.targetId, flatten: true });
  const sid = ses.sessionId;
  let buf;
  try {
    await h.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false }, sid);
    await sleep(120);
    const r = await h.cdp.send('Page.captureScreenshot', { format: 'png' }, sid);
    buf = Buffer.from(r.data, 'base64');
    await h.cdp.send('Emulation.clearDeviceMetricsOverride', {}, sid);
  } finally { await h.cdp.send('Target.detachFromTarget', { sessionId: sid, targetId: h.targetId }).catch(() => {}); }
  name = (PROTO ? 'p-' : '') + name;
  writeFileSync(resolve(OUT, name + '.png'), buf);
  done.push(name);
  console.log('  shot', name);
}
async function scene(name, fn) {
  console.log('# ' + name);
  try { await fn(); } catch (e) { console.log('  !! ' + name + ' FALLO: ' + e.message); try { await shot('ERR-' + name); } catch (_) { /* nada */ } }
}
const keys = async (...ks) => { for (const k of ks) await h.press(k); };
const press = (k, n = 1) => keys(...Array(n).fill(k));
const fill = (v) => h.eval('(() => { const e = document.activeElement; e.value = ' + JSON.stringify(v) + '; e.dispatchEvent(new Event("input", { bubbles: true })); return true; })()');
// El shim deja un <object> gris de plugin; lo ocultamos y simulamos el plano de vídeo (en la TV el vídeo va debajo de la UI).
const DARK = 'radial-gradient(ellipse at 30% 40%, #2d4a5e, #101a24 70%)';
const LIGHT = 'linear-gradient(135deg,#f4e3b2,#e9eef7 55%,#9ec3e6)';
const fakeVideo = (bg) => h.eval('(() => { var st = document.getElementById("fv") || document.head.appendChild(document.createElement("style")); st.id = "fv"; st.textContent = "object,embed{visibility:hidden!important}"; document.body.style.background = ' + JSON.stringify(bg) + '; return true; })()');
const has = (sel) => h.eval('!!document.querySelector(' + JSON.stringify(sel) + ')');

try {
  await scene('sources-empty', async () => {
    await open( { sources: [] });
    await waitFor(h, () => h.eval(`document.body.getAttribute('data-screen')==='sources'`), 8000, 'sources');
    await shot('01-fuentes-vacio');
    await keys('Escape');                 // Atrás → Inicio sin fuentes
    await sleep(300);
    await shot('02-inicio-sin-fuentes');
    await keys('Escape');
    await shot('03-toast-salir');
  });

  await scene('home', async () => {
    await open( { sources: [SRC.m3u, SRC.xt], activeId: SRC.xt.id });
    await shot('04-inicio-con-fuentes');
    await press('ArrowDown', 1); await shot('05-inicio-foco-peliculas');
    await press('ArrowDown', 1); await shot('06-inicio-foco-series');
    await keys('Enter'); await sleep(300); await shot('07-series-stub');
  });

  await scene('sources-list', async () => {
    await open( { sources: [SRC.m3u, SRC.xt], activeId: SRC.xt.id });
    await goMenu(h, 'sources'); await sleep(300);
    await shot('10-fuentes-lista');
    await press('ArrowDown'); await keys('Enter'); await sleep(200);
    await shot('11-fuente-detalle');
    await press('ArrowDown', 1); await keys('Enter'); await sleep(200);
    await shot('12-modal-borrar');
    await keys('Escape'); await keys('Escape');
  });

  await scene('sources-forms', async () => {
    await open( { sources: [SRC.m3u], activeId: SRC.m3u.id });
    await goMenu(h, 'sources'); await sleep(300);
    await press('ArrowDown', 1); await keys('Enter'); await sleep(200);        // Añadir M3U
    await shot('13-form-m3u-vacio');
    await press('ArrowDown', 2); await keys('Enter'); await sleep(200);        // Comprobar y guardar con campos vacíos
    await shot('14-form-m3u-errores');
    await keys('ArrowUp'); await keys('ArrowUp');
    await fill('Mi lista'); await keys('ArrowDown'); await fill(base + '/m3u/simple.m3u');
    await shot('15-form-m3u-relleno');
    await keys('ArrowDown'); await keys('Enter'); await sleep(900);
    await shot('16-toast-fuente-guardada');
  });

  await scene('sources-xtream', async () => {
    await open( { sources: [SRC.m3u], activeId: SRC.m3u.id });
    await goMenu(h, 'sources'); await sleep(300);
    await press('ArrowDown', 2); await keys('Enter'); await sleep(200);        // Añadir Xtream
    await shot('17-form-xtream-vacio');
    await fill('Proveedor'); await keys('ArrowDown'); await fill(base);
    await keys('ArrowDown'); await fill('bad'); await keys('ArrowDown'); await fill('bad');
    await shot('18-form-xtream-relleno');
    await keys('ArrowDown'); await keys('Enter');
    await waitFor(h, () => h.eval(`document.querySelector('.screen-sources').getAttribute('data-view')==='error'`), 8000, 'error');
    await shot('19-fuentes-error-credenciales');
  });

  await scene('sources-slow-check', async () => {
    await open( { sources: [SRC.m3u], activeId: SRC.m3u.id });
    await goMenu(h, 'sources'); await sleep(300);
    await press('ArrowDown', 1); await keys('Enter'); await sleep(200);
    await fill('Lenta'); await keys('ArrowDown'); await fill(base + '/fail/slow?ms=3000');
    await keys('ArrowDown'); await keys('Enter'); await sleep(900);
    await shot('20-fuentes-comprobando');
    await sleep(3500);
  });

  await scene('live-m3u', async () => {
    await open( { sources: [SRC.m3u], activeId: SRC.m3u.id });
    await goMenu(h, 'live'); await waitSectionReady(h);
    await shot('30-directo-grupos');
    await keys('ArrowRight'); await shot('31-directo-canales');
    await keys('Escape'); await keys('ArrowUp'); await shot('32-directo-foco-busqueda');
    await h.typeText('prueba'); await sleep(600); await shot('33-directo-busqueda-resultados');
    await keys('Escape'); await keys('ArrowUp'); await h.typeText('zzzz'); await sleep(600);
    await shot('34-directo-sin-resultados');
  });

  await scene('live-xtream-big', async () => {
    await open( { sources: [SRC.big], activeId: SRC.big.id });
    await goMenu(h, 'live'); await waitSectionReady(h, 30000);
    await shot('35-directo-5000-grupos');
    await press('ArrowDown', 4); await keys('ArrowRight'); await press('ArrowDown', 6);
    await shot('36-directo-5000-canales');
    await keys('Enter'); await waitScreen(h, 'player'); await fakeVideo(DARK); await sleep(600);
    await shot('50-player-overlay-live-5000');
    await keys('Escape'); await h.eval('document.body.style.background=""'); await sleep(300);
    await shot('37-directo-5000-tras-volver');
  });

  await scene('live-xtream', async () => {
    await open( { sources: [SRC.xt], activeId: SRC.xt.id });
    await goMenu(h, 'live'); await waitSectionReady(h);
    await shot('38-directo-xtream-grupos');
  });

  await scene('player-live', async () => {
    await open( { sources: [SRC.m3u], activeId: SRC.m3u.id });
    await goMenu(h, 'live'); await waitSectionReady(h);
    await keys('ArrowRight'); await keys('Enter'); await waitScreen(h, 'player');
    await fakeVideo(DARK); await sleep(500); await shot('51-player-overlay-live');
    await fakeVideo(LIGHT);
    await sleep(100); await shot('52-player-overlay-sobre-imagen-clara');
    await fakeVideo(DARK);
    await sleep(5200); await shot('53-player-overlay-oculto');
    await keys('ArrowDown'); await sleep(300); await shot('54-player-zapping');
    // Inicio con "Continuar"
    await h.eval('document.body.style.background=""');
    await keys('Escape'); await keys('Escape'); await keys('Escape'); await sleep(300);
    await shot('08-inicio-continuar');
  });

  await scene('player-loading', async () => {
    await open( { sources: [SRC.m3u], activeId: SRC.m3u.id });
    await goMenu(h, 'live'); await waitSectionReady(h);
    await h.eval(`window.__avplay.config.prepareDelay = 6000`);
    await keys('ArrowRight'); await keys('Enter'); await waitScreen(h, 'player');
    await fakeVideo(DARK); await sleep(900); await shot('55-player-cargando');
  });

  await scene('player-error', async () => {
    await open( { sources: [SRC.m3u], activeId: SRC.m3u.id });
    await goMenu(h, 'live'); await waitSectionReady(h);
    await keys('ArrowDown'); await keys('ArrowRight'); await keys('Enter'); await waitScreen(h, 'player');
    await waitFor(h, () => has('.player-error'), 10000, 'error player');
    await fakeVideo(DARK); await sleep(300); await shot('56-player-error');
  });

  await scene('vod', async () => {
    await open( { sources: [SRC.xt], activeId: SRC.xt.id });
    await goMenu(h, 'vod'); await waitSectionReady(h);
    await shot('40-peliculas-categorias');
    await keys('ArrowRight'); await shot('41-peliculas-lista');
    await keys('Enter'); await waitScreen(h, 'player'); await fakeVideo(DARK); await sleep(2500);
    await shot('57-player-vod-overlay');
    await keys('Space'); await sleep(300); await shot('58-player-vod-pausa');
  });

  await scene('vod-sin', async () => {
    await open( { sources: [SRC.m3u], activeId: SRC.m3u.id });
    await goMenu(h, 'vod'); await sleep(800);
    await shot('42-peliculas-sin-contenido');
  });

  await scene('no-active-source', async () => {
    await open( { sources: [SRC.m3u], activeId: null });
    await goMenu(h, 'live'); await sleep(800);
    await shot('43-directo-sin-fuente-activa');
  });

  await scene('live-error', async () => {
    await open( { sources: [SRC.f404], activeId: SRC.f404.id });
    await goMenu(h, 'live'); await sleep(1200);
    await shot('44-directo-error-carga');
  });

  await scene('live-loading', async () => {
    await open( { sources: [SRC.slow], activeId: SRC.slow.id });
    await goMenu(h, 'live'); await sleep(1000);
    await shot('45-directo-cargando');
  });
} finally {
  await h.close();
}
console.log('Capturas: ' + done.length);
