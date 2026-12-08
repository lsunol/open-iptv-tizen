#!/usr/bin/env node
/**
 * tools/verify-cast-receiver.mjs — prueba en la TV real cada vía candidata de "Enviar al televisor" (docs/CAST-RECEIVER.md)
 * y dice cuál funciona. Sin dependencias (Node 22: fetch + WebSocket globales). Requiere la TV encendida y la app
 * IptvTyzen0.IptvTyzen instalada con el receptor (tools/deploy.mjs).
 *
 *   node tools/verify-cast-receiver.mjs [--ip <TV_IP>] [--url <stream público>] [--only A,B,...] [--no-ask] [--keep]
 *
 * Mecanismos (en este orden; cada uno con la app CERRADA = arranque en frío, y un id de payload propio):
 *   A  REST   POST http://<ip>:8001/api/v2/applications/<appId>  cuerpo = payload JSON
 *   B  MSF    canal ws://<ip>:8001/api/v2/channels/<canal>: {"method":"ms.application.start","params":{"id":appId,"args":payload}}
 *   C  WS mando wss://<ip>:8002 samsung.remote.control (necesita .tv-token): ed.apps.launch DEEP_LINK, metaTag = base64url(payload)
 *   D  WS mando igual con NATIVE_LAUNCH
 *   E  DIAL   POST http://<ip>:8080/ws/apps/<appId> cuerpo = payload JSON
 *   F  2 pasos: POST REST sin cuerpo + cast.play por el canal cuando la app dice cast.ready
 * En caliente (app ya en ejecución):
 *   H1 cast.play por el canal         H2 relanzar con el mejor mecanismo de A–E que haya entregado el payload
 * Cómo se sabe que el payload llegó: la app publica cast.ack {id, via} y cast.status {id, state} en el canal.
 * Si el canal no funciona, se pregunta (si hay terminal) si la TV muestra el título de la prueba.
 * Detección: GET /api/v2/applications/<appId> → {running}. Cierre: DELETE del mismo recurso.
 * Evidencia: docs/qa/cast-verify-<fecha>.md. No imprime ni guarda el token ni URLs con credenciales.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { requireEnv } from './lib/env.mjs';

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
process.removeAllListeners('warning');

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const APP_ID = 'IptvTyzen0.IptvTyzen';
const CHANNEL = 'dev.lluissunol.openiptv.cast';
const DEFAULT_URL = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'; // público (my-iptv-player/samples/demo.m3u)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const b64url = (o) => b64(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function parseArgs(argv) {
  const o = { ip: null, url: DEFAULT_URL, only: null, ask: process.stdin.isTTY, keep: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--ip') o.ip = argv[++i];
    else if (a === '--url') o.url = argv[++i];
    else if (a === '--only') o.only = argv[++i].toUpperCase().split(',');
    else if (a === '--no-ask') o.ask = false;
    else if (a === '--keep') o.keep = true;
    else if (a === '-h' || a === '--help') { console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]); process.exit(0); }
  }
  return o;
}
const opt = parseArgs(process.argv.slice(2));
if (!opt.ip) opt.ip = requireEnv('TV_IP');
const REST = `http://${opt.ip}:8001/api/v2`;
const log = [];
function note(line) { console.log(line); log.push(line); }

async function http(method, url, body, timeoutMs = 6000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(url, { method, body, signal: ac.signal, headers: body ? { 'Content-Type': 'application/json' } : {} });
    const text = await r.text();
    return { status: r.status, text: text.slice(0, 300) };
  } catch (e) { return { status: 0, text: String(e.cause && e.cause.code || e.name || e.message) }; }
  finally { clearTimeout(t); }
}
async function appStatus() {
  const r = await http('GET', `${REST}/applications/${APP_ID}`);
  if (r.status !== 200) return { installed: r.status === 404 ? false : null, running: false, raw: `${r.status} ${r.text}` };
  try { const j = JSON.parse(r.text); return { installed: true, running: !!j.running, visible: j.visible, raw: r.text }; }
  catch { return { installed: null, running: false, raw: r.text }; }
}
async function waitRunning(want, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if ((await appStatus()).running === want) return true; await sleep(700); }
  return false;
}
async function closeApp() {
  const st = await appStatus();
  if (!st.running) return { closed: true, how: 'ya cerrada' };
  const r = await http('DELETE', `${REST}/applications/${APP_ID}`);
  const ok = await waitRunning(false, 8000);
  return { closed: ok, how: `DELETE → ${r.status}` };
}

// ---- canal Multiscreen como cliente (el móvil) ----
function openChannel(base) {
  return new Promise((res) => {
    const url = `${base}/api/v2/channels/${CHANNEL}?name=${encodeURIComponent(b64('verify-cast'))}`;
    let ws;
    try { ws = new WebSocket(url); } catch (e) { res({ ok: false, why: e.message }); return; }
    const ch = { ws, events: [], waiters: [], ok: false, seq: 1 };
    const t = setTimeout(() => { try { ws.close(); } catch {} res({ ok: false, why: 'timeout 8 s' }); }, 8000);
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      let data = m.data;
      if (typeof data === 'string') { try { data = JSON.parse(data); } catch {} }
      const e = { at: Date.now(), event: m.event, data, id: m.id, result: m.result, error: m.error };
      ch.events.push(e);
      ch.waiters.slice().forEach((w) => { if (w.pred(e)) { ch.waiters.splice(ch.waiters.indexOf(w), 1); w.res(e); } });
      if (m.event === 'ms.channel.connect') { clearTimeout(t); ch.ok = true; res(ch); }
      if (m.event === 'ms.channel.unauthorized') { clearTimeout(t); res({ ok: false, why: 'ms.channel.unauthorized' }); }
    };
    ws.onerror = (e) => { clearTimeout(t); res({ ok: false, why: 'error WebSocket ' + (e.message || '') }); };
    ws.onclose = () => { ch.ok = false; };
  });
}
function waitEvent(ch, pred, ms) {
  if (!ch || !ch.ok) return Promise.resolve(null);
  const past = ch.events.find(pred);
  if (past) return Promise.resolve(past);
  return new Promise((res) => {
    const w = { pred, res };
    ch.waiters.push(w);
    setTimeout(() => { const i = ch.waiters.indexOf(w); if (i >= 0) { ch.waiters.splice(i, 1); res(null); } }, ms);
  });
}
const emit = (ch, event, data, to = 'broadcast') => ch.ws.send(JSON.stringify({ method: 'ms.channel.emit', params: { event, data: JSON.stringify(data), to } }));

// ---- mando (8002) con el token guardado; nunca empareja (el aviso exigiría al usuario) ----
function remote() {
  const tokFile = resolve(ROOT, '.tv-token');
  if (!existsSync(tokFile)) return Promise.resolve({ ok: false, why: 'sin .tv-token (mando no emparejado: ver docs/CAST-RECEIVER.md §Emparejamiento)' });
  const token = readFileSync(tokFile, 'utf8').trim();
  return new Promise((res) => {
    const ws = new WebSocket(`wss://${opt.ip}:8002/api/v2/channels/samsung.remote.control?name=${b64('OpenIPTV')}&token=${token}`);
    const t = setTimeout(() => { try { ws.close(); } catch {} res({ ok: false, why: 'timeout (¿aviso de permiso en la TV?)' }); }, 8000);
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.event === 'ms.channel.connect') { clearTimeout(t); res({ ok: true, ws }); }
      else if (m.event === 'ms.channel.unauthorized') { clearTimeout(t); res({ ok: false, why: 'ms.channel.unauthorized' }); }
    };
    ws.onerror = () => { clearTimeout(t); res({ ok: false, why: 'error WebSocket 8002' }); };
  });
}

async function askUser(q) {
  if (!opt.ask) return null;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const a = await new Promise((r) => rl.question(q + ' [s/n] ', r));
  rl.close();
  return /^s/i.test(a.trim());
}

function payloadFor(key, label) {
  return { v: 1, id: `verify-${key}-${Date.now()}`, url: opt.url, title: `Prueba ${key} · ${label}`, type: 'live' };
}

// Espera evidencia de entrega de `p`: ack/status por el canal; si no hay canal, pregunta al usuario.
async function evidence(ch, p, launchedCheck = true) {
  const ack = await waitEvent(ch, (e) => e.event === 'cast.ack' && e.data && e.data.id === p.id, 20000);
  let status = null;
  if (ack) status = await waitEvent(ch, (e) => e.event === 'cast.status' && e.data && e.data.id === p.id, 20000);
  const running = launchedCheck ? await waitRunning(true, ack ? 1000 : 3000) : true;
  let seen = null;
  // Sin acuse y sin señales de la app en el canal (cast.ready), el canal no sirve de evidencia: se pregunta.
  const appOnChannel = !!(ch && ch.events.some((e) => e.event === 'cast.ready'));
  if (!ack && running && !appOnChannel) seen = await askUser(`¿La TV muestra "${p.title}" reproduciéndose?`);
  return {
    launched: running, delivered: !!ack || seen === true, via: ack ? ack.data.via : (seen ? 'confirmado a ojo' : ''),
    playback: status ? status.data.state + (status.data.code ? ' ' + status.data.code : '') : ''
  };
}

async function main() {
  note(`# Verificación receptor cast — ${new Date().toISOString()}`);
  note(`TV ${opt.ip} · app ${APP_ID} · canal ${CHANNEL} · stream de prueba: ${opt.url === DEFAULT_URL ? 'Mux público (samples)' : 'personalizado (no se muestra)'}`);
  const info = await http('GET', `${REST}/`);
  if (info.status !== 200) { note(`TV no accesible (${info.status} ${info.text}). ¿Encendida y en la misma red?`); return finish(); }
  try {
    const d = JSON.parse(info.text).device || {};
    note(`Modelo ${d.modelName || '?'} · ${d.OS || '?'} · TokenAuthSupport=${d.TokenAuthSupport} · developerMode=${d.developerMode}`);
  } catch {}
  const st0 = await appStatus();
  note(`Detección: GET applications → ${st0.raw}`);
  if (st0.installed === false) { note('La app no está instalada: despliega con `node tools/deploy.mjs` y repite.'); return finish(); }

  // Canal: primero ws 8001; si no, wss 8002.
  let ch = await openChannel(`ws://${opt.ip}:8001`);
  let chVia = 'ws:8001';
  if (!ch.ok) { note(`Canal ws:8001 → NO (${ch.why})`); ch = await openChannel(`wss://${opt.ip}:8002`); chVia = 'wss:8002'; }
  note(ch.ok ? `Canal ${chVia} → conectado (sirve para acuses y en caliente)` : `Canal wss:8002 → NO (${ch.why}). Sin acuses: se preguntará a ojo.`);
  if (!ch.ok) ch = null;

  const rc = await remote();
  note(rc.ok ? 'Mando 8002 con token → conectado' : `Mando 8002 → no disponible (${rc.why})`);

  const results = [];
  const want = (k) => !opt.only || opt.only.includes(k);
  const methods = [
    ['A', 'REST POST con cuerpo', async (p) => { const r = await http('POST', `${REST}/applications/${APP_ID}`, JSON.stringify(p)); return `POST → ${r.status} ${r.text}`; }],
    ['B', 'MSF ms.application.start', async (p) => {
      if (!ch) return 'omitido: sin canal';
      const id = ch.seq++;
      ch.ws.send(JSON.stringify({ method: 'ms.application.start', id, params: { id: APP_ID, args: p } }));
      const r = await waitEvent(ch, (e) => e.id === id, 6000);
      return r ? `respuesta ${JSON.stringify({ result: r.result, error: r.error }).slice(0, 200)}` : 'sin respuesta';
    }],
    ['C', 'ed.apps.launch DEEP_LINK', async (p) => {
      if (!rc.ok) return 'omitido: ' + rc.why;
      rc.ws.send(JSON.stringify({ method: 'ms.channel.emit', params: { event: 'ed.apps.launch', to: 'host', data: { appId: APP_ID, action_type: 'DEEP_LINK', metaTag: b64url(p) } } }));
      return 'enviado';
    }],
    ['D', 'ed.apps.launch NATIVE_LAUNCH', async (p) => {
      if (!rc.ok) return 'omitido: ' + rc.why;
      rc.ws.send(JSON.stringify({ method: 'ms.channel.emit', params: { event: 'ed.apps.launch', to: 'host', data: { appId: APP_ID, action_type: 'NATIVE_LAUNCH', metaTag: b64url(p) } } }));
      return 'enviado';
    }],
    ['E', 'DIAL POST', async (p) => {
      const g = await http('GET', `http://${opt.ip}:8080/ws/apps/${APP_ID}`);
      const r = await http('POST', `http://${opt.ip}:8080/ws/apps/${APP_ID}`, JSON.stringify(p));
      return `GET → ${g.status}; POST → ${r.status} ${r.text}`;
    }],
    ['F', 'POST sin cuerpo + cast.play', async (p) => {
      if (!ch) return 'omitido: sin canal';
      const t0 = Date.now();
      const r = await http('POST', `${REST}/applications/${APP_ID}`);
      const ready = await waitEvent(ch, (e) => e.event === 'cast.ready' && e.at >= t0, 20000);
      if (!ready) return `POST → ${r.status}; la app no anunció cast.ready`;
      emit(ch, 'cast.play', p);
      return `POST → ${r.status}; cast.ready recibido; cast.play enviado`;
    }]
  ];

  for (const [key, label, fire] of methods) {
    if (!want(key)) continue;
    const c = await closeApp();
    note(`\n## ${key} · ${label} (arranque en frío)`);
    note(`cierre previo: ${c.how}${c.closed ? '' : ' — NO se pudo cerrar: la prueba es en caliente'}`);
    const p = payloadFor(key, label);
    const fired = await fire(p);
    note(`disparo: ${fired}`);
    if (/^omitido/.test(fired)) { results.push({ key, label, launched: false, delivered: false, via: '', playback: '', note: fired }); continue; }
    const ev = await evidence(ch, p);
    note(`resultado: arrancada=${ev.launched} · payload entregado=${ev.delivered}${ev.via ? ' (vía ' + ev.via + ')' : ''}${ev.playback ? ' · reproducción=' + ev.playback : ''}`);
    results.push({ key, label, ...ev, note: fired, cold: c.closed });
  }

  // En caliente: la app sigue abierta tras la última prueba (o se abre).
  if (want('H')) {
    note('\n## H · app ya en ejecución');
    if (!(await appStatus()).running) { await http('POST', `${REST}/applications/${APP_ID}`); await waitRunning(true, 10000); await sleep(3000); }
    if (ch) {
      const p = payloadFor('H1', 'canal en caliente');
      emit(ch, 'cast.play', p);
      const ev = await evidence(ch, p, false);
      note(`H1 cast.play por el canal → entregado=${ev.delivered}${ev.via ? ' (vía ' + ev.via + ')' : ''}${ev.playback ? ' · reproducción=' + ev.playback : ''}`);
      results.push({ key: 'H1', label: 'cast.play en caliente', ...ev });
    } else note('H1 omitido: sin canal');
    const best = results.find((r) => /^[A-E]$/.test(r.key) && r.delivered);
    if (best) {
      const m = methods.find((x) => x[0] === best.key);
      const p = payloadFor('H2', 'relanzar ' + best.key);
      note(`H2 relanzar con ${best.key}: ${await m[2](p)}`);
      const ev = await evidence(ch, p, false);
      note(`H2 → entregado=${ev.delivered}${ev.via ? ' (vía ' + ev.via + ')' : ''}${ev.playback ? ' · reproducción=' + ev.playback : ''}`);
      results.push({ key: 'H2', label: 'relanzar ' + best.key + ' en caliente', ...ev });
    } else note('H2 omitido: ningún mecanismo A–E entregó el payload');
  }

  note('\n## Resumen');
  note('| id | mecanismo | arranca | payload | vía | reproducción |');
  note('|---|---|---|---|---|---|');
  for (const r of results) note(`| ${r.key} | ${r.label} | ${r.launched ? 'sí' : 'no'} | ${r.delivered ? 'SÍ' : 'no'} | ${r.via || '-'} | ${r.playback || '-'} |`);
  const cold = results.find((r) => /^[A-F]$/.test(r.key) && r.delivered);
  const hot = results.find((r) => /^H/.test(r.key) && r.delivered);
  note(`\nRECOMENDACIÓN → arranque: ${cold ? cold.key + ' (' + cold.label + ')' : 'ninguna vía entregó el payload'} · en caliente: ${hot ? hot.label : 'ninguna'}`);
  if (!opt.keep) { const c = await closeApp(); note(`Cierre final: ${c.how}`); }
  return finish();
}

function finish() {
  const dir = resolve(ROOT, 'docs', 'qa');
  mkdirSync(dir, { recursive: true });
  const f = resolve(dir, `cast-verify-${new Date().toISOString().replace(/[:.]/g, '-')}.md`);
  writeFileSync(f, log.join('\n') + '\n');
  console.log(`\nEvidencia: ${f}`);
  process.exit(0);
}

main().catch((e) => { note('ERROR: ' + e.message); finish(); });
