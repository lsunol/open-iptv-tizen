#!/usr/bin/env node
/* Regenera el sprite SVG inline de app/index.html (entre <!-- sprite:start --> y <!-- sprite:end -->)
 * a partir de app/img/icons/*.svg (Lucide, ISC; ver app/img/LICENSES.txt).
 * Uso: node tools/gen-sprite.mjs        (sin dependencias)
 * El sprite va inline (no <use href="sprite.svg#x">: los <use> externos se bloquean en file://) y con width/height 0,
 * NO display:none (los degradados referenciados desde <use> dejarían de resolverse).
 */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ICONS = resolve(ROOT, 'app/img/icons');
const INDEX = resolve(ROOT, 'app/index.html');

// Fondo navy redondeado + marca (coordenadas del lienzo adaptativo de 108 de la app Android).
export const BRAND_MARK = '<g transform="translate(54 54) scale(0.72) translate(-57 -52.2)" fill="none">' +
  '<path d="M28 24V64Q28 76 40 76H53" stroke="#F8FAFD" stroke-width="9"/>' +
  '<path d="M40 30H74Q86 30 86 42V64Q86 76 74 76H58.5" stroke="#0F1A2B" stroke-width="14" stroke-linejoin="round"/>' +
  '<path d="M40 30H74Q86 30 86 42V64Q86 76 74 76H58.5" stroke="#3B82F6" stroke-width="9" stroke-linejoin="round"/>' +
  '<path d="M51 46Q51 42 54.5 44L66 51.2Q69 53 66 54.8L54.5 62Q51 64 51 60Z" fill="#F8FAFD"/></g>';
export const BRAND_SVG_INNER = '<rect x="18" y="18" width="72" height="72" rx="16" fill="#0F1A2B"/>' + BRAND_MARK;

export function buildSprite() {
  const names = readdirSync(ICONS).filter((f) => f.endsWith('.svg')).map((f) => f.replace(/\.svg$/, '')).sort();
  let s = '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>\n';
  for (const n of names) {
    const src = readFileSync(resolve(ICONS, n + '.svg'), 'utf8');
    const inner = src.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/\s+/g, ' ').trim();
    s += `<symbol id="i-${n}" viewBox="0 0 24 24">${inner}</symbol>\n`;
  }
  // Marca Open IPTV (concepto B «Pantalla»; my-iptv-player/design/brand/open-iptv-icon-rounded.svg). La misma
  // geometría genera el icono del lanzador (tools/gen-icon.mjs).
  s += '<symbol id="i-brand" viewBox="18 18 72 72">' + BRAND_SVG_INNER + '</symbol>\n';
  s += '</defs></svg>';
  return s;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const html = readFileSync(INDEX, 'utf8');
  const re = /<!-- sprite:start -->[\s\S]*?<!-- sprite:end -->/;
  if (!re.test(html)) { console.error('faltan los marcadores sprite:start/end en app/index.html'); process.exit(1); }
  writeFileSync(INDEX, html.replace(re, () => '<!-- sprite:start -->\n' + buildSprite() + '\n<!-- sprite:end -->'));
  console.log('sprite regenerado');
}
