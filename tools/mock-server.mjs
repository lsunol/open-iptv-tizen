#!/usr/bin/env node
// Servidor mock para desarrollo/e2e/TV (T-03). Sin dependencias.
// Uso: node tools/mock-server.mjs [--host 127.0.0.1] [--port 8080] [--root app] [--media tests/fixtures/media]
//
// Rutas:
//   /                      estático de app/  (+ /$WEBAPIS/webapis/webapis.js = shim de avplay)
//   /xtream/player_api.php Xtream falso (demo/demo ok; otras credenciales -> auth:0)
//   /live|movie|series/<u>/<p>/<id>.<ext>   media generada (tools/gen-media.mjs)
//   /media/*               ficheros de tests/fixtures/media (con Range)
//   /m3u/<fichero>         tests/fixtures/m3u/*
//   /big/live.m3u, /big/player_api.php   5 000 canales en memoria
//   /fail/{404,500,badjson,html,slow}    respuestas defectuosas (slow: ?ms=, por defecto 30000)
//   ?cors=0|1              por defecto CORS "*"; 0 = sin cabeceras CORS
// `{{BASE}}` (origen), `{{BASE_HOST}}`, `{{BASE_PORT}}` en fixtures se sustituyen según la cabecera Host.
// Todos los datos y credenciales son falsos.
import http from 'node:http';
import { readFileSync, existsSync, statSync, createReadStream, readdirSync } from 'node:fs';
import { join, resolve, dirname, extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
export const USER = 'demo';
export const PASS = 'demo';
export const BIG_COUNT = 5000;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.xml': 'application/xml', '.m3u': 'audio/x-mpegurl; charset=utf-8',
  '.m3u8': 'application/vnd.apple.mpegurl', '.ts': 'video/mp2t', '.mp4': 'video/mp4', '.mkv': 'video/x-matroska',
};
const mime = (f) => MIME[extname(f).toLowerCase()] || 'application/octet-stream';

export function createMockServer(opts = {}) {
  const root = resolve(opts.root || join(REPO, 'app'));
  const mediaDir = resolve(opts.mediaDir || join(REPO, 'tests', 'fixtures', 'media'));
  const fixturesDir = resolve(opts.fixturesDir || join(REPO, 'tests', 'fixtures'));
  const shimFile = resolve(opts.shimFile || join(REPO, 'tests', 'support', 'webapis-shim.js'));
  const timers = new Set();

  const server = http.createServer((req, res) => {
    try { handle(req, res); } catch (e) { send(res, 500, 'mock error: ' + e.message, 'text/plain; charset=utf-8'); }
  });
  server.on('close', () => { timers.forEach(clearTimeout); timers.clear(); });

  function baseOf(req) { return 'http://' + (req.headers.host || 'localhost'); }
  function subst(text, req) {
    const host = req.headers.host || 'localhost';
    const m = /^(.*?)(?::(\d+))?$/.exec(host);
    return text.replace(/\{\{BASE_HOST\}\}/g, m[1]).replace(/\{\{BASE_PORT\}\}/g, m[2] || '80').replace(/\{\{BASE\}\}/g, 'http://' + host);
  }
  function corsHeaders(q) {
    if (q.get('cors') === '0') return {};
    return { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS', 'Access-Control-Allow-Headers': '*' };
  }
  let curCors = {};
  function send(res, code, body, type, extra) {
    const h = Object.assign({ 'Content-Type': type || 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }, curCors, extra || {});
    h['Content-Length'] = Buffer.byteLength(body);
    res.writeHead(code, h);
    res.end(body);
  }
  const sendJson = (res, obj, code) => send(res, code || 200, JSON.stringify(obj), 'application/json; charset=utf-8');
  function sendFile(req, res, file, type) {
    const st = statSync(file);
    const h = Object.assign({ 'Content-Type': type || mime(file), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' }, curCors);
    const rg = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    let start = 0, end = st.size - 1, code = 200;
    if (rg && (rg[1] || rg[2])) {
      if (rg[1]) { start = +rg[1]; if (rg[2]) end = Math.min(+rg[2], end); }
      else { start = Math.max(0, st.size - +rg[2]); }
      if (start > end || start >= st.size) { res.writeHead(416, Object.assign({ 'Content-Range': 'bytes */' + st.size }, curCors)); return res.end(); }
      code = 206; h['Content-Range'] = 'bytes ' + start + '-' + end + '/' + st.size;
    }
    h['Content-Length'] = end - start + 1;
    res.writeHead(code, h);
    if (req.method === 'HEAD') return res.end();
    createReadStream(file, { start, end }).pipe(res);
  }
  function readFixture(rel) { return readFileSync(join(fixturesDir, rel), 'utf8'); }
  function fixtureJson(rel, req) { return JSON.parse(subst(readFixture(rel), req)); }
  const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64');

  function bigStreams(req) {
    const out = [];
    for (let i = 1; i <= BIG_COUNT; i++) {
      out.push({ num: i, name: 'Canal ' + i, stream_type: 'live', stream_id: i, stream_icon: '', epg_channel_id: 'c' + i, added: '1600000000', category_id: String(1 + (i % 20)), custom_sid: '', tv_archive: 0, direct_source: '', tv_archive_duration: 0 });
    }
    return out;
  }
  // Catálogo VOD grande (3 000 películas en 20 categorías) para medir la rejilla de pósters.
  function bigVod() {
    const out = [];
    for (let i = 1; i <= 3000; i++) {
      out.push({ num: i, name: 'Película ' + i, stream_type: 'movie', stream_id: 100000 + i, stream_icon: '', rating: String((i % 90) / 10 + 1), added: '1600000000', category_id: String(1 + (i % 20)), container_extension: 'mp4', custom_sid: '', direct_source: '' });
    }
    return out;
  }
  function bigCategories() {
    const out = [];
    for (let i = 1; i <= 20; i++) out.push({ category_id: String(i), category_name: 'Grupo ' + i, parent_id: 0 });
    return out;
  }

  function xtreamApi(req, res, q, big) {
    const authed = q.get('username') === USER && q.get('password') === PASS;
    if (!authed) return sendJson(res, { user_info: { auth: 0 } });
    const action = q.get('action');
    const F = (n) => fixtureJson('xtream/' + n, req);
    switch (action) {
      case null: case '': return sendJson(res, F('auth.json'));
      case 'get_live_categories': return sendJson(res, big ? bigCategories() : F('live_categories.json'));
      case 'get_live_streams': {
        const all = big ? bigStreams(req) : F('live_streams.json');
        const cat = q.get('category_id');
        return sendJson(res, cat ? all.filter((s) => s.category_id === cat) : all);
      }
      case 'get_vod_categories': return sendJson(res, big ? bigCategories() : F('vod_categories.json'));
      case 'get_vod_streams': {
        const all = big ? bigVod() : F('vod_streams.json'); const cat = q.get('category_id');
        return sendJson(res, cat ? all.filter((s) => s.category_id === cat) : all);
      }
      case 'get_vod_info': return sendJson(res, F('vod_info.json'));
      case 'get_series_categories': return sendJson(res, F('series_categories.json'));
      case 'get_series': {
        const all = F('series.json'); const cat = q.get('category_id');
        return sendJson(res, cat ? all.filter((s) => s.category_id === cat) : all);
      }
      case 'get_series_info': return sendJson(res, F('series_info.json'));
      case 'get_short_epg': case 'get_simple_data_table': {
        const e = F('short_epg.json');
        e.epg_listings.forEach((l) => { l.title = b64(l.title); l.description = b64(l.description); });
        return sendJson(res, e);
      }
      default: return sendJson(res, []);
    }
  }

  // Medios: devuelve ruta absoluta del fichero generado o null.
  function mediaFile(rel) { const f = join(mediaDir, rel); return existsSync(f) ? f : null; }
  function noMedia(res) { send(res, 503, 'Media no generada: ejecuta `node tools/gen-media.mjs`', 'text/plain; charset=utf-8'); }

  function streamRoute(req, res, parts) {
    // parts: [kind, user, pass, 'id.ext']
    if (parts.length !== 4) return send(res, 404, 'not found');
    if (parts[1] !== USER || parts[2] !== PASS) return send(res, 401, 'unauthorized');
    const m = /^(.+)\.([A-Za-z0-9]+)$/.exec(parts[3]);
    if (!m) return send(res, 404, 'not found');
    const ext = m[2].toLowerCase();
    if (ext === 'm3u8') {
      const pl = mediaFile('hls/index.m3u8');
      if (!pl) return noMedia(res);
      const body = readFileSync(pl, 'utf8').split(/\r?\n/).map((l) => (l && l[0] !== '#' ? baseOf(req) + '/media/hls/' + l : l)).join('\n');
      return send(res, 200, body, 'application/vnd.apple.mpegurl');
    }
    if (ext === 'ts') {
      const seg = mediaFile('hls/seg0.ts');
      return seg ? sendFile(req, res, seg, 'video/mp2t') : noMedia(res);
    }
    const mp4 = mediaFile('vod.mp4');
    return mp4 ? sendFile(req, res, mp4, mime('x.' + ext)) : noMedia(res);
  }

  function failRoute(req, res, q, name) {
    switch (name) {
      case '404': return send(res, 404, 'Not Found');
      case '500': return send(res, 500, 'Internal Server Error');
      case 'badjson': return send(res, 200, '{"user_info": {"auth": 1', 'application/json; charset=utf-8');
      case 'html': return send(res, 200, '<!doctype html><html><body><h1>Portal cautivo / error</h1></body></html>', 'text/html; charset=utf-8');
      case 'slow': {
        const ms = Math.max(0, Math.min(+q.get('ms') || 30000, 120000));
        const cors = curCors;
        const t = setTimeout(() => {
          timers.delete(t);
          if (res.writableEnded || res.destroyed) return;
          curCors = cors;
          sendJson(res, { user_info: { auth: 1 } });
        }, ms);
        timers.add(t);
        res.on('close', () => { clearTimeout(t); timers.delete(t); });
        return;
      }
      default: return send(res, 404, 'unknown fail route');
    }
  }

  function staticRoute(req, res, path) {
    if (path === '/$WEBAPIS/webapis/webapis.js') return existsSync(shimFile) ? sendFile(req, res, shimFile, MIME['.js']) : send(res, 404, 'shim missing');
    let rel = path === '/' ? '/index.html' : path;
    const file = normalize(join(root, rel));
    if (file !== root && !file.startsWith(root + sep)) return send(res, 403, 'forbidden');
    if (!existsSync(file) || !statSync(file).isFile()) return send(res, 404, 'not found');
    return sendFile(req, res, file);
  }

  function handle(req, res) {
    const u = new URL(req.url, 'http://x');
    const q = u.searchParams;
    curCors = corsHeaders(q);
    if (req.method === 'OPTIONS') { res.writeHead(204, curCors); return res.end(); }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed');
    let path;
    try { path = decodeURIComponent(u.pathname); } catch (e) { return send(res, 400, 'bad path'); }
    const parts = path.split('/').filter(Boolean);
    const top = parts[0];

    if (path === '/xtream/player_api.php' || path === '/player_api.php') return xtreamApi(req, res, q, false);
    if (path === '/big/player_api.php') return xtreamApi(req, res, q, true);
    if (path === '/big/live.m3u') {
      const lines = ['#EXTM3U'];
      for (let i = 1; i <= BIG_COUNT; i++) {
        lines.push('#EXTINF:-1 tvg-id="c' + i + '" group-title="Grupo ' + (1 + (i % 20)) + '",Canal ' + i);
        lines.push(baseOf(req) + '/live/' + USER + '/' + PASS + '/' + i + '.m3u8');
      }
      return send(res, 200, lines.join('\n') + '\n', MIME['.m3u']);
    }
    if (top === 'm3u' && parts.length === 2 && /^[\w.-]+\.m3u8?$/.test(parts[1])) {
      const f = join(fixturesDir, 'm3u', parts[1]);
      if (!existsSync(f)) return send(res, 404, 'not found');
      return send(res, 200, subst(readFileSync(f, 'utf8'), req), MIME['.m3u']);
    }
    if (top === 'fail' && parts.length === 2) return failRoute(req, res, q, parts[1]);
    if (top === 'live' || top === 'movie' || top === 'series') return streamRoute(req, res, parts);
    if (top === 'media' && parts.length >= 2 && !parts.includes('..')) {
      const f = mediaFile(parts.slice(1).join('/'));
      return f ? sendFile(req, res, f) : noMedia(res);
    }
    return staticRoute(req, res, path);
  }

  return server;
}

export function listen(server, port, host) {
  return new Promise((resolveP, rejectP) => {
    server.once('error', rejectP);
    server.listen(port || 0, host || '127.0.0.1', () => resolveP(server.address()));
  });
}

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--host') o.host = argv[++i];
    else if (a === '--port') o.port = +argv[++i];
    else if (a === '--root') o.root = argv[++i];
    else if (a === '--media') o.mediaDir = argv[++i];
    else if (a === '-h' || a === '--help') o.help = true;
  }
  return o;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const o = parseArgs(process.argv.slice(2));
  if (o.help) { console.log('node tools/mock-server.mjs [--host 127.0.0.1] [--port 8080] [--root app] [--media dir]'); process.exit(0); }
  const server = createMockServer(o);
  listen(server, o.port === undefined ? 8080 : o.port, o.host || '127.0.0.1').then((a) => {
    console.log('mock-server escuchando en http://' + (a.address === '0.0.0.0' ? 'localhost' : a.address) + ':' + a.port);
  }, (e) => { console.error('mock-server: ' + e.message); process.exit(1); });
  process.on('SIGINT', () => process.exit(0));
}
