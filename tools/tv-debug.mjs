#!/usr/bin/env node
/**
 * tools/tv-debug.mjs — relanza la app en modo debug en la TV y deja el CDP (RWI) en http://127.0.0.1:<port>/json.
 *
 *   node tools/tv-debug.mjs [--app-id IptvTyzen0.IptvTyzen] [--serial <TV_IP>:<TV_SDB_PORT>] [--port 9222]
 *
 * The TV address comes from TV_IP / TV_SDB_PORT (environment or .env.local); --serial overrides it.
 *
 * Hace a mano lo que `tizen-sdk webapp-debug` no consigue en esta TV (no reconoce la app como wgt):
 *   sdb connect → sdb shell 0 kill <pkg> → sdb shell 0 debug <appId>  ("... port: NNNNN")
 *   → sdb forward tcp:<port> tcp:NNNNN → GET /json
 * Después: node tools/cdp.mjs eval "document.title" | press ArrowDown | console
 * Limitación conocida: Page.captureScreenshot hace timeout en la QN95A (no hay capturas por CDP).
 */
import { spawnSync, spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { tvTarget } from './lib/env.mjs';

const SDB = process.env.TIZEN_SDB || resolve(process.env.USERPROFILE || process.env.HOME || '', 'tizen-sdk/tools/sdb.exe');
const o = { appId: 'IptvTyzen0.IptvTyzen', serial: null, port: 9222 };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--help' || a === '-h') { console.log('Uso: node tools/tv-debug.mjs [--app-id ID] [--serial IP:PORT|emulator-26101] [--port 9222]\n  Por defecto apunta a la TV de TV_IP/TV_SDB_PORT (entorno o .env.local). Para el emulador TV: --serial emulator-26101 --port 9223'); process.exit(0); }
  else if (a === '--app-id') o.appId = argv[++i];
  else if (a === '--serial') o.serial = argv[++i];
  else if (a === '--port') o.port = Number(argv[++i]);
}
if (!o.serial) { try { o.serial = tvTarget().serial; } catch (e) { console.log(JSON.stringify({ ok: false, error: e.message })); process.exit(1); } }
const pkg = o.appId.split('.')[0];
const sdb = (args, timeout = 30000) => spawnSync(SDB, args, { encoding: 'utf8', timeout });
const fail = (msg) => { console.log(JSON.stringify({ ok: false, error: msg })); process.exit(1); };

// `sdb connect` solo para dispositivos de red (IP:puerto); el emulador (emulator-NNNN) ya está en sdb devices.
if (/^\d+\.\d+\.\d+\.\d+(:\d+)?$/.test(o.serial)) sdb(['connect', o.serial]);
sdb(['-s', o.serial, 'shell', '0', 'kill', pkg]);

// `0 debug` no termina por sí solo: leemos su salida hasta ver el puerto y lo cortamos.
const rwiPort = await new Promise((res) => {
  const p = spawn(SDB, ['-s', o.serial, 'shell', '0', 'debug', o.appId]);
  let buf = '';
  const done = (v) => { clearTimeout(t); try { p.kill(); } catch {} res(v); };
  const t = setTimeout(() => done(null), 60000);
  const on = (d) => { buf += d; const m = buf.match(/port:\s*(\d+)/); if (m) done(Number(m[1])); };
  p.stdout.on('data', on); p.stderr.on('data', on);
  p.on('exit', () => { const m = buf.match(/port:\s*(\d+)/); done(m ? Number(m[1]) : null); });
});
if (!rwiPort) fail('la TV no devolvió puerto de debug (¿TV encendida y app instalada?)');

sdb(['-s', o.serial, 'forward', '--remove', `tcp:${o.port}`]);
const fw = sdb(['-s', o.serial, 'forward', `tcp:${o.port}`, `tcp:${rwiPort}`]);
if (fw.status !== 0) fail('sdb forward falló: ' + (fw.stderr || fw.stdout));

let targets = null;
for (let i = 0; i < 10 && !targets; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${o.port}/json`)).json(); } catch { await new Promise((r) => setTimeout(r, 1000)); }
}
if (!targets) fail('CDP no responde en 127.0.0.1:' + o.port);
console.log(JSON.stringify({ ok: true, cdp: `http://127.0.0.1:${o.port}/json`, rwiPort, page: (targets[0] || {}).url }));
process.exit(0);
