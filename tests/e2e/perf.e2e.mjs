/**
 * E2E de rendimiento (latencia de tecla). Mide tecla → segundo requestAnimationFrame posterior con CPU throttling x6
 * (aproxima la TV) sobre: lista de 5 000 canales (/big/live.m3u) y rejilla de Películas (3 000 películas, Xtream /big).
 * Informa p50/p95 y falla si p95 > LIMIT_MS. Pensado para `npm run test:e2e:c76` (Chromium 76), pero corre en cualquier Chrome.
 * Variables: PERF_THROTTLE (def. 6), PERF_LIMIT_MS (def. 120), PERF_MOVES (def. 20).
 */
import { openApp, goMenu, waitSectionReady, focusInfo, sourcesFor, sleep, assert } from './common.mjs';

const RATE = Number(process.env.PERF_THROTTLE || 6);
const LIMIT_MS = Number(process.env.PERF_LIMIT_MS || 120);
const MOVES = Number(process.env.PERF_MOVES || 20);

function pct(arr, p) {
  const s = arr.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(p / 100 * s.length) - 1)];
}

async function measure(h, key, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push(await h.pressTimed(key));
    await sleep(160); // deja pasar el debounce del panel de detalle: cada pulsación se mide aislada
  }
  return out;
}

export default async function perfTest(h) {
  const S = sourcesFor(h.mockBaseUrl);
  const results = [];
  const report = (label, ms) => {
    const p50 = pct(ms, 50), p95 = pct(ms, 95);
    console.log(`[perf] ${label}: n=${ms.length} p50=${p50} ms p95=${p95} ms max=${Math.max(...ms)} ms (x${RATE})`);
    results.push({ label, p50, p95 });
  };

  // --- Inicio → Directo (lista de 5 000 canales)
  await openApp(h, { sources: [S.big], activeId: S.big.id });
  await h.installLatencyProbe();
  await h.setCpuThrottle(RATE);
  const homeMs = [];
  for (let i = 0; i < MOVES; i++) { homeMs.push(await h.pressTimed(i % 2 ? 'ArrowLeft' : 'ArrowRight')); await sleep(120); }
  report('Inicio (mover entre teselas)', homeMs);
  await goMenu(h, 'live');
  await waitSectionReady(h);
  await h.installLatencyProbe(); // la página no se recarga, pero por si acaso
  await h.press('ArrowRight'); // a canales
  assert((await focusInfo(h)).zone === 'channels', 'foco en canales');
  report('Directo (5000 canales, ↓ x' + MOVES + ')', await measure(h, 'ArrowDown', MOVES));
  // Debounce del panel de detalle: tras parar, el panel muestra el canal enfocado.
  await sleep(400);
  const sync = await h.eval(`(() => { const f = document.activeElement.querySelector('.row-name'); const n = document.querySelector('.preview .pv-name'); return [f && f.textContent, n && n.textContent]; })()`);
  assert(sync[0] && sync[0] === sync[1], `panel de detalle sincronizado tras el debounce: ${JSON.stringify(sync)}`);
  report('Directo (↑ x' + MOVES + ')', await measure(h, 'ArrowUp', MOVES));

  // --- Películas (rejilla)
  await h.setCpuThrottle(1);
  await openApp(h, { sources: [S.bigXtream], activeId: S.bigXtream.id });
  await h.installLatencyProbe();
  await goMenu(h, 'vod');
  await waitSectionReady(h, 30000);
  await h.press('ArrowRight');
  assert((await focusInfo(h)).zone === 'channels', 'foco en rejilla de películas');
  await h.setCpuThrottle(RATE);
  const grid = [];
  const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowDown'];
  for (let i = 0; i < MOVES; i++) {
    grid.push(await h.pressTimed(keys[i % 4]));
    await sleep(160);
  }
  report('Películas (rejilla, ←→↓)', grid);
  await h.setCpuThrottle(1);

  const bad = results.filter((r) => r.p95 > LIMIT_MS);
  assert(bad.length === 0, `p95 > ${LIMIT_MS} ms en: ${bad.map((b) => b.label + ' = ' + b.p95).join('; ')}`);
}
