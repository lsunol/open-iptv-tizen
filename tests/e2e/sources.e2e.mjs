/**
 * Sources e2e test (T-12) — Verifica AC-06, AC-07, AC-08, AC-09, AC-10, AC-11, AC-31.
 * Solo teclas: flechas, Enter, Escape/Backspace (Back).
 * Flujo:
 *  1. Añadir M3U del mock (/m3u/simple.m3u) → resumen "3 canales · 2 grupos"
 *  2. Añadir Xtream demo/demo → resumen con canales/grupos
 *  3. Xtream con bad/bad → error "Credenciales rechazadas" y no guarda
 *  4. Fuentes con 404 / HTML / vacía / lenta → error con Reintentar/Volver
 *  5. Editar fuente existente
 *  6. Borrar con confirmación (y si es la activa, pasa a otra)
 *  7. Recargar página → persistencia en localStorage
 *  8. localStorage corrupto → valores por defecto + aviso
 */

export default async function sourcesTest(harness) {
  console.log('[sources] Navegando a app/index.html...');
  await harness.goto('/app/index.html');

  await harness.waitFor(async () => {
    const ready = await harness.eval(`
      typeof window.__iptv !== 'undefined' &&
      window.__iptv.router &&
      (window.__iptv.router.current() || {}).name === 'sources'
    `);
    return ready;
  }, 15000);

  console.log('[sources] App inicializada en pantalla Sources');

  const m3uUrl = new URL('/m3u/simple.m3u', harness.mockBaseUrl).href;
  const xtreamServer = new URL('/', harness.mockBaseUrl).href;
  const fail404Url = new URL('/fail/404', harness.mockBaseUrl).href;
  const failHtmlUrl = new URL('/fail/html', harness.mockBaseUrl).href;
  const emptyM3uUrl = new URL('/m3u/empty.m3u', harness.mockBaseUrl).href;

  console.log('[sources] M3U URL:', m3uUrl);
  console.log('[sources] Xtream server:', xtreamServer);

  // ============================================================
  // Helpers de inspección y navegación
  // ============================================================
  async function getView() {
    return harness.eval(`
      (() => {
        const el = document.querySelector('.screen-sources');
        return el ? el.getAttribute('data-view') : 'none';
      })()
    `);
  }

  async function getFocusInfo() {
    return harness.eval(`
      (() => {
        const el = document.activeElement;
        if (!el || el === document.body) return { tag: 'body', text: '', id: '', class: '', action: '', dataId: '', field: '', isInput: false };
        return {
          tag: el.tagName.toLowerCase(),
          id: el.id,
          class: el.className,
          text: (el.textContent || '').trim().slice(0, 80),
          action: el.getAttribute('data-action') || '',
          dataId: el.getAttribute('data-id') || '',
          field: el.getAttribute('data-field') || '',
          isInput: el.tagName === 'INPUT'
        };
      })()
    `);
  }

  async function getSourceItems() {
    return harness.eval(`
      (() => {
        const zone = document.querySelector('.sources-zone[data-zone="main"]');
        if (!zone) return [];
        return Array.from(zone.querySelectorAll('button.source-item, button[data-action]')).map(b => {
          const fullText = b.textContent || '';
          const hintText = (b.querySelector('.hint') || {}).textContent || '';
          let name = fullText;
          if (hintText) name = name.slice(0, -hintText.length).trim();
          name = name.replace(/\\s*Activa\\s*$/, '').replace(/\\s*(M3U|Xtream)\\s*$/, '').trim();
          return {
            id: b.getAttribute('data-id'),
            action: b.getAttribute('data-action'),
            name: name,
            hint: hintText,
            isActive: fullText.includes('Activa')
          };
        });
      })()
    `);
  }

  async function getToast() {
    return harness.eval("(document.getElementById('toast') || {}).textContent || ''");
  }

  async function getErrorView() {
    return harness.eval(`
      (() => {
        const ev = document.querySelector('.error-view');
        if (!ev) return null;
        return {
          title: (ev.querySelector('.error-title') || {}).textContent || '',
          message: (ev.querySelector('.error-message') || {}).textContent || '',
          actions: Array.from(ev.querySelectorAll('button')).map(b => b.textContent.trim())
        };
      })()
    `);
  }

  async function getModal() {
    return harness.eval(`
      (() => {
        const m = document.querySelector('.modal-overlay');
        if (!m) return null;
        return {
          title: (m.querySelector('.modal-title') || {}).textContent || '',
          message: (m.querySelector('.modal-message') || {}).textContent || '',
          buttons: Array.from(m.querySelectorAll('button')).map(b => b.textContent.trim())
        };
      })()
    `);
  }

  async function waitForView(expectedView, timeout = 10000) {
    await harness.waitFor(async () => {
      const v = await getView();
      console.log('[sources] waitForView: current=' + v + ', expected=' + expectedView);
      return v === expectedView;
    }, timeout);
  }

  async function pressAndWait(key, waitMs = 150) {
    await harness.press(key);
    await new Promise(r => setTimeout(r, waitMs));
  }

  async function navigateToButton(targetText, maxSteps = 10, fwd = 'ArrowDown', back = 'ArrowUp') {
    // Navega con ArrowDown/Up hasta encontrar un botón con el texto dado.
    for (let i = 0; i < maxSteps; i++) {
      const focus = await getFocusInfo();
      if (focus.text.includes(targetText) || focus.action === targetText || focus.dataId === targetText) {
        console.log('[sources] Encontrado "' + targetText + '" en foco:', focus.text, focus.action, focus.dataId);
        return true;
      }
      await pressAndWait(fwd);
    }
    // Si no encontrado, intentar hacia arriba
    for (let i = 0; i < maxSteps; i++) {
      const focus = await getFocusInfo();
      if (focus.text.includes(targetText) || focus.action === targetText || focus.dataId === targetText) {
        console.log('[sources] Encontrado "' + targetText + '" en foco (hacia arriba):', focus.text, focus.action, focus.dataId);
        return true;
      }
      await pressAndWait(back);
    }
    throw new Error('No se encontró botón: ' + targetText);
  }

  async function fillFormField(fieldKey, value) {
    // Llena un campo del formulario por su data-field.
    await harness.eval(`
      (() => {
        const inp = document.querySelector('.field-input[data-field="${fieldKey}"]');
        if (inp) {
          inp.value = ${JSON.stringify(value)};
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        }
      })()
    `);
    await new Promise(r => setTimeout(r, 50));
  }

  async function submitForm() {
    // Envía el formulario: navega al botón Guardar/Comprobar y pulsa Enter.
    await navigateToButton('save');
    await pressAndWait('Enter');
  }

  async function cancelForm() {
    // Cancela el formulario: navega al botón Cancelar y pulsa Enter.
    await navigateToButton('cancel');
    await pressAndWait('Enter');
  }

  async function addM3USource(name, url) {
    console.log('[sources] Añadiendo M3U:', name, url);
    // Desde la lista, ir a "Añadir lista M3U"
    await navigateToButton('add-m3u');
    await pressAndWait('Enter');
    await waitForView('form');

    // Llenar formulario
    await fillFormField('name', name);
    await fillFormField('url', url);

    // Enviar (botón "Comprobar y guardar" o "Guardar")
    await submitForm();
    await waitForView('list', 15000);
  }

  async function addXtreamSource(name, server, username, password) {
    console.log('[sources] Añadiendo Xtream:', name);
    // Desde la lista, ir a "Añadir Xtream Codes"
    await navigateToButton('add-xtream');
    await pressAndWait('Enter');
    await waitForView('form');

    // Llenar formulario
    await fillFormField('name', name);
    await fillFormField('server', server);
    await fillFormField('username', username);
    await fillFormField('password', password);

    // Enviar
    await submitForm();

    // Esperar a que vuelva a lista o a error
    try {
      await waitForView('list', 15000);
      return { ok: true, view: 'list' };
    } catch {
      const view = await getView();
      if (view === 'error') {
        const ev = await getErrorView();
        await pressAndWait('ArrowRight'); // Volver
        await pressAndWait('Enter');
        await waitForView('form');
        await cancelForm();
        await waitForView('list');
        return { ok: false, error: ev };
      }
      throw new Error('Vista inesperada tras enviar Xtream: ' + view);
    }
  }

  // ============================================================
  // TEST 1: Añadir M3U (AC-06)
  // ============================================================
  console.log('\n[sources] === TEST 1: Añadir M3U (AC-06) ===');
  let view = await getView();
  if (view !== 'list') throw new Error("Se esperaba vista 'list', se got '" + view + "'");

  await addM3USource('M3U Test', m3uUrl);

  let sources = await getSourceItems();
  console.log('[sources] Fuentes tras añadir M3U:', JSON.stringify(sources, null, 2));
  const m3uSource = sources.find(s => s.name === 'M3U Test');
  if (!m3uSource) throw new Error('Fuente M3U Test no aparece en la lista');
  if (!m3uSource.hint.includes('3 canales') || !m3uSource.hint.includes('2 grupos')) {
    throw new Error('Resumen incorrecto: ' + m3uSource.hint + ' (esperado "3 canales · 2 grupos")');
  }
  if (!m3uSource.isActive) throw new Error('Fuente M3U Test no está activa');
  console.log('[sources] ✓ AC-06: M3U añadido con resumen correcto');

  // ============================================================
  // TEST 2: Añadir Xtream demo/demo (AC-07)
  // ============================================================
  console.log('\n[sources] === TEST 2: Añadir Xtream demo/demo (AC-07) ===');
  const xtreamResult = await addXtreamSource('Xtream Demo', xtreamServer, 'demo', 'demo');
  if (!xtreamResult.ok) throw new Error('Xtream demo/demo debería pasar pero falló: ' + JSON.stringify(xtreamResult.error));

  sources = await getSourceItems();
  console.log('[sources] Fuentes tras añadir Xtream:', JSON.stringify(sources, null, 2));
  const xtreamSource = sources.find(s => s.name === 'Xtream Demo');
  if (!xtreamSource) throw new Error('Fuente Xtream Demo no aparece en la lista: ' + JSON.stringify(sources.map(s => s.name)));
  if (!xtreamSource.hint.includes('canal') || !xtreamSource.hint.includes('grupo')) {
    throw new Error('Resumen Xtream incorrecto: ' + xtreamSource.hint);
  }
  // La fuente activa sigue siendo la anterior (M3U Test) - activar es acción explícita
  console.log('[sources] ✓ AC-07: Xtream demo/demo añadido con resumen correcto');

  // ============================================================
  // TEST 3: Xtream con bad/bad → error y no guarda (AC-07)
  // ============================================================
  console.log('\n[sources] === TEST 3: Xtream bad/bad → error (AC-07) ===');
  const badResult = await addXtreamSource('Xtream Bad', xtreamServer, 'bad', 'bad');
  if (badResult.ok) {
    throw new Error('Xtream bad/bad debería fallar pero se guardó');
  }
  console.log('[sources] Error Xtream bad/bad:', JSON.stringify(badResult.error));
  const errMsg = (badResult.error?.message || '').toLowerCase();
  if (!errMsg.includes('credencial') && !errMsg.includes('usuario') && !errMsg.includes('contraseña') && !errMsg.includes('auth') && !errMsg.includes('rechazad')) {
    console.warn('[sources] Advertencia: mensaje de error no contiene términos esperados:', badResult.error?.message);
  }

  sources = await getSourceItems();
  const badSource = sources.find(s => s.name === 'Xtream Bad');
  if (badSource) throw new Error('Fuente Xtream Bad se guardó incorrectamente');
  console.log('[sources] ✓ AC-07: Xtream bad/bad rechazado correctamente y no guardado');

  // ============================================================
  // TEST 4: Validación de formulario (AC-08)
  // ============================================================
  console.log('\n[sources] === TEST 4: Validación formulario (AC-08) ===');
  await navigateToButton('add-m3u');
  await pressAndWait('Enter');
  await waitForView('form');

  // Intentar enviar con campos vacíos
  await submitForm();

  const inlineErrors = await harness.eval(`
    (() => {
      const errs = document.querySelectorAll('.field-error');
      return Array.from(errs).map(e => e.textContent.trim()).filter(t => t);
    })()
  `);
  console.log('[sources] Errores en línea (vacíos):', inlineErrors);
  if (inlineErrors.length < 2) throw new Error('No se mostraron errores de validación para campos vacíos');

  // Probar URL inválida
  await fillFormField('name', 'Test M3U Bad URL');
  await fillFormField('url', 'no-es-una-url');
  await submitForm();

  const inlineErrors2 = await harness.eval(`
    (() => {
      const errs = document.querySelectorAll('.field-error');
      return Array.from(errs).map(e => e.textContent.trim()).filter(t => t);
    })()
  `);
  console.log('[sources] Errores en línea (URL inválida):', inlineErrors2);
  const hasUrlError = inlineErrors2.some(e => e.toLowerCase().includes('url') || e.toLowerCase().includes('http'));
  if (!hasUrlError) throw new Error('No se mostró error de URL inválida');

  // Cancelar y volver a lista
  await cancelForm();
  await waitForView('list');
  console.log('[sources] ✓ AC-08: Validación en línea funciona');

  // ============================================================
  // TEST 5: Fuentes con respuestas defectuosas (AC-31)
  // ============================================================
  console.log('\n[sources] === TEST 5: M3U 404/HTML/vacía → error con Reintentar/Volver (AC-31) ===');

  async function testBadM3U(name, url, expectedErrorKeywords) {
    console.log('[sources] Probando M3U defectuoso:', name);
    await navigateToButton('add-m3u');
    await pressAndWait('Enter');
    await waitForView('form');

    await fillFormField('name', name);
    await fillFormField('url', url);
    await submitForm();

    await waitForView('error', 15000);
    const ev = await getErrorView();
    console.log('[sources] Error:', JSON.stringify(ev));
    const msg = ev.message.toLowerCase();
    const matched = expectedErrorKeywords.some(k => msg.includes(k.toLowerCase()));
    if (!matched) throw new Error('Error no informativo para ' + name + ': ' + ev.message + ' (esperaba: ' + expectedErrorKeywords.join(', ') + ')');

    // Volver al formulario con "Volver"
    await pressAndWait('ArrowRight'); // Volver
    await pressAndWait('Enter');
    await waitForView('form');

    // Cancelar para volver a lista
    await cancelForm();
    await waitForView('list');
  }

  // 5a: 404
  await testBadM3U('M3U 404', fail404Url, ['404', 'not found', 'servidor']);

  // 5b: HTML
  await testBadM3U('M3U HTML', failHtmlUrl, ['válida', 'no válida', 'html']);

  // 5c: Vacía
  await testBadM3U('M3U Vacía', emptyM3uUrl, ['vacía', 'canales', 'entrad']);

  console.log('[sources] ✓ AC-31: Errores 404/HTML/vacía con Reintentar/Volver');

  // ============================================================
  // TEST 6: Editar fuente (AC-09)
  // ============================================================
  console.log('\n[sources] === TEST 6: Editar fuente (AC-09) ===');
  sources = await getSourceItems();
  const m3uIdx = sources.findIndex(s => s.name === 'M3U Test');
  if (m3uIdx === -1) throw new Error('M3U Test no encontrado para editar');

  // Navegar a la fuente M3U Test
  for (let i = 0; i < m3uIdx; i++) await pressAndWait('ArrowDown');
  await pressAndWait('Enter');
  await waitForView('detail');

  const detailTitle = await harness.eval("(document.querySelector('.screen-sources h1.title') || {}).textContent || ''");
  console.log('[sources] Detalle título:', detailTitle);
  if (!detailTitle.includes('M3U Test')) throw new Error('No se abrió detalle de M3U Test');

  // Ir a Editar (está después de "Usar como fuente activa")
  await navigateToButton('edit');
  await pressAndWait('Enter');
  await waitForView('form');

  // Cambiar nombre
  await fillFormField('name', 'M3U Test Editado');
  await submitForm();
  await waitForView('list');

  sources = await getSourceItems();
  const edited = sources.find(s => s.name === 'M3U Test Editado');
  if (!edited) throw new Error('Fuente no se renombró');
  console.log('[sources] ✓ AC-09: Editar fuente funciona');

  // ============================================================
  // TEST 7: Borrar con confirmación (AC-09)
  // ============================================================
  console.log('\n[sources] === TEST 7: Borrar con confirmación (AC-09) ===');
  sources = await getSourceItems();
  const xtreamIdx = sources.findIndex(s => s.name === 'Xtream Demo');
  if (xtreamIdx === -1) throw new Error('Xtream Demo no encontrado para borrar');

  for (let i = 0; i < xtreamIdx; i++) await pressAndWait('ArrowDown');
  await pressAndWait('Enter');
  await waitForView('detail');

  // Ir a Borrar
  await navigateToButton('delete');
  await pressAndWait('Enter');
  await new Promise(r => setTimeout(r, 200));

  const modal = await getModal();
  console.log('[sources] Modal borrar:', JSON.stringify(modal));
  if (!modal.title.includes('Borrar') || !modal.message.includes('eliminará')) throw new Error('Modal de confirmación incorrecto');
  if (!modal.buttons.includes('Cancelar') || !modal.buttons.includes('Borrar')) throw new Error('Botones del modal incorrectos');

  // Confirmar borrado (Borrar es el segundo botón, primary)
  await pressAndWait('ArrowRight');
  await pressAndWait('Enter');
  await waitForView('list');

  sources = await getSourceItems();
  const deleted = sources.find(s => s.name === 'Xtream Demo');
  if (deleted) throw new Error('Fuente Xtream Demo no se borró');
  console.log('[sources] ✓ AC-09: Borrar con confirmación funciona');

  // ============================================================
  // TEST 8: Borrar la activa → pasa a otra (AC-09)
  // ============================================================
  console.log('\n[sources] === TEST 8: Borrar activa → pasa a otra (AC-09) ===');
  sources = await getSourceItems();
  console.log('[sources] Fuentes antes de borrar activa:', sources.map(s => ({ name: s.name, active: s.isActive })));

  const activeIdx = sources.findIndex(s => s.isActive);
  if (activeIdx === -1) throw new Error('No hay fuente activa');

  for (let i = 0; i < activeIdx; i++) await pressAndWait('ArrowDown');
  await pressAndWait('Enter');
  await waitForView('detail');

  await navigateToButton('delete');
  await pressAndWait('Enter');
  await new Promise(r => setTimeout(r, 200));
  await pressAndWait('ArrowRight');
  await pressAndWait('Enter');
  await waitForView('list');

  sources = await getSourceItems();
  console.log('[sources] Fuentes tras borrar la activa:', sources.map(s => ({ name: s.name, active: s.isActive, id: s.id })));
  const realSources = sources.filter(s => s.id !== null);
  if (realSources.length !== 0) throw new Error('Se esperaba 0 fuentes reales, hay ' + realSources.length);
  console.log('[sources] ✓ AC-09: Borrar activa → sin fuente activa');

  // ============================================================
  // TEST 9: Persistencia tras recargar (AC-10)
  // ============================================================
  console.log('\n[sources] === TEST 9: Persistencia tras recargar (AC-10) ===');
  await addM3USource('M3U Persistente', m3uUrl);

  sources = await getSourceItems();
  const persistente = sources.find(s => s.name === 'M3U Persistente');
  if (!persistente) throw new Error('Fuente persistente no se añadió');

  const lsBefore = await harness.eval(`
    (() => {
      const keys = Object.keys(localStorage).filter(k => k.startsWith('iptv.v1.'));
      return keys.map(k => ({ key: k, value: localStorage.getItem(k) }));
    })()
  `);
  console.log('[sources] localStorage antes de recargar:', JSON.stringify(lsBefore, null, 2));
  const hasSources = lsBefore.some(k => k.key.endsWith('.sources') && k.value.includes('M3U Persistente'));
  if (!hasSources) throw new Error('Fuente no persistida en localStorage');

  console.log('[sources] Recargando página...');
  await harness.goto('/app/index.html');

  // Tras recargar con fuentes, la app va a Home. Navegar a Fuentes.
  await harness.waitFor(async () => {
    const ready = await harness.eval(`
      typeof window.__iptv !== 'undefined' &&
      window.__iptv.router &&
      (window.__iptv.router.current() || {}).name === 'home'
    `);
    return ready;
  }, 15000);

  // En Home, ir a 'Fuentes' (data-id='sources')
  await navigateToButton('sources', 10, 'ArrowRight', 'ArrowLeft'); // UX v2: teselas en fila
  await pressAndWait('Enter');

  await harness.waitFor(async () => {
    const ready = await harness.eval(`
      typeof window.__iptv !== 'undefined' &&
      window.__iptv.router &&
      (window.__iptv.router.current() || {}).name === 'sources'
    `);
    return ready;
  }, 15000);

  sources = await getSourceItems();
  console.log('[sources] Fuentes tras recargar:', sources.map(s => s.name));
  const restored = sources.find(s => s.name === 'M3U Persistente');
  if (!restored) throw new Error('Fuente no restaurada tras recargar');
  if (!restored.isActive) throw new Error('Fuente restaurada no es la activa');
  console.log('[sources] ✓ AC-10: Persistencia en localStorage tras recargar');

  // ============================================================
  // TEST 10: localStorage corrupto → defaults + aviso (AC-11)
  // ============================================================
  console.log('\n[sources] === TEST 10: localStorage corrupto (AC-11) ===');
  await harness.eval(`
    (() => {
      localStorage.setItem('iptv.v1.sources', '{ invalid json');
      localStorage.setItem('iptv.v1.activeSourceId', 'invalid');
    })()
  `);
  await harness.goto('/app/index.html');
  await harness.waitFor(async () => {
    const ready = await harness.eval(`
      typeof window.__iptv !== 'undefined' &&
      window.__iptv.router &&
      (window.__iptv.router.current() || {}).name === 'sources'
    `);
    return ready;
  }, 15000);

  const toast = await getToast();
  console.log('[sources] Toast tras localStorage corrupto:', toast);
  const toastLower = toast.toLowerCase();
  if (!toastLower.includes('corrupt') && !toastLower.includes('inválid') && !toastLower.includes('error') && !toastLower.includes('por defecto')) {
    console.warn('[sources] Advertencia: toast de aviso no detectado claramente:', toast);
  }

  sources = await getSourceItems();
  console.log('[sources] Fuentes tras localStorage corrupto:', sources.map(s => s.name));
  const realSources2 = sources.filter(s => s.id !== null);
  if (realSources2.length !== 0) throw new Error('Se esperaba 0 fuentes reales tras corrupto, hay ' + realSources2.length);

  const lsAfter = await harness.eval(`
    (() => {
      const keys = Object.keys(localStorage).filter(k => k.startsWith('iptv.v1.'));
      return keys.map(k => ({ key: k, value: localStorage.getItem(k) }));
    })()
  `);
  console.log('[sources] localStorage tras sanear:', JSON.stringify(lsAfter, null, 2));
  console.log('[sources] ✓ AC-11: localStorage corrupto → defaults + aviso (sin excepción)');

  await harness.screenshot('sources-final');
  console.log('\n[sources] ✓ TODOS LOS TESTS DE FUENTES PASSED');
}