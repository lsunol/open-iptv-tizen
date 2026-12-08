# UX-REVIEW — iptv-tyzen (10-foot UI, Tizen 6 / Chromium 76)

Revisión de interfaz hecha sobre capturas reales a 1920×1080 con el mock (`tools/mock-server.mjs`), solo con teclas.
Motivo: el usuario dice que la app "funciona y se ve bien" pero es **"un poco tosca"** y **"no muy agradable de usar"**.
No se ha tocado `app/` ni la TV (Chrome de escritorio propio en el puerto CDP 9333).

## 0. Material y cómo reproducirlo

| Qué | Dónde |
|---|---|
| 43 capturas del estado **actual** (todas las pantallas/estados) | `docs/ux/shots/NN-nombre.png` |
| 43 capturas con la hoja de estilos **propuesta** inyectada sobre el DOM real (solo CSS) | `docs/ux/shots/p-NN-nombre.png` |
| 8 capturas de prototipos estáticos (cambios que requieren DOM nuevo) | `docs/ux/shots/proto-*.png` |
| Hoja de estilos propuesta completa (lista para sustituir `app/css/app.css`) | `docs/ux/proto/proto.css` |
| Prototipos HTML (Inicio, Directo con vista previa, overlay del reproductor) | `docs/ux/proto/{home,live,player}.html` |
| Scripts | `node docs/ux/capture-shots.mjs [--proto] [--cdp-port 9333]`, `node docs/ux/capture-proto.mjs` |

Las capturas están ignoradas por git (`docs/ux/shots/`); se regeneran con los scripts (≈1 min cada uno). `proto.css` pasa
`node tools/check-compat.mjs` (sin `gap` en flex, `inset:`, `aspect-ratio`, `:is/:where/:has`). En el reproductor el shim de
avplay deja un `<object>` gris de escritorio; en las capturas se oculta y se simula el plano de vídeo con un degradado.

Índice de capturas actuales: `01` Fuentes vacío · `02` Inicio sin fuentes · `03` toast salir · `04` Inicio · `05/06` foco en Inicio ·
`07` Series (stub) · `08` Inicio con "Continuar" · `10` lista de fuentes · `11` detalle · `12` modal borrar · `13-15` formulario ·
`16` toast · `17-18` Xtream · `19` error credenciales · `20` comprobando · `30-34` Directo (grupos, canales, búsqueda, sin resultados) ·
`35-37` 5 000 canales · `38` Xtream · `40-41` Películas · `42` sin películas · `43` sin fuente activa · `44` error de carga · `45` cargando ·
`50-54` overlay live (incl. imagen clara y zapping) · `55` cargando canal · `56` error de reproducción · `57-58` VOD overlay/pausa.

---

## 1. Diagnóstico global (por qué se siente "tosco")

Lo que funciona: navegación coherente por zonas, foco siempre presente, Atrás consistente, estados de carga/error cubiertos, textos
claros en español. El problema es de **acabado y de jerarquía**, no de estructura. Causas, de mayor a menor peso:

1. **El contenido no tiene cara.** Los datos ya traen logo (`logo` en `m3u.js:83`, `xtream.js:141/151`) pero **no se muestra en ningún
   sitio**: filas de texto plano con número (`31-directo-canales`, `36-directo-5000-canales`). Una app de TV sin logos de canal parece
   una hoja de cálculo. Tampoco hay panel de vista previa/info del canal enfocado.
2. **Foco correcto pero plano.** Borde amarillo de 4 px + fondo `#34406a`: es visible, pero el fondo enfocado difiere del normal solo
   1,45:1 y no hay escala/sombra/movimiento. El **grupo seleccionado** (`.group-row.active`, `#2a355a` sobre `#1f2840`) tiene
   **1,22:1**: cuando el foco está en canales, no se ve qué grupo estás mirando (`31`, `36`).
3. **Composición de "formulario", no de TV.** Inicio es una columna de 720 px pegada a la izquierda con el 62 % de la pantalla vacía
   (`04`, `08`); Fuentes igual (`10`); un solo azul oscuro plano `#0f1420`, sin profundidad; paleta amarillo + azul genérica; fuente
   Arial. Sin marca, sin iconos, sin jerarquía entre acciones de navegación y de gestión.
4. **Márgenes de seguridad incumplidos en Directo/Películas/reproductor.** `.screen-section` usa `padding: 40px 80px` (3,7 % / 4,2 %
   < 5 %): el título está a 40 px del borde (`30`); el contador `1 / 250` cae en y≈1056 (límite seguro 1026, `36`); el texto del overlay
   empieza en x=80 y su 2ª línea termina en y≈1016 (`51`). Inicio/Fuentes sí cumplen (80/120).
5. **Legibilidad secundaria justa.** `.hint`, `.row-num`, `.row-hint`, `.section-status`, `.field-label/-error`: 24–26 px en `#9aa6bd`.
   Sobre una fila enfocada el contraste baja a **4,10:1**; el placeholder (color por defecto del navegador) a **3,17:1** (`32`, `13`).
   A 3 m en una 55" 24 px es el límite.
6. **Sin feedback de movimiento ni de estado.** Pausa solo como texto verde que desaparece a los 4 s con el overlay (`zap.OVERLAY_MS`,
   `screen-player.js` → `showOverlay` siempre arma el temporizador): pausar y mirar 5 s = no sabes si está pausado (`58`). Spinner
   genérico a pantalla completa sin contexto (`45`, `20`).
7. **Pequeños fallos de copy/flujo** detectados en las capturas:
   - Toast "Fuente añadida **y activa**" aunque ya hubiese otra activa (`sources.js:39` solo activa la nueva si no había activa; en `16`
     la lista sigue marcando "Pruebas M3U" como Activa). Miente al usuario.
   - SPEC §2 define Amarillo/F3 = "Buscar", pero `YELLOW` solo está en `keymap.js`; no hay manejador en `screen-section.js`.
   - "Series" está en el menú y lleva a un callejón "Próximamente / Esta pantalla todavía no está implementada" (`07`).
   - Botón destructivo "Borrar" con el mismo estilo azul primario que cualquier acción (`12`).
   - Errores de campo (`field-error`) pegados a la etiqueta del campo siguiente (`14`): se lee como si el error fuera del campo de abajo.

### Número de pulsaciones (estado actual, mando)
| Tarea | Pulsaciones | Veredicto |
|---|---|---|
| Arrancar y ver el último canal | 1 (OK sobre "Continuar") | Excelente; conservar |
| Primer canal de un grupo desde Inicio | OK · → · OK = 3 | Bien |
| Cambiar de grupo y elegir canal | 1 por grupo + → + n↓ + OK | Bien (la lista sigue al foco del grupo) |
| Buscar | ↑ + IME + ↓ + OK; no hay atajo (Amarillo sin cablear) | Mejorable |
| Volver de un canal a Inicio | Atrás ×3 (player → canales → grupos → Inicio) | Aceptable; ver P3 |
| Añadir fuente Xtream | Inicio→Fuentes→Añadir + 4 campos con IME + Guardar | Inevitable (IME) |

---

## 2. Diagnóstico por pantalla

| Pantalla (capturas) | Diagnóstico |
|---|---|
| **Inicio** (`04`, `08`) | Menú vertical de 4-5 botones iguales. "Continuar" es la acción más probable y no se distingue de "Series". Sin logo del canal, sin marca, sin iconos. Subtítulo "Fuente activa: X" a 30 px gris. Con 0 fuentes (`02`) permite entrar en Directo/Películas aunque no haya nada ("0 fuentes" en gris). |
| **Fuentes – lista** (`10`) | Correcta y fácil, pero "Activa · M3U · 3 canales · 2 grupos" son 24 px grises pegados a la derecha: el estado activo no destaca. Las acciones "Añadir…/Volver" tienen el mismo peso que las fuentes. |
| **Fuentes – detalle** (`11`) | Sin información útil (solo host). "Es la fuente activa" es un botón que no hace nada (enfocable, parece acción). |
| **Formulario** (`13-18`) | Título pegado a la primera etiqueta (sin subtítulo, margen 8 px). Errores sin separación (`14`). El formulario Xtream ocupa hasta y≈990 (límite 1026): sin holgura. Placeholders con contraste 3,2:1. No dice que OK abre el teclado en pantalla. Columna derecha vacía. Escribir con `typeText` falla con "." y ":" solo en el harness (no es fallo de la app). |
| **Modal borrar** (`12`) | Foco inicial en "Cancelar" (bien: acción segura). "Borrar" es azul primario, no rojo; modal sin elevación respecto al fondo. |
| **Error de fuente / credenciales** (`19`, `44`) | Claro y con "Reintentar/Volver", pero tipografía y aire de log: sin icono, sin causa probable, en la esquina superior izquierda de una pantalla vacía. |
| **Directo/Películas – grupos y canales** (`30-31`, `38`, `40-41`) | Estructura buena (grupos con contador | lista virtual). Falla: sin logos, sin vista previa, grupo activo invisible al enfocar canales, márgenes < 5 %, contador fuera de zona segura, título + búsqueda ocupan 2 filas (≈170 px) que podrían ser una. Búsqueda siempre visible con 900 px: correcto pero visualmente es un campo de formulario. |
| **Búsqueda / sin resultados** (`32-34`) | Funciona y el foco no se pierde. "Sin resultados" a 36 px sin indicar qué probar. El panel izquierdo sigue mostrando grupos aunque no apliquen. |
| **5 000 canales** (`35-37`) | Rendimiento/ventana virtual bien; 11 filas a 76 px llenan la pantalla (y≈1020) sin margen. El número (`4, 24, 44…`) de la lista Xtream mock no es consecutivo: la columna de número parece ruido. |
| **Reproductor – overlay** (`51-54`) | Franja plana `rgba(0,0,0,.7)` con borde duro, 200 px, nº amarillo + nombre. Sobre imagen clara (`52`) funciona pero parece un rectángulo pegado. Sin logo, sin "EN DIRECTO", sin ahora/siguiente (AC-35 opcional). Texto a x=80. |
| **Reproductor – cargando** (`55`) | Spinner centrado de 80 px + overlay atenuado; correcto, pero el overlay queda semitransparente y gris (confuso). |
| **Reproductor – error** (`56`) | Cumple AC-21. Panel de 900 px opaco al 92 % tapa todo el vídeo (en la TV es pantalla negra con texto); el borde inferior (y=900) se solapa con el overlay (y=880). |
| **VOD overlay/pausa** (`57-58`) | Barra amarilla de 12 px y tiempos correctos; sin icono play/pausa; estado "En pausa" en verde (el verde significa "ok/reproduciendo"). |
| **Toasts** (`03`, `16`) | Caja negra con borde amarillo de 2 px: parece depuración. Posición correcta (y=920–1000, dentro de la zona segura). |
| **Cargando** (`20`, `45`) | Fondo 55 % negro sobre la pantalla; el texto "Comprobando la fuente…" cae encima de los botones sin panel (`20`). |

---

## 3. Sistema de diseño propuesto (tokens)

Dirección: **"sala oscura"** — fondo grafito azulado con una luz fría arriba a la derecha (como el brillo de una pantalla), superficies
en 3 niveles, **un solo acento cian** reservado para "seleccionado / activo / progreso / acción principal", **blanco = "estás aquí"**
(foco), coral solo para "en directo" y errores. Se abandona el amarillo (genérico y hoy usado para todo). El elemento memorable es el
**foco**: anillo blanco + halo + escala, visible a 3 m y que no depende del color.

### 3.1 Color (contrastes calculados, WCAG sobre la superficie indicada)
| Token | Valor | Uso | Contraste |
|---|---|---|---|
| `--bg-0` | `#0a0f14` | fondo base (con degradado, ver CSS) | — |
| `--bg-1` | `#111a22` | paneles, modal, vista previa | — |
| `--bg-2` | `#1a2733` | filas, botones, inputs | — |
| `--bg-3` | `#26394a` | fila enfocada / seleccionada / toast | — |
| `--tx-1` | `#eef3f6` | texto principal | 17,2:1 sobre bg-0 |
| `--tx-2` | `#b4c2cf` | texto secundario | 8,4:1 sobre bg-2 |
| `--tx-3` | `#8a9cad` | números, placeholders | 5,4:1 sobre bg-2 |
| `--ac` | `#36c5f0` | seleccionado, activo, progreso, primario | 9,5:1 sobre bg-0 · 5,9:1 sobre bg-3 · texto `#04202b` sobre él 8,3:1 |
| `--live` | `#d6342a` | badge EN DIRECTO (texto blanco) | 4,8:1 |
| `--er` | `#ff7a66` | errores de campo / estado | 6,9:1 sobre bg-1 |
| `--ok` | `#5fd38d` | "Reproduciendo" | — |
| `--ring` | `#ffffff` | anillo de foco | vs bg-2: 15,2:1 |

Antes → después medido: fila seleccionada vs fila normal **1,22:1 → barra cian 8 px + texto cian** (≥3:1); fondo enfocado vs normal
**1,45:1 → anillo blanco 4 px + escala + halo**; hint en fila enfocada **4,10:1 → 9,4:1**; placeholder **3,17:1 → 5,4:1**.

### 3.2 Tipografía
Familia: `"SamsungOne","Samsung Sharp Sans","Tizen Sans",Roboto,"Helvetica Neue",Arial,sans-serif` (sin fuentes remotas). Una familia, tres
pesos: 400 / 500 (botones, filas) / 700 (títulos). **Verificar en la TV qué fuente aplica realmente** (P3-1); si cae a Arial, la
escala sigue siendo válida.

| Rol | px / interlineado | Peso |
|---|---|---|
| Título de pantalla (Directo/Películas) | 52 / 72 | 700 |
| Título (Fuentes, formularios, modal) | 64 · 48 | 700 |
| Marca (Inicio) | 40 | 700 |
| Fila de menú / botón | 36 · 34 | 500 |
| Nombre de canal / grupo (fila) | 34 | 400 |
| Cuerpo, input | 32 | 400 |
| Secundario (hint, estado, etiqueta de campo, error) | **28 (mínimo)** | 400 |
| Chips de contador / número de canal | 26 | 500 |
| Badge "EN DIRECTO" | 24 mayúsculas, solo sobre fondo sólido | 700 |

### 3.3 Espaciado, radios, elevación
- Zona segura 5 %: `--safe-x: 96px; --safe-y: 54px` en **todas** las pantallas (hoy 80/120 y 40/80).
- Escala 8 · 14 (separación entre filas) · 24 · 32 · 48. Fila 76 px de paso (70 de alto), botón 88–92, input 72.
- Radios: 12 (logos), 16 (filas, botones, inputs), 24 (tarjetas, modal), 999 (chips, búsqueda).
- Sombras solo en lo flotante: foco `0 18px 40px rgba(0,0,0,.6)`, modal `0 30px 80px rgba(0,0,0,.7)`, toast `0 18px 50px`.
  **No animar `box-shadow`** (coste en Tizen): solo `transform` con `transition: transform .12s ease-out`.

### 3.4 Estilos de foco (el cambio con más impacto percibido)
```css
.focusable:focus, .focusable.focused {
  background: var(--bg-3); color: #fff; transform: scale(1.035); position: relative; z-index: 3;
  box-shadow: 0 0 0 4px var(--ring), 0 0 0 10px rgba(54,197,240,.28), 0 18px 40px rgba(0,0,0,.6);
}
.vlist .row.focusable:focus, .vlist .row.focusable.focused { transform: scale(1.015); }  /* filas anchas: menos escala */
.group-row.active { background: var(--bg-3); box-shadow: inset 8px 0 0 var(--ac); color: var(--ac); font-weight: 700; }
```
Reglas: (1) blanco = foco, cian = seleccionado, nunca al revés; (2) el foco siempre tiene 3 señales (anillo, escala, elevación);
(3) `.vlist { overflow: visible }` para que la escala no se recorte; (4) mantener `.vlist .row{position:absolute}` **después** de la
regla de foco (misma especificidad; el orden evita que `position:relative` rompa la lista virtual).

---

## 4. Cambios priorizados

Leyenda de esfuerzo: **S** solo CSS · **M** CSS + ≤30 líneas JS · **L** cambio de DOM/layout con retoque de tests e2e.

### P1 — imprescindibles (quitan el aspecto "tosco")

**P1-1 · Sustituir `app/css/app.css` por la hoja propuesta (tokens, foco, filas, modal, toast, loading, formularios) — S**
- Qué: copiar `docs/ux/proto/proto.css` (≈190 líneas) sobre `app/css/app.css`. Es compatible con el DOM actual (mismas clases) y con
  Chromium 76. Capturas del resultado sin tocar JS: `p-*.png` (p. ej. `p-36`, `p-31`, `p-12`, `p-16`, `p-14`).
- Por qué: resuelve de una vez foco plano, grupo activo invisible, paleta/fondo, márgenes del 5 %, contraste/tamaños secundarios,
  toasts, modales y espaciado de formularios.
- Detalle que hay que incluir en el mismo cambio:
  - Cabecera única en Directo/Películas: `.screen-section .title` (52 px, alto 72) y `.section-head` posicionada en `left:604px;top:54px`
    (columna de grupos 460 + hueco 48): título, búsqueda y estado en **una** fila ⇒ 11 filas de 76 px caben (150→986 < 1026) sin
    tocar `VISIBLE`/`ROW_H` de `screen-section.js`.
  - `.list-pos` pasa arriba (`top:-52px`) fuera de la zona inferior prohibida.
  - Búsqueda en píldora con lupa (SVG en `data:` URI, sin recursos externos) y placeholder `--tx-3`.
- Aceptación: capturas con `--proto` ≈ `p-*.png`; `node tools/check-compat.mjs` OK; e2e existentes en verde (los selectores
  `.row`, `.row-name`, `.row-hint`, `.group-row.active`, `.error-title`, `.po-*` no cambian). AC-27 (foco ≥3 px) mejora.

**P1-2 · Mostrar el logo de cada canal/película (con respaldo de iniciales) — M**
- Qué: añadir un cuarto hijo a las filas de canal (`<span class="logo">`) entre el número y el nombre; 64×64, radio 12. Si hay `logo`
  (URL) → `<img>`; si falla o no hay → iniciales sobre degradado por hash del nombre (`proto-directo.png`).
- Por qué: es lo que más pesa en "se ve tosco": reconocer canales por logo es el 80 % de la experiencia TV. El dato ya está en el
  catálogo; solo falta pintarlo. Sin logo (como en el mock) la fila ya queda reconocible por color+iniciales.
- Dónde: `screen-section.js` → `setRow` (hoy comprueba `kids.length !== 3`; pasar a 4 solo para canales) y `fill` del `chList`
  (`c.logo`). Sin cambios en `vlist.js`: el pool ≤11 filas limita las imágenes vivas (memoria acotada incluso con 5 000 canales).
```js
function hue(s){var h=0,i;for(i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))%360;return h;}
function initials(n){var w=String(n).replace(/[^\wÁÉÍÓÚÑáéíóúñ ]/g,'').split(' ').filter(Boolean);
  return ((w[0]||'?').charAt(0)+(w[1]?w[1].charAt(0):(w[0]||'').charAt(1))).toUpperCase();}
function paintLogo(box,name,url){            // box = span.logo reutilizada por el pool de filas
  var h=hue(name), tok=(box._t=(box._t||0)+1);
  box.style.background='linear-gradient(135deg,hsl('+h+',55%,42%),hsl('+((h+40)%360)+',55%,32%))';
  box.textContent=initials(name);
  if(!url) return;
  var img=new Image();
  img.onload=function(){ if(box._t!==tok) return; box.textContent=''; box.style.background='#fff'; box.appendChild(img); };
  img.src=url;                                // onerror: se queda el respaldo de iniciales
}
```
  CSS: `.logo{width:64px;height:64px;flex:none;margin-right:24px;border-radius:12px;overflow:hidden;display:flex;align-items:center;
  justify-content:center;font:700 26px/1 inherit;color:#fff}  .logo img{width:64px;height:64px;object-fit:contain}` (ya en `proto.css`).
- Cuidado: logos `http://` en la TV pasan por la misma política de red que el M3U (AC-03); un `onerror` silencioso evita filas rotas.
  Para películas usar el póster con `object-fit:cover` si en el futuro se muestran carátulas.

**P1-3 · Overlay del reproductor legible sobre cualquier imagen — S** (`p-57`, `proto-player-*`)
- Qué: degradado vertical en lugar de franja plana (`transparent → .72 al 30 % → .92`), padding en zona segura (96/54), nº de canal en chip
  cian, `text-shadow`, línea secundaria `#dfe8ee`. Altura **216 px** exactos (= 20 % ⇒ cumple AC-16, `player.e2e.mjs:70` exige ≤ 217).
- Por qué: hoy es una losa gris sobre la imagen (`52`) y el texto secundario es pequeño y verdoso.

**P1-4 · Botón destructivo y estados semánticos — M**
- Qué: `components.modal` acepta `{danger:true}` ⇒ `button(label, onClick, 'primary danger')`; `confirmDelete` marca "Borrar". CSS `.btn.danger{background:#b8382b}`
  (foco `#d6483a`). Foco inicial se mantiene en "Cancelar".
- Por qué: evita borrar por inercia (`12`); el color de acción ya no es solo "azul".

**P1-5 · Arreglar el toast que miente y el estado "Activa" — S/M** (`sources.js:39`, `screen-sources.js:commit`)
- Qué: `commit` debe decir "Fuente añadida" y solo añadir "y activa" si `r.state.activeId === r.source.id`; en la lista mostrar "Activa" como
  chip cian (`.chip-active{background:var(--ac);color:var(--ac-ink);border-radius:999px;padding:2px 14px;font-size:26px;font-weight:700}`) en lugar de texto gris.
- Por qué: el usuario ve "y activa" y la lista dice lo contrario (`16`). Es un bug de confianza, no estético.

### P2 — mejoran notablemente el uso

**P2-1 · Inicio con héroe "Continuar" + teselas — L** (`proto-home-continuar.png`, `proto-home-sin-continuar.png`)
- Qué: `screen-home.js` renderiza (a) si hay `lastChannel`, un botón-héroe 1728×232 con logo, "Seguir viendo", nombre, badge EN DIRECTO y
  botón play; (b) una fila de 4 teselas 408×248 con icono SVG inline, título y subtítulo útil ("5 canales · 2 grupos", "2 fuentes"). Barra de
  marca arriba (`IPTV Tyzen` + chip "Fuente: X"). "Series" atenuada con "Próximamente" **y no enfocable** hasta que exista (quita el callejón).
- Por qué: usa el ancho de pantalla, da jerarquía (lo más probable arriba y grande), identidad y feedback del contenido. Sigue siendo 1
  pulsación para reanudar.
- Marcado: `<div data-zone="hero">` (un `button.hero.focusable[data-id=continue]`) y `<div class="tiles" data-zone="tiles" data-axis="h">`.
  `focus.js` ya soporta zonas y `data-axis="h"`: ↓ pasa del héroe a la fila, ← → entre teselas; sin héroe el foco inicial es la 1ª tesela.
- Riesgo/tests: los e2e (`common.mjs → goMenu`, `shell.e2e.mjs`) navegan el menú con **ArrowDown** hasta `.menu-item[data-id]`; con teselas
  horizontales hay que usar ArrowRight. Mantener `data-id` y la clase `menu-item` en las teselas para no romper selectores; actualizar `goMenu`.
  Alternativa de bajo riesgo si se prefiere no tocar tests: dejar el menú vertical y solo aplicar P1-1 + héroe encima del menú (`p-08`).
- Sin fuentes: Inicio ya redirige a Fuentes; además deshabilitar (no enfocar) "TV en directo/Películas" cuando `sourceCount===0` con subtítulo "Añade una fuente".

**P2-2 · Panel de vista previa en Directo/Películas — L** (`proto-directo.png`, `proto-directo-busqueda.png`)
- Qué: tercera columna 544 px: logo grande (480×270), nombre, "Canal N · Grupo", badge EN DIRECTO y (Xtream, opcional AC-35) "Ahora/Después"
  de `get_short_epg`, "Pulsa OK para ver". Columnas: grupos 400 · canales 720 · vista previa 544 (suman 1728 + 2×32).
- Por qué: confirma "qué canal es" antes de reproducir y rellena el espacio vacío a la derecha; en Películas es el sitio natural de sinopsis/año/valoración (`vod_info`).
- Dónde: `screen-section.js` → `onActive` del `chList` actualiza el panel (3-4 `textContent`, sin red). EPG: cargar con retardo de 400 ms tras
  detener el foco, cancelable; si no hay EPG no se muestra nada (ya exige AC-35).
- Con 10 filas (`VISIBLE=10`, 760 px) la barra de ayuda de P2-3 cabe sobre y≈1026 (en el prototipo).

**P2-3 · Barra de ayuda de teclas y atajo Amarillo — M**
- Qué: línea inferior `kbar` (`OK Ver · ◀ Grupos · ● Buscar · ↩ Atrás`) a 26 px `--tx-3`, y cablear `YELLOW` en la sección:
  `onKey(action){ if(action==='YELLOW'){ focusSearch(); return true; } }` (la pantalla ya expone `focusSearch`; `app.js` llama a `instance.onKey`
  antes del manejo genérico). Cumple SPEC §2.
- Por qué: descubribilidad sin manual; reduce la pulsación de búsqueda de 1 (↑) a 1 (amarillo desde cualquier zona).

**P2-4 · Overlay: pausa/carga/estado persistentes — M** (`screen-player.js`)
- Qué: (a) `showOverlay()` no arma el temporizador cuando `state ∈ {paused, loading, error}`; al volver a `playing` rearmarlo; (b) icono de pausa
  circular 64 px junto al tiempo en VOD (`proto-player-vod.png`); (c) estado "En pausa" en `--tx-1`, no verde; "Cargando…" con puntos animados o spinner mini en el overlay, y quitar
  el `ui.loading` a pantalla completa para el cambio de canal (mantener para el primer `prepareAsync` >300 ms); (d) badge "EN DIRECTO" y logo (`P1-2`).
- AC-16 se mantiene: sigue ocultándose ≤5 s en reproducción.
- Error de reproducción: panel de 864 px (no 900) para no solapar el overlay; fondo `rgba(8,13,18,.9)`; conservar Reintentar/Atrás y CH±.

**P2-5 · Fuentes y formularios — M** (`13-20`)
- Lista: fila = nombre (36) + chips (`Activa` cian, `M3U/Xtream` neutro, `3 canales · 2 grupos`); "Añadir lista M3U / Añadir Xtream" como tarjetas más bajas y separadas por un hueco de 32 px; "Volver" al final menos prominente.
- Detalle: sustituir "Es la fuente activa" (botón inerte) por un chip en el subtítulo; solo mostrar "Usar como fuente activa" si no lo es.
- Formulario: `.screen-sources .title{margin-bottom:28px}`, `.field{margin-bottom:14px}`, error siempre reservado (`min-height:34px`) ⇒ sin saltos ni solapes;
  input 72 px, foco = anillo blanco; invalid = anillo coral 4 px (`p-14`). Texto de ayuda bajo el título: "Pulsa OK en un campo para abrir el teclado" (la TV muestra su IME).
  Total vertical ≈ 950 px (hoy 990): cabe en zona segura.
- Comprobando: sustituir el spinner a pantalla completa por un panel central con título "Comprobando la fuente…" y subtítulo con el host (sin credenciales) para no pisar los botones (`20`).

**P2-6 · Errores como tarjeta centrada con causa y siguiente paso — S/M** (`19`, `44`, `56`)
- `errorView` dentro de un panel `bg-1` radio 24 centrado (ancho ≤ 1100), icono SVG de aviso 72 px en `--er`, título 48, mensaje 32 `--tx-2` + línea
  "Qué hacer" (p. ej. HTTP 404 → "Comprueba la URL de la lista"; AUTH → "Revisa usuario y contraseña en Fuentes"), botones con el primario enfocado.
  Hoy el texto técnico ("El servidor respondió HTTP 404") sale sin traducir a acción.

**P2-7 · Búsqueda: estado vacío útil — S** (`34`)
- "Sin resultados para «zzzz»" + "Prueba con otro nombre o menos letras" y ocultar/atenuar la columna de grupos mientras se busca.

### P3 — pulido

- **P3-1 · Verificar la fuente real de la TV** (`node tools/cdp.mjs eval "getComputedStyle(document.body).fontFamily"` y comparar anchos con `document.fonts.check('32px SamsungOne')`).
  Si SamsungOne existe, el aspecto mejora sin tocar nada más; si no, valorar empaquetar una fuente libre (WOFF2 local, no remota; revisar licencia y peso).
- **P3-2 · Teclas 0-9 para saltar a un canal** (están registradas en `keys.js` pero el reproductor las trata como "mostrar overlay"): mini-entrada "107" 2 s en el overlay.
- **P3-3 · Atrás en el reproductor a la lista de canales sin pasar por grupos** y/o Atrás largo = Inicio (hoy ×3 hasta Inicio).
- **P3-4 · Transición de pantalla**: fundido de 150 ms (`opacity`) al entrar; nada de deslizamientos. Solo si no cuesta en la TV.
- **P3-5 · Fondo con arte propio** (logo grande desenfocado del canal enfocado en la columna de vista previa) — solo si se añaden carátulas.
- **P3-6 · Esqueleto de carga** (filas grises pulsantes) en lugar de spinner a pantalla completa al abrir Directo con fuentes lentas (`45`).
- **P3-7 · Numeración de canal**: si `num` no es consecutivo (Xtream) mostrarlo atenuado o usar el índice dentro del grupo.

---

## 5. Orden de implementación recomendado

1. **P1-1** (CSS) → comprobar `check-compat` + e2e + capturas `--proto`. Sin riesgo de lógica; cambia el 80 % de la percepción.
2. **P1-3, P1-4, P1-5** (JS pequeño).
3. **P1-2** logos (toca `setRow`; ajustar `kids.length`), después **P2-2** vista previa.
4. **P2-3, P2-4** (ayuda de teclas, pausa persistente).
5. **P2-1** Inicio nuevo (actualizar `goMenu` de e2e a la vez), **P2-5/6/7**.
6. P3 según apetito.

## 6. Viabilidad Chromium 76 y rendimiento en la TV

- Solo CSS ≤ Chrome 76: variables (`--x`, 49+), `transform`/`transition`, `linear/radial-gradient`, múltiples `box-shadow`, `object-fit`, fondos SVG
  en `data:` URI, flex (sin `gap`: separaciones con `margin`). Sin `inset`, `aspect-ratio` (cajas de tamaño fijo en px), `:is/:where/:has`, `clamp/min/max`,
  `:focus-visible`, `backdrop-filter` (por coste), `gap`. `proto.css` pasa `tools/check-compat.mjs`.
- Rendimiento: ≤11 logos vivos (pool de `vlist`); `transform` con transición de 120 ms en 1 elemento; sombras estáticas; fondo con 2 gradientes estáticos
  (si en la TV se notara, sustituir por un color plano `#0a0f14`: el resto del diseño no depende de él). Verificar en la TV el scroll con 5 000 canales tras P1-1/P1-2
  (AC-14: render ≤3 s) midiendo `data-render-ms` y manteniendo `ctx.perf`.
- Sin librerías ni fuentes remotas. Iconos: SVG inline (4 en Inicio) y data-URI (lupa).

## 7. Qué se conserva (no tocar)

Modelo de zonas y foco (`focus.js`), lista virtual (`vlist.js`), semántica de Atrás, "Continuar" a 1 pulsación, foco inicial en "Cancelar" en el modal,
foco en el campo con error tras validar, mensajes de error con causa, indicador de carga solo >300 ms. Todo esto está bien resuelto; el trabajo es de acabado.

## 8. Limitaciones de esta revisión

- Capturas de escritorio (Chrome 1920×1080); no se capturó la TV (otro agente usa el CDP). Los colores en un QLED/Neo QLED real pueden verse más saturados;
  validar contraste y la intensidad del halo en la TV (P1-1) con una sola captura de estado por CDP si es posible.
- El mock no tiene logos ni EPG con imágenes: los logos de `proto-*` son iniciales generadas.
- La fuente mostrada en las capturas es el respaldo (Arial) porque SamsungOne no existe en escritorio.
