/* cast: payload "Enviar al televisor" del móvil (Open IPTV) → canal reproducible. UMD, puro. ES2018.
 * Contrato: docs/CAST-RECEIVER.md. Payload v1 (JSON): { v:1, id, url, title, type:'live'|'movie'|'episode', logo? }.
 * Llega como JSON en texto, como base64url(JSON) (metaTag / appcontrol) o como objeto ya parseado.
 * Nunca registrar `url`: puede llevar credenciales (usar redact).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.cast = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VERSION = 1;
  var MAX_RAW = 8192;      // texto recibido (JSON o base64url)
  var MAX_URL = 4096;
  var MAX_TITLE = 200;
  var MAX_ID = 64;
  var TYPES = { live: 'live', movie: 'vod', episode: 'vod' }; // tipo del payload → kind del reproductor
  var CHANNEL_ID = 'dev.lluissunol.openiptv.cast';
  var EVENTS = { PLAY: 'cast.play', HELLO: 'cast.hello', READY: 'cast.ready', ACK: 'cast.ack',
    SOURCE: 'cast.source', SOURCE_STATUS: 'cast.source.status' };
  var DEDUP_MS = 10000;

  function fail(code, message) { return { ok: false, error: { code: code, message: message } }; }

  // base64url (o base64) → texto UTF-8. Devuelve null si no es base64 válido.
  function decodeBase64Url(s) {
    var t = String(s).replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(t) || t.length < 4) return null;
    while (t.length % 4) t += '=';
    try {
      if (typeof atob === 'function') {
        var bin = atob(t), pct = '';
        for (var i = 0; i < bin.length; i++) pct += '%' + ('0' + bin.charCodeAt(i).toString(16)).slice(-2);
        return decodeURIComponent(pct);
      }
      return Buffer.from(t, 'base64').toString('utf8'); // Node (tests)
    } catch (e) { return null; }
  }

  // Texto/objeto → objeto JSON del payload, o null.
  function toObject(raw) {
    if (raw && typeof raw === 'object') return raw;
    if (typeof raw !== 'string') return null;
    var s = raw.trim();
    if (!s || s.length > MAX_RAW) return null;
    if (s.charAt(0) !== '{') {
      var dec = decodeBase64Url(s);
      if (dec === null) return null;
      s = dec.trim();
    }
    try { var o = JSON.parse(s); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch (e) { return null; }
  }

  // Valida el payload. → { ok:true, payload:{id,url,title,type,kind,logo} } | { ok:false, error:{code,message} }
  function parsePayload(raw) {
    if (typeof raw === 'string' && raw.length > MAX_RAW) return fail('TOO_LARGE', 'El contenido enviado es demasiado grande');
    var o = toObject(raw);
    if (!o) return fail('BAD_FORMAT', 'El contenido enviado no tiene un formato válido');
    if (o.v !== undefined && Number(o.v) !== VERSION) return fail('BAD_VERSION', 'Versión de envío no compatible: actualiza la app');
    var url = typeof o.url === 'string' ? o.url.trim() : '';
    if (!url) return fail('NO_URL', 'No se ha recibido ningún canal');
    if (url.length > MAX_URL) return fail('TOO_LARGE', 'La dirección del canal es demasiado larga');
    if (!/^https?:\/\/[^\s/?#]+/i.test(url) || /\s/.test(url)) return fail('BAD_URL', 'La dirección del canal no es válida');
    var type = typeof o.type === 'string' ? o.type.toLowerCase() : 'live';
    if (!TYPES[type]) return fail('BAD_TYPE', 'Tipo de contenido no compatible');
    var title = typeof o.title === 'string' ? o.title.trim().slice(0, MAX_TITLE) : '';
    var id = (typeof o.id === 'string' || typeof o.id === 'number') ? String(o.id).slice(0, MAX_ID) : '';
    var logo = typeof o.logo === 'string' && /^https?:\/\//i.test(o.logo) && o.logo.length <= MAX_URL ? o.logo : '';
    return { ok: true, payload: { id: id, url: url, title: title, type: type, kind: TYPES[type], logo: logo } };
  }

  // Canal en el formato que espera screen-player.
  function toChannel(p) {
    return { id: 'cast:' + (p.id || ''), name: p.title || (p.kind === 'vod' ? 'Contenido enviado' : 'Canal enviado'),
      url: p.url, logo: p.logo || '', group: 'Enviado desde el móvil' };
  }

  // Candidatos de texto en un appControl de Tizen ({ uri, data:[{key, value:[...]}] }); PAYLOAD primero.
  function appControlCandidates(appControl) {
    var out = [];
    if (!appControl) return out;
    var data = appControl.data || [];
    var sorted = [];
    for (var i = 0; i < data.length; i++) {
      var d = data[i];
      if (!d) continue;
      (String(d.key).toUpperCase() === 'PAYLOAD' ? sorted.unshift(d) : sorted.push(d));
    }
    for (var j = 0; j < sorted.length; j++) {
      var vals = sorted[j].value;
      if (!Array.isArray(vals)) vals = [vals];
      for (var k = 0; k < vals.length; k++) if (typeof vals[k] === 'string') out.push(vals[k]);
    }
    if (typeof appControl.uri === 'string' && appControl.uri) out.push(appControl.uri);
    return out;
  }

  // Un candidato puede ser el payload o un envoltorio con el payload dentro (p. ej. Smart Hub: {"values":"..."}
  // o args del REST: {"payload": ...}). Devuelve el primer resultado ok, o el primer error si ninguno es válido.
  function extract(candidates) {
    var firstErr = null;
    for (var i = 0; i < candidates.length; i++) {
      var r = parsePayload(candidates[i]);
      if (r.ok) return r;
      var o = toObject(candidates[i]);
      if (o) {
        var inner = o.payload !== undefined ? o.payload : (o.values !== undefined ? o.values : (o.metaTag !== undefined ? o.metaTag : undefined));
        if (inner !== undefined) {
          var r2 = parsePayload(inner);
          if (r2.ok) return r2;
          if (!firstErr) firstErr = r2;
          continue;
        }
      }
      // Solo cuenta como error un candidato que parece dirigido a nosotros (con url); el resto se ignora.
      if (!firstErr && o && o.url !== undefined) firstErr = r;
    }
    return firstErr;
  }

  // Deduplicación: el mismo payload puede llegar por dos vías (relanzamiento + canal). Recuerda ids recientes.
  function createDedup(now, windowMs) {
    now = now || function () { return Date.now(); };
    windowMs = windowMs || DEDUP_MS;
    var seen = {};
    return function isDuplicate(id) {
      if (!id) return false;
      var t = now();
      for (var k in seen) if (Object.prototype.hasOwnProperty.call(seen, k) && t - seen[k] > windowMs) delete seen[k];
      if (seen[id] !== undefined) return true;
      seen[id] = t;
      return false;
    };
  }

  // Codifica un payload como base64url(JSON) (para el script de verificación y tests).
  function encodeBase64Url(obj) {
    var json = JSON.stringify(obj);
    var b64;
    if (typeof btoa === 'function') b64 = btoa(unescape(encodeURIComponent(json)));
    else b64 = Buffer.from(json, 'utf8').toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  return {
    VERSION: VERSION, MAX_RAW: MAX_RAW, MAX_URL: MAX_URL, MAX_TITLE: MAX_TITLE, CHANNEL_ID: CHANNEL_ID, EVENTS: EVENTS,
    DEDUP_MS: DEDUP_MS, parsePayload: parsePayload, toChannel: toChannel, appControlCandidates: appControlCandidates,
    extract: extract, createDedup: createDedup, encodeBase64Url: encodeBase64Url, decodeBase64Url: decodeBase64Url
  };
}));
