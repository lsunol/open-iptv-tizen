#!/usr/bin/env node
/** Renderiza los prototipos estáticos docs/ux/proto/*.html a 1920x1080 -> docs/ux/shots/proto-*.png (puerto CDP 9333 por defecto). */
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHarness } from '../../tests/e2e/harness.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, 'shots');
mkdirSync(OUT, { recursive: true });
const i = process.argv.indexOf('--cdp-port');
const h = await createHarness({ cdpPort: i > 0 ? parseInt(process.argv[i + 1], 10) : 9333 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PAGES = [
  ['proto-home-continuar', 'home.html#hero'], ['proto-home-sin-continuar', 'home.html#tile'],
  ['proto-directo', 'live.html#list'], ['proto-directo-busqueda', 'live.html#search'],
  ['proto-player-live', 'player.html#live'], ['proto-player-clara', 'player.html#light'],
  ['proto-player-vod', 'player.html#vod'], ['proto-player-cargando', 'player.html#loading']
];
try {
  for (const [name, page] of PAGES) {
    const url = pathToFileURL(resolve(HERE, 'proto', page.split('#')[0])).href + '#' + page.split('#')[1];
    await h.cdp.navigate(url, h.targetId);
    await sleep(500);
    await h.eval('location.reload()').catch(() => {});
    await sleep(600);
    const ses = await h.cdp.send('Target.attachToTarget', { targetId: h.targetId, flatten: true });
    const sid = ses.sessionId;
    try {
      await h.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false }, sid);
      await sleep(150);
      const r = await h.cdp.send('Page.captureScreenshot', { format: 'png' }, sid);
      writeFileSync(resolve(OUT, name + '.png'), Buffer.from(r.data, 'base64'));
      console.log('shot', name);
    } finally { await h.cdp.send('Target.detachFromTarget', { sessionId: sid, targetId: h.targetId }).catch(() => {}); }
  }
} finally { await h.close(); }
