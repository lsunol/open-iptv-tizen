#!/usr/bin/env node
/** Aplica docs/ux/v3/app.css (+ constantes de densidad) sobre una COPIA temporal de app/ y captura Inicio/Directo/Películas/Reproductor.
 *  CDP 9334 (nunca la TV). No toca app/. */
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHarness } from '../../tests/e2e/harness.mjs';
import { openApp, waitSectionReady, goMenu, sleep } from '../../tests/e2e/common.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, 'shots'); mkdirSync(OUT, { recursive: true });
const h = await createHarness({ cdpPort: 9334 });
let sid = null;
const shot = async (n) => { const r = await h.cdp.send('Page.captureScreenshot', { format: 'png' }, sid); writeFileSync(join(OUT, n + '.png'), Buffer.from(r.data, 'base64')); console.log('shot', n); };
try {
  sid = (await h.cdp.send('Target.attachToTarget', { targetId: h.targetId, flatten: true })).sessionId;
  await h.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false }, sid);
  const app = join(h.tempRoot, 'app');
  writeFileSync(join(app, 'css', 'app.css'), readFileSync(join(HERE, 'v3', 'app.css')));
  const sp = join(app, 'js', 'ui', 'screen-section.js');
  writeFileSync(sp, readFileSync(sp, 'utf8').replace(/var VISIBLE = 10, ROW_H = 86,(.*?)COLS = 5, POSTER_ROWS = 2, POSTER_ROW_H = 446, POSTER_COL_W = 272;/,
    'var VISIBLE = 16, ROW_H = 56,$1COLS = 8, POSTER_ROWS = 3, POSTER_ROW_H = 292, POSTER_COL_W = 172;'));
  // Lista de prueba: nombres largos (≤ 40 car.), varios grupos, 60 canales + 80 películas
  const names = ['La 1 HD', 'Antena 3 Internacional', 'Movistar+ Liga de Campeones 2 UHD', 'Eurosport 1 España Alta Definición', 'DAZN LaLiga 4K HDR (opción multiaudio)', 'Cuatro', 'Telecinco', 'Canal Sur Andalucía', 'TV3 Catalunya HD', 'Disney Channel España', 'Discovery Max', 'Nat Geo Wild HD'];
  const L = ['#EXTM3U'];
  const groups = ['Nacionales', 'Deportes', 'Cine y series', 'Infantil', 'Documentales', 'Autonómicas', 'Música', 'Noticias', 'Internacionales', 'Adultos y mayores', 'Radio', 'Eventos PPV'];
  for (let i = 0; i < 60; i++) L.push(`#EXTINF:-1 group-title="${groups[i % 3]}",${names[i % names.length]}${i >= 12 ? ' ' + (i + 1) : ''}`, `${h.mockBaseUrl}/live/demo/demo/${i + 1}.m3u8`);
  for (let g = 3; g < groups.length; g++) L.push(`#EXTINF:-1 group-title="${groups[g]}",Canal ${groups[g]} 1`, `${h.mockBaseUrl}/live/demo/demo/${100 + g}.m3u8`);
  const films = ['Blade Runner 2049', 'El Padrino', 'Interstellar', 'La La Land', 'Origen', 'Amélie', 'Pulp Fiction', 'Parásitos', 'Mad Max: Furia en la carretera', 'El señor de los anillos: La comunidad del anillo'];
  for (let i = 0; i < 80; i++) L.push(`#EXTINF:-1 group-title="${['Acción', 'Drama', 'Ciencia ficción'][i % 3]}",${films[i % films.length]} (${2000 + (i % 24)})`, `${h.mockBaseUrl}/movie/demo/demo/${200 + i}.mp4`);
  writeFileSync(join(h.tempRoot, 'pages', 'v3.m3u'), L.join('\n') + '\n');
  const src = { id: 'v3', type: 'm3u', name: 'Mi lista IPTV', url: h.mockBaseUrl + '/pages/v3.m3u' };
  await openApp(h, { sources: [src], activeId: 'v3' });
  await sleep(500);
  await shot('v3-inicio-sin-continuar');
  await goMenu(h, 'live'); await waitSectionReady(h); await sleep(400);
  await h.press('ArrowRight'); await sleep(100); for (let i = 0; i < 4; i++) await h.press('ArrowDown');
  await sleep(500); await shot('v3-directo');
  await h.press('Enter'); await sleep(1500);
  await h.eval("document.querySelectorAll('object,video').forEach(o=>o.style.visibility='hidden');document.documentElement.style.background='linear-gradient(135deg,#2a4a6a,#10161f 70%)'");
  await shot('v3-reproductor'); await h.eval("document.documentElement.style.background=''");
  await h.press('Escape'); await sleep(400); await h.press('Escape'); await sleep(400); await h.press('Escape'); await sleep(800);
  await shot('v3-inicio');
  await h.press('ArrowDown'); await h.press('ArrowRight'); await sleep(300); await shot('v3-inicio-foco-peliculas');
  await h.press('Enter'); await waitSectionReady(h); await sleep(600);
  await h.press('ArrowRight'); await h.press('ArrowRight'); await h.press('ArrowDown'); await sleep(500);
  await shot('v3-peliculas');
  await h.press('Escape'); await sleep(300); await h.press('Escape'); await sleep(600);
  await goMenu(h, 'sources'); await sleep(700); await shot('v3-fuentes');
} finally { await h.close(); }
