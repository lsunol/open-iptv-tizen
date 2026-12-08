#!/usr/bin/env node
/**
 * tools/tv-seed.mjs — precarga en la app (TV o Chrome) las fuentes reales de .env.local vía CDP + localStorage.
 *   node tools/tv-seed.mjs [--port 9222] [--host localhost] [--dry-run]
 * Requiere el CDP abierto (TV: sdb shell 0 debug <appId> + sdb forward tcp:9222 tcp:<puerto>).
 * Nunca imprime URLs ni credenciales: solo nombres y tipos.
 * Al terminar RELANZA la app en modo normal (el modo debug/RWI hace la app mucho más lenta en la TV).
 * --keep-debug para dejarla en debug (p.ej. si vas a seguir usando CDP).
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CdpClient } from './cdp.mjs';
import { spawnSync } from 'node:child_process';
import { tvTarget } from './lib/env.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENV = resolve(ROOT, '.env.local');

function readEnv() {
  if (!existsSync(ENV)) throw new Error('.env.local no existe (copia .env.local.example)');
  const out = {};
  for (const line of readFileSync(ENV, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 9222)), host = opt('--host', 'localhost');

const env = readEnv();
const sources = [];
if (env.IPTV_M3U_URL) sources.push({ id: 's_seed_m3u', type: 'm3u', name: env.IPTV_M3U_NAME || 'M3U', url: env.IPTV_M3U_URL });
if (env.IPTV_XTREAM_SERVER && env.IPTV_XTREAM_USERNAME) sources.push({
  id: 's_seed_xtream', type: 'xtream', name: env.IPTV_XTREAM_NAME || 'Xtream',
  server: env.IPTV_XTREAM_SERVER.replace(/\/+$/, ''), username: env.IPTV_XTREAM_USERNAME, password: env.IPTV_XTREAM_PASSWORD || '',
});
if (!sources.length) { console.error('No hay fuentes en .env.local'); process.exit(1); }
const state = { sources, activeId: (sources.find((s) => s.type === 'xtream') || sources[0]).id };
console.error('[tv-seed] fuentes: ' + sources.map((s) => `${s.name} (${s.type})`).join(', ') + ` · activa: ${state.activeId}`);
if (args.includes('--dry-run')) process.exit(0);

let wsUrl;
try { wsUrl = (await (await fetch(`http://${host}:${port}/json/version`)).json()).webSocketDebuggerUrl; } catch { /* TV */ }
if (!wsUrl) wsUrl = (await (await fetch(`http://${host}:${port}/json`)).json()).find((t) => t.type === 'page').webSocketDebuggerUrl;
const client = new CdpClient(wsUrl);
await client.connect();
const expr = `(function(s){localStorage.setItem('iptv.v1.schema','1');localStorage.setItem('iptv.v1.sources',s);` +
  `setTimeout(function(){location.reload();},100);return JSON.parse(s).sources.length;})(${JSON.stringify(JSON.stringify(state))})`;
try {
  const n = await client.eval(expr);
  console.log(JSON.stringify({ ok: true, sources: n }));
} catch (e) {
  // En la TV la conexión de página puede no exponer Target.*: evalúa directamente sobre el WS de la página.
  console.error('[tv-seed] ' + e.message);
  process.exitCode = 1;
} finally { client.close(); }
if (!process.exitCode && !args.includes('--keep-debug') && host === 'localhost') {
  await new Promise((r) => setTimeout(r, 1500)); // deja que localStorage se persista
  const SDB = process.env.TIZEN_SDB || resolve(process.env.USERPROFILE || process.env.HOME || '', 'tizen-sdk/tools/sdb.exe');
  const serial = opt('--serial', null) || tvTarget().serial, appId = opt('--app-id', 'IptvTyzen0.IptvTyzen');
  spawnSync(SDB, ['-s', serial, 'shell', '0', 'kill', appId.split('.')[0]], { encoding: 'utf8', timeout: 30000 });
  const r = spawnSync(SDB, ['-s', serial, 'shell', '0', 'was_execute', appId], { encoding: 'utf8', timeout: 30000 });
  console.error('[tv-seed] app relanzada en modo normal' + (r.status === 0 ? '' : ' (revisa: ' + (r.stderr || r.stdout || '').trim() + ')'));
}
setTimeout(() => process.exit(process.exitCode || 0), 200);
