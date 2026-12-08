# SPEC — iptv-tyzen (app IPTV para Samsung Tizen TV)

Versión: 1.0 · Entorno fijo y reglas de código: ver `AGENTS.md`. Investigación: `docs/research/`.
Objetivo: **que funcione en la QN95A** y que cada requisito tenga evidencia. No es un producto.

## 1. Alcance

**Dentro (MVP):**
1. Gestión de fuentes: M3U/M3U8 por URL y Xtream Codes (`player_api.php`); varias fuentes, una activa.
2. TV en directo por grupos (M3U `group-title` / categorías Xtream).
3. Películas (VOD) por categorías (solo si la fuente las expone: Xtream, o M3U con entradas clasificables como VOD).
4. Reproducción a pantalla completa con overlay mínimo (nombre, grupo, nº, estado; progreso en VOD).
5. Búsqueda simple por nombre dentro de la sección (Directo / Películas / Series).
6. Navegación 100 % con mando; persistencia de fuentes y último canal; errores siempre visibles.
7. **Opcionales, al final del PLAN (no bloquean el MVP):** Series (Xtream), "ahora/siguiente" en el overlay (Xtream `get_short_epg`).

**Fuera de alcance (no implementar):** EPG completa/XMLTV, favoritos, historial, catch-up/timeshift,
DRM, selección de pistas de audio/subtítulos, hls.js/MSE, caché persistente de catálogos,
reanudar VOD, PiP, control parental, multi-idioma, publicación en Samsung Store, actualización automática de listas.

**Identidad de la app:** package `IptvTyzen0`, app id `IptvTyzen0.IptvTyzen`, nombre "Open IPTV", Tizen `required_version` 6.0, perfil `tv`.

## 2. Pantallas y navegación (resumen)

```
Inicio ─┬─ Continuar: <último canal>   (solo si existe)
        ├─ TV en directo ─┐
        ├─ Películas      ├─ [Grupos | Lista]  + "Buscar" ──▶ Reproductor (pantalla completa)
        ├─ Series (opc.)  ┘
        └─ Fuentes ─ lista · Añadir M3U · Añadir Xtream · Editar · Borrar
```
- Primer arranque sin fuentes → Inicio lleva directamente a Fuentes → Añadir.
- Secciones sin contenido para la fuente activa (p. ej. M3U sin VOD) se muestran deshabilitadas con motivo.
- Sección: panel izquierdo de grupos/categorías (con contador), panel derecho de ítems (fila fija, logo + nombre). Primera fila del panel izquierdo = "Buscar".

**Mapa de teclas** (keyCode de `keydown`; en escritorio los mismos códigos se inyectan por CDP):

| Acción | Mando TV | Escritorio |
|---|---|---|
| Mover foco | ←↑→↓ (37-40) | flechas |
| Aceptar | Enter (13) | Enter |
| Atrás | 10009 | Escape / Backspace (fuera de inputs) |
| Zapping | CH+ / CH- (427/428), ↑/↓ en Directo | PageUp / PageDown (427/428 vía CDP), ↑/↓ |
| Play/Pausa/Stop | PlayPause 10252, Play 415, Pause 19, Stop 413 | Espacio (play-pausa), S (stop) |
| Retroceder/Avanzar VOD | 412 / 417, ←/→ (±10 s) | ←/→ |
| Buscar (atajo) | Amarillo (405) | F3 |

## 3. Requisitos y criterios de aceptación

Niveles de verificación: **U** = unit (`node --test tests/unit`), **E** = e2e en Chrome de escritorio 1920×1080
(teclado/CDP, shim de `webapis`, servidor mock), **TV** = TV real vía `tools/` + CDP + teclas WebSocket.
Evidencia: U → salida de `node --test`; E → `docs/qa/desktop-<fecha>.md` (+ captura CDP); TV → `docs/qa/tv-<fecha>.md`
(comando, salida, volcado de estado JS, `Page.captureScreenshot` de la UI). **Capturas de pantalla completa no
son posibles en la TV retail; el vídeo se verifica por estado de avplay** (`getState()==='PLAYING'` y
`getCurrentTime()` creciente entre dos muestras ≥2 s) y **una única confirmación humana** de imagen y audio.

### 3.1 Plataforma
| ID | Criterio | Nivel | Evidencia |
|---|---|---|---|
| AC-01 | El `.wgt` se construye, firma, instala y lanza en la TV con app id `IptvTyzen0.IptvTyzen`; `window.innerWidth×innerHeight` = 1920×1080; existen `tizen.tvinputdevice` y `webapis.avplay`. | TV | salida de `tools/deploy` + `Runtime.evaluate` + captura CDP |
| AC-02 | Ningún JS/CSS de `app/` usa sintaxis/APIs fuera de Chromium 76 (`?.`, `??`, `replaceAll`, `.at(`, `Object.hasOwn`, flex `gap`, `inset`, `aspect-ratio`, `:is()`, `import`/`export`, `structuredClone`, `AbortSignal.timeout`). En TV: 0 excepciones/errores de consola durante arranque y flujo completo. | U + TV | `node tools/check-compat.mjs` (exit 0) + log de consola CDP |
| AC-03 | Desde la app empaquetada en la TV, `fetch/XHR` obtiene (a) un M3U por **http** de un servidor LAN **sin** cabeceras CORS, (b) un recurso por **https** de internet. Si (a) falla, se documenta el fallback elegido antes de seguir (ver PLAN T-05). | TV | `docs/qa/tv-<fecha>.md` con resultado de ambos |

### 3.2 Fuentes
| ID | Criterio | Nivel | Evidencia |
|---|---|---|---|
| AC-04 | Parser M3U: extrae `tvg-id`, `tvg-name`, `tvg-logo`, `group-title`, `tvg-chno` y nombre (incl. comas en el nombre); tolera BOM, CRLF, líneas vacías, `#EXTVLCOPT`/comentarios desconocidos y entradas sin URL (se descartan); sin `group-title` → grupo "Sin grupo"; clasifica live/vod por heurística (`/movie/`, `/series/`→vod, extensión `.mp4/.mkv/.avi`, resto live); M3U vacío o sin `#EXTM3U` → error tipado. | U | tests `m3u.test.js` con fixtures |
| AC-05 | Cliente Xtream (http inyectado): `auth` valida `user_info.auth===1`/status; normaliza categorías y streams live/vod/series; construye URL live (`m3u8` si está en `allowed_output_formats`, si no `ts`), movie (`/movie/u/p/id.ext`), series; respuestas inesperadas (HTML, JSON inválido, `auth:0`, campos ausentes) → errores tipados. | U | tests `xtream.test.js` |
| AC-06 | Alta de fuente **M3U por URL** (nombre + URL): se valida, se descarga y parsea, aparece en la lista de fuentes y queda activa; el resumen muestra nº de canales/grupos. | E | e2e `sources` + captura |
| AC-07 | Alta de fuente **Xtream** (nombre, servidor, usuario, contraseña): se autentica contra el mock; credenciales erróneas muestran "Usuario o contraseña incorrectos" sin guardar la fuente; servidor caído muestra error de red. | E | e2e `sources` |
| AC-08 | Validación de formulario: campos vacíos, URL no http/https o sin host → mensaje junto al campo y no se envía. En TV el usuario puede introducir texto con el teclado en pantalla (IME) en un `<input>`. | U + E + TV(humano, 1 vez) | unit `validate`, e2e, nota en `tv-<fecha>.md` |
| AC-09 | Se pueden tener varias fuentes; seleccionar activa, editar y borrar (borrar pide confirmación; si se borra la activa, pasa a otra o a "sin fuente"). | E | e2e `sources` |
| AC-10 | Las fuentes (con credenciales) persisten en `localStorage` tras recargar y tras cerrar/relanzar la app en la TV. | U + E + TV | unit store, e2e reload, TV: relanzar + `localStorage` vía CDP |
| AC-11 | `localStorage` corrupto, vacío o de versión desconocida → la app arranca con valores por defecto y muestra aviso; nunca excepción no controlada. | U + E | tests `store.test.js` + e2e |

### 3.3 TV en directo
| ID | Criterio | Nivel | Evidencia |
|---|---|---|---|
| AC-12 | "TV en directo" muestra grupos (con contador) y, al elegir uno, sus canales en orden de la fuente; funciona con M3U (`group-title`) y Xtream (categorías). Foco inicial en el primer grupo; Derecha pasa a la lista, Izquierda/Atrás vuelve. | E + TV | e2e `live` + captura CDP en TV |
| AC-13 | Búsqueda: texto ≥2 caracteres filtra por nombre en toda la sección (insensible a mayúsculas y acentos); lista plana de resultados con su grupo; sin resultados → mensaje "Sin resultados"; Atrás sale de la búsqueda. | U + E | tests `catalog.test.js` + e2e |
| AC-14 | Con 5 000 canales (fixture generado) la lista no se renderiza entera (ventana virtual ≤ ~60 nodos), abrir un grupo grande y desplazarse es fluido: render inicial ≤1 s en escritorio; en TV se registra el tiempo medido (umbral objetivo ≤3 s). | U + E + TV | unit ventana virtual, e2e `performance.now`, TV: número medido |
| AC-15 | Enter sobre un canal inicia reproducción a pantalla completa: `avplay.open(url)` → `setDisplayRect(0,0,1920,1080)` → `prepareAsync` → `play`; estado final `PLAYING` y `getCurrentTime()` creciente. | E (shim) + TV | log del shim + en TV estado avplay (2 muestras) + confirmación humana de imagen/audio (1 vez) |
| AC-16 | Overlay mínimo (nombre, grupo, nº de canal, estado reproduciendo/cargando; en VOD barra de progreso y tiempo): aparece al pulsar cualquier tecla y al cambiar de canal, se oculta solo a los ≤5 s, no tapa más del 20 % inferior de la pantalla. | E + TV | e2e (DOM visible/oculto con temporización) + captura CDP |
| AC-17 | Zapping con CH+/CH- y ↑/↓ recorre los canales de la lista/grupo de origen con vuelta al inicio/final; en cada cambio el player anterior se cierra (`stop`+`close`) antes de abrir el nuevo (nunca >1 instancia abierta). | E + TV | log del shim; TV: `getState()` tras N zaps + 0 errores |
| AC-18 | Atrás en el reproductor cierra avplay (estado `NONE`/`IDLE`) y vuelve a la lista con el foco en el canal que se veía; no sale de la app. | E + TV | e2e + TV (`KEY_RETURN` por WS) |
| AC-19 | Se registran las teclas multimedia (`registerKeyBatch`: play/pause/playpause/stop/rew/ff/CH±/colores/0-9, con adaptador seguro si `tizen` no existe) y Play/Pausa/Stop actúan en el reproductor. | U (adaptador) + E + TV | log de teclas registradas; TV: `KEY_PLAY`/`KEY_PAUSE`/`KEY_STOP` por WS → estado avplay |
| AC-20 | Si un stream Xtream live falla en el formato elegido (`m3u8`↔`ts`), se reintenta **una vez** con el otro antes de mostrar error. | U + E | test de la política + log del shim |
| AC-21 | Fallo de reproducción (error de `prepareAsync`, `onerror`, o timeout de 15 s) → mensaje visible "No se puede reproducir <nombre>" con acciones Reintentar / Atrás; CH±/zapping siguen funcionando; nunca pantalla negra muda. | E + TV | e2e con URL `fail` del shim; TV con URL inválida + captura CDP |
| AC-22 | Al pasar la app a segundo plano (`visibilitychange` hidden) se detiene y cierra avplay; al volver, regresa a la lista sin pantalla negra ni player huérfano. | E (evento simulado) + TV | TV: `KEY_HOME` y relanzar, estado avplay |
| AC-23 | Último canal: se guarda al reproducir (solo `sourceId`, tipo y `id` estable, sin credenciales); tras reiniciar, Inicio muestra "Continuar: <canal>" con el foco, y Enter lo reproduce (cargando la fuente si hace falta). | U + E + TV | unit, e2e reload, TV relanzar |
| AC-24 | Si el último canal ya no existe (fuente borrada o canal ausente) → aviso visible, se descarta la entrada y se muestra Inicio normal. | U + E | tests + e2e |

### 3.4 Películas (VOD)
| ID | Criterio | Nivel | Evidencia |
|---|---|---|---|
| AC-25 | "Películas" lista categorías y películas (Xtream `get_vod_*`; M3U entradas vod) con búsqueda; Enter reproduce con URL correcta (`/movie/u/p/id.ext`). | U + E + TV | tests `xtream.test.js`, e2e `vod`, TV estado avplay |
| AC-26 | En VOD: OK/Play-Pausa alterna pausa; ←/→ salta ±10 s (`jumpForward/Backward`/`seekTo`); el overlay muestra tiempo actual/duración que avanzan; llegar al final (`onstreamcompleted`) vuelve a la lista. | E (shim) + TV | log del shim; TV: `getCurrentTime` antes/después del salto |

### 3.5 Navegación y errores (transversales)
| ID | Criterio | Nivel | Evidencia |
|---|---|---|---|
| AC-27 | Todo elemento interactivo es enfocable y tiene foco visible (contraste, ≥3 px); en cada pantalla hay un elemento enfocado al entrar; desde él, las flechas alcanzan todos los elementos interactivos y Atrás siempre permite salir (sin trampas de foco). | E + TV | e2e recorre cada pantalla y comprueba `document.activeElement`; captura CDP en TV |
| AC-28 | Semántica de Atrás: cierra modal/teclado → sube un nivel; en Inicio muestra "Pulsa Atrás otra vez para salir" (2 s) y a la segunda sale con `tizen.application.getCurrentApplication().exit()`. Atrás nunca cierra la app desde otra pantalla. | E (mock de `tizen.application`) + TV | e2e + TV (`KEY_RETURN`×2) |
| AC-29 | Modelo de navegación de listas (puro): clamp/wrap, PageUp/PageDown, recordar índice al volver, ventana visible correcta. | U | `nav.test.js` |
| AC-30 | Mapeo de teclas: keyCodes TV y equivalentes de escritorio se traducen a acciones lógicas (`UP, DOWN, LEFT, RIGHT, OK, BACK, CH_UP, CH_DOWN, PLAY_PAUSE, STOP, FF, RW, YELLOW…`); Backspace dentro de un `<input>` no dispara Atrás. | U + E | `keys.test.js` + e2e |
| AC-31 | Errores de carga de fuente (timeout 20 s, HTTP 4xx/5xx, JSON inválido, HTML en vez de JSON, M3U vacío/no válido) → mensaje legible con causa y acciones Reintentar / Volver; ninguna pantalla vacía sin explicación. | U + E | `xtream/m3u/http` tests + e2e con rutas `/fail/*` del mock |
| AC-32 | Las credenciales/tokens no aparecen en consola, mensajes de error, `lastChannel`, fixtures ni repo: URLs se redactan (`user:***`, `password=***`, `/live/***/***/`). | U + E + repo | `redact` tests; e2e captura consola y busca las credenciales de prueba; `node tools/check-secrets.mjs` exit 0 |
| AC-33 | Cargas >300 ms (fuente, categorías, `prepareAsync`) muestran indicador de carga; desaparece al terminar o fallar. | E | e2e con endpoint lento del mock |

### 3.6 Opcionales (solo tras MVP verde)
| ID | Criterio | Nivel | Evidencia |
|---|---|---|---|
| AC-34 | **Series (Xtream):** categorías → series → temporadas → episodios → reproducción con URL `/series/u/p/<episode_id>.ext`; búsqueda por nombre; Atrás sube un nivel. | U + E + TV | tests + e2e + TV estado avplay |
| AC-35 | **Ahora/siguiente (Xtream live):** el overlay muestra título actual y siguiente de `get_short_epg` (base64 decodificado UTF-8); si no hay EPG, no muestra nada ni error. | U + E + TV | tests de decodificación + e2e |

## 4. Datos persistidos (`localStorage`, prefijo `iptv.v1.`)
`sources` (array: `id, name, type:'m3u'|'xtream', url | {server,username,password}`), `activeSourceId`,
`lastChannel` (`{sourceId, kind, id, name}`), `schema` (versión). Los catálogos **no** se persisten (solo memoria).

## 5. Restricciones no funcionales
- Chromium ~76 / ES2018; sin dependencias npm en runtime; código en clásico `<script>` (ver PLAN §Decisiones).
- Timeouts: auth 10 s, descarga de lista 20 s, `prepareAsync` 15 s; todo `fetch/XHR` con timeout.
- UI 10-foot: 1920×1080 fijo, texto ≥28 px, fondo oscuro, foco visible.
- Todo acceso a `tizen.*`/`webapis.*` pasa por adaptadores con fallback de escritorio.
- Datos de prueba siempre falsos (`demo`/`demo`, dominios del mock); listas reales solo en `.env.local` (ignorado).
