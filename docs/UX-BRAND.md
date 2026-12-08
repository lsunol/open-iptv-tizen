# Marca Open IPTV en la app Tizen (icono + look & feel)

Fuente de la marca: repo hermano `my-iptv-player` (solo lectura) — `design/brand/open-iptv-icon-*.svg`
(concepto B «Pantalla»), `design/README.md` y `app/src/main/java/dev/lluissunol/iptv/ui/theme/Theme.kt`.

## Icono del lanzador

**Por qué se veía un icono genérico/raro:** `app/icon.png` era el icono por defecto de la plantilla del Tizen SDK
(molinillo azul sobre círculo gris), de **117×117 px** con transparencia. La TV lo escalaba a su tesela (Samsung TV
pide **512×423 px PNG**) y lo pintaba borroso y con las esquinas transparentes sobre el fondo del lanzador.

**Corrección:**
- `app/icon.png` 512×512 (cuadrado), RGB sin transparencia, fondo navy `#0F1A2B` a sangre y la marca centrada a la misma
  escala que el icono Android. Lo genera `node tools/gen-icon.mjs` (Chrome headless, sin dependencias) a partir de la
  misma geometría que el sprite (`BRAND_MARK` en `tools/gen-sprite.mjs`).
- `config.xml`: `<name>Open IPTV</name>` (antes "IPTV") y `version` 1.0.0 → **1.1.0**: el lanzador cachea icono y
  nombre por paquete/versión; subir versión fuerza a releerlos al reinstalar.
- Si tras instalar la TV sigue mostrando el icono viejo: desinstalar la app (Apps › mantener OK sobre el icono ›
  Eliminar, o con el comando de desinstalación del CLI, ver `tizen-sdk --help`) y volver a instalar; en último caso apagar/encender la TV
  (desenchufar 30 s limpia la caché del lanzador). ⚠️ No verificado en la TV (estaba apagada).

## Look & feel (propuesta aplicada)

Se mantiene el diseño v3 denso (docs/UX-V3.md: misma rejilla, tamaños, foco = anillo blanco 3 px sin blur, sin
efectos caros); solo cambian variables de color/radio y la marca, así que el coste de render es el mismo.

| Token TV (`app/css/app.css`) | Antes | Ahora (móvil) |
|---|---|---|
| `--bg-0…--bg-4` | `#0a0e14 … #2b384c` | `#070b12` background · `#0b111c` · `#101827` · `#16202f` · `#24324a` (surfaceContainer*) |
| `--tx-1/2/3` | `#f2f5f9 #b4c0ce #8593a6` | `#f1f5f9` onSurface · `#cbd5e1` · `#94a3b8` onSurfaceVariant |
| `--ac` (acento, fila enfocada, botón primario) | azul `#3da5ff` | menta `#5eead4` (primary), tinta `#042f2e` (onPrimary), `--ac-dim #115e59` (primaryContainer) |
| `--er` | `#ff7a6b` | `#f87171` (error) |
| Teselas VOD / Series / Fuentes | azul-violeta / turquesa-azul / gris azulado | violeta `#a78bfa→#6d28d9` (secondary) / menta `#2dd4bf→#0f766e` / slate |
| Radios `--r-s/m/l` | 6 / 8 / 12 px | 8 / 10 / 16 px (Shapes extraSmall/small/medium) |
| Cabecera de Inicio | ▶ en degradado + "IPTV Tyzen" | marca Open IPTV (navy + L blanca + pantalla azul + ▶) + "Open IPTV" |

Tipografía: la TV conserva la fuente del sistema (SamsungOne/Tizen Sans); el móvil usa la de Material (Roboto) con
títulos SemiBold — en TV se mantiene 700 por legibilidad a 3 m.

Capturas de escritorio (Chrome, 1920×1080): `docs/qa/brand-*.png` (ignoradas por git). En la TV: pendiente (tv-qa).
