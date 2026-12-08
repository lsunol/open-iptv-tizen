/**
 * E2E "TV en directo" (T-13). Verifica AC-12, AC-13, AC-14 y AC-33 (parte de sección).
 * Solo teclas: flechas, Enter, Escape (Back). Texto de búsqueda con teclado (CDP keyDown por carácter).
 * Fixtures: M3U falso tests/fixtures/m3u/player.m3u, Xtream demo (tests/fixtures/xtream), lista 5 000 canales
 * generada por el mock (/big/live.m3u) y /fail/slow para carga lenta.
 */
import { openApp, goMenu, waitSectionReady, waitFor, focusInfo, rows, sectionText, reporter,
  sourcesFor, sleep, assert } from './common.mjs';

export default async function liveTest(h) {
  const S = sourcesFor(h.mockBaseUrl);
  const rep = reporter(h, 'live');

  // ---------------------------------------------------------------- AC-12
  await rep.ac('AC-12', 'Directo: grupos con contador en orden de la fuente (M3U group-title) y canales', async () => {
    await openApp(h, { sources: [S.m3uPlayer], activeId: S.m3uPlayer.id });
    await goMenu(h, 'live');
    await waitSectionReady(h);
    const title = await sectionText(h, '.screen-section .title');
    assert(title === 'TV en directo', `título "${title}"`);

    const groups = await rows(h, 'groups');
    const gs = groups.map((g) => g.name + ':' + g.hint).join(' | ');
    assert(gs === 'Pruebas:3 | Otros:2', `grupos con contador: ${gs}`);

    let f = await focusInfo(h);
    assert(f.cls.indexOf('group-row') >= 0 && f.name === 'Pruebas', `foco inicial: ${JSON.stringify(f)}`);

    await h.press('ArrowRight');
    f = await focusInfo(h);
    assert(f.zone === 'channels' && f.name === 'Canal de prueba 1', `Derecha debe ir a canales: ${JSON.stringify(f)}`);
    const chs = (await rows(h, 'channels')).map((c) => c.name).join(' | ');
    assert(chs === 'Canal de prueba 1 | Canal de prueba 2 | Canal de prueba 3', `canales del grupo en orden: ${chs}`);

    await h.press('ArrowLeft');
    f = await focusInfo(h);
    assert(f.zone === 'groups' && f.name === 'Pruebas', `Izquierda debe volver a grupos: ${JSON.stringify(f)}`);

    await h.press('ArrowDown');
    const act = await h.eval(`(document.querySelector('.group-row.active .row-name') || {}).textContent || ''`);
    assert(act === 'Otros', `grupo activo tras ArrowDown: "${act}"`);
    const chs2 = (await rows(h, 'channels')).map((c) => c.name).join(' | ');
    assert(chs2 === 'Canal roto | Canal de prueba 5', `canales de "Otros": ${chs2}`);

    await h.press('ArrowRight');
    await h.press('Escape'); // Back dentro de la sección: de canales vuelve a grupos
    f = await focusInfo(h);
    assert(f.zone === 'groups' && f.name === 'Otros', `Back desde canales debe ir a grupos: ${JSON.stringify(f)}`);
    assert((await h.eval(`window.__iptv.router.current().name`)) === 'section', 'Back no debe salir de la sección');
    return 'grupos Pruebas:3, Otros:2; foco inicial en grupo; Derecha/Izquierda/Back OK';
  }, { shot: true });

  await rep.ac('AC-12', 'Directo con Xtream: categorías con contador y orden de categorías', async () => {
    await openApp(h, { sources: [S.xtream], activeId: S.xtream.id });
    await goMenu(h, 'live');
    await waitSectionReady(h);
    const gs = (await rows(h, 'groups')).map((g) => g.name + ':' + g.hint).join(' | ');
    assert(gs === 'General:3 | Noticias:1 | Música, Ocio:1', `categorías Xtream: ${gs}`);
    await h.press('ArrowRight');
    const chs = (await rows(h, 'channels')).map((c) => c.name).join(' | ');
    assert(chs.indexOf('Canal Uno') === 0, `canales de General: ${chs}`);
    return gs;
  });

  // ---------------------------------------------------------------- AC-13
  await rep.ac('AC-13', 'Búsqueda: ≥2 letras, sin mayúsculas/acentos, lista plana con grupo, "Sin resultados", Back sale', async () => {
    await openApp(h, { sources: [S.xtream], activeId: S.xtream.id });
    await goMenu(h, 'live');
    await waitSectionReady(h);
    await h.press('ArrowUp'); // desde el primer grupo → campo de búsqueda
    let f = await focusInfo(h);
    assert(f.tag === 'INPUT' && f.zone === 'search', `foco debe estar en el buscador: ${JSON.stringify(f)}`);

    await h.typeText('a');
    await sleep(400);
    let status = await sectionText(h, '.section-status');
    assert(/escribe al menos 2 letras/.test(status), `1 letra no filtra: "${status}"`);

    await h.typeText('ccion');   // "accion" sin acento contra "Canción, Acción HD"
    await sleep(400);
    let res = await rows(h, 'channels');
    assert(res.length === 1 && res[0].name === 'Canción, Acción HD', `resultado "accion": ${JSON.stringify(res)}`);
    assert(res[0].hint === 'Música, Ocio', `búsqueda debe mostrar el grupo: "${res[0].hint}"`);
    assert((await h.eval(`document.querySelector('.screen-section').classList.contains('searching')`)) === true, 'modo búsqueda activo');

    // Insensible a mayúsculas y acentos: borra y escribe en MAYÚSCULAS con acento.
    for (let i = 0; i < 6; i++) await h.press('Backspace');
    await h.typeText('CANCIÓN');
    await sleep(400);
    res = await rows(h, 'channels');
    assert(res.length === 1 && res[0].name === 'Canción, Acción HD', `resultado "CANCIÓN": ${JSON.stringify(res)}`);

    // Búsqueda que cruza grupos: "canal" → 3 de General
    for (let i = 0; i < 7; i++) await h.press('Backspace');
    await h.typeText('canal');
    await sleep(400);
    res = await rows(h, 'channels');
    const names = res.map((r) => r.name + '@' + r.hint).join(' | ');
    assert(names === 'Canal Uno@General | Canal Dos@General | Canal fail@General', `resultados "canal": ${names}`);
    status = await sectionText(h, '.section-status');
    assert(/3 resultados/.test(status), `contador de resultados: "${status}"`);

    // Sin resultados
    for (let i = 0; i < 5; i++) await h.press('Backspace');
    await h.typeText('zzqx');
    await sleep(400);
    const empty = await h.eval(`(() => { const e = document.querySelector('.screen-section .empty-msg .em-t'); return e && !e.parentNode.hidden ? e.textContent : ''; })()`);
    assert(empty === 'Sin resultados', `mensaje de vacío: "${empty}"`);
    assert((await rows(h, 'channels')).length === 0, 'no debe haber filas con 0 resultados');

    // Back sale de la búsqueda (no de la sección)
    await h.press('Escape');
    await sleep(150);
    const val = await h.eval(`document.querySelector('[data-zone=search] input').value`);
    assert(val === '', `Back debe limpiar la búsqueda: "${val}"`);
    assert((await h.eval(`window.__iptv.router.current().name`)) === 'section', 'Back no debe salir de la sección');
    assert((await rows(h, 'groups')).length === 3, 'vuelve a la vista de grupos');
    return 'a→aviso; accion→1; CANCIÓN→1; canal→3 General; zzqx→Sin resultados; Back limpia';
  }, { shot: true });

  // ---------------------------------------------------------------- AC-14
  await rep.ac('AC-14', 'Lista 5 000 canales: ventana virtual (≤60 nodos), render ≤1 s, desplazamiento', async () => {
    await openApp(h, { sources: [S.big], activeId: S.big.id });
    await h.eval(`window.__t0 = performance.now(); true`);
    await goMenu(h, 'live');
    await waitSectionReady(h, 20000);
    const total = await h.eval(`Math.round(performance.now() - window.__t0)`);
    const meta = await h.eval(`(() => { const s = document.querySelector('.screen-section'); return { render: Number(s.getAttribute('data-render-ms')), nodes: document.querySelectorAll('.screen-section .row').length }; })()`);
    const groupCount = await h.eval(`document.querySelectorAll('[data-zone=groups] .row').length`);
    assert(meta.render <= 1000, `render inicial ${meta.render} ms > 1000`);
    assert(meta.nodes <= 60, `nodos .row en el DOM: ${meta.nodes} (> 60)`);
    const sTxt = await sectionText(h, '.section-status');
    assert(/5000 canales en 20 grupos/.test(sTxt), `estado: "${sTxt}"`);
    assert(groupCount <= 17, `filas de grupo en DOM: ${groupCount}`);

    // Abre el primer grupo (250 canales) y se desplaza con PageDown (CH+/CH-) y flechas.
    await h.press('ArrowRight');
    const pos0 = await sectionText(h, '.list-pos');
    assert(/^1 \/ 250$/.test(pos0), `posición inicial: "${pos0}" (esperado 1 / 250)`);
    const t1 = Date.now();
    for (let i = 0; i < 10; i++) await h.press('PageDown');
    const scrollMs = Date.now() - t1;
    const pos1 = await sectionText(h, '.list-pos');
    assert(pos1 === '151 / 250', `tras 10× PageDown (página = 15 filas con 16 visibles): "${pos1}"`);
    for (let i = 0; i < 20; i++) await h.press('ArrowDown');
    const pos2 = await sectionText(h, '.list-pos');
    assert(pos2 === '171 / 250', `tras 20× ArrowDown: "${pos2}"`);
    const nodes2 = await h.eval(`document.querySelectorAll('.screen-section .row').length`);
    assert(nodes2 <= 60, `nodos tras desplazarse: ${nodes2}`);

    // Búsqueda sobre 5 000 canales: 1111 coincidencias, sigue con ventana acotada.
    await h.press('Escape');   // de canales a grupos
    await h.press('ArrowUp');  // primer grupo → buscador
    assert((await focusInfo(h)).tag === 'INPUT', 'el foco debe estar en el buscador');
    await h.typeText('canal 1');
    await sleep(500);
    const sr = await sectionText(h, '.section-status');
    assert(sr === '1111 resultados', `búsqueda "canal 1": "${sr}"`);
    const nodes3 = await h.eval(`document.querySelectorAll('.screen-section .row').length`);
    assert(nodes3 <= 60, `nodos en resultados: ${nodes3}`);
    return `render ${meta.render} ms (total hasta listo ${total} ms); nodos .row ${meta.nodes}; PageDown×10 ${scrollMs} ms; 1111 resultados con ${nodes3} nodos`;
  }, { shot: true });

  // ---------------------------------------------------------------- AC-33 (sección)
  await rep.ac('AC-33', 'Indicador de carga en la sección: aparece con carga lenta y se oculta al fallar', async () => {
    await openApp(h, { sources: [S.slow], activeId: S.slow.id });
    await goMenu(h, 'live');
    const t0 = Date.now();
    // UX v2 F2: en Directo la carga se muestra con esqueletos en la propia pantalla (sin overlay global #loading).
    await waitFor(h, () => h.eval(`document.querySelectorAll('.screen-section .skel').length >= 10`), 3000, 'esqueletos de carga visibles');
    const shownAfter = Date.now() - t0;
    const txt = await h.eval(`document.querySelector('.screen-section .section-status').textContent`);
    assert(txt === 'Cargando canales…', `texto de carga: "${txt}"`);
    assert((await h.eval(`document.getElementById('loading').classList.contains('visible')`)) === false, 'sin overlay global en Directo');
    await waitFor(h, () => h.eval(`!!document.querySelector('.error-view')`), 15000, 'vista de error tras la carga');
    const still = await h.eval(`document.getElementById('loading').classList.contains('visible')`);
    assert(still === false && (await h.eval(`document.querySelectorAll('.screen-section .skel').length === 0`)), 'el indicador (esqueletos) debe ocultarse al fallar');
    const err = await h.eval(`document.querySelector('.error-title').textContent`);
    assert(err === 'Lista no válida', `título de error: "${err}"`);
    return `indicador visible a los ${shownAfter} ms (umbral 300 ms); oculto tras fallo`;
  }, { shot: true });

  return rep.finish();
}
