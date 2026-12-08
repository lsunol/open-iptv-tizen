# UX-V2 — Rediseño "Spotlight Noche" (iptv-tyzen, Tizen 6 / Chromium 76)

Motivo: el usuario vio la v1 en su TV de 55" y le pareció *"algo mejor, pero muy lejos de lo que esperaría de una app de TV"*.
Quiere un look & feel **moderno y atractivo** que aproveche la pantalla grande, con **Inicio = secciones como opciones grandes con iconos**.
Esta entrega es **solo diseño + prototipos + plan** (no se ha tocado `app/` ni la TV; Chrome de escritorio en el puerto CDP 9334).

| Qué | Dónde |
|---|---|
| Este documento | `docs/UX-V2.md` |
| Hoja de estilos propuesta (casi *drop-in* para `app/css/app.css`) | `docs/ux/v2/proto.css` |
| Prototipos HTML estáticos (una página por pantalla, varias variantes por `#hash`) | `docs/ux/v2/{home,live,vod,player,sources,states}.html` |
| Generador de los prototipos + sprite + pósters de ejemplo | `docs/ux/v2/build.mjs` → `node docs/ux/v2/build.mjs` |
| Iconos (Lucide, ISC) sueltos y como sprite | `docs/ux/v2/icons/*.svg`, `icons/sprite.svg`, `icons/LICENSE-lucide.txt` |
| Capturas 1920×1080 (30, ignoradas por git) | `docs/ux/shots/v2-*.png` — regenerar: `node docs/ux/capture-v2.mjs [--cdp-port 9334] [--only v2-2]` |
| Entrada anterior (v1) | `docs/UX-REVIEW.md`; investigación: `docs/research/tv-ui-ux.md` |

Variantes de cada prototipo (`file.html#variante`): **home** `continue` · `tiles` · `live` · `toast` — **live** `list` · `search` · `empty` · `loading` · `error` —
**vod** `grid` · `loading` · `empty` — **player** `live` · `light` · `vod` · `pause` · `loading` · `error` —
**sources** `list` · `empty` · `detail` · `form` · `form-error` · `checking` · `auth-error` · `modal` · `toast` · `toast-error` — **states** `series` · `loading`.

Índice de capturas: `v2-01..04` Inicio · `v2-10..14` Directo · `v2-20..22` Películas · `v2-30..35` Reproductor · `v2-40..46` Fuentes/formularios ·
`v2-50..52` modal y toasts · `v2-60..61` Series (vacío) y carga global.

---

## 1. Dirección visual elegida

**Se valida la dirección A del brief ("Spotlight One UI") con cuatro adaptaciones** y se rebautiza **"Spotlight Noche"**:

1. **Oscuro profundo + una sola luz de acento.** Base azul-tinta casi negra (`#070b11`), superficies escalonadas, acento azul claro
   `#3da5ff` en vez del `#006EFF` del brief (el `#006EFF` da **4,4 : 1** sobre el fondo; `#3da5ff` da **7,5 : 1** y `#7cc0ff` 8,8 : 1 sobre las tarjetas).
2. **Cada sección tiene color propio** (Directo coral→naranja, Películas violeta→azul, Series turquesa→azul, Fuentes pizarra, Favoritos ámbar).
   Es lo que da "cara" a Inicio y hace que la TV parezca una app de streaming y no un formulario. El color aparece en el icono (siempre) y llena toda la
   tesela **solo al enfocarla**, de modo que el foco es inequívoco sin depender solo del color (anillo blanco + escala + sombra).
3. **Sin "dimming" de lo no seleccionado** (`opacity:.6` + `filter` del brief): obliga a repintar decenas de nodos y baja el contraste del texto.
   En su lugar, lo no enfocado tiene fondo sutil (`rgba(255,255,255,.05)`) y lo enfocado se eleva (escala + anillo + sombra + fondo `--bg-4`).
4. **Paneles maestro-detalle** (vista previa del canal, ficha de la fuente) para usar el ancho de 1920 px; no una columna pegada a la izquierda con el 60 % vacío.

Por qué no B (Cinematic Rail) ni C (Clean Grid): B exige artwork 16:9 y extracción de color dominante por JS (caro en Tizen y sin datos en IPTV);
C (rejilla paginada) multiplica pulsaciones en catálogos de miles de elementos. A encaja con **datos pobres** (solo logo/póster y nombre) y con la
**virtualización ya hecha** (`vlist`), que se reutiliza para pósters (`vgrid`, §4.3).

### 1.1 Correcciones a los snippets del brief (no válidos o desaconsejados en Chromium 76)

| Snippet del brief | Problema | Sustituto en esta propuesta |
|---|---|---|
| `.rail { gap:0; overflow-x:auto; scroll-snap-type }` | `gap` en flex no existe (ok, era `0`) y el scroll nativo no encaja con el foco por teclado | Sin raíles con scroll nativo: listas `vlist` y rejilla `vgrid` con ventana virtual y `margin` manual |
| `.hero::after { inset:0; backdrop-filter: blur(60px) }` | `inset` y `backdrop-filter` no existen / van a tirones | `left/top/right/bottom:0` + degradado sólido; **sin blur** (el héroe usa degradado, no artwork) |
| `.card:focus { border:4px solid …; transform: scale(1.08) }` | `border` en foco cambia el layout (salta 8 px); el blur grande animado es caro | Anillo con `box-shadow` (no afecta al layout), cambia al instante; solo se anima `transform` |
| `.safe { margin:54px 96px }` | Margen colapsa/descuadra con `position:absolute` | `padding: var(--safe-y) var(--safe-x)` en `.screen` |
| `.poster { … }` con `aspect-ratio` o `padding-top:150%` | `aspect-ratio` no existe; el truco de padding rompe con `object-fit` | Tamaños fijos 248×372 px (la rejilla es de ancho fijo) |
| "Virtualización con IntersectionObserver" | No hace falta (hay `vlist`) y el IO no ayuda con foco por índice | `vlist` (listas) + nuevo `vgrid` (§4.3), ambos con pool de nodos |
| `unselected { opacity:.6; filter:grayscale(20%) }` | Repintado masivo, contraste menor | Ver punto 3 de §1 |
| `prefers-reduced-motion` | La TV no lo expone; las animaciones ya son mínimas | Omitido |
| Iconos `<use href="icons.svg#x">` (sprite externo) | `use` externo se bloquea en `file://` (la app se carga así en la TV) | **Sprite inline** en `index.html` (`<svg width=0 height=0>` **no** `display:none`) + `<use href="#i-nombre">` |

---

## 2. Tokens de diseño

Definidos completos en `docs/ux/v2/proto.css` (`:root`). Los nombres de variables de la v1 (`--bg-0..3`, `--tx-1..3`, `--ac`, `--ac-ink`, `--ok`, `--er`, `--live`,
`--safe-x/y`, `--r-s/m/l`) **se conservan**, así que sustituirlos no rompe el CSS de pantallas aún no migradas.

```css
:root {
  /* Superficies */  --bg-0:#070b11; --bg-1:#0d141d; --bg-2:#141d2a; --bg-3:#1c2839; --bg-4:#2a3b52;
  /* Texto (sobre bg-2) */ --tx-1:#f4f7fb /*15,8:1*/; --tx-2:#bac7d6 /*9,9:1*/; --tx-3:#8fa0b4 /*6,3:1*/;
  /* Acento y semánticos */ --ac:#3da5ff; --ac-hi:#7cc0ff; --ac-ink:#04162b; --ok:#4fd39a; --er:#ff7a6b; --warn:#ffc247; --live:#e5384a;
  /* Tintes por sección (degradado 155° a→b) */
  --live-a:#ff5a6e; --live-b:#ff8a4d;  --vod-a:#8b6cff; --vod-b:#4f7cff;  --ser-a:#1fc7a8; --ser-b:#2f9bdc;
  --src-a:#7a8fb0;  --src-b:#46607f;   --fav-a:#ffb02e; --fav-b:#ff6b6b;
  /* Espaciado (múltiplos de 8) */ --s1:8px; --s2:16px; --s3:24px; --s4:32px; --s5:48px; --s6:64px;
  --safe-x:96px; --safe-y:54px;                      /* 5 % de 1920×1080 */
  /* Radios */ --r-s:12px; --r-m:20px; --r-l:28px;     /* píldora: 999px */
  /* Movimiento */ --ease:cubic-bezier(.2,.8,.2,1); --t:.18s;
  /* Foco */ --sh-focus: 0 0 0 5px #fff, 0 0 0 12px rgba(61,165,255,.32), 0 28px 56px rgba(0,0,0,.65);
  --font: "SamsungOne","Samsung Sharp Sans","Tizen Sans",Roboto,"Helvetica Neue",Arial,sans-serif;
}
```

**Tipografía** (px a 1080p; pesos reales de SamsungOne: 300/400/500/700 — **no usar 600/800**, caen al vecino y en escritorio se ve "Arial Black"):

| Rol | Tamaño / interlínea | Peso | Uso |
|---|---|---|---|
| Héroe | 60 / 68 | 700 | Nombre del canal en "Seguir viendo" |
| Título de pantalla | 52 / 72 | 700 | `.sec-title .title`, error/empty (52) |
| H2 | 44–46 / 52–54 | 700 | Etiqueta de tesela, nombre en la vista previa, título de modal |
| Ítem | 32–34 | 500 | Filas de grupo/canal, botones |
| Cuerpo | 30 / 1,4 | 400 | Mensajes, subtítulos, toast |
| Meta | 26–28 | 400 | Contadores, estado, ayudas |
| Etiqueta | **24** (mínimo) | 700 mayúsculas + `letter-spacing` | Chips, badges, "AHORA/DESPUÉS", teclas de ayuda |

Regla: **nada por debajo de 24 px**, y los 24–26 px solo en negrita o con contraste ≥ 6 : 1 (v1 tenía 24 px grises a 4,1 : 1).

**Espaciado y rejilla**: múltiplos de 8; `margin` manual (nunca `gap`). Zona segura 96/54 px en todo texto y control; solo fondos y el decorado del foco
(anillo, halo) pueden sobrepasarla. Directo: columnas 420 + 32 + 720 + 32 + 524 = 1728 px. Películas: 340 + 32 + 1356 px (5 pósters de 248 + 4×24).

**Foco** (único sistema para todo; `.focusable:focus, .focusable.focused`):
- anillo blanco 5 px + halo azul 12 px (32 %) + sombra 28/56 px — `box-shadow`, **sin transición** (cambio instantáneo, barato);
- `transform: scale(...)` con transición de 180 ms: teselas **1,06**, pósters **1,07**, héroe **1,02**, botones **1,04**, filas **1,02** (origen izquierda), inputs **1** (solo anillo);
- fondo elevado (`--bg-4`) en filas/botones; relleno de color de sección en teselas; `z-index:5`.
- El grupo seleccionado sin foco (`.group-row.active`) usa barra de acento 8 px + texto `--ac-hi` (3 : 1 mínimo aunque el foco esté en otra columna).

**Animaciones (todas 150–200 ms, solo `transform`/`opacity`)**: escala de foco; `tile-wm` (icono de fondo: rotación + opacidad); `.amb-*` (resplandor
ambiental de Inicio: cross-fade de `opacity`); entrada de modal (`pop`: scale .96→1 + opacity); entrada de toast (`rise`: translateY 24→0 + opacity);
spinner (`rotate`); esqueletos (`pulse`: solo `opacity`). **Prohibido** animar `box-shadow`, `width/height`, `left/top`, `filter`.

**Iconografía**: **Lucide** (ISC, © Lucide Contributors; ver `icons/LICENSE-lucide.txt`; Tabler MIT como reserva para variantes rellenas).
47 iconos seleccionados (rejilla 24, trazo 2). Se inyectan como `<svg class="i"><use href="#i-tv"/></svg>`; tamaños `.i` 40, `.i-s` 32, `.i-m` 48,
`.i-l` 64, `.i-xl` 96. El trazo hereda `currentColor` (un solo sprite, cualquier color). Marca: `BRAND` SVG propio (cuadrado redondeado con
degradado azul→violeta y símbolo ▶) definido en `build.mjs`; el gradiente `#bm` vive en el sprite.

**Sombras/elevación**: tarjeta `0 12px 32px rgba(0,0,0,.35)` (pósters), foco `--sh-focus`, modal `0 40px 100px rgba(0,0,0,.75)`, toast `0 20px 56px rgba(0,0,0,.6)`.
Bordes de panel: `1px solid rgba(255,255,255,.07)` (delimita sin ruido).

**Fondo**: `radial-gradient` azul arriba-derecha + violeta abajo-izquierda sobre `--bg-0` (estático, 1 capa de pintura). Solo Inicio añade 5 capas `.amb-*` a
pantalla completa (opacidad 0/1 según la tesela enfocada) — ver riesgos §6.

---

## 3. Evaluación rápida frente a la v1

| Criterio | v1 | v2 |
|---|---|---|
| Inicio | Columna de 5 botones iguales, 62 % vacía | Cabecera con marca + fuente + reloj; héroe "Seguir viendo"; **4 teselas 414×510 con icono** (`v2-01`) |
| Identidad | Sin marca ni iconos | Marca, iconos Lucide, color por sección |
| Directo | Texto plano | Logo/iniciales por fila, **panel de vista previa**, grupos con contador (`v2-10`) |
| Películas | Lista de texto | **Rejilla 2:3** con nota, respaldo con degradado+icono (`v2-20`) |
| Foco | Borde fino + escala 1,035 | Anillo 5 px + halo + sombra + escala 1,02–1,07 |
| Legibilidad | 24 px grises 4,1 : 1 | Mín. 24 px solo en negrita; tx-3 ≥ 6,3 : 1 |
| Estados | Spinner global, texto de error | Esqueletos, estados vacíos con icono, error con acción, toasts tipados |

---

## 4. Diseño por pantalla

> Los selectores marcados **(e2e)** los usan los tests actuales y se conservan; ver el detalle de cambios en §5.

### 4.1 Inicio — `home.html#continue|tiles|live|toast` (`v2-01…04`)

Composición (zona segura 96/54):
1. **Cabecera** (alto 72): marca `BRAND` 64 px + "IPTV" 44/700 + "Tyzen" 300; a la derecha chip de fuente activa (icono `link` + nombre) y **reloj** 44/300 (`HH:MM`, `setInterval` 30 s).
2. **Héroe "Seguir viendo"** (1728×220, radio 28, degradado azul): logo 140×140, sobretítulo `SEGUIR VIENDO` (26/700, tracking 3 px, `--ac-hi`), nombre 60/700, línea `badge EN DIRECTO · grupo · canal N`, botón ▶ circular blanco de 112 px.
   Foco inicial aquí. **Altura fija aunque no haya último canal**: entonces se muestra `.hero-info` (misma caja, no enfocable: "Fuente «X» activa · N canales · M películas"), así Inicio no "salta" cuando `verifyLastChannel` retira Continuar en segundo plano.
3. **Teselas** (4 × 414×510, margen 24): `TV en directo` · `Películas` · `Series` (con etiqueta "Próximamente" hasta AC-34) · `Fuentes`.
   Anatomía: `.tile-art` (recorta; degradado de sección con opacidad .26 → 1 al enfocar + icono-marca de agua de 400 px rotado -8° que gira a 0° y sube de .08 a .22 al enfocar),
   `.tile-ic` (chip 120 px con el icono Lucide `i-l` 64 px, degradado de sección), `.tile-txt` (etiqueta 46/700 + subtítulo 28: nº de canales/películas si el catálogo está en caché de sesión, si no una descripción fija; en Fuentes "N fuente(s)").
4. **Resplandor ambiental**: `data-tint` del `.screen-home` (`continue|live|vod|series|sources`) hace visible una de las 5 capas `.amb-*` (cross-fade 180 ms).
5. **Barra de teclas** (`OK Elegir · ◀▶ Mover · Atrás Salir`, 26 px) abajo-izquierda — opcional P3.

Foco/navegación: dos zonas — `data-zone="continue"` (héroe, solo si existe) y `data-zone="menu" data-axis="h"` (teselas). ↓ del héroe → tesela recordada, ↑ de teselas → héroe,
←/→ entre teselas. Atrás en Inicio: toast "Pulsa Atrás otra vez para salir" (`v2-04`). Pulsaciones: Continuar = **1 (OK)**; Directo = **1 si no hay héroe, 2 si lo hay** (↓ OK; igual que v1).

DOM (clases y `data-id` **(e2e)** conservados: `.menu-item[data-id]`, contenedor `.menu`):

```html
<div class="screen screen-home" data-tint="continue">
  <i class="amb amb-continue"></i> … <i class="amb amb-sources"></i>
  <header class="home-top">
    <div class="brand"><svg class="brand-mark">…</svg><div class="brand-name">IPTV<span>Tyzen</span></div></div>
    <div class="home-meta"><div class="src-chip"><svg class="i i-s"><use href="#i-link"/></svg>Xtream Demo</div><div class="clock">21:47</div></div>
  </header>
  <div data-zone="continue">
    <button class="focusable menu-item hero" data-id="continue" aria-label="Continuar: Liga Total 1 HD">
      <span class="logo logo-lg">…</span>
      <span class="hero-txt"><p class="hero-k">Seguir viendo</p><h2 class="hero-t">Liga Total 1 HD</h2><p class="hero-s"><span class="badge-live">EN DIRECTO</span> Deportes · canal 101</p></span>
      <span class="hero-go"><svg class="i"><use href="#i-play"/></svg></span>
    </button>
  </div>
  <div class="tiles menu" data-zone="menu" data-axis="h">
    <button class="btn focusable menu-item tile t-live" data-id="live">
      <span class="tile-art"><span class="tile-glow"></span><svg class="i tile-wm"><use href="#i-tv"/></svg></span>
      <span class="tile-ic"><svg class="i i-l"><use href="#i-tv"/></svg></span>
      <span class="tile-txt"><span class="tile-lbl">TV en directo</span><span class="tile-sub">1 111 canales · 12 grupos</span></span>
    </button> … vod · series (+ <span class="tile-tag">Próximamente</span>) · sources
  </div>
</div>
```

JS (screen-home.js): `menuModel(state)` **sigue devolviendo `id/label/hint`** (el unit test exige `label:'Continuar: La 1'` y `hint:'1 fuente'`/`'2 fuentes'`) y añade `icon`, `tint`, `sub`, `tag`.
`render()` crea héroe y teselas con `ui.icon(name, cls)` (§4.7). `data-tint` se actualiza con un `focusin` en `el` (`ev.target.getAttribute('data-id')`).

### 4.2 Directo — `live.html#list|search|empty|loading|error` (`v2-10…14`)

Layout en 3 columnas (1728 px): **Grupos 420 · Canales 720 · Vista previa 524**, filas de **86 px de paso (80 de alto), 10 visibles** (860 px, de y=158 a y=1018).
- **Cabecera** (y 54–126): `.sec-title` = chip de icono 64 px (degradado de sección) + `h1.title` 52/700 **(e2e `.screen-section .title`)**; píldora de búsqueda 720×72 sobre la columna de canales (**e2e `[data-zone=search] input`**); `.section-status` 26 px a su derecha **(e2e)**.
- **Grupos**: fila = nombre 32/500 + contador en píldora (24/700). Activo = barra 8 px de acento + texto `--ac-hi`; en búsqueda ninguno está activo.
- **Canales**: fila = nº (26, `--tx-3`) · **logo 92×58** (imagen sobre tesela clara `#eef3f8` con `object-fit:contain`; respaldo = degradado por tono + iniciales, ya existente en `logo.js`) · nombre 34/500 · grupo (solo en búsqueda).
- **Vista previa** (panel 524×860, radio 28): "pantalla" 460×259 con el degradado del canal + logo grande (220×130) + badge `EN DIRECTO` + posición `4 / 42` (**`.list-pos`** se mueve aquí **(e2e)**);
  nombre 44/700; chips `grupo`, `Canal N`; bloque `AHORA` (título 32/700 + barra de progreso 8 px) y `DESPUÉS`; si no hay EPG, línea `Sin guía de programación para este canal.` (**no** deja un hueco);
  pie con botón-pista `OK  Ver ahora`.
- **Sin resultados** (`v2-12`): `.empty-msg` ahora lleva icono `search` en círculo + "Sin resultados" 44/700 + ayuda; el foco queda en la búsqueda; el panel de vista previa se oculta.
- **Cargando** (`v2-13`): esqueletos de 10 filas por columna + panel apagado; `section-status` muestra "Cargando canales…" en `--ac-hi`; el overlay global `#loading` **no** se usa aquí.
- **Error** (`v2-14`): `.empty` centrado (icono `wifi-off` en círculo rojizo 176 px, título, mensaje, botones **Reintentar** (primario, `refresh-cw`) y **Volver**).
- **Memoria de foco**: igual que v1 (por vista); al volver del reproductor el foco está en el canal que se veía.
- **P3 futuro**: previsualización en vivo en el recuadro (avplay `setDisplayRect` + espera de 1,5 s) — riesgo: límite de conexiones del proveedor; solo opt-in.

DOM de fila y panel (resumen): ver `docs/ux/v2/build.mjs` (`chRow`, `preview`). Pool de filas: `visible:10, rowHeight:86` (los e2e comprueban ≤ 60 nodos `.row`: 20 filas + panel = ok).

### 4.3 Películas — `vod.html#grid|loading|empty` (`v2-20…22`)

Misma cabecera y columna de categorías (340 px, **vlist** `groups`, **e2e `[data-zone=groups] .row`**) + **rejilla de pósters de 5 columnas**:
- Tarjeta `.pcard` 248×(372 + 14 + 36) = **póster 248×372 (2:3)** + título 28/700 en 1 línea con elipsis. Paso vertical 446 → **2 filas completas visibles** (y=158…1026).
- **Póster**: `<img>` `object-fit:cover` con degradado inferior ya horneado en el arte; **respaldo** (`.poster-fb`): degradado por tono (`logo.gradient(name)`) + icono `film` + iniciales 64/700. Insignia `★ 7.4` arriba-derecha (`rating` de Xtream) solo si hay valor.
- **Foco**: `scale(1.07)` de la tarjeta + anillo/halo sobre el **póster** (no sobre el título). La ventana de recorte (`.col-posters`) lleva `padding:24px` y `margin:-24px 0 0 -24px` **para que el anillo no se corte por los bordes** (si no, se pierde en la 1.ª fila/columna).
- **Navegación (nuevo `vgrid`)**: ←/→ ±1 (← en columna 0 → foco a Categorías; → en la última → no hace nada), ↑/↓ ±5 (↑ en la fila 0 → Búsqueda; ↓ pasado el final → última tarjeta), CH+/CH- = página (2 filas). OK abre el reproductor.
  La ventana mantiene **4 filas × 5 = 20 nodos** (fila visible ±1) y desplaza el contenedor con `transform: translateY(-fila*446px)` con transición 180 ms (GPU), no re-posicionando nodos.
- **Carga diferida de pósters** (`poster.js`, nuevo): al hacer `fill` el `<img>` no recibe `src` al instante; se programa con 120 ms de retardo y token (si el nodo se recicla antes, se cancela). Al terminar `onload` → `opacity` 0→1 (180 ms); `onerror` → se queda el respaldo.
  Al reciclar un nodo: `img.removeAttribute('src')` (libera decodificación). Solo se cargan pósters de las filas dentro de la ventana.
- **Vacío** (`v2-22`): icono `clapperboard` + "Sin películas" + acciones **Ir a Fuentes** / **Volver**. **Cargando** (`v2-21`): 10 rectángulos 248×372 con `pulse`.
- Posible mejora P3 (no incluida): ficha de detalle (sinopsis) antes de reproducir; hoy OK reproduce directamente (AC-25).

### 4.4 Reproductor — `player.html#live|light|vod|pause|loading|error` (`v2-30…35`)

Overlay inferior de **216 px** (≤ 20 % de 1080, **AC-16**), degradado `0 → .66 → .92` (legible sobre imagen clara, `v2-31`), contenido dentro de la zona segura (bottom 54 px).
- **Directo** (`v2-30`): logo 112×112 · `po-line1` = píldora de número (acento) + nombre 52/700 · `po-line2` = `badge-live` + grupo + estado ("Reproduciendo" `--ok`) · **bloque derecho** `.po-side.po-live` (540 px): `AHORA título` + barra 6 px + `DESPUÉS hora · título` — solo con EPG (AC-35); sin EPG la columna no se pinta.
- **Película** (`v2-32/33`): botón de estado circular 88 px (▶/⏸) · título 52/700 · `grupo · año` + estado + **`po-time` `0:42:10 / 1:48:00`** a la derecha · barra de progreso 12 px con **thumb** de 28 px.
  **Pausa persistente**: `.pause-badge` (círculo 160 px, icono ▶) visible mientras `data-state="paused"` **aunque el overlay se oculte** (cierra el hallazgo de v1: "pausar y mirar 5 s = no sabes si está pausado").
- **Cargando** (`v2-34`): en lugar del overlay global, bloque centrado `.player-center`: logo 180 + nombre + "Conectando con el canal…" + spinner. **Error** (`v2-35`): `.player-error` con `.empty` (icono `triangle-alert`, "No se puede reproducir X", mensaje, **Reintentar** primario + **Atrás**); CH± sigue funcionando (AC-21).
- Selectores **(e2e)** conservados: `.screen-player .player-overlay`, `.po-num`, `.po-name`, `.po-group`, `.po-status`, `.po-time`, `.po-bar`, `.po-bar-fill`, `.player-error`/`.error-view`, `.screen-player.vod`.
  `po-state`, `.pause-badge`, `.po-side` son nuevos y no los usa ningún test. `[hidden]` del overlay sigue mandando (`display:none!important`).
- P3: banner de zapping (nº de canal 96 px arriba-derecha durante 2 s), mini-ayuda `▲▼ Cambiar canal` en el overlay.

### 4.5 Fuentes y formularios — `sources.html#list|empty|detail|form|form-error|checking|auth-error` (`v2-40…46`)

- **Lista** (`v2-40`): título con chip de icono; a la izquierda (1000 px) tarjetas de fuente de 108 px: chip de tipo 76 px (`link` azul = M3U, `server` violeta = Xtream), nombre 34/700, **chip `Activa` verde** + resumen "N canales · M grupos" (26 px, `.hint .source-meta`) **(e2e `.hint`, `.source-item`, `[data-id]`)**; debajo, filas "añadir" con borde discontinuo (`Añadir lista M3U`, `Añadir Xtream Codes`, `Volver`) **(e2e `[data-action]`)**.
  A la derecha **panel de ficha** (680 px) con la fuente enfocada: icono, nombre, host (sin ruta ni credenciales: `displayHost`), tres cifras (canales · grupos · tipo), chip Activa y la pista "Pulsa OK…". Se actualiza con `focusin` en la zona.
  Con >5 fuentes la zona desborda: limitar a 5 visibles y usar `vlist` si el usuario llega a eso (P3; hoy no ocurre).
- **Vacío** (`v2-41`, primer arranque): `.empty` con icono, "Añade tu primera fuente", explicación y dos botones grandes (M3U primario).
- **Detalle** (`v2-42`): acciones `Es la fuente activa` (atenuada) · `Editar` · `Borrar` (texto e icono en `--er`) · `Volver`; el panel de la derecha da el contexto que faltaba en v1.
- **Formulario** (`v2-43/44`): tarjeta de 1000 px, etiqueta 28/500 sobre campo 72 px (radio 20); error de campo con **icono + texto 28/700 rojo y borde rojo** (separado del siguiente campo con 16 px); al lado, panel de ayuda (teclado OK, credenciales solo en la TV, comprobación previa).
  Altura total ≈ 936 px de 1026. Foco en campo = anillo blanco sin escala. Botones `Comprobar y guardar` (primario) · `Cancelar`. Mantienen `data-action="save|cancel"` **(e2e)**.
- **Comprobando** (`v2-45`): `#loading` global (tarjeta oscura + spinner + "Comprobando la fuente…") sobre el formulario. **Error de credenciales** (`v2-46`): `.empty` con icono `lock`, título, mensaje y **Reintentar / Volver al formulario** (`.error-view[data-error-code]` **(e2e)**).

### 4.6 Modales, toasts y estados (`v2-50…52`, `v2-60…61`)

- **Modal** (`v2-50`): tarjeta 900 px, radio 28, `border 1px`, sombra fuerte; cabecera = círculo 88 px con icono semántico (`trash-2`, rojizo) + título 44/700; mensaje 30/1,45; botones en fila, **Cancelar enfocado por defecto**, `Borrar` rojo con icono. Entrada `pop` 180 ms. Scrim `rgba(4,7,11,.8)` (sin blur).
  Estructura **(e2e)** `.modal-overlay`, `.modal-title`, `.modal-message`, `button`; y el unit test exige que el último hijo de `.modal` sea la fila de botones y que sus clases sean exactamente `btn focusable [primary] [danger]` (los iconos se añaden **solo** si se pasa `icon`).
- **Toast** (`v2-04`, `v2-51/52`): píldora centrada (contenedor `#toast` a ancho completo + `.toast-pill`), círculo de icono 56 px (`check` verde = ok, `info` azul, `circle-alert` coral = error), texto 30/500, entrada `rise`. Firma: `toast(msg, ms, type)` con `type ∈ {'ok'(def.),'info','error'}`.
  El router usa `info` para "Pulsa Atrás otra vez para salir"; `sources` usa `ok`; los fallos de carga en segundo plano usan `error`. `#toast.textContent` sigue conteniendo solo el mensaje (e2e lo lee).
- **Carga global** (`v2-61`): tarjeta/scrim + spinner 88 px + texto 34; reservada para operaciones sin pantalla propia (comprobar fuente, abrir último canal desde Inicio). En listas se usan **esqueletos**.
- **Series** (`v2-60`, hoy stub): `.empty` con icono, "Series, muy pronto", explicación y `Volver`; mismos tokens que el resto (sustituye a "Próximamente / Esta pantalla todavía no está implementada").
- **Error genérico** (`ui.errorView`): mismo `.empty` con icono según código (`wifi-off` red/timeout, `lock` AUTH, `triangle-alert` otros), `.error-title`/`.error-message` **(e2e)** y botones primarios/secundarios.

### 4.7 Componentes compartidos nuevos (`components.js`)

```js
// icon(name, cls): <svg class="i cls"><use href="#i-name"/></svg>. Usa createElementNS (el fake DOM de los tests no lo tiene: solo se llama si se pide icono).
function icon(name, cls) {
  var s = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('class', 'i' + (cls ? ' ' + cls : ''));
  var u = doc.createElementNS('http://www.w3.org/2000/svg', 'use');
  u.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', '#i-' + name); u.setAttribute('href', '#i-' + name);
  s.appendChild(u); return s;
}
// toast(msg, ms, type): #toast (contenedor flex a ancho completo) > .toast-pill.<type> > .toast-ic(svg) + .toast-msg
```
`button(label, onClick, cls, iconName)` — 4.º parámetro opcional; sin él, `className` queda exactamente `btn focusable …` (unit test).
`errorView(o)` y `modal(o)` aceptan `o.icon` y `o.tone` (`'error'|'info'`). Sin `icon` no cambian el DOM actual.

---

## 5. Plan de implementación por fases

Principios: cada fase deja la app **funcional y con todos los tests en verde**; los nombres de clases/`data-*` de los que dependen los e2e se conservan salvo lo indicado;
`node tools/check-compat.mjs` y `node tools/check-secrets.mjs` en cada fase; `node --test tests/unit` y `node tests/e2e/run.mjs` al final.
La verificación en TV real (3840×2160 → 1920×1080) la hace `tv-qa` tras cada fase (rendimiento del foco, `<use>` de sprite, fuente SamsungOne, memoria con pósters).

### F1 — Tokens + base + Inicio con teselas e iconos *(impacto máximo, riesgo bajo)*

**Ficheros**: `app/css/app.css`, `app/index.html`, `app/js/ui/components.js`, `app/js/ui/screen-home.js`, `app/js/ui/screen-stub.js`, `app/js/lib/logo.js`, (opc.) `tools/gen-sprite.mjs`.
1. **`app.css`**: sustituir `:root` por los tokens de §2; sustituir `.focusable`, `.btn`, `.menu*`, `.chip*`, `.badge-live`, `.i*`, `.logo*`, `.toast*`, `.modal*`, `.loading/.spinner`, `.empty*`, `.error-view` y la sección **Inicio** (`.home-top`…`.kbar`) por las de `docs/ux/v2/proto.css`.
   **Dejar intactas** (v1) `.screen-section`, `.section-*`, `.vlist .row`, `.player-*`, `.po-*`, `.field*` hasta su fase (usan variables que se conservan). No copiar las clases solo de prototipo: `.variant`, `.video-sim`, `.page-center` (sí útil), `.amb` (sí).
2. **`index.html`**: tras `<body>`, sprite inline (`<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>…<symbol id="i-…">…</defs></svg>`; **no** `display:none`, o los degradados de `<use>` no resuelven). Generarlo con `node docs/ux/v2/build.mjs` (→ `docs/ux/v2/icons/sprite.svg`) o con un `tools/gen-sprite.mjs` que reemplace el bloque entre `<!-- sprite:start/end -->`. Contenedor `#toast` sin cambios de id; `#loading` igual.
3. **`components.js`**: añadir `icon()`, `toast(msg, ms, type)` (estructura §4.7; `t.className='toast visible'`; CSS `.toast{display:none}.toast.visible{display:flex}` para que `rise` se repita), `button(..., iconName)`, `errorView({icon})`, `modal({icon,tone})`. Exportar `icon` en el objeto devuelto.
4. **`screen-home.js`**: `menuModel` conserva `id/label/hint` y añade `icon`, `tint`, `sub`, `tag`; `render()` construye `.home-top` (marca, chip de fuente, reloj con `setInterval`, limpiar en `destroy`), zona `continue` (héroe o `.hero-info`) y zona `menu` horizontal (`data-axis="h"`). `focusin` → `el.setAttribute('data-tint', …)`. Conteos en teselas desde `ctx.sectionCache[kind].model` si existe.
   `onShow` mantiene `ctx.verifyLastChannel()`. La zona `continue` solo existe con último canal (focus.js ignora zonas vacías).
5. **`logo.js`**: `paint` deja de poner `background:'#fff'` al cargar la imagen y añade `box.classList.add('has-img')` (y la quita al repintar); el fondo claro lo da el CSS. Actualizar `tests/unit/logo.test.js` (si comprueba `style.background`).
6. **`screen-stub.js`** → estado vacío v2 (`.empty` con icono `tv-minimal-play`, "Series, muy pronto").

**Selectores/tests que cambian**
- `tests/e2e/common.mjs › goMenu(h,id)`: ya no se navega con ↓ sino **→** (teselas) y, si el foco está en el héroe, antes ↓. Sustituir `pressUntil(h,'ArrowDown',…)` por: `if (id!=='continue') { if (focus.id==='continue') press('ArrowDown'); pressUntil(h,'ArrowRight', …) }`.
- `tests/e2e/player.e2e.mjs` (AC-23, ~l.261): `b.textContent` ya no empieza por "Continuar: …" → leer `b.getAttribute('aria-label')` (o `.hero-t`) y comprobar `'Continuar: Canal de prueba 2'`. `.menu-item[data-id="continue"]` **sigue existiendo**.
- `tests/e2e/shell.e2e.mjs` (Test 2, ~l.147-160): prueba ↓ para mover el foco en Inicio; con héroe ↓ salta a teselas (cambia `data-id`), sin héroe no hay segunda zona → ajustar a ←/→ en la zona `menu` y ↓/↑ entre zonas. Test 3 (volver con foco recordado `live`) se mantiene.
- `.menu` sigue siendo el contenedor de teselas (`document.querySelector('.menu')` en shell.e2e).
- Unit `tests/unit/components.test.js`: sin cambios en `menuModel` (ids/label/hint); añadir tests de `icon` (con fake doc que implemente `createElementNS`) y `toast` con `type`.

### F2 — Directo: logos, vista previa, esqueletos *(impacto alto, riesgo medio)*

**Ficheros**: `app/js/ui/screen-section.js`, `app/css/app.css` (sección Directo), `app/js/lib/logo.js` (si hace falta ajuste de tamaño), `app/js/ui/vlist.js` (sin cambios de API).
1. Constantes `VISIBLE=10`, `ROW_H=86`; `rowHeight` de fila 80 (`style.height = rowH-6` ya lo hace `vlist`).
2. Cabecera: `el.appendChild(sec-title)` = `div.sec-title > span.sec-ic(svg) + h1.title`; `.section-head` pasa a posición absoluta `left:548px` (CSS `.k-live .section-head`). Clase `k-live`/`k-vod` en `el` para el CSS por tipo.
3. Columnas con anchos del §4.2 (`.k-live .col-groups/.col-channels`); `<aside class="preview">` tercera columna creada en `build()`: `pvScreen` (con `logoLib.paint`), `pvName`, chips, `pvEpg` (oculto hasta AC-35) y pista `OK Ver ahora`; `pos = .list-pos` se **inserta dentro de `.pv-screen`** (no en `col-channels`).
4. `chList.onActive` → `updatePreview(i)` (además de `updatePos`); `refreshView()` oculta el panel si no hay resultados. Con búsqueda se muestra el grupo en el chip.
5. Estados: `clearBody()` + `skeleton()` (10 filas × 2 columnas + panel apagado) mientras carga y `section-status = 'Cargando canales…'`; el `ui.loading.track(...)` sigue contando pero **suprimir el overlay global en esta pantalla** (parámetro `track(p, label, {silent:true})` en `createLoadingTracker`; no cambia el contrato por defecto). Estado "Sin resultados" con icono.
6. `errorView` con icono según código (§4.6).
**Selectores/tests**: conservados `.screen-section[data-ready]`, `.screen-section .title`, `.section-status`, `.list-pos`, `[data-zone=groups|channels] .row`, `.row-name`, `.row-hint`, `.group-row.active`, `.empty-msg`, `.searching`.
`live.e2e` AC-14: nodos `.row` ≤ 60 (ahora 20) ✓; `data-render-ms` y rendimiento a re-medir en TV (más DOM por fila: logo + chips). Revisar que `rows()` helper siga leyendo hint = grupo en búsqueda (lo hace `setRow`).
Riesgo: 20 `<img>` de logos reciclados — `logo.paint` ya cancela con `_tok`; añadir `img.onerror=null` al reciclar si se observan fugas.

### F3 — Películas: rejilla de pósters con carga diferida

**Ficheros nuevos**: `app/js/ui/vgrid.js` (+ `<script>` en `index.html`), `app/js/lib/poster.js` (puro: `paint(box, name, url, doc)` con retardo/token/`opacity`), `tests/unit/vgrid.test.js`, `tests/unit/poster.test.js`.
**Modificados**: `screen-section.js`, `app.css` (sección Películas), `tests/e2e/common.mjs`, `tests/e2e/vod.e2e.mjs`.
1. **`vgrid.create({doc, focus, name, cols:5, visibleRows:2, rowHeight:446, fill, onSelect, onActive, onEdge})`** — misma forma que `vlist` (`el, setCount, index, setIndex, paint, focusCurrent, currentRow, hasFocus, rows, nodeCount`); pool de `(visibleRows+2)*cols` = 20 botones `.pcard`; ventana por **filas** (`firstRow` = la mínima que mantiene la fila del foco dentro de las `visibleRows`, como hace `nav.createList` con `start`).
   `zone._onKey(action)`: `LEFT`: col>0 → i-1, si no `onEdge('LEFT')`; `RIGHT`: i+1 si hay; `UP`: i-cols si fila>0, si no `onEdge('UP')`; `DOWN`: min(i+cols, n-1); `CH_UP/CH_DOWN`: ±visibleRows*cols. Desplaza `.pgrid` con `style.webkitTransform/transform = translateY(-fila*446px)`.
   Zona `data-zone="channels"` (mismo nombre que ahora para no tocar `screen-section`).
2. **`screen-section.js`**: en `kind==='vod'` crea `vgrid` en vez de `vlist` para `chList` (`fill(card,i)` → `poster.paint(card.poster, c.name, c.logo)`, título, badge `c.rating`); columnas §4.3 (`.k-vod`); `list-pos` va en `.section-head` (margin-left:auto). Quitar el panel de vista previa en VOD.
3. **`poster.js`**: `paint(box,name,url)`: pinta el respaldo (`gradient`, icono `film` clonado del sprite, `initials`) y, si `usableUrl`, tras 120 ms crea `Image()`; en `onload` inserta `<img class="poster-img">` con `opacity:0→1` (`requestAnimationFrame` + clase `.on`); token `_tok` como `logo.js`; `clear(box)` quita `src`.
4. **CSS**: `.col-posters` (padding 24 / margin -24, content-box), `.pgrid`, `.pcard`, `.poster`, `.poster-fb`, `.poster-badge`, `.pcard-t`, esqueleto 248×372.
**Selectores/tests que cambian**
- `tests/e2e/common.mjs › rows(h, zone)`: aceptar `.row, .pcard` y leer nombre de `.row-name, .pcard-t`; `hint` de `.row-hint` (VOD: vacío).
- `tests/e2e/vod.e2e.mjs › openVod`: las "n pulsaciones ↓ para elegir película" pasan a **→** (misma fila) — con 1–2 películas de fixture es equivalente; los asserts `chs === 'Película de prueba'` siguen válidos.
- `focusInfo` (`common.mjs`): `.row-name` → fallback a `.pcard-t`.
- Unit nuevo: navegación 2D (bordes, última fila incompleta, `setCount`, memoria), ventana (≤20 nodos con 5 000 elementos), `poster` (token, cancelación).
Riesgo/medidas: decodificación de pósters grandes (muchos proveedores devuelven originales de ~2000 px): limitar la ventana (ya 20), `removeAttribute('src')` al reciclar, no precargar fuera de la ventana; medir memoria JS en TV con `node tools/cdp.mjs eval` (`tv-qa`). Si pesa demasiado: ventana de 3 filas × 5 y `decoding=async`.

### F4 — Reproductor, Fuentes/formularios, modales y toasts finales

**Ficheros**: `screen-player.js`, `screen-sources.js`, `components.js`, `app.css`, `app/js/app.js` (toast por tipo en avisos), `tests/e2e/*` (mínimos).
1. **`screen-player.js`**: overlay con `.po-row` = `[logo 112][.po-main(line1 num+name, line2 badge-live+grupo+estado)][.po-side.po-live (AHORA/DESPUÉS, oculto sin EPG)]`; VOD: `.po-state` + título + `.po-time` + `.po-bar` con `.po-bar-thumb` (`left = pct%`). `.pause-badge` hijo de `el`, visible por CSS `.screen-player.vod[data-state="paused"] .pause-badge{display:flex}` (el overlay sigue con su temporizador de 4 s).
   Cargando: `.player-center` (logo, nombre, spinner) en lugar de `ui.loading.track` (`beginLoad` crea/retira el nodo). Error: `errBox` con `.empty` (`ui.errorView({icon:'triangle-alert'})`) dentro de `.player-error` a pantalla completa. Logo del canal con `logoLib.paint`.
2. **`screen-sources.js`**: `begin()` añade `.sec-title` con icono; lista en `.src-cols > .src-main + aside.src-panel`; `showList` crea `button.menu-item.source-item` con `.mi-ic.m3u|xtream`, `.mi-t`, `.hint.source-meta` (se mantiene `.chip-active` y `.source-info`); acciones "añadir/volver" con clase `add`; `focusin` en la zona → `fillPanel(source)`; vista vacía con `.empty`; detalle con panel; formulario con `.form-card` + panel de ayuda; `field-error` con icono; `showError` con `ui.errorView({icon:…})`.
3. **Modal de borrar**: `confirmDelete` pasa `icon:'trash-2', tone:'error'`. Toast "Fuente añadida…" con `type:'ok'`; el de "Pulsa Atrás…" (router → `toast(m, ms, 'info')`).
4. **Pulido**: barra de teclas (`.kbar`) en Inicio; banner de zapping; (opc.) `loading` con tarjeta.
**Selectores/tests**: se conservan `.screen-player .player-overlay`, `.po-*`, `.screen-sources[data-view]`, `.sources-zone[data-zone="main"]`, `button.source-item`, `button[data-action]`, `.hint`, `.field-input[data-field]`, `.field-error[data-error-for]`, `.error-view`, `.error-title`, `.error-message`, `.modal-overlay/.modal-title/.modal-message`, `#toast`, `#loading .loading-text`.
Lo único que puede romperse: `sources.e2e` busca `.hint` dentro del botón (se mantiene `.hint.source-meta`); `overlayInfo` mide `height` del overlay (≤ 216 ✓ = 20 %).

### F5 — Opcional (requiere ampliar SPEC con AC nuevos)

Favoritos (tesela `fav` con corazón; `iptv.v1.favorites` en `storage.js`; marcar con tecla Amarilla o OK largo; fila de favoritos en Inicio) · Buscar global (tesela `search` que abre Directo con foco en la búsqueda y alcance Directo+Películas) ·
Series (AC-34: reutiliza `vgrid` y la ficha de temporadas) · EPG ahora/después (AC-35: rellena `.pv-now/.po-side`) · mini-vista previa en vivo · `data-tint` también en Directo/Películas.
Para Inicio con 5–6 teselas: 5 × 330 px (icono 96, etiqueta 40) o dos filas (3 grandes + 2–3 medianas de 200 px); `tiles` es flex con `margin` fijo, no requiere `gap`.

---

## 6. Compatibilidad, rendimiento y riesgos (Chromium 76 / Tizen 6)

- **Compat**: `node tools/check-compat.mjs docs/ux/v2` — `proto.css` y las páginas HTML pasan (las 4 "violaciones" listadas son `import` de `build.mjs`, un script de Node que no va a la TV).
  No se usa `gap`, `inset:` (solo `box-shadow: inset …`, válido), `aspect-ratio`, `:is/:where/:has`, `backdrop-filter`, nesting, `object-fit` sí (soportado desde Cr 31), custom properties sí.
- **Foco barato**: un único `box-shadow` por elemento enfocado (conmutado, no animado) y `transform` animado; sin `will-change` global (se promueve durante la transición).
- **Capas a pantalla completa** (`.amb-*`: 5 × ≈8 MB): solo existen en Inicio (la pantalla se destruye al salir). Si `tv-qa` ve tirones o memoria alta, reducir a 2 capas o dejar el fondo estático (quitar `data-tint`); el resto del diseño no depende de ello.
- **Fuentes**: `SamsungOne` está en el firmware de las Samsung; si faltase, cae a `Roboto/Arial` (las capturas de escritorio usan Arial: en la TV el texto será ≈4 % más estrecho). Revisar con `tv-qa` que los títulos largos (`TV en directo` a 52 px) caben en los 420 px de la cabecera de columna.
- **`<use>` de sprite**: comprobar en la TV que los iconos aparecen (primer *smoke*: `document.querySelector('svg.i use').getBoundingClientRect()`); alternativa: inyectar el `<svg>` completo por icono desde `components.icon` (mismo marcado, sin `<use>`).
- **Datos**: el catálogo IPTV no trae sinopsis ni EPG; el diseño degrada con elegancia (sin hueco) y no inventa información. Pósters: URL `stream_icon`/`cover`; respaldo siempre disponible.
- **Pendiente de medir en TV real** (no tocada en esta entrega): FPS del foco en la rejilla, memoria con 20 pósters, tiempo de render de Directo (AC-14), legibilidad a 3 m del tamaño 24 px.

## 7. Reproducir y regenerar los prototipos

```bash
node docs/ux/v2/build.mjs                       # regenera html, sprite.svg y pósters SVG
node docs/ux/capture-v2.mjs --cdp-port 9334     # 30 capturas -> docs/ux/shots/v2-*.png (Chrome de escritorio propio; nunca la TV)
# o abrir docs/ux/v2/home.html#continue en cualquier Chrome a 1920×1080
```
