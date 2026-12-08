#!/usr/bin/env node
/**
 * tools/tv-remote.mjs — envía teclas del mando a la TV Samsung (API WebSocket "samsung.remote.control").
 *
 *   node tools/tv-remote.mjs KEY_UP KEY_ENTER [--delay 400] [--ip <TV_IP>] [--pair-timeout 60]
 *   node tools/tv-remote.mjs --pair          # solo emparejar y guardar token
 *
 * Protocolo (Tizen 2016+): wss://<ip>:8002/api/v2/channels/samsung.remote.control?name=<b64>&token=<t>
 *  - La TV responde {"event":"ms.channel.connect","data":{"token":...}} si acepta,
 *    o {"event":"ms.channel.unauthorized"} si se rechaza. La 1.ª vez muestra un aviso en pantalla.
 *  - Tecla: {"method":"ms.remote.control","params":{"Cmd":"Click","DataOfCmd":"KEY_X","Option":"false","TypeOfRemote":"SendRemoteKey"}}
 *    (sin respuesta). El token se guarda en .tv-token (ignorado por git).
 * Sin dependencias (WebSocket global de Node 22). Certificado de la TV autofirmado → se desactiva la verificación TLS
 * solo en este proceso.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEnv } from './lib/env.mjs';

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
process.removeAllListeners('warning');

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TOKEN_FILE = resolve(ROOT, '.tv-token');
const NAME = Buffer.from('iptv-tyzen-dev').toString('base64');

function parseArgs(argv) {
  const o = { ip: null, delay: 400, pairTimeout: 60, keys: [], pair: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') o.help = true;
    else if (a === '--ip') o.ip = argv[++i];
    else if (a === '--delay') o.delay = Number(argv[++i]);
    else if (a === '--pair-timeout') o.pairTimeout = Number(argv[++i]);
    else if (a === '--pair') o.pair = true;
    else o.keys.push(a.toUpperCase().startsWith('KEY_') ? a.toUpperCase() : 'KEY_' + a.toUpperCase());
  }
  return o;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function connect(ip, token, pairTimeoutS) {
  const url = `wss://${ip}:8002/api/v2/channels/samsung.remote.control?name=${NAME}` + (token ? `&token=${token}` : '');
  return new Promise((res, rej) => {
    const ws = new WebSocket(url);
    const t = setTimeout(() => { try { ws.close(); } catch {} rej(new Error(`sin respuesta en ${pairTimeoutS}s (¿aviso de permiso sin aceptar en la TV?)`)); }, pairTimeoutS * 1000);
    ws.onmessage = (ev) => {
      let msg; try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.event === 'ms.channel.connect') {
        clearTimeout(t);
        const newTok = msg.data && msg.data.token;
        if (newTok && newTok !== token) { writeFileSync(TOKEN_FILE, String(newTok)); console.error('[tv-remote] token guardado en .tv-token'); }
        res(ws);
      } else if (msg.event === 'ms.channel.unauthorized') {
        clearTimeout(t); try { ws.close(); } catch {} rej(new Error('UNAUTHORIZED: la TV rechazó el permiso (acéptalo en el aviso o en Ajustes > Conexión > Administrador de dispositivos externos)'));
      }
    };
    ws.onerror = (e) => { clearTimeout(t); rej(new Error('error WebSocket: ' + (e.message || e.type))); };
  });
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.help || (!o.pair && !o.keys.length)) {
    console.log('Uso: node tools/tv-remote.mjs KEY_UP [KEY_ENTER ...] [--delay ms] [--ip IP] [--pair-timeout s] | --pair');
    process.exit(o.help ? 0 : 1);
  }
  if (!o.ip) o.ip = requireEnv('TV_IP');
  const token = existsSync(TOKEN_FILE) ? readFileSync(TOKEN_FILE, 'utf8').trim() : '';
  if (!token) console.error('[tv-remote] sin token: si aparece un aviso en la TV, acéptalo con el mando…');
  const ws = await connect(o.ip, token, token ? 10 : o.pairTimeout);
  for (const k of o.keys) {
    ws.send(JSON.stringify({ method: 'ms.remote.control', params: { Cmd: 'Click', DataOfCmd: k, Option: 'false', TypeOfRemote: 'SendRemoteKey' } }));
    console.error('[tv-remote] ' + k);
    await sleep(o.delay);
  }
  ws.close();
  console.log(JSON.stringify({ ok: true, keys: o.keys }));
  process.exit(0);
}

main().catch((e) => { console.error('[tv-remote] ' + e.message); console.log(JSON.stringify({ ok: false, error: e.message })); process.exit(1); });
