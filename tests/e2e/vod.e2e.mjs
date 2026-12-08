/**
 * E2E Películas (VOD, T-16). Verifica AC-25 y AC-26 con Xtream demo (fixtures vod_categories / vod_streams).
 * Solo teclas (flechas, Enter = OK, Space = play/pausa, Escape = Back). Shim avplay para estados, seek y log.
 * Duración de la película falsa: 60 s por defecto del shim; para el fin de stream se fija 4 s antes de abrir.
 */
import { openApp, goMenu, waitScreen, waitSectionReady, waitFor, waitAvState, avState, avInstances, avLog, avOpenedUrls,
  avTime, overlayInfo, focusInfo, rows, sectionText, pressUntil, reporter, sourcesFor, sleep, assert, screenName } from './common.mjs';

async function openVod(h, { group = 0, index = 0 } = {}) {
  await goMenu(h, 'vod');
  await waitSectionReady(h);
  for (let i = 0; i < group; i++) await h.press('ArrowDown');
  await h.press('ArrowRight');
  for (let i = 0; i < index; i++) await h.press('ArrowRight'); // rejilla de pósters: la siguiente película está a la derecha
  await h.press('Enter');
  await waitScreen(h, 'player');
}

export default async function vodTest(h) {
  const S = sourcesFor(h.mockBaseUrl);
  const rep = reporter(h, 'vod');
  const SRC = { sources: [S.xtream], activeId: S.xtream.id };

  // ---------------------------------------------------------------- AC-25
  await rep.ac('AC-25', 'Películas: categorías y películas con búsqueda; Enter reproduce /movie/u/p/id.ext', async () => {
    await openApp(h, SRC);
    await goMenu(h, 'vod');
    await waitSectionReady(h);
    const title = await sectionText(h, '.screen-section .title');
    assert(title === 'Películas', `título "${title}"`);
    const gs = (await rows(h, 'groups')).map((g) => g.name + ':' + g.hint).join(' | ');
    assert(gs === 'Acción:1 | Comedia:1', `categorías VOD: ${gs}`);

    await h.press('ArrowRight');
    const chs = (await rows(h, 'channels')).map((c) => c.name).join(' | ');
    assert(chs === 'Película de prueba', `películas de Acción: ${chs}`);

    // Búsqueda dentro de Películas
    await h.press('ArrowLeft');
    await h.press('ArrowUp');
    assert((await focusInfo(h)).tag === 'INPUT', 'foco en el buscador');
    await h.typeText('OTRA');   // sin acentos ni mayúsculas
    await sleep(400);
    const res = (await rows(h, 'channels')).map((c) => c.name).join(' | '); // la rejilla de pósters no muestra el grupo
    assert(res === 'Otra película', `búsqueda "OTRA": ${res}`);
    await h.press('Escape');
    await waitFor(h, async () => (await rows(h, 'groups')).length === 2, 3000, 'vuelve a categorías');
    await pressUntil(h, 'ArrowUp', async () => (await focusInfo(h)).name === 'Acción', 4);

    // Reproducción de la película
    await h.press('ArrowRight');
    await h.press('Enter');
    await waitScreen(h, 'player');
    await waitAvState(h, 'PLAYING', 8000);
    const cls = await h.eval(`document.querySelector('.screen-player').classList.contains('vod')`);
    assert(cls === true, 'el reproductor usa modo VOD');
    const urls = await avOpenedUrls(h);
    assert(urls.length === 1 && /\/movie\/demo\/demo\/100\.mp4$/.test(urls[0]), `URL abierta: ${urls.join(',')}`);
    const ov = await overlayInfo(h);
    assert(ov.name === 'Película de prueba' && ov.group === 'Acción', `overlay: ${JSON.stringify(ov)}`);
    return 'categorías Acción:1 | Comedia:1; búsqueda OTRA → Otra película; abre /movie/demo/demo/100.mp4';
  }, { shot: true });

  // ---------------------------------------------------------------- AC-26 (seek, progreso, pausa)
  await rep.ac('AC-26', 'VOD: OK/Space alterna pausa; ←/→ ±10 s; progreso y tiempo en overlay', async () => {
    await openApp(h, SRC);
    await openVod(h, { group: 0, index: 0 });
    await waitAvState(h, 'PLAYING', 8000);
    await sleep(600);
    let ov = await overlayInfo(h);
    assert(/^\d+:\d\d \/ 1:00$/.test(ov.time), `tiempo en overlay: "${ov.time}"`);
    const bar = await h.eval(`!!document.querySelector('.screen-player .po-bar')`);
    assert(bar === true, 'barra de progreso presente en VOD');

    // Avanza ±10 s
    const a0 = await avTime(h);
    await h.press('ArrowRight');
    const a1 = await avTime(h);
    const dF = a1 - a0;
    assert(dF >= 9500 && dF <= 11000, `salto → ${dF} ms (esperado ≈ +10000)`);
    ov = await overlayInfo(h);
    const mm = /^(\d+):(\d\d) \/ 1:00$/.exec(ov.time);
    const secs = mm ? Number(mm[1]) * 60 + Number(mm[2]) : -1;
    assert(ov.visible && secs >= 9 && secs <= 13, `overlay tras salto (≈10 s): "${ov.time}"`);
    assert(ov.fill && ov.fill !== '0%', `barra de progreso: "${ov.fill}"`);

    // Retrocede ±10 s
    const b0 = await avTime(h);
    await h.press('ArrowLeft');
    const b1 = await avTime(h);
    const dB = b1 - b0;
    assert(dB <= -9500 && dB >= -11000, `retroceso → ${dB} ms (esperado ≈ -10000)`);
    const log = await avLog(h);
    const jf = log.filter((e) => e.call === 'jumpForward').map((e) => e.args[0]);
    const jb = log.filter((e) => e.call === 'jumpBackward').map((e) => e.args[0]);
    assert(jf.indexOf(10000) >= 0 && jb.indexOf(10000) >= 0, `jumpForward ${jf} / jumpBackward ${jb}`);

    // Pausa con OK (Enter)
    await h.press('Enter');
    await waitAvState(h, 'PAUSED', 3000);
    ov = await overlayInfo(h);
    assert(ov.status === 'En pausa', `estado en pausa: "${ov.status}"`);
    const p0 = await avTime(h);
    await sleep(1200);
    const p1 = await avTime(h);
    assert(p1 === p0, `el tiempo avanza en pausa: ${p0} → ${p1}`);
    // Reanuda con Play/Pausa (Space)
    await h.press('Space');
    await waitAvState(h, 'PLAYING', 3000);
    const r0 = await avTime(h);
    await sleep(1200);
    const r1 = await avTime(h);
    assert(r1 > r0, `el tiempo avanza al reanudar: ${r0} → ${r1}`);
    ov = await overlayInfo(h);
    assert(/^\d+:\d\d \/ 1:00$/.test(ov.time), `overlay tiempo: "${ov.time}"`);
    return `salto +${dF} ms / -${-dB} ms; pausa congela el tiempo; reanuda; overlay "${ov.time}"`;
  }, { shot: true });

  // ---------------------------------------------------------------- AC-26 (fin de stream)
  await rep.ac('AC-26', 'VOD: al llegar al final (onstreamcompleted) vuelve a la lista', async () => {
    await openApp(h, SRC);
    await h.eval(`window.__avplay.config.duration = 4000; true`);
    await openVod(h, { group: 0, index: 0 });
    await waitScreen(h, 'section', 15000);
    const log = await avLog(h);
    assert(log.some((e) => e.call === 'streamcompleted'), 'el shim registró streamcompleted');
    await waitFor(h, async () => (await avState(h)) === 'NONE', 3000, 'avplay NONE tras el fin');
    assert((await avInstances(h)) === 0, 'sin sesiones abiertas');
    const f = await focusInfo(h);
    assert(f.name === 'Película de prueba', `foco al volver: ${JSON.stringify(f)}`);
    assert((await screenName(h)) === 'section', 'pantalla section');
    return 'streamcompleted → NONE → vuelve a Películas con foco en la película';
  }, { shot: true });

  return rep.finish();
}
