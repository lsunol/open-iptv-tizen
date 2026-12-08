/**
 * E2E reproductor en directo (T-15). Verifica AC-15…AC-24 y AC-33 (indicador durante prepareAsync).
 * Shim avplay (window.__avplay / webapis.avplay) para estados y log; solo teclas para interactuar.
 * Teclas de Back: Escape (27 → BACK). Teclas multimedia: códigos 10252, 19, 415, 413, CH± 427/428.
 * Hook de test (solo tests): AC-20 simula que el formato m3u8 falla en prepareAsync para comprobar el reintento ts.
 */
import { openApp, reloadApp, openLiveChannel, waitScreen, waitFor, waitAvState, avState,
  avInstances, avLog, avOpenedUrls, avTime, checkSingleSession, overlayInfo, focusInfo, reporter, sourcesFor, sleep,
  assert, screenName, pressUntil } from './common.mjs';

const MEDIA_TOAST = 'ya no está disponible';

// Hook de test: el formato m3u8 de canales /live/ falla en prepareAsync; ts sigue el camino normal del shim.
const HOOK_M3U8_FAILS = `(() => {
  var av = webapis.avplay;
  if (av.__hookInstalled) return true;
  var orig = av.prepareAsync;
  av.prepareAsync = function (ok, err) {
    var u = String(window.__avplay.url || '');
    if (/\\/live\\/.*\\.m3u8$/.test(u)) {
      window.__hookFails = (window.__hookFails || 0) + 1;
      setTimeout(function () { if (err) err(new Error('PLAYER_ERROR_CONNECTION_FAILED')); }, 30);
      return;
    }
    return orig.call(this, ok, err);
  };
  av.__hookInstalled = true;
  return true;
})()`;

export default async function playerTest(h) {
  const S = sourcesFor(h.mockBaseUrl);
  const rep = reporter(h, 'player');
  const SRC = { sources: [S.m3uPlayer], activeId: S.m3uPlayer.id };

  // ---------------------------------------------------------------- AC-15
  await rep.ac('AC-15', 'Enter reproduce a pantalla completa: open → setDisplayRect(0,0,1920,1080) → prepareAsync → play; PLAYING y tiempo creciente', async () => {
    await openApp(h, SRC);
    await openLiveChannel(h, { group: 0, index: 0 });
    await waitAvState(h, 'PLAYING');
    const log = await avLog(h);
    const calls = log.map((e) => e.call);
    const want = ['open', 'setListener', 'setDisplayRect', 'prepareAsync', 'prepare-success', 'play'];
    let k = 0;
    for (const c of calls) if (k < want.length && c === want[k]) k++;
    assert(k === want.length, `secuencia avplay incompleta. Llamadas: ${calls.join(' > ')}`);
    const op = log.find((e) => e.call === 'open');
    assert(/\/live\/demo\/demo\/1\.m3u8$/.test(op.args[0]), `URL abierta: ${op.args[0]}`);
    const rect = log.find((e) => e.call === 'setDisplayRect');
    assert(JSON.stringify(rect.args) === '[0,0,1920,1080]', `setDisplayRect(${rect.args})`);
    const rectNow = await h.eval(`window.__avplay.rect`);
    assert(JSON.stringify(rectNow) === '[0,0,1920,1080]', `rect actual ${JSON.stringify(rectNow)}`);
    const t1 = await avTime(h);
    await sleep(2000);
    const t2 = await avTime(h);
    assert(t2 - t1 >= 1500, `getCurrentTime no crece: ${t1} → ${t2}`);
    assert((await screenName(h)) === 'player', 'pantalla player');
    return `secuencia OK; getCurrentTime ${t1} → ${t2} ms en 2 s`;
  }, { shot: true });

  // ---------------------------------------------------------------- AC-16
  await rep.ac('AC-16', 'Overlay: nombre/grupo/nº/estado; aparece con teclas y cambios; se oculta ≤5 s; ≤20 % inferior', async () => {
    await openApp(h, SRC);
    await openLiveChannel(h, { group: 0, index: 0 });
    await waitAvState(h, 'PLAYING');
    const ov = await overlayInfo(h);
    assert(ov && ov.visible, 'overlay visible al entrar');
    assert(ov.num === '1' && ov.name === 'Canal de prueba 1' && ov.group === 'Pruebas', `contenido: ${JSON.stringify(ov)}`);
    assert(ov.status === 'Reproduciendo', `estado: "${ov.status}"`);
    assert(ov.height <= 0.2 * 1080 + 1 && ov.bottom >= 1079, `ocupación: alto ${ov.height}, bottom ${ov.bottom}`);
    // Se oculta solo
    await waitFor(h, async () => !(await overlayInfo(h)).visible, 8000, 'overlay oculto');
    // Una tecla (ArrowLeft, sin efecto en directo) lo vuelve a mostrar y se oculta de nuevo en ≤5 s
    const t0 = Date.now();
    await h.press('ArrowLeft');
    const shown = (await overlayInfo(h)).visible;
    assert(shown, 'overlay visible tras pulsar una tecla');
    await waitFor(h, async () => !(await overlayInfo(h)).visible, 6000, 'overlay oculto tras tecla');
    const hideMs = Date.now() - t0;
    assert(hideMs <= 5000, `overlay visible ${hideMs} ms (> 5 s)`);
    return `oculto solo; tecla lo muestra; se oculta a los ${hideMs} ms; alto ${ov.height}px (≤ 20 %)`;
  }, { shot: true });

  // ---------------------------------------------------------------- AC-17
  await rep.ac('AC-17', 'Zapping CH±/↑↓ circular dentro del grupo; cada cambio hace stop+close antes de open', async () => {
    await openApp(h, SRC);
    await openLiveChannel(h, { group: 0, index: 0 });
    await waitAvState(h, 'PLAYING');
    const steps = [
      ['CH_DOWN', 'Canal de prueba 3'],   // 0 → vuelta al final
      ['CH_UP', 'Canal de prueba 1'],
      ['ArrowDown', 'Canal de prueba 3'],
      ['ArrowUp', 'Canal de prueba 1'],
      ['PageUp', 'Canal de prueba 2'],
      ['PageDown', 'Canal de prueba 1']
    ];
    for (const [key, name] of steps) {
      await h.press(key);
      await waitFor(h, async () => (await overlayInfo(h)).name === name, 3000, `overlay "${name}" tras ${key}`);
      await waitAvState(h, 'PLAYING');
      const ov = await overlayInfo(h);
      assert(ov.visible, `overlay visible tras ${key}`);
    }
    const urls = (await avOpenedUrls(h)).map((u) => u.replace(/^.*\/(\d+)\.m3u8$/, '$1')).join(',');
    assert(urls === '1,3,1,3,1,2,1', `secuencia de canales abiertos: ${urls}`);
    const { opens, maxAlive } = checkSingleSession(await avLog(h));
    assert(opens === 7 && maxAlive === 1, `opens=${opens} maxAlive=${maxAlive}`);
    const stops = (await avLog(h)).filter((e) => e.call === 'stop').length;
    assert(stops >= 6, `stop antes de cada cambio: ${stops}`);
    return `canales 1,3,1,3,1,2,1; ${opens} open, nunca >1 sesión viva, ${stops} stop`;
  }, { shot: true });

  // ---------------------------------------------------------------- AC-18
  await rep.ac('AC-18', 'Back cierra avplay (stop+close → NONE) y vuelve a la lista con foco en el canal visto', async () => {
    await openApp(h, SRC);
    await openLiveChannel(h, { group: 0, index: 1 });
    await waitAvState(h, 'PLAYING');
    await h.press('CH_UP'); // canal 2 → 3
    await waitFor(h, async () => (await overlayInfo(h)).name === 'Canal de prueba 3', 3000, 'zap a canal 3');
    await waitAvState(h, 'PLAYING');
    await h.press('Escape');
    await waitScreen(h, 'section');
    await waitFor(h, async () => (await avState(h)) === 'NONE', 3000, 'avplay NONE');
    assert((await avInstances(h)) === 0, 'sin sesiones avplay abiertas');
    const last = (await avLog(h)).slice(-2).map((e) => e.call).join('>');
    assert(last === 'stop>close', `cierre: ${last}`);
    assert((await h.eval(`!document.querySelector('.screen-player')`)) === true, 'el player se destruye');
    const f = await focusInfo(h);
    assert(f.zone === 'channels' && f.name === 'Canal de prueba 3', `foco tras Back: ${JSON.stringify(f)}`);
    assert((await h.eval(`document.body.getAttribute('data-screen')`)) === 'section', 'la app no sale: pantalla section');
    return 'stop>close; NONE; foco en "Canal de prueba 3" (canal visto)';
  }, { shot: true });

  // ---------------------------------------------------------------- AC-19
  await rep.ac('AC-19', 'Teclas multimedia registradas (registerKeyBatch) y Play/Pausa/Stop actúan sobre el reproductor', async () => {
    await openApp(h, { ...SRC, tizenStub: true });
    const batch = await h.eval(`(window.__tizen && window.__tizen.batch) || []`);
    const need = ['MediaPlay', 'MediaPause', 'MediaPlayPause', 'MediaStop', 'MediaRewind', 'MediaFastForward', 'ChannelUp', 'ChannelDown', 'ColorF2Yellow', '0', '9'];
    const missing = need.filter((k) => batch.indexOf(k) < 0);
    assert(missing.length === 0, `teclas no registradas: ${missing.join(',')}`);
    await openLiveChannel(h, { group: 0, index: 0 });
    await waitAvState(h, 'PLAYING');
    await h.press('PlayPause');
    await waitAvState(h, 'PAUSED');
    await h.press('PlayPause');
    await waitAvState(h, 'PLAYING');
    await h.press('Pause');
    await waitAvState(h, 'PAUSED');
    await h.press('Play');
    await waitAvState(h, 'PLAYING');
    await h.press('Space');           // equivalente de escritorio a play/pausa
    await waitAvState(h, 'PAUSED');
    await h.press('Play');
    await waitAvState(h, 'PLAYING');
    await h.press('Stop');            // 413: cierra el reproductor
    await waitScreen(h, 'section');
    await waitFor(h, async () => (await avState(h)) === 'NONE', 3000, 'NONE tras Stop');
    // Atajo de escritorio S = stop, en una nueva reproducción
    await h.press('Enter');
    await waitScreen(h, 'player');
    await waitAvState(h, 'PLAYING');
    await h.press('83');              // 'S'
    await waitScreen(h, 'section');
    await waitFor(h, async () => (await avState(h)) === 'NONE', 3000, 'NONE tras S');
    return `registradas ${batch.length} teclas (incl. MediaPlayPause, MediaStop, ChannelUp/Down, 0-9); PlayPause/Pause/Play/Space/Stop/S OK`;
  }, { shot: true });

  // ---------------------------------------------------------------- AC-20
  await rep.ac('AC-20', 'Stream Xtream live: fallo en m3u8 → reintento UNA vez con ts; con ambos fallidos → error', async () => {
    // (a) m3u8 falla y ts funciona: reproduce sin error visible
    await openApp(h, SRC);
    await h.eval(HOOK_M3U8_FAILS);
    await openLiveChannel(h, { group: 0, index: 2 });
    await waitAvState(h, 'PLAYING', 10000);
    const urlsA = await avOpenedUrls(h);
    assert(urlsA.length === 2 && /\/3\.m3u8$/.test(urlsA[0]) && /\/3\.ts$/.test(urlsA[1]), `intentos (a): ${urlsA.join(' , ')}`);
    assert((await h.eval(`window.__hookFails`)) === 1, 'm3u8 falló una sola vez');
    assert((await h.eval(`!document.querySelector('.error-view')`)) === true, 'sin error visible tras el reintento');
    // (b) ambos formatos fallan: un solo reintento y luego error
    await openApp(h, SRC);
    await openLiveChannel(h, { group: 1, index: 0 });     // "Canal roto" (fail4)
    await waitFor(h, () => h.eval(`!!document.querySelector('.error-view')`), 10000, 'error tras ambos formatos');
    await sleep(800);
    const urlsB = await avOpenedUrls(h);
    assert(urlsB.length === 2 && /\/fail4\.m3u8$/.test(urlsB[0]) && /\/fail4\.ts$/.test(urlsB[1]), `intentos (b): ${urlsB.join(' , ')}`);
    return `(a) m3u8 fallido → ts OK, 2 open; (b) m3u8 + ts fallidos → exactamente 2 intentos y error`;
  }, { shot: true });

  // ---------------------------------------------------------------- AC-21
  await rep.ac('AC-21', 'Error de reproducción: mensaje "No se puede reproducir …", Reintentar/Atrás, zapping sigue, timeout 15 s', async () => {
    await openApp(h, SRC);
    await openLiveChannel(h, { group: 1, index: 0 });
    await waitFor(h, () => h.eval(`!!document.querySelector('.error-view')`), 10000, 'vista de error');
    const err = await h.eval(`(() => { const e = document.querySelector('.error-view'); return { title: e.querySelector('.error-title').textContent,
      buttons: Array.from(e.querySelectorAll('button')).map(b => b.textContent.trim()) }; })()`);
    assert(err.title === 'No se puede reproducir Canal roto', `título: "${err.title}"`);
    assert(err.buttons.join('|') === 'Reintentar|Atrás', `acciones: ${err.buttons.join('|')}`);
    const f = await focusInfo(h);
    assert(f.name === 'Reintentar', `foco inicial del error: ${JSON.stringify(f)}`);
    assert((await overlayInfo(h)).status === 'Error', 'overlay en estado Error');
    // Zapping sigue funcionando desde el error (Otros: 2 canales)
    await h.press('ArrowDown');
    await waitFor(h, async () => (await overlayInfo(h)).name === 'Canal de prueba 5', 3000, 'zap tras error');
    await waitAvState(h, 'PLAYING');
    assert((await h.eval(`!document.querySelector('.error-view')`)) === true, 'el error desaparece al zapear');

    // Timeout de prepareAsync (15 s) → error; luego Reintentar con prepare normal → PLAYING
    await openApp(h, SRC);
    await h.eval(`window.__avplay.config.prepareDelay = 20000; true`);
    const tTimeout = Date.now();
    await openLiveChannel(h, { group: 0, index: 0 });
    await waitFor(h, () => h.eval(`!!document.querySelector('.error-view')`), 45000, 'error por timeout');
    const ms = Date.now() - tTimeout;
    assert(ms >= 14000, `error de timeout demasiado pronto (${ms} ms)`);
    await h.eval(`window.__avplay.config.prepareDelay = 30; true`);
    const fr = await focusInfo(h);
    assert(fr.name === 'Reintentar', `foco en Reintentar: ${JSON.stringify(fr)}`);
    await h.press('Enter');
    await waitAvState(h, 'PLAYING', 8000);
    return `error con título/acciones OK; zap desde error OK; timeout ${ms} ms → Reintentar reproduce`;
  }, { shot: true });

  // ---------------------------------------------------------------- AC-22
  await rep.ac('AC-22', 'App en segundo plano (visibilitychange hidden): cierra avplay y vuelve a la lista sin player huérfano', async () => {
    await openApp(h, SRC);
    await openLiveChannel(h, { group: 0, index: 0 });
    await waitAvState(h, 'PLAYING');
    await h.eval(`(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: function () { return true; } });
      document.dispatchEvent(new Event('visibilitychange'));
      return true;
    })()`);
    await waitScreen(h, 'section', 3000);
    await waitFor(h, async () => (await avState(h)) === 'NONE', 3000, 'NONE al ocultar');
    const orphan = await h.eval(`!!document.querySelector('.screen-player') || document.body.classList.contains('playing')`);
    await h.eval(`(() => { delete document.hidden; return true; })()`);
    assert(!orphan, 'player huérfano o clase playing tras ocultar');
    assert((await avInstances(h)) === 0, 'sin sesiones avplay');
    const vis = await h.eval(`!document.querySelector('.screen-section').hidden`);
    assert(vis === true, 'la lista está visible al volver');
    return 'stop+close al ocultar; vuelve a section visible; sin player huérfano';
  }, { shot: true });

  // ---------------------------------------------------------------- AC-23
  await rep.ac('AC-23', 'Último canal: se guarda sin credenciales; tras recargar, "Continuar" con foco y Enter reproduce', async () => {
    await openApp(h, SRC);
    await openLiveChannel(h, { group: 0, index: 1 });
    await waitAvState(h, 'PLAYING');
    await h.press('Escape');
    await waitScreen(h, 'section');
    const raw = await h.eval(`localStorage.getItem('iptv.v1.lastChannel')`);
    const lc = JSON.parse(raw || 'null');
    assert(lc && lc.sourceId === 'm3u-player' && lc.kind === 'live' && lc.id === 'p2' && lc.name === 'Canal de prueba 2',
      `lastChannel: ${raw}`);
    assert(!/http|demo|password|user/i.test(raw), `lastChannel contiene datos sensibles/URL: ${raw}`);
    // Atrás: player → lista (foco en canal) → grupos → Inicio
    const toHome = await pressUntil(h, 'Escape', async () => (await screenName(h)) === 'home', 4);
    assert(toHome, 'Back no llevó a Inicio');
    await reloadApp(h);
    await waitScreen(h, 'home');
    const cont = await h.eval(`(() => { const b = document.querySelector('.menu-item[data-id="continue"]'); return b ? b.getAttribute('aria-label') : null; })()`);
    assert(cont && cont.indexOf('Continuar: Canal de prueba 2') === 0, `botón Continuar tras recargar: "${cont}"`);
    const f = await focusInfo(h);
    assert(f.id === 'continue', `foco inicial en Inicio: ${JSON.stringify(f)}`);
    await h.press('Enter');
    await waitScreen(h, 'player', 10000);
    await waitAvState(h, 'PLAYING', 10000);
    const urls = await avOpenedUrls(h);
    assert(urls.length === 1 && /\/live\/demo\/demo\/2\.m3u8$/.test(urls[0]), `Continuar abrió: ${urls.join(',')}`);
    return `lastChannel {sourceId,kind,id,name} sin URL/credenciales; Continuar con foco y reproduce canal 2`;
  }, { shot: true });

  // ---------------------------------------------------------------- AC-24
  await rep.ac('AC-24', 'Último canal inexistente (fuente borrada o canal ausente): aviso, se descarta, Inicio normal', async () => {
    // (a) la fuente ya no existe
    await openApp(h, { ...SRC, lastChannel: { sourceId: 'no-existe', kind: 'live', id: '1', name: 'Fantasma' } });
    await waitScreen(h, 'home');
    await waitFor(h, () => h.eval(`/${MEDIA_TOAST}/.test(document.getElementById('toast').textContent)`), 3000, 'aviso (a)');
    const noCont = await h.eval(`!document.querySelector('.menu-item[data-id="continue"]')`);
    assert(noCont === true, 'no debe mostrarse Continuar');
    // String(...) porque harness.eval devuelve el objeto CDP cuando el valor es null
    const ls = await h.eval(`String(localStorage.getItem('iptv.v1.lastChannel'))`);
    assert(ls === 'null', `entrada descartada: ${ls}`);
    // (b) la fuente existe pero el canal ya no (BUG-01): Inicio aparece sin bloquear (sin indicador de carga); la
    // comprobación va en segundo plano y, al confirmarse, avisa y quita Continuar SIN pulsarlo.
    await openApp(h, { ...SRC, lastChannel: { sourceId: 'm3u-player', kind: 'live', id: 'zzz', name: 'Fantasma' } });
    await waitScreen(h, 'home');
    assert((await h.eval(`document.getElementById('loading').classList.contains('visible')`)) === false, 'Inicio no muestra carga bloqueante');
    await waitFor(h, () => h.eval(`/${MEDIA_TOAST}/.test(document.getElementById('toast').textContent)`), 8000, 'aviso (b) al arrancar');
    assert((await screenName(h)) === 'home', 'sigue en Inicio');
    assert((await h.eval(`!document.querySelector('.menu-item[data-id="continue"]')`)) === true, 'Continuar retirado (b)');
    assert((await h.eval(`window.__avplay.opened`)) === 0, 'no se abre reproductor');
    const ls2 = await h.eval(`String(localStorage.getItem('iptv.v1.lastChannel'))`);
    assert(ls2 === 'null', `entrada descartada (b): ${ls2}`);
    const fc = await focusInfo(h);
    assert(!fc.none, 'el foco no se pierde en Inicio tras retirar Continuar');
    return 'fuente borrada → aviso y sin Continuar; canal ausente → aviso al abrir Inicio (comprobación en segundo plano), sin pulsar Continuar';
  }, { shot: true });

  // ---------------------------------------------------------------- AC-33 (prepareAsync)
  await rep.ac('AC-33', 'Indicador de carga durante prepareAsync (>300 ms) que se oculta al reproducir', async () => {
    await openApp(h, SRC);
    await h.eval(`window.__avplay.config.prepareDelay = 1000; true`);
    await openLiveChannel(h, { group: 0, index: 0 });
    // UX v2 (F4): en el reproductor el indicador es el bloque .player-center (no el overlay global #loading).
    await waitFor(h, () => h.eval(`!!document.querySelector('.screen-player .player-center .spinner')`), 1500, 'indicador durante prepareAsync');
    const txt = await h.eval(`document.querySelector('.player-center .pc-sub').textContent`);
    assert(txt === 'Conectando con el canal…', `texto: "${txt}"`);
    assert((await h.eval(`document.getElementById('loading').classList.contains('visible')`)) === false, 'sin overlay global en el reproductor');
    const st = (await overlayInfo(h)).status;
    assert(st === 'Cargando…', `estado del overlay mientras carga: "${st}"`);
    await waitAvState(h, 'PLAYING', 5000);
    await waitFor(h, () => h.eval(`!document.querySelector('.player-center')`), 3000, 'indicador oculto');
    return 'indicador "Conectando con el canal…" durante prepareAsync y oculto al reproducir';
  }, { shot: true });

  return rep.finish();
}
