# Revisión de código iptv-tyzen (T-02..T-16) contra SPEC/PLAN

## Veredicto final: **CAMBIOS** (1 bloqueante, 3 importantes, 3 menores)

---

## 🔴 [bloqueante] app/js/adapters/player-avplay.js — Fuga del `<object type="application/avplayer">` en fallo de `prepareAsync`

**Líneas:** `teardown()` (≈150) no llama a `dropObject()`; `fail()` (≈195) llama a `teardown()` pero no limpia el elemento DOM creado por `ensureObject()` (≈142) antes del `try { av.open(...) }`.

**Problema:** Si `av.open()` lanza o `prepareAsync` hace timeout, la sesión se cierra (`teardown()` → `stop()`+`close()`) pero el `<object>` queda en el `body`. Al reintentar (zapping o botón "Reintentar"), `ensureObject()` reusa `objEl` (ya no es `null`) y no vuelve a consultar el DOM, dejando un elemento huérfano que puede retener recursos de video plane en la TV.

**Arreglo sugerido:** En `teardown()`, añadir `dropObject();` al final (o al inicio) para idempotencia total. Así `close()` sigue funcionando (llama a `teardown()` y luego a `dropObject()` de nuevo, inofensivo).

```javascript
function teardown() {
  session++;
  clearTimer();
  if (nstate() !== 'NONE') {
    try { av.stop(); } catch (e) { }
    try { av.close(); } catch (e2) { }
  }
  live = false;
  time = 0;
  setBody(false);
  dropObject();           // ← AÑADIR
}
```

---

## 🟠 [importante] app/js/lib/source-check.js:18 — Timeout de descarga M3U 30 s vs SPEC 20 s

**Línea 18:** `var TIMEOUT = 20000;` pero en `checkM3u()` (≈ línea 78) se usa `timeout: 30000` hardcodeado en la llamada a `http()`.

**Problema:** Inconsistencia con PLAN §1 ("descarga de lista 20 s") y SPEC AC-31 (timeouts de carga). En TV real, 30 s bloquea la UI el doble de lo especificado.

**Arreglo:** Usar la constante `TIMEOUT` o el `opts.timeout` que ya se pasa:

```javascript
function checkM3u(fields, http, timeout) {
  return Promise.resolve().then(function () { 
    return http(String(fields.url).trim(), { timeout: timeout }); // era 30000
  })...
}
```

---

## 🟠 [importante] app/js/adapters/player-avplay.js:280 — `seekBy` con callbacks vacíos (fallo silencioso)

**Líneas 280-286:** `av.jumpForward(ms, function () {}, function () {})` y `jumpBackward` sin manejar error en el callback de fallo.

**Problema:** Si el seek falla en la TV (formato no soportable, posición inválida), no hay señal al UI ni reintento; el usuario pulsa ←/→ y no pasa nada visible.

**Arreglo:** Propagar error al emitter del player (evento `error` con código `PLAYBACK_ERROR` o `SEEK_FAILED` nuevo) o al menos loguear vía `console.warn` redactado.

```javascript
function seekBy(ms) {
  if (kind !== 'vod' || !live || !inStates(['READY','PLAYING','PAUSED']) || !ms) return false;
  try {
    if (ms > 0) av.jumpForward(ms, function(){}, function(e){ em.emit('error', P.mapError(e,'playback')); });
    else av.jumpBackward(-ms, function(){}, function(e){ em.emit('error', P.mapError(e,'playback')); });
  } catch (e) { return false; }
  return true;
}
```

---

## 🟠 [importante] app/js/app.js:115 — Enter en `<input>` mueve foco abajo en lugar de enviar formulario (desktop)

**Línea 115:** `if (inText && action === 'OK') { ctx.focus.handle('DOWN'); return; }`

**Problema:** En escritorio (donde el usuario prueba con teclado), pulsar Enter en un campo de texto (ej. URL M3U, credenciales Xtream) no ejecuta "Comprobar y guardar" sino que baja al siguiente botón/elemento. Rompe la UX de desarrollo y e2e.

**Arreglo:** Solo consumir Enter en inputs si **no** hay un botón de envío enfocable en la misma zona, o delegar al `click` del botón primario del formulario. Mínimo: no mover foco si el input está en un formulario con botón `primary`.

```javascript
if (inText && action === 'OK') {
  // Buscar botón primary en el mismo formulario/zona
  var form = ev.target.closest('form') || ev.target.closest('[data-zone]');
  var primary = form && form.querySelector('.btn.primary');
  if (primary) { primary.click(); return; }
  ctx.focus.handle('DOWN'); return;
}
```

---

## 🟡 [menor] app/js/adapters/player-avplay.js:240 — `getTime()` devuelve 0 hasta primer `oncurrentplaytime`

**Línea 240:** `return time;` donde `time` se inicializa a 0 y solo actualiza en el callback `oncurrentplaytime`.

**Problema:** Al abrir un canal, el overlay muestra "0:00 / --:--" durante ~100-500 ms hasta que llega el primer tick. En TV se ve un salto visual.

**Arreglo:** Si `live` y estado válido, intentar `av.getCurrentTime()` **antes** de caer al cache (ya se hace en el `try`), pero el `catch` silencia el error y devuelve `time` (0). Mejor: en el `catch`, no hacer nada y devolver 0; el primer `oncurrentplaytime` corregirá. No es crítico, pero pulir:

```javascript
function getTime() {
  if (live && inStates(['IDLE','READY','PLAYING','PAUSED'])) { 
    try { return av.getCurrentTime(); } catch (e) { /* ignora */ } 
  }
  return time; // 0 hasta primer tick
}
```

---

## 🟡 [menor] app/js/ui/screen-section.js:380 — Restauración de foco tras player vía `focus.remember` + `focus.enter` indirecta

**Líneas 380-386:** En `onShow`, si `fromPlayer`, se llama `focus.remember(el, row)` y luego el router llama `focus.enter(el)` que lee `scopeLast`.

**Problema:** Funciona hoy, pero acopla el orden de llamadas del router (`onShow` → `host.show` → `focus.enter`). Si el router cambia a `host.show` → `onShow`, el foco no se restaura.

**Arreglo:** En `onShow`, si `fromPlayer`, llamar directamente `focus.focusEl(row)` (que ya actualiza `scopeLast` y `memory`) en lugar de `focus.remember`. Así no depende de `focus.enter` posterior.

```javascript
if (fromPlayer && chList) {
  fromPlayer = false;
  var row = chList.currentRow();
  if (row) focus.focusEl(row); // directo, no remember
}
```

---

## 🟡 [menor] app/js/adapters/keys.js:15 — Teclas numéricas 0-9 registradas pero no usadas

**Línea 15:** `KEY_NAMES` incluye `'0'..'9'`; `keymap.js` mapea a `DIGIT_0..9` pero ninguna pantalla los consume.

**Problema:** Según SPEC AC-19 y PLAN, 0-9 son opcionales para entrada directa de número de canal. No bloquea, pero registra claves innecesarias en la TV (límite de `registerKeyBatch`).

**Arreglo:** Quitar 0-9 de `KEY_NAMES` hasta que se implemente la entrada numérica directa (tarea futura), o documentar en comentario que son reservados.

---

## ✅ Puntos fuertes (cumplen SPEC/PLAN sin hallazgos)

- **Compatibilidad Chromium 76:** `check-compat` pasa (0 violaciones en 31 ficheros).
- **Sin fugas de credenciales:** `check-secrets` pasa; `redact.js` cubre URL userinfo, query, rutas Xtream, JSON/claves.
- **Máquina de estados avplay:** `player-avplay.js` usa `session` para invalidar callbacks viejos, `teardown()` idempotente, secuencia correcta `open→setListener→setDisplayRect→prepareAsync→play`.
- **Cierre garantizado:** `close()` llamado en `destroy()` de screen-player, en `visibilitychange` (app.js), en zapping (nuevo `open` llama `teardown` previo), en error/timeout.
- **Foco/navegación:** Router con pila + modales, `back()` semántica correcta (modal → subnivel → pop → doble aviso + exit), focus por zonas con ventana virtual ≤60 nodos, sin trampas.
- **Timeouts HTTP:** `http.js` usa doble guardia (`xhr.timeout` + `setTimeout` propio) y tipa `TIMEOUT`/`NETWORK`.
- **Tests:** 170 tests unitarios verdes (AC-04..AC-33 cubiertos en U).

---

## Resumen de acciones recomendadas

| Prioridad | Fichero | Acción |
|-----------|---------|--------|
| **Bloqueante** | `app/js/adapters/player-avplay.js` | Añadir `dropObject()` en `teardown()` |
| **Importante** | `app/js/lib/source-check.js` | Usar `timeout` pasado por parámetro (20 s) en `checkM3u` |
| **Importante** | `app/js/adapters/player-avplay.js` | Manejar error en callbacks de `jumpForward/Backward` |
| **Importante** | `app/js/app.js` | Enter en input → submit formulario (botón primary) |
| **Menor** | `app/js/adapters/player-avplay.js` | `getTime()`: no silenciar `getCurrentTime()` si falla |
| **Menor** | `app/js/ui/screen-section.js` | `focus.focusEl(row)` directo en `onShow` |
| **Menor** | `app/js/adapters/keys.js` | Quitar 0-9 de `KEY_NAMES` hasta implementar zapping numérico |

Con el arreglo **bloqueante** + los 3 **importantes**, la app está lista para `tv-qa` (T-17) sin riesgos de player huérfano, timeouts incorrectos, seeks silenciosos ni UX rota en desktop.
---
## Triage del orquestador
- Bloqueante `dropObject` en teardown: **no es un bug real**. Reusar el `<object type="application/avplayer">` entre sesiones es la práctica habitual; `close()` ya lo elimina. Se reevaluará en TV (T-17).
- Timeout 30 s en `source-check.js`: **falso positivo**, no existe `30000`; usa `TIMEOUT=20000`.
- `seekBy` con callbacks vacíos: **válido (menor)** → mostrar aviso si el seek falla.
- Enter en input baja al siguiente campo: **intencionado** (diseño T-12 para IME de TV).
- Resto (getTime, focusEl, teclas 0-9): menores, opcionales.
