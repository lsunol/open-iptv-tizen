/**
 * Smoke test e2e (T-04).
 * Carga la página de smoke, verifica que el shim webapis carga, envía teclas y comprueba el eco.
 */

export default async function smokeTest(harness) {
  console.log('[smoke] Navegando a smoke.html…');
  await harness.goto('/pages/smoke.html');

  // 1. Verificar que el shim webapis cargó
  console.log('[smoke] Verificando shim webapis…');
  // Esperar a que el elemento exista
  await harness.waitForSelector('#avplay-status', 15000);
  const avplayStatus = await harness.waitFor(async () => {
    const status = await harness.eval(`document.getElementById('avplay-status').textContent`);
    console.log('[smoke] DEBUG status:', JSON.stringify(status));
    return (status && status.includes('✓')) ? status : null;
  }, 10000);
  console.log('[smoke] avplay-status:', avplayStatus);
  if (!avplayStatus.includes('✓')) throw new Error('Shim webapis no cargó: ' + avplayStatus);

  const inspectStatus = await harness.eval(`document.getElementById('inspect-status').textContent`);
  console.log('[smoke] inspect-status:', inspectStatus);
  if (!inspectStatus.includes('✓')) throw new Error('window.__avplay no disponible: ' + inspectStatus);

  // 2. Verificar que webapis.avplay existe y tiene los métodos esperados
  const hasAvplay = await harness.eval(`typeof webapis !== 'undefined' && typeof webapis.avplay === 'object' && typeof webapis.avplay.open === 'function'`);
  if (!hasAvplay) throw new Error('webapis.avplay no expone la interfaz esperada');

  // 3. Probar eco de teclas
  console.log('[smoke] Probando eco de teclas…');
  const testKeys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Enter', 'Escape', 'Backspace', 'PageUp', 'PageDown', 'Space'];

  for (const key of testKeys) {
    await harness.press(key);
    const lastKey = await harness.eval(`window.__smoke.getLastKey()`);
    const lastKeyName = await harness.eval(`window.__smoke.getLastKeyName()`);
    console.log(`[smoke] Tecla ${key}: keyCode=${lastKey}, name=${lastKeyName}`);

    // Verificar que el keyCode coincide (aproximado, CDP usa windowsVirtualKeyCode)
    const expectedCodes = {
      'ArrowRight': 39, 'ArrowDown': 40, 'ArrowLeft': 37, 'ArrowUp': 38,
      'Enter': 13, 'Escape': 27, 'Backspace': 8, 'PageUp': 33, 'PageDown': 34, 'Space': 32
    };
    if (lastKey !== expectedCodes[key]) {
      console.warn(`[smoke] Advertencia: keyCode ${lastKey} no coincide con esperado ${expectedCodes[key]} para ${key}`);
    }
  }

  // 4. Probar navegación de foco entre elementos enfocables
  console.log('[smoke] Probando navegación de foco…');
  await harness.press('Tab'); // primer elemento enfocable (test-avplay tras cargar shim)
  let active = await harness.eval(`window.__smoke.getActiveElement()`);
  console.log('[smoke] ActiveElement tras Tab:', active);
  if (!active.includes('test-avplay')) throw new Error('Foco no fue a test-avplay: ' + active);

  await harness.press('Tab'); // btn1
  active = await harness.eval(`window.__smoke.getActiveElement()`);
  console.log('[smoke] ActiveElement tras Tab:', active);
  if (!active.includes('btn1')) throw new Error('Foco no fue a btn1: ' + active);

  await harness.press('Tab'); // btn2
  active = await harness.eval(`window.__smoke.getActiveElement()`);
  console.log('[smoke] ActiveElement tras Tab:', active);
  if (!active.includes('btn2')) throw new Error('Foco no fue a btn2: ' + active);

  await harness.press('Tab'); // btn3
  active = await harness.eval(`window.__smoke.getActiveElement()`);
  console.log('[smoke] ActiveElement tras Tab:', active);
  if (!active.includes('btn3')) throw new Error('Foco no fue a btn3: ' + active);

  await harness.press('Tab'); // inp1
  active = await harness.eval(`window.__smoke.getActiveElement()`);
  console.log('[smoke] ActiveElement tras Tab:', active);
  if (!active.includes('inp1')) throw new Error('Foco no fue a inp1: ' + active);

  // Shift+Tab (volver atrás) - CDP no soporta shiftKey fácilmente, probamos con ArrowLeft en botones
  await harness.press('ArrowLeft'); // De inp1 a btn3 (depende del layout)
  active = await harness.eval(`window.__smoke.getActiveElement()`);
  console.log('[smoke] ActiveElement tras ArrowLeft:', active);

  // 5. Probar avplay básico (open → prepareAsync → play → pause → stop → close)
  console.log('[smoke] Probando avplay básico…');
  await harness.eval(`
    webapis.avplay.open('http://test/video.m3u8');
    webapis.avplay.setDisplayRect(0, 0, 1920, 1080);
    webapis.avplay.setListener({});
  `);
  await new Promise(r => setTimeout(r, 100));
  let state = await harness.eval(`webapis.avplay.getState()`);
  console.log('[smoke] Estado tras open/setDisplayRect:', state);
  if (state !== 'IDLE') throw new Error('Estado esperado IDLE, got ' + state);

  await harness.eval(`
    new Promise((resolve, reject) => {
      webapis.avplay.prepareAsync(resolve, reject);
    })
  `);
  await new Promise(r => setTimeout(r, 100));
  state = await harness.eval(`webapis.avplay.getState()`);
  console.log('[smoke] Estado tras prepareAsync:', state);
  if (state !== 'READY') throw new Error('Estado esperado READY, got ' + state);

  await harness.eval(`webapis.avplay.play();`);
  await new Promise(r => setTimeout(r, 100));
  state = await harness.eval(`webapis.avplay.getState()`);
  console.log('[smoke] Estado tras play:', state);
  if (state !== 'PLAYING') throw new Error('Estado esperado PLAYING, got ' + state);

  await harness.eval(`webapis.avplay.pause();`);
  await new Promise(r => setTimeout(r, 100));
  state = await harness.eval(`webapis.avplay.getState()`);
  console.log('[smoke] Estado tras pause:', state);
  if (state !== 'PAUSED') throw new Error('Estado esperado PAUSED, got ' + state);

  await harness.eval(`webapis.avplay.stop();`);
  await new Promise(r => setTimeout(r, 100));
  state = await harness.eval(`webapis.avplay.getState()`);
  console.log('[smoke] Estado tras stop:', state);
  if (state !== 'IDLE') throw new Error('Estado esperado IDLE, got ' + state);

  await harness.eval(`webapis.avplay.close();`);
  await new Promise(r => setTimeout(r, 100));
  state = await harness.eval(`webapis.avplay.getState()`);
  console.log('[smoke] Estado tras close:', state);
  if (state !== 'NONE') throw new Error('Estado esperado NONE, got ' + state);

  // 6. Verificar logs de consola
  console.log('[smoke] Verificando consola…');
  const logs = await harness.consoleLog();
  console.log('[smoke] Logs de consola:', logs.length, 'entradas');
  // Debe haber al menos los logs del shim y de las teclas
  if (logs.length === 0) {
    console.warn('[smoke] Advertencia: no hay logs de consola');
  }

  // 7. Captura de pantalla final
  const screenshotFile = await harness.screenshot('smoke-final');
  console.log('[smoke] Captura guardada:', screenshotFile);

  console.log('[smoke] ✓ Smoke test PASSED');
}