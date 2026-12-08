# UX v3 "Denso" — minimalista, proporcionada, rápida

Sustituye a v2 ("Spotlight Noche"). Prototipo: `docs/ux/v3/app.css` (reemplaza `app/css/app.css`, mismas clases).
Capturas reales 1920×1080 (mock + CSS inyectado): `docs/ux/shots/v3-{inicio,inicio-sin-continuar,inicio-foco-peliculas,directo,peliculas,reproductor,fuentes}.png`
(reproducir con `node docs/ux/capture-v3.mjs`, CDP 9334; trabaja sobre una copia temporal, no toca `app/`).

## Tokens
| | Valor |
|---|---|
| Letra | cuerpo/nombres **24 px**, base 22, secundarios **18–20**, títulos 28–32, minúsculo (kbar, badges) 16 · fuente `SamsungOne, Samsung Sharp Sans, Tizen Sans, Roboto, sans-serif` |
| Filas | canal/grupo **56 px de paso** (50 + 6) · fila de menú 60 · fuente 68 · botón 52 · input 52 · modal botones 52 |
| Espaciado | 8/16/24/32 · safe area 96×54 (5 %) · hueco entre columnas 24 |
| Radios | 6 (filas/logos), 8 (botones, inputs, pósters), 12 (tarjetas/paneles) |
| Paleta | fondo **sólido** `#0a0e14`; superficies `#10161f #161e2a #1e2837 #2b384c`; texto `#f2f5f9 / #b4c0ce / #8593a6`; acento `#3da5ff` (tinta `#04162b`); ok `#4fd39a`, error `#ff7a6b`, live `#e5384a`. Los degradados solo en iconos pequeños (52 px) y logos |
| Foco | **Filas**: fondo sólido de acento + texto oscuro (cero sombra). **Tarjetas/botones/pósters/inputs**: anillo `box-shadow: 0 0 0 3px #fff` (sin blur) + fondo más claro. **Teselas de Inicio**: lo mismo + `transform: scale(1.03)` con `will-change: transform` (solo 4 nodos). Grupo activo sin foco: barra izquierda de acento 4 px |

## Reglas de rendimiento (aplicadas en el CSS)
Sin `radial-gradient`/`linear-gradient` a pantalla completa (`.amb`, `.tile-art/glow/wm` → `display:none`); sin sombras con blur; sin `transition` en filas;
overlay del reproductor = `rgba` plano (antes degradado 216 px); modales/toasts sin sombra grande; el foco nunca cambia opacidad ni filtros.

## Layout por pantalla (1920×1080)
- **Inicio**: cabecera 48 px (marca 28, fuente activa 20, reloj 28) · bloque centrado verticalmente: héroe "Seguir viendo" 104 px (logo 80×56, título 32, botón play 56) y **4 teselas 414×176** (icono 52, etiqueta 30, subtítulo 20) · kbar 18 px. (Antes: héroe 220 + teselas 414×510.)
- **Directo**: título 30 + búsqueda 44 px en la cabecera; columnas **grupos 320 · canales 836 · vista previa 524**. **16 filas** visibles (antes 10): nº 20 px · logo 64×38 · nombre 24 px · grupo 18 px (en búsqueda). Un nombre de ~50 caracteres cabe sin elipsis (≈640 px útiles). Vista previa compacta (alto = contenido): pantalla/logo 190 px, nombre 28, chips 18, CTA 48.
- **Películas**: grupos 300 + **rejilla 8 × 3 = 24 pósters** (antes 10) de 156×234, título 20 px a 2 líneas (`-webkit-line-clamp`); foco = anillo blanco + título en negrita/blanco.
- **Reproductor**: banda inferior 168 px plana: logo 88×64, nº de canal + nombre 32, línea 2 a 20, barra VOD 8 px; carga/errores centrados con textos 22–32.
- **Fuentes/formularios**: lista 860 px con filas de 68, panel de detalle 560 px (nombre 30, resto 20), inputs 52, etiquetas 20, botones 52. Modal 640 px, toast 22 px.

## Cambios de JS/DOM necesarios (el CSS solo no basta: filas y posiciones son inline)
1. `screen-section.js` L14: `VISIBLE = 16, ROW_H = 56, COLS = 8, POSTER_ROWS = 3, POSTER_ROW_H = 292, POSTER_COL_W = 172`. Skeletons (L113-141): anchos 420/720 → 320/836 y pósters 248×372 → 156×234.
2. **Debounce de la vista previa (~150 ms)** en `onActiveCh`: `updatePreview` solo si no hay otra pulsación en 150 ms (`clearTimeout/setTimeout`); `updatePos()` es barato y puede ir sin debounce. No reconstruye DOM (ya usa `textContent`), pero `logoLib.paint` crea `<img>`: evitar repintar si es el mismo canal.
3. `screen-home.js`: eliminar los 5 `<i class="amb …">` y el listener `focusin` → `data-tint` (código muerto con v3; ahorra DOM y un cambio de estilo por pulsación). Quitar `tile-art/glow/wm` del DOM de la tesela (hoy ocultos por CSS).
4. `vgrid.js`/`vlist.js`: sin cambios. Opcional: `-webkit-transform` con `translateZ(0)` en `.pgrid` ya lo da la transición de transform.
5. Datos: `row-hint` en canales solo en búsqueda (ya es así). Sin DOM nuevo adicional.

## Verificación hecha
Capturas 1920×1080 revisadas (2 iteraciones: recorte de la 4.ª fila de pósters corregido, subtítulos de tesela en peso 400, héroe más bajo). Directo: 16 filas, nombres de 37 car. enteros con ~250 px libres. No medido en TV (apagada): validar latencia de tecla tras aplicar 1–3.
