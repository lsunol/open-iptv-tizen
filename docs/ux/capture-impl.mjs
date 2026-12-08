#!/usr/bin/env node
/**
 * Capturas de la IMPLEMENTACIÓN real (app/ + mock) a 1920x1080 -> docs/ux/shots/impl-*.png, para compararlas con v2-*.png.
 * Uso: node docs/ux/capture-impl.mjs [--cdp-port 9334] [--tag xx]   (Chrome de escritorio propio; nunca la TV)
 * --tag añade un sufijo al nombre (útil si un visor de imágenes cachea por ruta).
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHarness } from '../../tests/e2e/harness.mjs';
import { openApp, goMenu, focusInfo, waitSectionReady, sourcesFor, sleep } from '../../tests/e2e/common.mjs';

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), 'shots');
mkdirSync(OUT, { recursive: true });
const pi = process.argv.indexOf('--cdp-port');
const ti = process.argv.indexOf('--tag');
const TAG = ti > 0 ? '-' + process.argv[ti + 1] : '';
const h = await createHarness({ cdpPort: pi > 0 ? parseInt(process.argv[pi + 1], 10) : 9334 });
const S = sourcesFor(h.mockBaseUrl);
const press = async (k, n = 1) => { for (let i = 0; i < n; i++) await h.press(k); };

async function shot(name) {
  console.log('    foco:', JSON.stringify((await focusInfo(h)).id));
  await sleep(350); // deja terminar transiciones de foco (180 ms)
  const ses = await h.cdp.send('Target.attachToTarget', { targetId: h.targetId, flatten: true });
  const sid = ses.sessionId;
  try {
    await h.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false }, sid);
    await sleep(120);
    const r = await h.cdp.send('Page.captureScreenshot', { format: 'png' }, sid);
    writeFileSync(resolve(OUT, 'impl-' + name + TAG + '.png'), Buffer.from(r.data, 'base64'));
    await h.cdp.send('Emulation.clearDeviceMetricsOverride', {}, sid);
  } finally { await h.cdp.send('Target.detachFromTarget', { sessionId: sid, targetId: h.targetId }).catch(() => {}); }
  console.log('  shot impl-' + name + TAG);
}

const fresh = (extra) => openApp(h, Object.assign({ sources: [S.m3uPlayer, S.xtream], activeId: S.xtream.id }, extra || {}));

try {
  const last = { sourceId: S.xtream.id, kind: 'live', id: '1', name: 'Canal Uno' };
  await fresh({ lastChannel: last });
  await shot('01-inicio-continuar');
  await press('ArrowDown'); await shot('03-inicio-foco-directo');
  await press('ArrowRight'); await shot('03b-inicio-foco-peliculas');
  await press('ArrowRight', 2); await shot('03c-inicio-foco-fuentes');
  await h.press('Escape'); await shot('04-inicio-toast');

  await fresh();
  await shot('02-inicio-sin-continuar');
  await press('ArrowRight'); await shot('02b-inicio-sin-continuar-foco-peliculas');
  await press('ArrowRight'); await h.press('Enter'); await sleep(400); await shot('60-series-proximamente');

  // Regresión visual de pantallas v1 que heredan los tokens/base nuevos
  await fresh();
  await goMenu(h, 'live'); await waitSectionReady(h); await shot('10-directo-regresion');
  await fresh();
  await goMenu(h, 'sources'); await sleep(400); await shot('40-fuentes-lista-regresion');
  // Detalle de la primera fuente y modal de borrado: se navega comprobando el foco, no a ciegas
  await h.press('Enter'); await sleep(300);
  const act = () => h.eval(`(() => { const e = document.activeElement; return e ? (e.getAttribute('data-action') || e.getAttribute('data-id')) : null; })()`);
  for (let i = 0; i < 6 && (await act()) !== 'delete'; i++) await h.press('ArrowDown');
  await h.press('Enter'); await sleep(350); await shot('50-modal-borrar-regresion');
} finally { await h.close(); }
