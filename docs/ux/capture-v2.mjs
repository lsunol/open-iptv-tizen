#!/usr/bin/env node
/** Renderiza los prototipos v2 (docs/ux/v2/*.html#variante) a 1920x1080 -> docs/ux/shots/v2-*.png (CDP 9334 por defecto; nunca la TV). */
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHarness } from '../../tests/e2e/harness.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, 'shots');
mkdirSync(OUT, { recursive: true });
const i = process.argv.indexOf('--cdp-port');
const h = await createHarness({ cdpPort: i > 0 ? parseInt(process.argv[i + 1], 10) : 9334 });
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PAGES = [
  ['v2-01-inicio-continuar', 'home.html#continue'], ['v2-02-inicio-sin-continuar', 'home.html#tiles'], ['v2-03-inicio-foco-directo', 'home.html#live'], ['v2-04-inicio-toast', 'home.html#toast'],
  ['v2-10-directo', 'live.html#list'], ['v2-11-directo-busqueda', 'live.html#search'], ['v2-12-directo-sin-resultados', 'live.html#empty'], ['v2-13-directo-cargando', 'live.html#loading'], ['v2-14-directo-error', 'live.html#error'],
  ['v2-20-peliculas', 'vod.html#grid'], ['v2-21-peliculas-cargando', 'vod.html#loading'], ['v2-22-peliculas-vacio', 'vod.html#empty'],
  ['v2-30-player-live', 'player.html#live'], ['v2-31-player-live-claro', 'player.html#light'], ['v2-32-player-vod', 'player.html#vod'], ['v2-33-player-vod-pausa', 'player.html#pause'],
  ['v2-34-player-cargando', 'player.html#loading'], ['v2-35-player-error', 'player.html#error'],
  ['v2-40-fuentes-lista', 'sources.html#list'], ['v2-41-fuentes-vacio', 'sources.html#empty'], ['v2-42-fuente-detalle', 'sources.html#detail'], ['v2-43-form-xtream', 'sources.html#form'],
  ['v2-44-form-xtream-error', 'sources.html#form-error'], ['v2-45-form-comprobando', 'sources.html#checking'], ['v2-46-fuentes-credenciales', 'sources.html#auth-error'],
  ['v2-50-modal-borrar', 'sources.html#modal'], ['v2-51-toast-ok', 'sources.html#toast'], ['v2-52-toast-error', 'sources.html#toast-error'],
  ['v2-60-series-proximamente', 'states.html#series'], ['v2-61-carga-global', 'states.html#loading']
].filter(([n]) => !only || n.indexOf(only) >= 0);
try {
  for (const [name, page] of PAGES) {
    const [file, hash] = page.split('#');
    const url = pathToFileURL(resolve(HERE, 'v2', file)).href + '#' + hash;
    await h.cdp.navigate(url, h.targetId);
    await sleep(300);
    await h.eval('location.reload()').catch(() => {});
    await sleep(700);
    const ses = await h.cdp.send('Target.attachToTarget', { targetId: h.targetId, flatten: true });
    const sid = ses.sessionId;
    try {
      await h.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false }, sid);
      await sleep(200);
      const r = await h.cdp.send('Page.captureScreenshot', { format: 'png' }, sid);
      writeFileSync(resolve(OUT, name + '.png'), Buffer.from(r.data, 'base64'));
      console.log('shot', name);
    } finally { await h.cdp.send('Target.detachFromTarget', { sessionId: sid, targetId: h.targetId }).catch(() => {}); }
  }
} finally { await h.close(); }
