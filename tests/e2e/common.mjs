/**
 * Helpers compartidos por los e2e de Directo, Películas y Reproductor (live / vod / player).
 * Solo teclas para interactuar (flechas, Enter, Escape = Back, PageUp/PageDown = CH±, teclas multimedia).
 * La lectura de estado usa window.__iptv (router) y window.__avplay (shim). Datos: fixtures falsos del mock.
 * Setup: las fuentes se siembran en localStorage (prefijo iptv.v1.) desde una página del mismo origen.
 */

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

/** Siembra fuentes / último canal en localStorage y carga app/index.html desde cero. */
export async function openApp(h, opts = {}) {
  const { sources = [], activeId = null, lastChannel = null, tizenStub = false } = opts;
  if (tizenStub) h.installTizenStub();
  await h.goto('/pages/smoke.html');
  await h.eval(`(() => {
    localStorage.clear();
    localStorage.setItem('iptv.v1.schema', '1');
    localStorage.setItem('iptv.v1.sources', ${JSON.stringify(JSON.stringify({ sources, activeId }))});
    ${lastChannel ? `localStorage.setItem('iptv.v1.lastChannel', ${JSON.stringify(JSON.stringify(lastChannel))});` : ''}
    return true;
  })()`);
  await h.goto('/app/index.html');
  await waitFor(h, () => h.eval(`!!(window.__iptv && window.__iptv.router && window.__iptv.router.current())`), 15000, 'app iniciada');
  await waitFor(h, () => h.eval(`typeof window.__avplay !== 'undefined'`), 5000, 'shim avplay cargado');
  await sleep(150);
  return h;
}

/** Reload de la app sin cambiar localStorage (p. ej. para comprobar persistencia). */
export async function reloadApp(h) {
  await h.goto('/app/index.html');
  await waitFor(h, () => h.eval(`!!(window.__iptv && window.__iptv.router && window.__iptv.router.current())`), 15000, 'app recargada');
  await sleep(150);
}

export async function waitFor(h, fn, timeout, label) {
  const start = Date.now();
  let lastErr = null;
  while (Date.now() - start < timeout) {
    try { if (await fn()) return true; } catch (e) { lastErr = e; /* reintenta; si expira se reporta el último error */ }
    await sleep(100);
  }
  const extra = lastErr ? ` | último error: ${lastErr.message}` : '';
  throw new Error(`timeout esperando: ${label || 'condición'} (${timeout} ms)${extra}`);
}

export const screenName = (h) => h.eval(`(window.__iptv && window.__iptv.router.current()) ? window.__iptv.router.current().name : null`);

export async function waitScreen(h, name, timeout = 10000) {
  await waitFor(h, async () => (await screenName(h)) === name, timeout, `pantalla ${name}`);
}

/** Espera a que la sección (Directo/Películas) haya construido su contenido. */
export async function waitSectionReady(h, timeout = 15000) {
  await waitFor(h, () => h.eval(`(() => { const s = document.querySelector('.screen-section[data-ready]'); return !!s && !s.hidden; })()`), timeout, 'sección lista');
}

/** Foco actual: { tag, cls, zone, id, idx, name } o { none: true }. */
export const focusInfo = (h) => h.eval(`(() => {
  const el = document.activeElement;
  if (!el || el === document.body) return { none: true };
  const zone = el.closest ? el.closest('[data-zone]') : null;
  const nameEl = el.querySelector ? el.querySelector('.row-name, .pcard-t') : null;
  return {
    tag: el.tagName, cls: String(el.className), zone: zone ? zone.getAttribute('data-zone') : null,
    id: el.getAttribute('data-id'), idx: el.getAttribute('data-index'),
    name: ((nameEl ? nameEl.textContent : el.textContent) || '').trim()
  };
})()`);

/** Pulsa `key` hasta que `pred()` sea cierto (máx. `max`). Devuelve true si se cumplió. */
export async function pressUntil(h, key, pred, max = 10) {
  for (let i = 0; i < max; i++) {
    if (await pred()) return true;
    await h.press(key);
  }
  return !!(await pred());
}

/** Navega el menú de Inicio con flechas hasta `id` y pulsa Enter. */
export async function goMenu(h, id) {
  await waitFor(h, () => h.eval(`!!document.querySelector('.menu-item[data-id="${id}"]')`), 10000, `menú ${id}`);
  // UX v2: héroe "Continuar" (zona propia) encima de una fila horizontal de teselas → ↓ desde el héroe, luego ←/→.
  if (id !== 'continue') {
    if ((await focusInfo(h)).id === 'continue') await h.press('ArrowDown');
    if ((await focusInfo(h)).id === id) { await h.press('Enter'); return; }
  }
  const ok = await pressUntil(h, id === 'continue' ? 'ArrowUp' : 'ArrowRight', async () => (await focusInfo(h)).id === id, 8);
  assert(ok, `no se pudo enfocar el menú "${id}" con flechas`);
  await h.press('Enter');
}

/** Filas visibles de un panel de la sección: zona 'groups' | 'channels'. → [{ name, hint, idx }] */
export const rows = (h, zone) => h.eval(`(() => {
  const z = document.querySelector('.screen-section [data-zone="${zone}"]');
  if (!z) return [];
  // .row (vlist) o .pcard (vgrid de pósters de Películas, UX v2 F3); se ordena por índice (el pool de la rejilla rota).
  return Array.from(z.querySelectorAll('.row, .pcard')).filter(r => !r.hidden).map(r => ({
    name: (r.querySelector('.row-name, .pcard-t') || {}).textContent || '',
    hint: (r.querySelector('.row-hint') || {}).textContent || '',
    idx: r.getAttribute('data-index')
  })).sort((a, b) => Number(a.idx) - Number(b.idx));
})()`);

export const sectionText = (h, sel) => h.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.textContent.trim() : null; })()`);

/** Estado y log del shim avplay (simplificado). */
export const avState = (h) => h.eval(`window.__avplay ? window.__avplay.state : null`);
export const avInstances = (h) => h.eval(`window.__avplay ? window.__avplay.instances : null`);
export const avLog = (h) => h.eval(`window.__avplay ? window.__avplay.log.map(e => ({ call: e.call, args: e.args, state: e.state, note: e.note || '' })) : []`);
export const avOpenedUrls = async (h) => (await avLog(h)).filter((e) => e.call === 'open').map((e) => String(e.args[0]));
export const avTime = (h) => h.eval(`window.__avplay && window.__avplay.state !== 'NONE' ? webapis.avplay.getCurrentTime() : -1`);

/** Espera a que avplay alcance `state` (p. ej. 'PLAYING'). */
export async function waitAvState(h, state, timeout = 8000) {
  await waitFor(h, async () => (await avState(h)) === state, timeout, `avplay ${state}`);
}

/**
 * Comprueba que nunca hay más de una sesión avplay abierta: cada open() debe ir precedido de close().
 * Devuelve { opens, maxAlive }.
 */
export function checkSingleSession(log) {
  let alive = false, opens = 0, maxAlive = 0;
  for (const e of log) {
    if (e.call === 'open') {
      if (alive) throw new Error('open() con una sesión aún abierta (más de un player)');
      alive = true; opens++;
    } else if (e.call === 'close') {
      alive = false;
    }
    maxAlive = Math.max(maxAlive, alive ? 1 : 0);
  }
  return { opens, maxAlive };
}

/** Overlay del reproductor: { visible, num, name, group, status, time, top } */
export const overlayInfo = (h) => h.eval(`(() => {
  const o = document.querySelector('.screen-player .player-overlay');
  if (!o) return null;
  const r = o.getBoundingClientRect();
  const t = (s) => { const e = o.querySelector(s); return e ? e.textContent.trim() : ''; };
  return { visible: !o.hidden, num: t('.po-num'), name: t('.po-name'), group: t('.po-group'), status: t('.po-status'),
    time: t('.po-time'), top: r.top, bottom: r.bottom, height: r.height,
    fill: (o.querySelector('.po-bar-fill') || {}).style ? o.querySelector('.po-bar-fill').style.width : '' };
})()`);

/**
 * Abre un canal desde Directo: Inicio → TV en directo → grupo (índice) → canal (índice) → Enter.
 * Espera a que el reproductor esté en pantalla.
 */
export async function openLiveChannel(h, { group = 0, index = 0 } = {}) {
  await goMenu(h, 'live');
  await waitSectionReady(h);
  for (let i = 0; i < group; i++) await h.press('ArrowDown');
  await h.press('ArrowRight');
  for (let i = 0; i < index; i++) await h.press('ArrowDown');
  await h.press('Enter');
  await waitScreen(h, 'player');
}

/** Reporter por AC: registra PASS/FAIL, captura pantalla en fallo y falla al final si alguno no pasó. */
export function reporter(h, suite) {
  const results = [];
  return {
    results,
    async ac(id, title, fn, { shot = false } = {}) {
      try {
        const info = await fn();
        results.push({ id, title, ok: true, info: info || '' });
        console.log(`[${suite}] PASS ${id} — ${title}${info ? ' · ' + info : ''}`);
        if (shot) { try { await h.screenshot(`${suite}-${id}`); } catch (_) { /* captura opcional */ } }
      } catch (e) {
        results.push({ id, title, ok: false, info: e.message });
        console.log(`[${suite}] FAIL ${id} — ${title}: ${e.message}`);
        try { await h.screenshot(`fail-${suite}-${id}`); } catch (_) { /* captura opcional */ }
      }
    },
    finish() {
      console.log(`[${suite}] Resumen:`);
      for (const r of results) console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.id}  ${r.title}`);
      const failed = results.filter((r) => !r.ok);
      if (failed.length) throw new Error(`${failed.length} criterio(s) no superado(s): ${failed.map((f) => f.id).join(', ')}`);
      return results;
    }
  };
}

/** Fuentes falsas del mock (base = origen del mock). */
export function sourcesFor(base) {
  return {
    m3uPlayer: { id: 'm3u-player', type: 'm3u', name: 'Pruebas M3U', url: base + '/m3u/player.m3u' },
    xtream: { id: 'xt-demo', type: 'xtream', name: 'Xtream Demo', server: base, username: 'demo', password: 'demo' },
    big: { id: 'big5k', type: 'm3u', name: 'Lista 5000', url: base + '/big/live.m3u' },
    bigXtream: { id: 'big-xt', type: 'xtream', name: 'Xtream 5000', server: base + '/big', username: 'demo', password: 'demo' },
    slow: { id: 'slow', type: 'm3u', name: 'Lista lenta', url: base + '/fail/slow?ms=2500' }
  };
}
