/**
 * E2E receptor "Enviar al televisor" (docs/CAST-RECEIVER.md). Sin TV: mock de avplay + stub de tizen.
 * CAST-01 arranque con payload (?cast=base64url) → reproductor directo; Atrás vuelve a la lista.
 * CAST-02 en caliente: evento 'appcontrol' con un payload nuevo sustituye el canal en reproducción (una sola sesión).
 * CAST-03 payload no válido → aviso legible, sin reproductor.
 * CAST-04 error de reproducción → mensaje legible propio del envío (sin CH±) y Atrás.
 * CAST-05 la URL del payload no aparece en la consola.
 */
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { openApp, waitScreen, waitFor, waitAvState, avOpenedUrls, avInstances, reporter, sourcesFor, sleep, assert, screenName } from './common.mjs';

const b64url = (o) => Buffer.from(JSON.stringify(o), 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function gotoWithCast(h, payload) {
  await h.goto('/app/index.html?cast=' + b64url(payload));
  await waitFor(h, () => h.eval(`!!(window.__iptv && window.__iptv.router && window.__iptv.router.current())`), 15000, 'app iniciada');
}

// Simula el relanzamiento de Tizen con app ya en ejecución: requested appControl nuevo + evento 'appcontrol'.
const relaunchWith = (h, payload) => h.eval(`(() => {
  var ac = { appControl: { operation: 'http://tizen.org/appcontrol/operation/default', data: [{ key: 'PAYLOAD', value: [${JSON.stringify(b64url(payload))}] }] } };
  var cur = tizen.application.getCurrentApplication;
  tizen.application.getCurrentApplication = function () { var a = cur(); a.getRequestedAppControl = function () { return ac; }; return a; };
  window.dispatchEvent(new Event('appcontrol'));
  return true;
})()`);

export default async function castTest(h) {
  const S = sourcesFor(h.mockBaseUrl);
  const rep = reporter(h, 'cast');
  const base = h.mockBaseUrl;
  // Captura de consola: se añade al webapis.js de prueba (primer script de index.html) tras instalar el stub de tizen.
  const CAPTURE = `
;(function(){var L=window.__consoleLines=[];['log','info','warn','error'].forEach(function(k){var o=console[k];console[k]=function(){try{L.push(Array.prototype.map.call(arguments,String).join(' '));}catch(e){}return o.apply(console,arguments);};});}());
`;
  const consoleLines = [];
  const collect = async () => { consoleLines.push(...(await h.eval(`(window.__consoleLines || []).slice()`))); };

  await rep.ac('CAST-01', 'Arranque con payload → reproductor a pantalla completa con el título; Atrás vuelve a la lista', async () => {
    await openApp(h, { sources: [S.m3uPlayer], activeId: S.m3uPlayer.id, tizenStub: true });
    appendFileSync(join(h.tempRoot, 'app', '$WEBAPIS', 'webapis', 'webapis.js'), CAPTURE);
    await gotoWithCast(h, { v: 1, id: 'e2e-1', url: base + '/media/hls/index.m3u8', title: 'Canal Enviado', type: 'live' });
    await waitScreen(h, 'player');
    await waitAvState(h, 'PLAYING');
    const urls = await avOpenedUrls(h);
    assert(urls.length === 1 && /\/media\/hls\/index\.m3u8$/.test(urls[0]), 'URL abierta: ' + urls.join(','));
    const name = await h.eval(`document.querySelector('.screen-player .po-name').textContent`);
    assert(name === 'Canal Enviado', 'título: ' + name);
    await h.press('Escape');
    await waitScreen(h, 'home');
    await waitFor(h, async () => (await avInstances(h)) === 0, 3000, 'avplay cerrado');
    await collect();
    return 'player → home, avplay cerrado';
  }, { shot: true });

  await rep.ac('CAST-02', 'En caliente: evento appcontrol con canal nuevo sustituye al actual (una sesión avplay)', async () => {
    await gotoWithCast(h, { v: 1, id: 'e2e-2a', url: base + '/media/hls/index.m3u8', title: 'Primero', type: 'live' });
    await waitAvState(h, 'PLAYING');
    await relaunchWith(h, { v: 1, id: 'e2e-2b', url: base + '/media/vod.mp4', title: 'Segundo', type: 'movie' });
    await waitFor(h, () => h.eval(`document.querySelector('.screen-player .po-name') && document.querySelector('.screen-player .po-name').textContent === 'Segundo'`), 5000, 'título Segundo');
    await waitAvState(h, 'PLAYING');
    assert((await avInstances(h)) <= 1, 'más de una sesión avplay');
    const depth = await h.eval(`window.__iptv.router.depth()`);
    assert(depth === 2, 'profundidad de pila ' + depth + ' (esperado home + player)');
    const vod = await h.eval(`document.querySelector('.screen-player').classList.contains('vod')`);
    assert(vod, 'type movie no abrió el reproductor VOD');
    // el mismo id otra vez (llega por dos vías) se ignora
    await relaunchWith(h, { v: 1, id: 'e2e-2b', url: base + '/media/hls/index.m3u8', title: 'Duplicado', type: 'live' });
    await sleep(300);
    const n2 = await h.eval(`document.querySelector('.screen-player .po-name').textContent`);
    assert(n2 === 'Segundo', 'el duplicado se reprodujo: ' + n2);
    await h.press('Escape');
    await waitScreen(h, 'home');
    return 'sustituido sin apilar; duplicado ignorado';
  });

  await rep.ac('CAST-03', 'Payload no válido → aviso legible y se queda en la lista', async () => {
    await relaunchWith(h, { v: 1, id: 'e2e-3', url: 'ftp://nope/x', title: 'Malo' });
    await waitFor(h, () => h.eval(`/enviado desde el móvil/.test(document.getElementById('toast').textContent)`), 3000, 'aviso');
    assert((await screenName(h)) === 'home', 'cambió de pantalla');
    return await h.eval(`document.getElementById('toast').textContent`);
  });

  await rep.ac('CAST-04', 'Error de reproducción → mensaje propio del envío y Atrás vuelve', async () => {
    await relaunchWith(h, { v: 1, id: 'e2e-4', url: base + '/media/fail.m3u8', title: 'Roto', type: 'movie' });
    await waitFor(h, () => h.eval(`!!document.querySelector('.screen-player .player-error')`), 20000, 'vista de error');
    const txt = await h.eval(`document.querySelector('.screen-player .player-error').textContent`);
    assert(/vuelve a enviarlo desde el móvil/.test(txt) && !/CH\+/.test(txt), 'mensaje: ' + txt);
    await h.press('Escape');
    await waitScreen(h, 'home');
    return txt.replace(/\s+/g, ' ').trim();
  });

  await rep.ac('CAST-05', 'La URL del payload no se registra en la consola', async () => {
    await collect();
    assert(consoleLines.some((l) => /cast: payload aceptado/.test(l)), 'no se capturó el log del receptor: ' + consoleLines.length + ' líneas');
    const leaked = consoleLines.filter((l) => /\/media\/(hls|vod|fail)/.test(l));
    assert(!leaked.length, 'URL en consola: ' + leaked.join(' | '));
    return consoleLines.length + ' líneas de consola revisadas';
  });

  rep.finish();
}
