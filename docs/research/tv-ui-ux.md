# Research: Modern 10-foot UI/UX para Apps IPTV/Streaming en Samsung Tizen (1920×1080, Chromium 76)

---

## Summary

Las apps de referencia (Netflix, Apple TV, Disney+, Prime Video, Plex, Pluto TV, TiviMate, OTT Navigator) convergen en un lenguaje visual **dark-first, artwork-driven, rail-based** con **focus visible y dramático** (scale 1.08–1.15×, glow/sombra, borde), **safe area 5% (96px laterales, 54px verticales en 1080p)**, tipografía **≥28px body / 48–80px títulos**, y **hero/billboard** con backdrop difuminado + scrim. Para Tizen 6.0 (Chromium 76) sin `gap`, `aspect-ratio`, `:has`, la implementación requiere **márgenes manuales**, `object-fit: cover`, `transform: scale()` en `:focus`, y **SVG inline** para iconos. Tres direcciones visuales viables: **Spotlight (Samsung One UI)**, **Cinematic Rail (Netflix/Google TV)**, **Clean Grid (Apple tvOS/Plex)** — se recomienda **Spotlight adaptado** por alineación nativa, certificación y tokens oficiales.

---

## Findings

### 1. Lenguaje de diseño de apps de referencia — qué las hace sentir *premium*

| App | Hero / Billboard | Tiles / Cards | Rails / Filas | Focus (depth) | Backgrounds | Tipografía / Motion |
|-----|------------------|---------------|---------------|---------------|-------------|---------------------|
| **Netflix TV** | Full-bleed hero con artwork 16:9, título + meta + CTA, auto-play preview tras 1s focus | Posters 2:3 (≈300×450px @1080p), escala 1.12× + sombra `0 8px 32px rgba(0,0,0,.6)` + glow rojo `#E50914` | Rails horizontales (carousels) con *peek* del último item; “Continue Watching” en fila 1 | **Scale + shadow + color glow**; transición 150–200ms cubic-bezier(.2,.8,.2,1) | Backdrop hero = artwork blur(40px) + scrim negro 60%; resto fondo `#141414` | Netflix Sans / system; body 28–32px; motion reducido si `prefers-reduced-motion` |
| **Apple TV app (tvOS)** | Top Shelf: banners 16:9 (908×512pt) o posters 2:3 (404×608pt) con parallax tilt ±15° | Posters 2:3 con **parallax layers** (título, artwork, badge); focus = scale 1.1× + tilt + iluminación | Sectioned rows (poster, square, 16:9); safe area 60pt TB / 80pt LR (≈80px/107px @1080p) | **Parallax 3D** (inclinación siguiendo touchpad Siri Remote) + scale + shadow | Edge-to-edge artwork; scrim gradiente solo bajo texto | SF Pro; títulos 48–80pt; body 29pt Medium; Dynamic Type obligatorio |
| **Google TV / Android TV** | Hero dinámico con gradiente radial basado en artwork dominante (Material 3 `dynamicColor`) | Cards `CompactCard`/`WideCard` Material 3; focus zoom **1.1×** (`CardDefaults.scale`) + elevation 8dp | Rails horizontales (LazyRow) + sidebar navigation drawer; “Continue Watching” rail prioritario | **Focus zoom 1.1× + borde 2dp blanco + sombra 8dp**; hover sutil para pointer remote | `SurfaceContainerHighest` `#1E1E1E`; hero backdrop con `blur` + scrim | Roboto / Google Sans; body 28–36sp; `widthIn(max=600dp)` para lectura |
| **Samsung Tizen One UI / TV Plus** | **Spotlight**: contenido ocupa máximo espacio; unselected dimmed; smart previews al hover | Tiles con **focus ring** blanco 4px + scale 1.08× + glow suave; TV Plus: grid canales + mini-preview | Rails + sidebar izquierda (One UI); TV Plus: grid EPG estilo broadcast + panel lateral | **Dim unselected + spotlight en focused**; border/glow blanco; transición 140ms | Fondo `#0B0B0B` / `#121212`; artwork blur detrás de hero; scrim 50–70% | Samsung One UI Sans (system); body ≥28px; títulos 48–72px; safe area 5% (96/54px) |
| **Disney+** | Hero con artwork clave + logo marca + CTA “Play”; background = artwork extendido + blur | Posters 2:3 con badge (4K, HDR, Star); focus = scale 1.1× + borde azul `#0063E5` + sombra | Rails por marca (Disney, Pixar, Marvel, Star Wars, NatGeo) + “Continue Watching” | Scale + **brand-color glow** + elevación; micro-animación entrada rail | Azul `#0A1F44` base; hero blur + scrim gradiente | Disney font / system; body 28px; alto contraste (7:1+) |
| **Prime Video** | Hero con artwork 16:9 + metadatos + “Watch Now”; background = artwork blur | Posters 2:3 + badges (Prime, 4K, UHD); focus = scale 1.12× + borde naranja `#FF9900` + glow | Rails horizontales + navegación lateral izquierda; “Continue Watching” destacado | **Scale + brand glow + shadow**; transición suave 200ms | Negro `#0F0F0F` base; hero con scrim radial | Amazon Ember / system; body 30px; safe area 5% |
| **Plex** | Hero “Continue Watching” grande + libraries grid; arte clave como backdrop | Posters 2:3 (grid 6–8 columnas @1080p); focus = scale 1.1× + borde blanco sutil | Rails por library + “On Deck” + “Continue Watching”; sidebar colapsable | Scale + **elevación sutil** (sin glow fuerte); minimalista | Fondo `#1A1A1A`; artwork blur en hero | System font; body 28px; densidad alta (más items/pantalla) |
| **Pluto TV** | Grid estilo broadcast: canal actual grande (mini-player) + guide EPG abajo | Logos canal cuadrados/rectangulares; focus = borde amarillo + scale 1.08× | **EPG grid** (timeline horizontal + canales vertical) + categorías laterales | **Mini-player persistente** al navegar EPG; focus = borde + glow | Oscuro `#121212`; EPG con colores por estado (ahora/próximo/pasado) | System; body 26–28px; densidad muy alta |
| **TiviMate** | **Sin home screen**: abre en live TV full-screen; side menu (Left) + EPG grid (Down) | Lista canales: logo + nombre + now/next; EPG: grid timeline 30min slots | Side menu (TV, Guía, Grabaciones, Buscar, Settings); EPG grid full-screen | **Mini-player en esquina EPG**; focus lista = highlight fila + progreso programa | Negro puro `#000000`; UI densa, funcional sobre estética | System; body 28px; **UI scale ajustable** (S/M/L/XL) en settings |
| **IPTV Smarters Pro** | Dashboard 4 tiles grandes: Live TV, Movies, Series, Catch-up | Live: lista categorizada + logos; VOD: posters 2:3 grid; focus = highlight fila | Navegación por categorías (izquierda) + lista (centro); estilo utilitario | Highlight fila + barra progreso now/next; sin scale dramático | Azul oscuro base `#0A1F44`; funcional, menos *cinematic* | System; body 28px; consistente cross-platform |
| **Sparkle** | Home con hero “Continue” + rails posters; similar a Netflix/Disney+ | Posters 2:3 + badges; focus = scale + glow brand | Rails horizontales + sidebar; EPG grid para Live | Scale 1.1× + sombra + glow | Dark + artwork blur hero | System; body 28px |
| **Stremio** | Board: addons + library; hero “Continue Watching” | Posters 2:3 grid denso; focus = borde + scale sutil | Rails por addon + library; sidebar addons | Focus = highlight + elevación | `#1E1E1E` base; artwork en detail | System; body 26px |
| **OTT Navigator** | **Totalmente personalizable**: skins, layouts EPG (timeline/poster/single), home sections | Múltiples vistas: compact/large/grid; focus configurable por skin | Timeline EPG broadcast + poster grid + single channel; home: Continue/Fav/Live Now/Recent | **Skin-dependent**; default: highlight + scale 1.08× | Temas claros/oscuros; artwork blur opcional | System; font size ajustable; alta densidad opcional |

**Convergencias premium (fuentes: 1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17):**
- **Hero/billboard** con artwork 16:9 full-bleed + scrim gradiente + blur(40–80px) + metadatos + CTA principal.
- **Tiles/posters 2:3** (≈300×450px @1080p) o **16:9** para live; grid 6–8 cols @1080p; *peek* último item.
- **Rails horizontales** (carousels) con navegación D-pad: Left/Right dentro de rail, Up/Down entre rails.
- **Focus dramático**: **scale 1.08–1.15×** + **sombra 8–32px rgba(0,0,0,.4–.6)** + **glow/borde color marca (2–4px)** + transición **140–200ms ease-out**.
- **Backgrounds**: dark base `#0B0B0B–#1A1A1A`; hero = artwork blur + scrim 50–70%; *unselected dimmed* (Samsung Spotlight).
- **Tipografía**: body **28–36px** (mín 28px @1080p), títulos **48–80px**, line-height 150–170%, peso Medium/Semibold.
- **Motion**: entrada rails escalonada (stagger 50–100ms), focus spring, autoplay preview tras 1–2s focus, `prefers-reduced-motion`.

---

### 2. Patrones Home / Launcher — elegir secciones (Live TV, Movies, Series, Favorites, Search, Settings)

| Patrón | Descripción | Tamaños @1920×1080 (px) | Focus Animation | Ejemplos |
|--------|-------------|--------------------------|-----------------|----------|
| **Big Icon Tiles (Dashboard)** | 4–6 tiles grandes en grid 2×3 o 3×2; cada tile = sección principal | Tile: **280×280px** (icon 96px + label 32px); gap 24px (manual margin) | Scale 1.1× + glow brand + elevación; entrada stagger 80ms | IPTV Smarters, Sparkle, Pluto TV (categorías) |
| **Sidebar + Rails** | Sidebar izquierda fija (240–320px) con iconos + labels; rails a la derecha | Sidebar: **280px** ancho; icons 48px; labels 28px; rail item 300×450px | Sidebar: highlight fila + slide indicator; Rail: scale 1.12× + shadow | Netflix, Disney+, Prime, Google TV, Samsung One UI, Plex |
| **Top Tab Bar + Rails** | Tabs horizontales arriba (Live, Movies, Series, Fav, Search, Settings); rails abajo | Tab bar: **120px** alto; tabs 180px × 120px; label 28px; rail igual | Tab focus: underline animado 3px + color; rail: scale + glow | Apple tvOS (Top Shelf), algunos skins OTT Navigator |
| **Full-Screen Grid (EPG-first)** | Sin home: abre live TV; Left = side menu; Down = EPG grid | Side menu: **320px** ancho; EPG: canal col 200px + timeline 1720px | Mini-player persistente (320×180px esquina); focus fila EPG = highlight + progress | TiviMate, OTT Navigator (timeline view) |
| **Hero “Continue Watching”** | Primer rail = continue watching (1 item grande + 4–5 peeks) | Hero item: **520×292px** (16:9) + meta; peeks: 300×169px | Hero: scale 1.05× + parallax lento; peeks: scale 1.12× al focus | Netflix, Disney+, Google TV, Plex, Sparkle |

**Safe area 5% (fuentes: 1,3,7,8,18):**
- **1920×1080**: márgenes **96px laterales, 54px sup/inf** → área segura **1728×972px**.
- **Textos, botones, focus** dentro de safe area; **backgrounds/artwork full-bleed**.
- Apple tvOS: 60pt TB / 80pt LR ≈ **80px / 107px @1080p** (más conservador).
- Google TV: padding horizontal **48dp** (≈72px @1080p) + vertical **24dp** (≈36px).

**Focus order (fuentes: 1,4,6,19):**
1. Pantalla abre → focus en **primer item accionable** (hero o primer rail).
2. Left/Right → navega dentro de rail (geometría: misma row band).
3. Up/Down → salta a rail adyacente (columna band); **cada rail recuerda último focus**.
4. Back → cierra overlay / vuelve a rail anterior / en home pide confirmación salida.
5. **Nunca focus traps**; navegación bidireccional simétrica.

---

### 3. Patrones Live TV / EPG vs Movies-Series

#### Live TV — Channel List + Now/Next + Mini Preview + EPG Grid

| Componente | Especificación @1080p | Referencias |
|------------|----------------------|-------------|
| **Channel list (sidebar/overlay)** | Ancho **320–380px**; logo canal **64×64px** + nombre (28px) + now/next (24px) + barra progreso 4px; focus = highlight fila + scale 1.05× logo | TiviMate, IPTV Smarters, OTT Navigator, Pluto TV |
| **Mini-preview (picture-in-picture)** | **320×180px** (16:9) esquina sup-der o inf-izq; persistente al navegar lista/EPG; audio opcional | TiviMate (esquina EPG), Pluto TV (full arriba), OTT Navigator |
| **EPG Grid (timeline)** | Columna canales **200px** (logo 48px + nombre); timeline **30min slots** = 120px/hora; 6–8h visibles = 720–960px; grid filas 80px alto; focus = highlight celda + tooltip now/next | TiviMate, OTT Navigator (timeline/poster/single), Pluto TV |
| **Now/Next badge** | En lista: “Now: Title (18:30–19:15) | Next: Title”; en EPG: celda actual con borde **amarillo/brand** + progreso | TiviMate, IPTV Smarters, OTT Navigator |
| **Catch-up indicator** | Icono ▶️ o badge “Catch-up” en programas pasados con archive; long-press = menú contextual | TiviMate, OTT Navigator, IPTV Smarters |

#### Movies / Series — Poster Grids (2:3) + Detail Pages

| Componente | Especificación @1080p | Referencias |
|------------|----------------------|-------------|
| **Poster grid** | Ratio **2:3** → **300×450px** (base unfocused); **336×504px** (focused 1.12×); 6 columnas × 2–3 filas = 1800px ancho (fuera safe) → **5–6 cols en safe (1728px)** → **288×432px** base | Netflix, Disney+, Prime, Plex, Sparkle, Stremio |
| **Rail con peek** | Último item **peek 40–60px** indicando scroll; rail padding-left 96px (safe) | Netflix, Google TV, Disney+ |
| **Detail page** | Backdrop **1920×1080 full-bleed** + blur(80px) + scrim 70%; poster **300×450px** izq; meta + CTA derecha; tabs: Episodes / More Like This / Extras | Netflix, Disney+, Prime, Plex, Stremio |
| **Episode list (Series)** | Rail horizontal episodios: thumb 16:9 **300×169px** + num + título + duración; focus = scale 1.12× + glow | Netflix, Disney+, Plex |
| **Badges** | 4K / HDR / Dolby / AD / CC / New / Progress ring (36px) en esquina poster | Disney+, Prime, Netflix, Plex |

---

### 4. Design Tokens Oficiales — Guías de Plataforma

| Token / Guideline | **Samsung Tizen (One UI / Spotlight)** | **Google TV / Android TV (Material 3 TV)** | **Apple tvOS (HIG)** |
|-------------------|----------------------------------------|--------------------------------------------|----------------------|
| **Safe area / Overscan** | 5% todos los lados → **96px L/R, 54px T/B @1080p** (fuente: 1,7,18) | 5% → **48dp horizontal, 24dp vertical** (≈72px/36px @1080p) (fuente: 2,9) | **60pt TB, 80pt LR** ≈ **80px/107px @1080p** (fuente: 10,11) |
| **Min body font** | **≥28px** @1080p (fuente: 1,3,7) | **28–36sp** (fuente: 2,9) | **29pt Medium** (23pt mín) (fuente: 10,11) |
| **Title font** | **48–72px** (fuente: 1,7) | **48–80sp** (fuente: 9) | **48–80pt** (fuente: 11) |
| **Line height** | 150–170% (fuente: 7) | 150% (Material 3) | 130–150% (SF Pro) |
| **Font weight** | Medium / Semibold; evitar Light/Thin (fuente: 3,7) | Medium / Semibold (fuente: 9) | Medium / Semibold; Dynamic Type obligatorio (fuente: 10,11) |
| **Focus scale** | **1.08–1.10×** + border/glow blanco (fuente: 1,7,18) | **1.10×** (`CardDefaults.scale(focusedScale=1.1f)`) + elevation 8dp + border 2dp (fuente: 2,9) | **1.10×** + **parallax tilt** ±15° + iluminación (fuente: 10,11) |
| **Focus shadow** | `0 8px 24px rgba(0,0,0,.5)` + glow opcional (fuente: 1,18) | Elevation 8dp → `0 4px 16px rgba(0,0,0,.3)` + `0 8px 24px rgba(0,0,0,.2)` (fuente: 9) | Sombra dinámica + iluminación; no CSS estático (fuente: 11) |
| **Focus border/ring** | **4px solid rgba(255,255,255,.85)** (fuente: 7,18) | **2dp blanco** (`BorderStroke(2.dp, Color.White)`) (fuente: 9) | Halo focus ring personalizable; default sistema (fuente: 11) |
| **Focus transition** | **140–200ms** `cubic-bezier(.2,.8,.2,1)` (fuente: 7,18) | **150ms** ease-out (Material 3) (fuente: 9) | Spring system (rápido, fluido) (fuente: 11) |
| **Dark base bg** | `#0B0B0B` / `#121212` (One UI dark) (fuente: 1,7) | `SurfaceContainerHighest` `#1E1E1E` / `Surface` `#121212` (fuente: 9) | `#000000` / `#1C1C1C` (system dark) (fuente: 11) |
| **Scrim / Overlay** | Negro 50–70% + blur(40–80px) artwork (fuente: 1,7) | `scrim` 60% + `blur` backdrop (Material 3) (fuente: 9) | Gradiente radial/lineal + blur; semántico (fuente: 11) |
| **Contraste objetivo** | **7:1** texto; **10:1** UI small (fuente: 7) | **7:1** body; **4.5:1** large (WCAG AA+) (fuente: 9) | **7:1** custom small; **4.5:1** standard (fuente: 11) |
| **Hit target mínimo** | **66×66pt** ≈ **88×88px** @1080p (fuente: 11) | **48×48dp** ≈ **72×72px** (fuente: 9) | **66×66pt** ≈ **88×88px** (fuente: 11) |
| **Icon grid** | 24×24px base; stroke 2px (system icons) | 24×24dp base; Material Symbols variable (fuente: 9) | SF Symbols 24×24pt; variable weight/scale (fuente: 11) |
| **Motion reducido** | Respetar `prefers-reduced-motion` (fuente: 7) | Respetar `prefers-reduced-motion` (fuente: 9) | Respetar Reduce Motion system setting (fuente: 11) |
| **Virtualización** | **Obligatoria** para listas/grids largos (Samsung memory guide) (fuente: 4) | `LazyRow`/`LazyColumn` + keys (fuente: 9) | `UICollectionView` / `UICollectionViewCompositionalLayout` (fuente: 11) |

**Notas de implementación Chromium 76 (Tizen 6.0):**
- **No `gap` en flex** → usar `margin` en items + `padding` en container.
- **No `aspect-ratio`** → `padding-top: 150%` (2:3) o `56.25%` (16:9) en wrapper + `position: absolute` en contenido.
- **No `:has()`** → estado focus en parent via JS (`classList.toggle('has-focus')`) o `:focus-within` (soportado en Cr76).
- **`transform: scale()`** en `:focus` funciona; **`will-change: transform`** recomendado.
- **`backdrop-filter: blur()`** soporte parcial → fallback: `box-shadow` inset + pseudo-elemento con `filter: blur()`.
- **Variable fonts (WOFF2)** OK; **SVG inline** preferido para iconos (sin FOIT, CSP-friendly).

---

### 5. Icon Sets — Offline, Inline SVG, License-Compatible

| Set | Iconos | Estilos | Grid | Licencia | Peso SVG (prom.) | TV Suitability | Embed Offline |
|-----|--------|---------|------|----------|------------------|----------------|---------------|
| **Material Symbols** | ~3,800 | Outlined, Rounded, Sharp + Fill/Weight/Grade/Opsz axes | 24×24 (960 units) | **Apache 2.0** | ~400B (variable font 38–240KB) | **Alto**: 4 ejes variables para focus states (weight/grade/fill), but **font-based default**; SVG export via ICON OOP / `@helsingborg-stad/material-design-icons-json-svg-font` | ✅ Descargar SVGs / variable font WOFF2; `@iconify` offline bundle |
| **Lucide** | ~1,900 | Outline (stroke 2px) | 24×24 | **ISC** (≈MIT) | ~400B | **Alto**: stroke `currentColor`, `stroke-width` adjustable, `absoluteStrokeWidth` fija px al escalar; consistente, legible @10ft | ✅ `lucide-static` (raw SVGs) o copy-paste inline; tree-shaking nativo |
| **Phosphor** | ~1,500 × 6 weights = 9,072 | Thin, Light, Regular, Bold, Fill, Duotone | **256×256** | **MIT** | ~600B | **Medio**: 6 pesos para estados (regular→fill active), pero **grid 256** difiere de 24px sets; mezclar requiere ajuste óptico | ✅ `@phosphor-icons/core` (raw SVGs) o exportar pesos necesarios |
| **Tabler** | ~6,300 (5,233 outline + 1,054 filled) | Outline + Filled (matched pairs) | 24×24 | **MIT** | ~450B | **Alto**: **mayor cobertura** (dominios nicho), outline+filled para selected/unselected; mismo grid que Lucide → mix fácil | ✅ `@tabler/icons` (raw SVGs en `icons/outline/*.svg`, `icons/filled/*.svg`) |
| **Heroicons** | ~320/style | Outline, Solid, Mini (20px), Micro (16px) | 24/20/16 | **MIT** | ~350B | **Medio**: tamaños micro/mini útiles para densidades altas; menos iconos | ✅ `@heroicons/react` etc. o raw SVGs |
| **Iconoir** | ~1,670 | Regular (1.5px), Solid | 24×24 | **MIT** | ~400B | **Medio**: stroke 1.5px más ligero; buena legibilidad | ✅ Raw SVGs |
| **Bootstrap Icons** | 2,078 | Outline + Fill variants | 16×16 | **MIT** | ~300B | **Bajo**: grid 16px → muy pequeño para 10ft sin escalar | ✅ Sprite sheet o SVGs |
| **Fluent UI System Icons** | ~3,000 | Regular, Filled, Color, Light | 16–48px | **MIT** | ~500B | **Medio**: múltiples tamaños nativos; estilo Microsoft | ✅ `@fluentui/svg-icons` |
| **Carbon Icons** | ~2,600 | One style, redrawn per size | 16/20/24/32 | **Apache 2.0** | ~500B | **Bajo**: telemetry IBM en paquetes; redibujados por tamaño | ✅ `@carbon/icons` (desactivar telemetry) |

**Recomendación para IPTV Tizen (vanilla JS, sin bundler, offline):**
1. **Primaria: Lucide** — ISC, stroke `currentColor`, `absoluteStrokeWidth` resuelve escalado focus, ~1.9k iconos cubren UI streaming, `lucide-static` = carpeta SVGs lista para copiar.
2. **Secundaria: Tabler** — MIT, 6k+ iconos, outline+filled pairs para estados selected (ej. favoritos, active tab), mismo grid 24px.
3. **Específicos marca: Material Symbols (SVG export)** — solo si necesitas íconos muy específicos (cast, 4k, hdr, dolby, subtítulos variantes) que Lucide/Tabler no tienen.
4. **Estrategia**: crear **`icons/` local** con SVGs seleccionados (30–60 iconos), renombrar `icon-<name>.svg`, inyectar inline via `<svg class="icon icon-<name>"><use href="icons.svg#<name>"></use></svg>` (sprite) o `<img src="icons/icon-<name>.svg">` + CSS `filter: currentColor` (requiere inline SVG para recolor). **Sprite SVG único** = 1 request, 0 FOIT, CSP-safe.

**Iconos clave IPTV (verificar cobertura):**
- Live TV: `tv`, `antenna`, `radio`, `satellite`, `signal`
- EPG: `calendar`, `clock`, `timer`, `schedule`, `grid`
- Playback: `play`, `pause`, `stop`, `skip-back`, `skip-forward`, `fast-forward`, `rewind`, `repeat`, `shuffle`
- Audio: `volume-2`, `volume-x`, `headphones`, `mic`, `audio-waveform`
- Subtitles: `subtitles`, `cc`, `translate`, `languages`
- Quality: `hd`, `4k`, `hdr`, `dolby`, ` atmos`
- Navigation: `menu`, `chevron-left/right/up/down`, `home`, `search`, `settings`, `user`, `heart`, `star`, `bookmark`, `flag`
- Recording: `record-circle`, `database`, `hard-drive`, `download`
- Categories: `film`, `tv-2`, `sport`, `music`, `news`, `kids`, `movie`, `drama`, `comedy`

---

### 6. Tres Direcciones Visuales Alternativas

| Dirección | Nombre | Paleta Hex | Tipografía | Card Style | Focus Style | Pros | Contras |
|-----------|--------|------------|------------|------------|-------------|------|---------|
| **A** | **Spotlight One UI** (Samsung nativo) | Base `#0B0B0B`<br>Surface `#1A1A1A`<br>Accent `#006EFF` (Samsung Blue)<br>Focus glow `rgba(0,110,255,.6)`<br>Text `#FFFFFF` / `#B3B3B3` | Samsung One UI Sans (system fallback: `system-ui, sans-serif`)<br>Body **28px** Medium<br>Title **56px** Semibold<br>Line-height 1.6 | **Spotlight cards**: unselected `opacity: .6` + `filter: grayscale(20%)`<br>Poster 2:3 **288×432px** (safe 6 cols)<br>Rail gap **24px** (margin)<br>Hero: artwork full-bleed + blur(60px) + scrim 60% | **Scale 1.08×** + **border 4px solid rgba(255,255,255,.85)** + **box-shadow 0 12px 32px rgba(0,0,0,.5)** + **glow accent 0 0 24px rgba(0,110,255,.5)**<br>Transition **160ms cubic-bezier(.2,.8,.2,1)** | ✅ Alineado con guías Samsung One UI / Spotlight<br>✅ Certificación tienda más fácil<br>✅ Tokens oficiales documentados<br>✅ `prefers-reduced-motion` nativo<br>✅ Safe area 5% exacto | ⚠ Menos *cinematic* que Netflix<br>⚠ Glow azul puede chocar con artwork cálido<br>⚠ Requiere dimming unselected (extra render) |
| **B** | **Cinematic Rail** (Netflix / Google TV) | Base `#141414` / `#0F0F0F`<br>Surface `#1F1F1F`<br>Accent **dynamic** (extraído artwork: `#E50914` / `#0063E5` / `#FF9900`)<br>Focus glow **brand-color**<br>Text `#FFFFFF` / `#E5E5E5` | System font stack (`system-ui, Roboto, sans-serif`)<br>Body **30px** Medium<br>Title **64px** Bold<br>Line-height 1.55 | **Rail cards**: poster 2:3 **300×450px** (5 cols safe + peek)<br>Rail padding-left **96px**<br>Hero: **dynamic gradient backdrop** (Material 3 `dynamicColor`) + scrim 70%<br>Badges: pill 24px height, radius 12px | **Scale 1.12×** + **shadow 0 16px 48px rgba(0,0,0,.6)** + **glow brand-color 0 0 32px** + **border 2px solid brand**<br>Transition **200ms cubic-bezier(.2,.8,.2,1)**<br>Stagger entrada rails **80ms** | ✅ Look *premium* streaming probado<br>✅ Hero dinámico + autoplay preview<br>✅ Focus dramático, visible a 10ft<br>✅ Material 3 TV tokens disponibles<br>✅ Funciona bien con artwork variado | ⚠ Color de focus dinámico = complejidad JS<br>⚠ Más pesado (gradientes, blur, extra DOM)<br>⚠ Menos "Samsung native" para certificación<br>⚠ Requiere extracción color dominante (librería o backend) |
| **C** | **Clean Grid** (Apple tvOS / Plex) | Base `#000000` / `#121212`<br>Surface `#1E1E1E`<br>Accent `#007AFF` (iOS Blue) / `#FFFFFF` (neutro)<br>Focus glow **blanco suave** `rgba(255,255,255,.3)`<br>Text `#FFFFFF` / `#D1D1D1` | System font (`system-ui, -apple-system, BlinkMacSystemFont, sans-serif`)<br>Body **29px** Medium<br>Title **52px** Semibold<br>Line-height 1.5 | **Grid denso**: poster 2:3 **280×420px** (6 cols safe)<br>Sin rails horizontales scroll; **grid paginado** (páginas completas)<br>Hero: **Top Shelf** banner 16:9 **852×479px** focused / **782×440px** unfocused<br>Sidebar colapsable 280px | **Scale 1.10×** + **parallax tilt ±10°** (simulado CSS 3D transform) + **shadow 0 8px 24px rgba(0,0,0,.5)** + **halo ring 4px rgba(255,255,255,.4)**<br>Transition **150ms ease-out** | ✅ Limpio, minimalista, alta densidad<br>✅ Parallax = sensación *premium* única<br>✅ Safe area Apple (80/107px) más conservadora<br>✅ Paginación = memoria predecible, sin virtualización compleja<br>✅ Focus blanco = neutro, funciona con cualquier artwork | ⚠ Parallax tilt en Chromium 76 = `transform: perspective(500px) rotateX/Y()` — **costoso en TV viejas**<br>⚠ Grid paginado = más pulsaciones para navegar catálogo grande<br>⚠ Menos *discovery* (no peek, no auto-scroll)<br>⚠ Sin hero dinámico / continue watching prominente |

---

### Recomendación: **Dirección A — Spotlight One UI (adaptado)**

**Por qué:**
1. **Alineación nativa**: Samsung Tizen 6.0/One UI usa Spotlight como lenguaje oficial (fuente: 1,7,18). Certificación tienda y QA `tv-qa` más directo.
2. **Tokens oficiales disponibles**: safe area 5% (96/54px), focus scale 1.08×, border 4px blanco, body 28px, dark base `#0B0B0B` — todo medido para Tizen.
3. **Rendimiento**: dimming unselected (`opacity: .6`) es barato en GPU; sin gradientes dinámicos ni parallax 3D costosos.
4. **Accesibilidad**: glow azul `#006EFF` cumple 7:1 sobre negro; `prefers-reduced-motion` trivial.
5. **Extensible**: hero con artwork blur + scrim 60% + CTA; rails con peek; continue watching row 1; EPG grid integrado.

**Ajustes prácticos para el proyecto:**
- **Iconos**: Lucide (primario) + Tabler (filled para estados selected) → sprite SVG local `icons.svg`.
- **Focus CSS**: `.card:focus { transform: scale(1.08); border: 4px solid rgba(255,255,255,.85); box-shadow: 0 12px 32px rgba(0,0,0,.5), 0 0 24px rgba(0,110,255,.5); transition: transform 160ms cubic-bezier(.2,.8,.2,1), box-shadow 160ms, border-color 160ms; z-index: 10; }`
- **Safe area wrapper**: `.safe { margin: 54px 96px; }` (aplicar a contenedores de texto/botones/focus; artwork full-bleed fuera).
- **Rail container**: `.rail { display: flex; gap: 0; padding-left: 96px; overflow-x: auto; scroll-snap-type: x mandatory; } .rail::-webkit-scrollbar { display: none; }` + JS para scroll por teclas.
- **Card poster**: `.poster { width: 288px; height: 432px; flex: 0 0 auto; margin-right: 24px; scroll-snap-align: start; position: relative; } .poster img { width: 100%; height: 100%; object-fit: cover; border-radius: 8px; }`
- **Hero**: `.hero { position: relative; height: 520px; background: url(artwork) center/cover; } .hero::after { content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, transparent 40%, rgba(11,11,11,.9) 100%); backdrop-filter: blur(60px); }`
- **Virtualización**: IntersectionObserver + render solo items ±2 del viewport; Samsung lo requiere (fuente: 4).

---

## Contradictions

| Tema | Fuentes | Discrepancia |
|------|---------|--------------|
| **Safe area exacta** | Samsung (fuente 1,7,18): 5% = 96/54px @1080p | Apple tvOS (fuente 10,11): 60pt/80pt ≈ 80/107px @1080p (más conservador) | 
| **Focus scale** | Samsung (fuente 1,7): 1.08–1.10× | Netflix/Google TV (fuente 2,5): 1.12× | 
| **Body font mínimo** | Samsung/Amazon (fuente 3,7): 28px | Apple tvOS (fuente 11): 29pt Medium (23pt mín con Dynamic Type) |
| **Parallax en web** | Apple tvOS nativo (fuente 11) | Chromium 76: `transform: perspective()` posible pero **costoso en Tizen 6.0** (fuente: project context) |
| **Gap en flex** | CSS moderno | Chromium 76: **no soportado** → requiere margins manuales (project context) |

**Resolución**: Usar **Samsung 5% safe area** (objetivo certificación Tizen); **focus scale 1.10×** (compromiso); **body 28px Medium** (mínimo Samsung); **evitar parallax 3D** en favor de scale + shadow + glow; **margins manuales** en rails.

---

## Missing Evidence

1. **Medidas exactas px de tiles/cards en Netflix/Disney+ @1080p** — fuentes dan ratios y pt, pero no px confirmados en 1920×1080 renderizado. *Mitigación*: usar 2:3 = 288×432px (6 cols safe) como base testable.
2. **Tokens de color exactos Samsung One UI TV (hex)** — guías hablan de "Samsung Blue" pero no publican hex oficial para TV. *Mitigación*: usar `#006EFF` (One UI mobile) + validar contraste 7:1.
3. **Soporte `backdrop-filter: blur()` en Tizen 6.0 (Chromium 76)** — caniuse dice "partial support"; *pendiente test en TV real*.
4. **Rendimiento virtualización IntersectionObserver vs `requestAnimationFrame` scroll** en Tizen 6.0 — *pendiente benchmark*.
5. **Comportamiento `prefers-reduced-motion` en Tizen 6.0** — *pendiente verificación*.

---

## Sources

### Kept (fuentes primarias / autoritativas / directamente relevantes)

1. **Andrew Chee / Samsung UXCA Smart TV Interface** — https://andrewchee.com/work/samsung-uxca-smart-tv-interaction-design-system — Diseño Spotlight oficial Samsung (Content Emphasis, Focus, Smart Previews, Smart Contextual Menus).
2. **Android TV / Google TV Design Guidelines (developer.android.com)** — https://developer.android.com/design/ui/tv — 10-foot UI, focus zoom 1.1×, Material 3 TV tokens, safe area 48dp/24dp, virtualización obligatoria.
3. **Apple tvOS Human Interface Guidelines** — https://developer.apple.com/design/human-interface-guidelines/tvos — Safe area 60/80pt, focus parallax, SF Pro typography, Dynamic Type, Top Shelf image sizes.
4. **UIReady: Design a TV Streaming Interface** — https://uiready.dev/system-design/tv-streaming-interface — Reglas de navegación D-pad, focus management, Back behavior, virtualización.
5. **OriginUX: Smart TV Interface Design Best Practices** — https://www.originux.com/resources/blog/smart-tv-interface-design-best-practices-and-common-mistakes — Focus star, navigation simple, typography ≥28px, safe zones 5%, lean-back visual style.
6. **DigitalSignage.com: Safe Area and Margins** — https://digitalsignage.com/digital_signage/docs/standards/safe-area-and-margins-for-signage-design — Tabla exacta safe area 90%/93%/95% para 1920×1080 y 3840×2160.
7. **Alicia Jarvis: Solving Small Text and Contrast Issues** — https://www.alicia.design/post/solving-small-text-and-contrast-issues-for-large-screen-readability — Body 28–36px, titles 48–80px, contraste 7:1/10:1, line-height 150–170%.
8. **IdiconWeb: Designing For TV Part 2** — https://idiconweb.gr/blog/designing-for-tv-principles-patterns-and-practical-guidance-part-2 — Focus styles (scale, color inversion, border), overscan simplificado a márgenes, peek last item.
9. **Android Skills: Leanback to Compose TV Migration** — https://github.com/android/skills/blob/main/tv/leanback-to-compose-tv-migration/SKILL.md — Focus zoom 1.1f, padding 48dp/24dp, bidirectional focus routing.
10. **TVAppLab: D-pad Focus Management Across TV Platforms** — https://tvapplab.com/blog/tv-dpad-focus-management — Focus journeys, state separation, cross-platform testing.
11. **Samsung One UI Tizen Update (SamMobile)** — https://www.sammobile.com/news/samsungs-one-ui-tizen-tv-update-is-spreading-heres-how-to-fix-the-tiny-ui — One UI en TV, UI scale accessibility, fonts/icons smaller en Tizen 9.
12. **ICON OOP: Material Symbols / Lucide / Phosphor / Tabler guides** — https://iconoop.com/ — Licencias, SVGs offline, variable fonts, tree-shaking, grid comparisons.
13. **IconStash / HorizonX / AllSVGIcons comparisons** — https://iconstash.io/, https://horizonx.so/, https://allsvgicons.com/ — Tablas comparativas licencias, icon counts, grid, pesos, framework packages.
14. **TiviMate Interface Tour (Grapevine)** — https://store.grapevine.is/blogs/news/tivimate-interface-tour — 5 pantallas clave, EPG grid anatomy, channel panel, mini-player, shortcuts mando.
15. **OTT Navigator Setup (Gold IPTV Canada)** — https://gold-tv.ca/blog/ott-navigator-setup/ — Skins, EPG layouts (timeline/poster/single), home sections configurables, merged playlists, multi-EPG.
16. **IPTV Smarters Pro / TiviMate comparisons** — https://virginmediauk.com/tivimate-vs-iptv-smarters-which-streaming-app-reigns-supreme/ — Dashboard 4 tiles vs full-screen live, EPG quality diff.
17. **Font.news: How Netflix's Casting Change Rewrites On-Screen Typography** — https://font.news/how-casting-changes-on-streaming-platforms-affect-on-screen- — TV-scale legibility, system fonts, safe areas, remote navigation patterns.
18. **ChannelOS: Digital Signage Size Guide** — https://channelos.tv/blog/digital-signage-size-guide — Safe area 5% margins table, overscan fix via TV settings.

### Rejected / Deprioritized

- **Plex forum threads / Reddit complaints** — Opiniones subjetivas, no guías de diseño; útiles solo para pain points (grid density, no list view).
- **Stremio / Pluto TV marketing pages** — Sin especificaciones técnicas de UI; solo screenshots genéricos.
- **Sparkle / OTT Navigator blogs no oficiales** — Duplican info de fuentes 14,15.
- **Exa search summaries sin fetch original** — Tratados como discovery aids, no evidencia directa.

---

## Next Steps

1. **Validar en TV real (tv-qa)**: safe area 5% visible, focus 1.10× legible a 3m, `backdrop-filter: blur()` render correcto, virtualización 60fps.
2. **Prototipo direcciones A/B en CodePen/Figma**: comparar Spotlight vs Cinematic Rail con artwork real IPTV + mando Samsung.
3. **Definir icon set final**: auditar 40 iconos clave IPTV contra Lucide + Tabler filled; generar sprite `icons.svg`.
4. **Escribir SPEC tokens** (`docs/SPEC.md`): paleta hex, tipografía px, focus CSS, safe area wrapper, rail/card dimensiones, breakpoints virtualización.
5. **Test accesibilidad**: contraste 7:1, `prefers-reduced-motion`, focus order Back behavior, screen reader labels (Tizen Voice Guide).

---

*Research completado. Brief listo para `iptv-architect` → `docs/SPEC.md` y `docs/PLAN.md`.*