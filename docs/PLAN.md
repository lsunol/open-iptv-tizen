# PLAN — iptv-tyzen

Requisitos y ACs: `docs/SPEC.md`. Una tarea por ejecución de `iptv-dev`; cada tarea cierra con
`node --test tests/unit` en verde (+ lo que indique su verificación). Flujo por tarea:
dev → tester (e2e escritorio, evidencia `docs/qa/desktop-<fecha>.md`) → reviewer. `tv-qa` interviene en
T-01, T-05, un smoke tras T-12 y T-15, y en T-17/T-20. Las tareas de lógica y de escritorio
(T-02…T-04, T-06…T-16) **no dependen de T-01** y avanzan en paralelo mientras se espera el certificado.

## 1. Decisiones técnicas

**Identidad:** package `IptvTyzen0` (10 alfanuméricos), app id `IptvTyzen0.IptvTyzen`, `<tizen:profile name="tv"/>`,
`required_version="6.0"`. `config.xml` se genera con la skill `tizen-create-project` (no escribirlo a mano) y se edita.
Privilegios: `http://tizen.org/privilege/internet`, `http://tizen.org/privilege/tv.inputdevice`,
`http://developer.samsung.com/privilege/avplay`. `<access origin="*" subdomains="true"/>` + `<tizen:content-security-policy>`
que repite comodines (`connect-src 'self' http: https:; media-src 'self' data: blob: http: https:; img-src 'self' data: blob: http: https:;
object-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'`) — con CSP presente, `<access>` deja de gobernar la red.

**Estructura (`app/` es la raíz del proyecto Tizen; el `.wgt` solo contiene `app/`):**
```
app/config.xml  index.html  diag.html  icon.png  css/app.css
app/js/lib/       lógica pura, sin DOM ni tizen/webapis (testeable con require): util, redact, validate,
                  m3u, xtream, catalog, nav (modelo de lista/ventana virtual), keymap, sources (modelo)
app/js/adapters/  platform (tizen/webapis con fallback), http (XHR+timeout+reintento http), storage
                  (localStorage versionado + fallback en memoria), keys (registerKeyBatch), player.js (interfaz+factory),
                  player-avplay.js, player-html5.js
app/js/ui/        router (pila de pantallas + Atrás), focus, components (toast, loading, error, modal, teclado/inputs),
                  screen-home, screen-sources, screen-section (Directo/Películas/Series), screen-player
app/js/app.js     arranque y cableado
tests/unit/  tests/e2e/  tests/fixtures/  tests/support/webapis-shim.js
tools/  deploy.mjs  tv-remote.mjs  tv-debug.mjs (tizen-env) · mock-server.mjs  cdp.mjs  gen-media.mjs
        check-compat.mjs  check-secrets.mjs
```
**Módulos como `<script>` clásicos, no ES modules** (los módulos desde `file://` no son fiables en el `.wgt`): cada fichero
es un UMD mínimo — en navegador cuelga de `window.Iptv.<mod>`, en Node usa `module.exports` y `require()` para sus dependencias.
`index.html` carga los scripts en orden. Sin bundler, sin npm en runtime (`package.json` solo con scripts, 0 dependencias).

**Interfaz `player`** (un solo punto de contacto con avplay):
`open({url, kind:'live'|'vod', title})`, `play()`, `pause()`, `stop()`, `close()` (idempotente, siempre `stop`+`close`),
`seekBy(ms)`, `getState()` (`idle|loading|playing|paused|ended|error`), `getTime()`, `getDuration()`, `setRect(x,y,w,h)`,
`on(evento, cb)` con eventos `state`, `time`, `error({code,message})`, `ended`. Códigos de error: `OPEN_FAILED, PREPARE_FAILED,
PREPARE_TIMEOUT (15 s), PLAYBACK_ERROR, NETWORK`. Factory: `webapis.avplay` presente → `player-avplay` (en escritorio el
shim de `webapis` lo suministra el mock server, así el e2e ejercita el mismo adaptador real); ausente → `player-html5`
(`<video>`, solo mp4/m3u8 nativo, uso manual en escritorio). `player-avplay` encapsula: `<object type="application/avplayer">`, secuencia
`open→setListener→setDisplayRect(0,0,1920,1080)→prepareAsync→play`, guardas por estado (nunca llamar en estado inválido), cierre
siempre antes de un nuevo `open`, y `body.playing` con fondo transparente (el vídeo de AVPlay se pinta *detrás* de la capa web).

**Foco/navegación:** Chromium 76 no tiene spatial navigation → gestor propio. Cada pantalla declara *zonas* (columna de grupos,
lista, botones, formulario); dentro de una zona el movimiento es por **índice** (modelo puro `nav`), entre zonas por flechas
laterales. Las listas largas usan ventana virtual con filas de altura fija (≤~60 nodos) y mueven el foco por índice, no por
geometría. El foco real es `element.focus({preventScroll:true})` + clase `.focused` (el foco visible no depende de `:focus`).
`keymap` (puro) traduce `keyCode`→acción lógica; Atrás = 10009 (+ Escape/Backspace en escritorio); la pila del router decide el
efecto de Atrás (AC-28). `registerKeyBatch` solo con `tizen` presente.

**Compatibilidad Chromium ~76:** ES2018 como techo; sin `?.`, `??`, `replaceAll`, `.at()`, flex `gap`, `inset`, `aspect-ratio`;
Flexbox/Grid con márgenes; `fetch`/XHR con `AbortController`/timeout propio. Lo vigila `tools/check-compat.mjs` (AC-02).

**CORS / HTTP en Tizen:** app empaquetada con origen `file://`; se asume que `<access origin="*">` + CSP permiten http y https y
que las peticiones cross-origin no exigen CORS — **sin verificar en la QN95A** → spike T-05 con el servidor mock en modo `cors=0`
y en https público. Fallback si falla: reintentar vía otro método de petición (XHR vs `fetch`), y si no, documentar y replantear
(proxy local en PC solo para desarrollo, nunca para el producto). `http` adapter: timeout obligatorio, y reintento http↔https solo
cuando la URL fue escrita por el usuario con esquema distinto y falla por TLS. Mixed content no aplica en `.wgt`, sí en escritorio
(el mock sirve todo por http).

**Test harness (sin dependencias):** Node 22 (`WebSocket` global) + Chrome en `C:\Program Files\Google\Chrome\Application\chrome.exe`.
`tools/cdp.mjs` = cliente CDP mínimo (conectar a `localhost:<puerto>`, `Runtime.evaluate`, `Input.dispatchKeyEvent` con
`windowsVirtualKeyCode` = keyCode Tizen, `Page.captureScreenshot`, captura de consola/excepciones). Sirve **igual** para Chrome de
escritorio (e2e) y para la TV (puerto reenviado por `tools/tv-debug.mjs`); en la TV las teclas llegan por `tools/tv-remote.mjs`.
`tests/e2e/run.mjs` arranca mock server + Chrome 1920×1080 y ejecuta `tests/e2e/*.e2e.mjs`.
`tools/mock-server.mjs` es también el servidor LAN que ve la TV (`--host 0.0.0.0`; `{{BASE}}` en fixtures se sustituye por el
`Host` de la petición). Fixtures **falsos**: usuario/clave `demo`/`demo`, dominios del mock. Media: `tools/gen-media.mjs` genera con ffmpeg
(ya instalado) un HLS de ~20 s y un mp4 de ~60 s (testsrc+sine) en `tests/fixtures/media/` (a añadir a `.gitignore`).

**Datos y secretos:** `localStorage` prefijo `iptv.v1.`; `lastChannel` sin credenciales; todo log pasa por `redact()`; listas reales
solo en `.env.local` (`REAL_M3U_URL`, `REAL_XTREAM_*`), usadas únicamente por tv-qa/usuario.

## 2. Tareas

Formato: **Owner** · Archivos · ACs · Hecho cuando · Verificación.

### T-01 — Hello world desplegable en la TV  ⛔ BLOQUEADA por certificado Samsung
- **Owner:** tizen-env (+ tv-qa). **Bloqueo:** requiere que el usuario complete el login de cuenta Samsung (author cert) y que la TV acepte el DUID; ver "Bloqueos".
- Archivos: `app/config.xml` (generado con `tizen-create-project`, ids fijados arriba), `app/index.html` (página de diagnóstico: id de app, UA, `innerWidth×innerHeight`, presencia de `tizen`/`webapis.avplay`, registro de teclas y eco del último `keyCode`), `app/css/app.css`, `app/icon.png`, `tools/deploy.mjs`, `tools/tv-remote.mjs`, `tools/tv-debug.mjs`, `docs/TOOLCHAIN.md`.
- ACs: AC-01 (parcial; cierre completo en T-05 cuando exista `cdp.mjs`).
- Hecho cuando: `.wgt` firmado con perfil Samsung (author+distributor con el DUID), instalado y lanzado en `<TV_IP>`; el eco de teclas cambia al enviar `KEY_ENTER`/`KEY_RETURN` por WS; RWI listado en CDP.
- Verificación: `node tools/deploy.mjs` (exit 0, JSON con `app_id`), `node tools/tv-remote.mjs KEY_ENTER`, `node tools/tv-debug.mjs` + `curl http://127.0.0.1:9222/json` (aparece `IptvTyzen0.IptvTyzen`), nota en `docs/qa/tv-<fecha>.md`.

### T-02 — Andamiaje, utilidades y guardarraíles
- **Owner:** iptv-dev
- Archivos: `package.json` (scripts `test`, `test:unit`, `test:e2e`, `check`, `mock`; 0 dependencias), `app/js/lib/util.js` (UMD base, `fold` acentos, base64 UTF-8, ids), `app/js/lib/redact.js`, `tools/check-compat.mjs`, `tools/check-secrets.mjs`, `tests/unit/util.test.js`, `redact.test.js`, `check-compat.test.js` (+ fixture con sintaxis prohibida).
- ACs: AC-02 (parte U), AC-32 (parte U/repo).
- Hecho cuando: `redact` oculta `user:pass@`, `username=/password=`, rutas `/live|movie|series/<u>/<p>/`; `check-compat` falla ante cada patrón prohibido y pasa sobre `app/`.
- Verificación: `node --test tests/unit && node tools/check-compat.mjs && node tools/check-secrets.mjs`

### T-03 — Mock server + fixtures falsos + shim de `webapis`
- **Owner:** iptv-dev (revisa iptv-tester)
- Archivos: `tools/mock-server.mjs` (estático `app/`, `--host/--port`), `tests/support/webapis-shim.js` (servido en `/$WEBAPIS/webapis/webapis.js`), `tools/gen-media.mjs`, `tests/fixtures/` (`m3u/simple.m3u`, `m3u/attrs.m3u`, `m3u/vod-mixed.m3u`, `m3u/bom-crlf.m3u`, `m3u/empty.m3u`, `m3u/malformed.m3u`, `xtream/*.json`, `xtream/big-live.json` generado por script o en memoria), `tests/unit/mock-server.test.js`.
- Contenido del mock: `/xtream/player_api.php` (auth ok `demo/demo`, auth:0 con `bad/bad`; live/vod/series categorías+streams+info; `get_short_epg` con base64), `/live|movie|series/<u>/<p>/<id>.<ext>` → media generada, `/m3u/<fichero>`, `/big/*` (5 000 canales), `/fail/{404,500,badjson,html,slow}` y `?cors=0|1` (por defecto CORS `*`; `0` = sin cabeceras), `{{BASE}}` sustituido por `Host`.
- Shim avplay: estados `NONE/IDLE/READY/PLAYING/PAUSED` con **excepción si se llama en estado inválido** (como el real), listeners (`onbufferingcomplete`, `oncurrentplaytime`, `onstreamcompleted`, `onerror`), `prepareAsync` falla si la URL contiene `fail`, tiempo simulado, y log accesible `window.__avplay.log` / `.state` / `.instances`.
- ACs: infraestructura para AC-06…AC-35 (sin AC propio).
- Hecho cuando: servidor arranca en puerto efímero, cada ruta responde lo esperado; el shim impone la máquina de estados.
- Verificación: `node --test tests/unit/mock-server.test.js`; manual: `node tools/mock-server.mjs --port 8080` y `curl "http://localhost:8080/xtream/player_api.php?username=demo&password=demo"`.

### T-04 — Cliente CDP + harness e2e de escritorio
- **Owner:** iptv-tester (con iptv-dev)
- Archivos: `tools/cdp.mjs`, `tests/e2e/run.mjs`, `tests/e2e/harness.mjs` (lanza mock + Chrome `--window-size=1920,1080 --remote-debugging-port`, helpers `press(key)`, `focused()`, `screenshot()`, `consoleLog()`), `tests/e2e/smoke.e2e.mjs` (carga la página hello de T-01/T-11 con el shim, pulsa teclas y comprueba el eco).
- ACs: infraestructura (AC-27/30 dependen de ella).
- Hecho cuando: `run.mjs` termina con exit 0, guarda captura en `docs/qa/` y `cdp.mjs` puede apuntarse también a `localhost:9222` de la TV.
- Verificación: `node tests/e2e/run.mjs --only smoke`

### T-05 — Spike en TV: red (http/https/CORS) + AVPlay real  ⛔ depende de T-01
- **Owner:** tv-qa (con iptv-dev para la página)
- Archivos: `app/diag.html` + `app/js/diag.js` (botones: fetch `http://<PC>:<puerto>/m3u/simple.m3u?cors=0`, fetch https público, abrir HLS y mp4 del mock con `webapis.avplay`, mostrar estado/tiempo), `app/config.xml` (CSP final), `docs/qa/tv-<fecha>-spike.md`.
- ACs: **AC-03**, cierre de AC-01 y arranque de AC-02 (consola limpia).
- Hecho cuando: documentado qué funciona en QN95A: http sin CORS, https, HLS live, mp4 VOD, que el vídeo se ve detrás de la capa web y que `getTime()` avanza; si algo falla, el informe propone fallback y se ajusta SPEC/PLAN antes de seguir.
- Verificación: `node tools/mock-server.mjs --host 0.0.0.0 --port 8080` + `node tools/deploy.mjs` + `node tools/tv-debug.mjs` + `node tools/cdp.mjs eval "<expr>"`/`screenshot` (+ confirmación humana de imagen/audio, 1 vez).

### T-06 — Parser M3U
- **Owner:** iptv-dev · Archivos: `app/js/lib/m3u.js`, `tests/unit/m3u.test.js` · ACs: AC-04
- Hecho cuando: cubre BOM/CRLF, comas en nombre, atributos con comillas, sin grupo, vod-vs-live heurístico, vacío/sin cabecera → error tipado, 5 000 entradas en <500 ms.
- Verificación: `node --test tests/unit/m3u.test.js`

### T-07 — Catálogo: grupos, búsqueda y ventana virtual
- **Owner:** iptv-dev · Archivos: `app/js/lib/catalog.js`, `tests/unit/catalog.test.js` · ACs: AC-13 (U), AC-14 (U)
- Hecho cuando: agrupa preservando orden y contadores, `search` sin mayúsculas/acentos (≥2 chars), `window(total, index, size)` devuelve rango estable.
- Verificación: `node --test tests/unit/catalog.test.js`

### T-08 — Cliente Xtream (+ política de formato)
- **Owner:** iptv-dev · Archivos: `app/js/lib/xtream.js`, `tests/unit/xtream.test.js` (http inyectado, contra fixtures) · ACs: AC-05, AC-20 (política), AC-25 (U), AC-31 (U)
- Hecho cuando: auth, categorías, streams live/vod/series, construcción de URL (`m3u8`/`ts`, movie, series), `nextFormat()` para el reintento, errores tipados (`AUTH`, `NETWORK`, `BAD_RESPONSE`, `TIMEOUT`).
- Verificación: `node --test tests/unit/xtream.test.js`

### T-09 — Persistencia, validación y modelo de fuentes
- **Owner:** iptv-dev · Archivos: `app/js/adapters/storage.js`, `app/js/lib/validate.js`, `app/js/lib/sources.js`, `tests/unit/store.test.js`, `validate.test.js`, `sources.test.js` · ACs: AC-08 (U), AC-10 (U), AC-11, AC-23 (U), AC-24 (U), AC-32
- Hecho cuando: CRUD de fuentes, fuente activa, `lastChannel` sin credenciales, esquema versionado, JSON corrupto → defaults + aviso, fallback en memoria si no hay `localStorage`.
- Verificación: `node --test tests/unit/store.test.js tests/unit/validate.test.js tests/unit/sources.test.js`

### T-10 — Teclas y modelo de navegación
- **Owner:** iptv-dev · Archivos: `app/js/lib/keymap.js`, `app/js/lib/nav.js`, `app/js/adapters/keys.js`, `tests/unit/keymap.test.js`, `nav.test.js` · ACs: AC-29, AC-30 (U), AC-19 (adaptador)
- Hecho cuando: keyCodes TV y escritorio → acciones; modelo de lista con clamp/wrap/page/recordar índice; `registerKeyBatch` no lanza sin `tizen`.
- Verificación: `node --test tests/unit/keymap.test.js tests/unit/nav.test.js`

### T-11 — Shell de la app: router, foco, componentes, estados
- **Owner:** iptv-dev · Archivos: `app/index.html` (sustituye el hello; el diag pasa a `diag.html`), `app/css/app.css`, `app/js/adapters/platform.js`, `app/js/adapters/http.js`, `app/js/ui/router.js`, `focus.js`, `components.js`, `app/js/ui/screen-home.js`, `app/js/app.js`, `tests/unit/http.test.js`, `tests/e2e/shell.e2e.mjs`
- ACs: AC-27 (base), AC-28, AC-31 (UI), AC-33, AC-02
- Hecho cuando: Inicio navegable con foco visible, pila de Atrás con doble pulsación para salir (mock de `tizen.application`), toast/error/loading/modal reutilizables, `http` con timeout y errores tipados.
- Verificación: `node --test tests/unit/http.test.js && node tests/e2e/run.mjs --only shell`

### T-12 — Pantalla Fuentes (alta M3U/Xtream, editar, borrar)
- **Owner:** iptv-dev · Archivos: `app/js/ui/screen-sources.js`, ajustes en `components.js`/`app.js`, `tests/e2e/sources.e2e.mjs` · ACs: AC-06, AC-07, AC-08, AC-09, AC-10 (E), AC-11 (E), AC-31
- Hecho cuando: flujos con el mock (M3U ok, Xtream ok/credenciales malas/servidor caído/lento/HTML), validación en línea, persiste tras recarga.
- Verificación: `node tests/e2e/run.mjs --only sources` · **TV smoke** (tv-qa, tras T-01/T-05).

### T-13 — Pantalla de sección (Directo): grupos, lista virtual, búsqueda
- **Owner:** iptv-dev · Archivos: `app/js/ui/screen-section.js`, ajustes `screen-home.js`, `tests/e2e/live.e2e.mjs` · ACs: AC-12, AC-13, AC-14, AC-27
- Hecho cuando: M3U y Xtream por grupos, búsqueda con IME/teclado, 5 000 canales fluidos, foco recordado al volver.
- Verificación: `node tests/e2e/run.mjs --only live`

### T-14 — Interfaz `player` + adaptadores avplay/html5
- **Owner:** iptv-dev · Archivos: `app/js/adapters/player.js`, `player-avplay.js`, `player-html5.js`, `tests/unit/player.test.js` (avplay falso con máquina de estados) · ACs: AC-15 (U), AC-19 (U), AC-21 (U), AC-22 (U)
- Hecho cuando: secuencia correcta, `close()` idempotente, timeout 15 s, nunca llamadas en estado inválido, errores mapeados a códigos.
- Verificación: `node --test tests/unit/player.test.js`

### T-15 — Reproductor en directo: pantalla completa, overlay, zapping, errores, último canal
- **Owner:** iptv-dev · Archivos: `app/js/ui/screen-player.js`, `screen-home.js` (Continuar), `app.js` (`visibilitychange`), `tests/e2e/player.e2e.mjs` · ACs: AC-15, AC-16, AC-17, AC-18, AC-19, AC-20, AC-21, AC-22, AC-23, AC-24, AC-28, AC-33
- Hecho cuando: Enter reproduce con el shim, overlay se oculta a ≤5 s, CH±/↑↓ hacen zapping con 1 sola instancia, Atrás restituye el foco, fallo → mensaje + reintentar, fallback `m3u8↔ts`, "Continuar" tras recargar.
- Verificación: `node tests/e2e/run.mjs --only player` · **TV smoke** (tv-qa: reproducir canal con el mock LAN, zapping, Home/relanzar).

### T-16 — Películas (VOD)
- **Owner:** iptv-dev · Archivos: ajustes `screen-section.js` (modo VOD), `screen-player.js` (barra de progreso, seek ±10 s, fin), `tests/e2e/vod.e2e.mjs` · ACs: AC-25, AC-26
- Verificación: `node tests/e2e/run.mjs --only vod`

### T-17 — Aceptación en TV del MVP
- **Owner:** tv-qa ⛔ (depende de T-01, T-05, T-15, T-16) · Archivos: `docs/qa/tv-<fecha>.md` · ACs en TV: AC-01, 02, 03, 08 (humano), 10, 12, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 28
- Hecho cuando: cada AC con nivel TV marcado PASS/FAIL con evidencia (estado avplay, CDP, `KEY_*` por WS, capturas de UI); bugs reportados con pasos.
- Verificación: `node tools/deploy.mjs && node tools/tv-debug.mjs` + guion `tests/tv/run-tv.mjs` (usa `cdp.mjs` + `tv-remote.mjs`; añadirlo en esta tarea).

### T-18 — (Opcional) Series
- **Owner:** iptv-dev · Archivos: `xtream.js` (series/info), `screen-section.js` (temporadas/episodios), `tests/unit/xtream.test.js`, `tests/e2e/series.e2e.mjs` · ACs: AC-34
- Verificación: `node --test tests/unit/xtream.test.js && node tests/e2e/run.mjs --only series`

### T-19 — (Opcional) Ahora/siguiente
- **Owner:** iptv-dev · Archivos: `xtream.js` (`get_short_epg`, base64 UTF-8), `screen-player.js`, tests unit/e2e · ACs: AC-35
- Verificación: `node --test tests/unit/xtream.test.js && node tests/e2e/run.mjs --only epg`

### T-20 — Cierre: matriz de ACs y revisión final
- **Owner:** iptv-tester + tv-qa + iptv-reviewer · Archivos: `docs/qa/ac-matrix.md` (AC → PASS/FAIL/N-A + enlace a evidencia), `docs/qa/real-source-<fecha>.md` (opcional, con la lista real del usuario desde `.env.local`, sin credenciales en el informe)
- Verificación: `node --test tests/unit && node tools/check-compat.mjs && node tools/check-secrets.mjs && node tests/e2e/run.mjs` y TV (T-17 repetido si hubo cambios).

## 3. Matriz AC → tarea

| AC | Tareas | AC | Tareas |
|---|---|---|---|
| 01 | T-01, T-05, T-17 | 19 | T-10, T-14, T-15, T-17 |
| 02 | T-02, T-05, T-11, T-17 | 20 | T-08, T-15 |
| 03 | T-05, T-17 | 21 | T-14, T-15, T-17 |
| 04 | T-06 | 22 | T-14, T-15, T-17 |
| 05 | T-08 | 23 | T-09, T-15, T-17 |
| 06 | T-12 | 24 | T-09, T-15 |
| 07 | T-12 | 25 | T-08, T-16, T-17 |
| 08 | T-09, T-12, T-17 | 26 | T-16, T-17 |
| 09 | T-12 | 27 | T-11, T-13, T-17 |
| 10 | T-09, T-12, T-17 | 28 | T-11, T-15, T-17 |
| 11 | T-09, T-12 | 29 | T-10 |
| 12 | T-13, T-17 | 30 | T-10 |
| 13 | T-07, T-13 | 31 | T-08, T-11, T-12 |
| 14 | T-07, T-13, T-17 | 32 | T-02, T-09 |
| 15 | T-14, T-15, T-17 | 33 | T-11, T-15 |
| 16 | T-15, T-17 | 34 (opc.) | T-18 |
| 17 | T-15, T-17 | 35 (opc.) | T-19 |
| 18 | T-15, T-17 | | |

## Bloqueos

1. **Certificado Samsung (bloquea T-01, T-05, T-17 y todo AC de nivel TV).** El usuario debe hacer el login de cuenta Samsung en el navegador
   (`certificate-manager --action generate-samsung-author`) e introducir la contraseña del certificado por el flujo password-file (nunca en chat). El resto de tareas (T-02…T-16) avanza sin la TV.
2. **Emparejamiento del control remoto** (WebSocket 8002): aceptar el popup en la TV la primera vez (bloquea el envío de teclas desde `tv-remote.mjs`; T-01 en adelante).
3. **Firewall de Windows:** permitir entrada TCP al puerto del mock server (p. ej. 8080) para que la TV alcance `<DEV_PC_IP>` (T-05, T-15 smoke, T-17). Si el PC cambia de IP, actualizar la developer IP de la TV.
4. **Confirmación humana única** de imagen y audio (las capturas de pantalla completa no son posibles en la TV retail) y prueba de escribir texto con el teclado en pantalla (AC-08) — en T-05/T-17.
5. **No bloquea, pero necesario para T-20 opcional:** URL M3U / datos Xtream reales del usuario en `.env.local` para validar códecs reales (HEVC/AC3/MKV) y rendimiento con una lista grande real.
6. **Riesgos abiertos a resolver en T-05:** CORS/http desde `file://` en la QN95A, ubicación del vídeo AVPlay respecto a la capa web, soporte MKV en VOD.
