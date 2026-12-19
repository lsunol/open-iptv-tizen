/**
 * E2E "Enviar fuente al televisor" (docs/CAST-RECEIVER.md §2b). Sin TV: stub de tizen + WebSocket falso que hace de
 * canal Multiscreen (el test inyecta lo que enviaría el móvil y lee lo que responde la app).
 * CASTSRC-01 primer arranque (sin fuentes): cast.source Xtream → confirmación → OK → comprobación → Inicio, activa;
 *            ack + cast.source.status added al móvil emisor.
 * CASTSRC-02 la misma fuente otra vez (otro nombre) → "Actualizar", sin duplicar → status updated.
 * CASTSRC-03 Atrás en la confirmación → declined, no se guarda nada.
 * CASTSRC-04 credenciales rechazadas → aviso en la TV, status error AUTH, no se guarda.
 * CASTSRC-05 otra fuente con la confirmación abierta → ack BUSY; reenvío del mismo id → ack otra vez sin segundo
 *            diálogo; las credenciales no salen en la consola.
 */
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { openApp, reloadApp, waitScreen, waitFor, reporter, sourcesFor, sleep, assert, screenName } from './common.mjs';

const HOOKS = `
;(function(){var L=window.__consoleLines=[];['log','info','warn','error'].forEach(function(k){var o=console[k];console[k]=function(){try{L.push(Array.prototype.map.call(arguments,String).join(' '));}catch(e){}return o.apply(console,arguments);};});}());
;(function(){var S=window.__castSent=[];
function FakeWS(url){var me=this;window.__castWs=me;setTimeout(function(){if(me.onmessage)me.onmessage({data:JSON.stringify({event:'ms.channel.connect',data:{}})});},0);}
FakeWS.prototype.send=function(m){S.push(JSON.parse(m));};FakeWS.prototype.close=function(){};
window.__castIn=function(ev,data,from){window.__castWs.onmessage({data:JSON.stringify({event:ev,data:JSON.stringify(data),from:from})});return true;};
window.WebSocket=FakeWS;}());
`;

const sent = (h) => h.eval(`window.__castSent.map(function(m){return [m.params.event, JSON.parse(m.params.data), m.params.to];}).filter(function(e){return e[0]!=='cast.ready';})`);
const clearSent = (h) => h.eval(`(window.__castSent.length = 0, true)`);
const castIn = (h, data, from = 'phone1') => h.eval(`window.__castIn('cast.source', ${JSON.stringify(data)}, ${JSON.stringify(from)})`);
const modalTitle = (h) => h.eval(`(document.querySelector('#modal-root .modal-title') || {}).textContent || ''`);
const stored = (h) => h.eval(`JSON.parse(localStorage.getItem('iptv.v1.sources') || '{"sources":[]}')`);

export default async function castSourceTest(h) {
  const S = sourcesFor(h.mockBaseUrl);
  const rep = reporter(h, 'cast-source');
  const X = { v: 1, id: 'src-1', type: 'xtream', name: 'Desde el móvil', server: S.xtream.server, username: S.xtream.username, password: S.xtream.password };
  const consoleLines = [];

  await rep.ac('CASTSRC-01', 'Primer arranque: fuente Xtream desde el móvil → confirmar con OK → activa y en Inicio; resultado al móvil', async () => {
    await openApp(h, { sources: [], tizenStub: true });
    appendFileSync(join(h.tempRoot, 'app', '$WEBAPIS', 'webapis', 'webapis.js'), HOOKS);
    await reloadApp(h);
    await waitScreen(h, 'sources');
    await waitFor(h, () => h.eval(`!!window.__castWs && window.__iptv.castReceiver.isChannelOpen()`), 5000, 'canal abierto');
    await clearSent(h);
    await castIn(h, X);
    await waitFor(h, async () => (await modalTitle(h)) === '¿Añadir la fuente "Desde el móvil"?', 3000, 'confirmación');
    const msg = await h.eval(`document.querySelector('#modal-root .modal-message').textContent`);
    assert(!/demo/.test(msg), 'credenciales en el diálogo: ' + msg);
    await sleep(400); // animación de entrada del modal
    try { await h.screenshot('cast-source-CASTSRC-01-confirm'); } catch (_) { /* captura opcional */ }
    let ev = await sent(h);
    assert(JSON.stringify(ev[0]) === JSON.stringify(['cast.ack', { id: 'src-1', ok: true, via: 'channel' }, 'phone1']), 'ack: ' + JSON.stringify(ev));
    await h.press('Enter');
    await waitScreen(h, 'home', 15000);
    await waitFor(h, async () => (await sent(h)).some((e) => e[0] === 'cast.source.status'), 15000, 'status');
    ev = await sent(h);
    const st = ev.find((e) => e[0] === 'cast.source.status');
    assert(JSON.stringify(st) === JSON.stringify(['cast.source.status', { id: 'src-1', state: 'added', code: '' }, 'phone1']), 'status: ' + JSON.stringify(st));
    const s = await stored(h);
    assert(s.sources.length === 1 && s.sources[0].name === 'Desde el móvil' && s.activeId === s.sources[0].id, 'guardado: ' + s.sources.length);
    assert((await h.eval(`window.__iptv.router.depth()`)) === 1, 'pila no reiniciada en Inicio');
    return 'añadida y activa; ' + (await h.eval(`document.getElementById('toast').textContent`));
  }, { shot: true });

  await rep.ac('CASTSRC-02', 'La misma fuente con otro nombre → "Actualizar", sin duplicar', async () => {
    await clearSent(h);
    await castIn(h, Object.assign({}, X, { id: 'src-2', name: 'Renombrada' }));
    await waitFor(h, async () => (await modalTitle(h)) === '¿Actualizar la fuente "Renombrada"?', 3000, 'confirmación de actualizar');
    await h.press('Enter');
    await waitFor(h, async () => (await sent(h)).some((e) => e[0] === 'cast.source.status'), 5000, 'status');
    const st = (await sent(h)).find((e) => e[0] === 'cast.source.status');
    assert(st[1].state === 'updated', 'estado: ' + st[1].state);
    const s = await stored(h);
    assert(s.sources.length === 1 && s.sources[0].name === 'Renombrada', 'fuentes: ' + s.sources.map((x) => x.name).join(','));
    return 'actualizada sin duplicar';
  });

  await rep.ac('CASTSRC-03', 'Atrás en la confirmación → descartada (declined) y nada guardado', async () => {
    await clearSent(h);
    await castIn(h, Object.assign({}, X, { id: 'src-3', type: 'm3u', name: 'Lista', url: S.m3uPlayer.url }));
    await waitFor(h, async () => /Lista/.test(await modalTitle(h)), 3000, 'confirmación');
    await h.press('Escape');
    await waitFor(h, async () => (await sent(h)).some((e) => e[0] === 'cast.source.status'), 3000, 'status');
    const st = (await sent(h)).find((e) => e[0] === 'cast.source.status');
    assert(st[1].state === 'declined', 'estado: ' + st[1].state);
    assert((await stored(h)).sources.length === 1, 'se guardó');
    assert((await screenName(h)) === 'home', 'cambió de pantalla');
    return 'declined';
  });

  await rep.ac('CASTSRC-04', 'Credenciales rechazadas → aviso en la TV, error AUTH al móvil, nada guardado', async () => {
    await clearSent(h);
    await castIn(h, Object.assign({}, X, { id: 'src-4', name: 'Mala', username: 'otro', password: 'mal' }));
    await waitFor(h, async () => /Mala/.test(await modalTitle(h)), 3000, 'confirmación');
    await h.press('Enter');
    await waitFor(h, async () => (await sent(h)).some((e) => e[0] === 'cast.source.status'), 15000, 'status');
    const st = (await sent(h)).find((e) => e[0] === 'cast.source.status');
    assert(st[1].state === 'error' && st[1].code === 'AUTH', 'estado: ' + JSON.stringify(st[1]));
    await waitFor(h, async () => /No se pudo añadir/.test(await modalTitle(h)), 3000, 'aviso de error');
    assert((await stored(h)).sources.length === 1, 'se guardó');
    await h.press('Enter');
    return await h.eval(`(document.querySelector('#modal-root .modal-message') || {}).textContent || 'cerrado'`);
  });

  await rep.ac('CASTSRC-05', 'Segunda fuente con la confirmación abierta → BUSY; credenciales fuera de la consola', async () => {
    await clearSent(h);
    await castIn(h, Object.assign({}, X, { id: 'src-5a', name: 'Primera' }));
    await waitFor(h, async () => /Primera/.test(await modalTitle(h)), 3000, 'confirmación');
    await castIn(h, Object.assign({}, X, { id: 'src-5b', name: 'Segunda' }), 'phone2');
    await sleep(200);
    const ev = await sent(h);
    const busy = ev.find((e) => e[0] === 'cast.ack' && e[1].id === 'src-5b');
    assert(busy && busy[1].ok === false && busy[1].code === 'BUSY' && busy[2] === 'phone2', 'ack: ' + JSON.stringify(ev));
    assert(/Primera/.test(await modalTitle(h)), 'la confirmación abierta cambió');
    // El móvil reenvía el mismo id (no le llegó el ack): se vuelve a confirmar la recepción sin abrir otro diálogo.
    await clearSent(h);
    await castIn(h, Object.assign({}, X, { id: 'src-5a', name: 'Primera' }));
    await sleep(200);
    const re = (await sent(h)).find((e) => e[0] === 'cast.ack');
    assert(re && re[1].ok === true && re[1].id === 'src-5a', 'reenvío: ' + JSON.stringify(re));
    assert((await h.eval(`document.querySelectorAll('#modal-root .modal').length`)) === 1, 'se abrió otro diálogo');
    await h.press('Escape');
    consoleLines.push(...(await h.eval(`(window.__consoleLines || []).slice()`)));
    assert(consoleLines.some((l) => /cast: fuente recibida/.test(l)), 'no se capturó el log del receptor');
    const leaked = consoleLines.filter((l) => /demo|otro|mal\b|player\.m3u/.test(l));
    assert(!leaked.length, 'datos de la fuente en consola: ' + leaked.join(' | '));
    return consoleLines.length + ' líneas de consola revisadas';
  });

  rep.finish();
}
