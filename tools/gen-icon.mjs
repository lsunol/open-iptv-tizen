#!/usr/bin/env node
/* Genera app/icon.png (icono del lanzador de la TV) con la marca Open IPTV, sin dependencias: rasteriza un SVG con
 * Chrome/Chromium en modo headless (el mismo que usan los e2e).
 *   node tools/gen-icon.mjs [--chrome-path <chrome.exe>]
 * Samsung documenta 512x423 px, pero el lanzador de la QN95A (2021) dibuja el icono en un recuadro cuadrado y estiraba el 512x423 en vertical: se usa 512x512. Fondo navy #0F1A2B a sangre (sin transparencias: el lanzador las pinta de forma
 * imprevisible) y la marca centrada a la misma escala que el icono Android (lienzo 108, zona visible 72).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BRAND_MARK } from './gen-sprite.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'app', 'icon.png');
const sz = process.argv.indexOf('--size');
const [W, H] = (sz > 0 ? process.argv[sz + 1] : '512x512').split('x').map(Number);

function findChrome() {
  const i = process.argv.indexOf('--chrome-path');
  if (i > 0) return process.argv[i + 1];
  const c = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    resolve(ROOT, 'tools', '.cache', 'chromium-76', 'chrome-win', 'chrome.exe')
  ];
  return c.find((p) => existsSync(p));
}

// Zona visible 72x72 centrada en (54,54), ajustada al formato del lienzo (512x512 por defecto).
const vh = 72, vw = vh * W / H, vx = 54 - vw / 2, vy = 18;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${vx.toFixed(3)} ${vy} ${vw.toFixed(3)} ${vh}">` +
  `<rect x="${vx.toFixed(3)}" y="${vy}" width="${vw.toFixed(3)}" height="${vh}" fill="#0F1A2B"/>${BRAND_MARK}</svg>`;
const html = `<!DOCTYPE html><html><head><style>html,body{margin:0;padding:0;background:#0F1A2B;overflow:hidden}svg{display:block}</style></head><body>${svg}</body></html>`;

const chrome = findChrome();
if (!chrome) { console.error('No se encontró Chrome; usa --chrome-path'); process.exit(1); }
const tmp = mkdtempSync(join(tmpdir(), 'iptv-icon-'));
const page = join(tmp, 'icon.html');
writeFileSync(page, html);
const r = spawnSync(chrome, ['--headless', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
  `--window-size=${W},${H}`, `--user-data-dir=${join(tmp, 'profile')}`, `--screenshot=${OUT}`, pathToFileURL(page).href],
{ stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 });
rmSync(tmp, { recursive: true, force: true });
if (!existsSync(OUT)) { console.error('Chrome no generó la captura: ' + String(r.stderr || '').slice(0, 400)); process.exit(1); }
const b = readFileSync(OUT);
const w = b.readUInt32BE(16), h = b.readUInt32BE(20);
if (w !== W || h !== H) { console.error(`tamaño inesperado ${w}x${h} (esperado ${W}x${H})`); process.exit(1); }
console.log(`icono generado: ${OUT} (${w}x${h}, ${b.length} bytes)`);
