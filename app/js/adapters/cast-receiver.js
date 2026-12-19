/* cast-receiver: recibe el payload "Enviar al televisor" del móvil. ES2018. Contrato: docs/CAST-RECEIVER.md.
 * Vías (todas acaban en onPayload(payload, via)):
 *  - 'launch'     appControl con el que se arrancó la app (tizen.application…getRequestedAppControl()).
 *  - 'appcontrol' relanzamiento con la app ya en ejecución (evento window 'appcontrol').
 *  - 'channel'    canal de app a app de la TV (Samsung Multiscreen): la app se conecta como cliente local a
 *                 ws://127.0.0.1:8001/api/v2/channels/<CHANNEL_ID>; el móvil se conecta al mismo canal por la LAN.
 *  - 'url'        ?cast=<base64url(JSON)> en la URL (escritorio/e2e).
 * En el canal: el móvil emite cast.hello / cast.play / cast.source; la app responde cast.ready / cast.ack /
 * cast.status / cast.source.status. cast.source (fuente con credenciales) SOLO se acepta por el canal.
 * createCastReceiver({ cast, castSource, tizen, window, WebSocket, setTimeout, clearTimeout, channelUrl,
 *                      onPayload, onInvalid, onSource, log })
 *   onPayload(payload, via) -> true si se aceptó (si no, se ignora: p. ej. duplicado).
 *   onInvalid(error, via): payload dirigido a la app pero no válido (mensaje legible en error.message).
 *   onSource(payload, from) -> true (se pide confirmación en la TV) | false (duplicado: se ignora) |
 *                              { code, message } (rechazado, p. ej. BUSY). El resultado final lo envía sourceStatus().
 * Nunca registra la URL del payload ni datos de la fuente.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(require('../lib/cast.js'), require('../lib/cast-source.js')); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.castReceiver = factory(root.Iptv.cast, root.Iptv.castSource); }
}(typeof self !== 'undefined' ? self : this, function (castLib, castSourceLib) {
  'use strict';

  var RECONNECT_MIN_MS = 2000, RECONNECT_MAX_MS = 30000;
  var CLIENT_NAME = 'OpenIPTV-TV';

  function defaultChannelUrl(cast) {
    var name = typeof btoa === 'function' ? btoa(CLIENT_NAME) : Buffer.from(CLIENT_NAME).toString('base64');
    return 'ws://127.0.0.1:8001/api/v2/channels/' + cast.CHANNEL_ID + '?name=' + encodeURIComponent(name);
  }

  function createCastReceiver(o) {
    var cast = o.cast || castLib;
    var castSource = o.castSource || castSourceLib;
    var tz = o.tizen;
    var win = o.window;
    var WS = o.WebSocket;
    var setT = o.setTimeout || setTimeout, clearT = o.clearTimeout || clearTimeout;
    var log = o.log || function () {};
    var channelUrl = o.channelUrl || defaultChannelUrl(cast);
    var ws = null, open = false, stopped = false, retryMs = RECONNECT_MIN_MS, retryTimer = null;
    var pendingOut = [];

    function requestedCandidates() {
      try {
        var app = tz && tz.application && tz.application.getCurrentApplication();
        var req = app && typeof app.getRequestedAppControl === 'function' ? app.getRequestedAppControl() : null;
        return cast.appControlCandidates(req && req.appControl);
      } catch (e) { return []; }
    }

    // r = resultado de cast.extract (o null si no había nada para nosotros). Devuelve el payload aceptado o null.
    function deliver(r, via, replyTo) {
      if (!r) return null;
      if (!r.ok) {
        log('cast: payload no válido por ' + via + ' (' + r.error.code + ')');
        if (o.onInvalid) o.onInvalid(r.error, via);
        send('cast.ack', { id: '', ok: false, via: via, code: r.error.code, message: r.error.message }, replyTo);
        return null;
      }
      var accepted = o.onPayload ? o.onPayload(r.payload, via) !== false : true;
      log('cast: payload ' + (accepted ? 'aceptado' : 'ignorado (duplicado)') + ' por ' + via + ' (' + r.payload.type + ')');
      if (accepted) send('cast.ack', { id: r.payload.id, ok: true, via: via }, replyTo);
      return accepted ? r.payload : null;
    }

    // Fuente enviada desde el móvil (solo canal). ack ok:true = se muestra la confirmación en la TV.
    function deliverSource(raw, from) {
      var r = castSource.parse(raw);
      if (!r.ok) {
        log('cast: fuente no válida (' + r.error.code + ')');
        send('cast.ack', { id: '', ok: false, via: 'channel', code: r.error.code, message: r.error.message }, from);
        return;
      }
      var res = o.onSource ? o.onSource(r.payload, from) : { code: 'UNSUPPORTED', message: 'Esta versión no admite fuentes' };
      if (res === false) { log('cast: fuente ignorada (duplicado)'); return; }
      if (res && res.code) {
        log('cast: fuente rechazada (' + res.code + ')');
        send('cast.ack', { id: r.payload.id, ok: false, via: 'channel', code: res.code, message: res.message || '' }, from);
        return;
      }
      log('cast: fuente recibida (' + r.payload.fields.type + '), pendiente de confirmar');
      send('cast.ack', { id: r.payload.id, ok: true, via: 'channel' }, from);
    }

    // ---- canal Multiscreen ----
    function send(event, data, to) {
      var msg = JSON.stringify({ method: 'ms.channel.emit', params: { event: event, data: JSON.stringify(data), to: to || 'broadcast' } });
      if (open && ws) { try { ws.send(msg); } catch (e) { /* se reintenta al reconectar */ } return; }
      if (WS && !stopped) { pendingOut.push(msg); if (pendingOut.length > 10) pendingOut.shift(); }
    }
    function onMessage(ev) {
      var msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (!msg || typeof msg.event !== 'string') return;
      if (msg.event === 'ms.channel.connect') {
        open = true; retryMs = RECONNECT_MIN_MS;
        log('cast: canal conectado');
        while (pendingOut.length) { try { ws.send(pendingOut.shift()); } catch (e) { break; } }
        send('cast.ready', { v: cast.VERSION });
        return;
      }
      if (msg.event === cast.EVENTS.HELLO) { send('cast.ready', { v: cast.VERSION }, msg.from); return; }
      if (msg.event === cast.EVENTS.SOURCE) { deliverSource(msg.data, msg.from); return; }
      if (msg.event === cast.EVENTS.PLAY) deliver(cast.extract([msg.data]) || cast.parsePayload(msg.data), 'channel', msg.from);
    }
    function scheduleReconnect() {
      if (stopped || retryTimer) return;
      retryTimer = setT(function () { retryTimer = null; connect(); }, retryMs);
      retryMs = Math.min(RECONNECT_MAX_MS, retryMs * 2);
    }
    function connect() {
      if (stopped || !WS) return;
      try { ws = new WS(channelUrl); } catch (e) { ws = null; scheduleReconnect(); return; }
      ws.onmessage = onMessage;
      ws.onclose = function () { open = false; ws = null; scheduleReconnect(); };
      ws.onerror = function () { /* onclose se encarga */ };
    }

    function onAppControl() { deliver(cast.extract(requestedCandidates()), 'appcontrol'); }

    return {
      // Procesa el payload de arranque y empieza a escuchar. Devuelve el payload de arranque aceptado (o null).
      start: function () {
        var first = deliver(cast.extract(requestedCandidates()), 'launch');
        if (!first && win && win.location && typeof win.location.search === 'string') {
          var m = /[?&]cast=([^&#]+)/.exec(win.location.search);
          if (m) first = deliver(cast.parsePayload(decodeURIComponent(m[1])), 'url');
        }
        if (win && typeof win.addEventListener === 'function') win.addEventListener('appcontrol', onAppControl);
        connect();
        return first;
      },
      // Estado de reproducción de un payload aceptado ('playing' | 'error'), para el móvil.
      status: function (id, state, code) { send('cast.status', { id: id || '', state: state, code: code || '' }); },
      // Resultado de una fuente enviada: 'added' | 'updated' | 'declined' | 'error' (code: AUTH, NETWORK, …).
      sourceStatus: function (id, state, code, to) {
        send(cast.EVENTS.SOURCE_STATUS, { id: id || '', state: state, code: code || '' }, to);
      },
      stop: function () {
        stopped = true;
        if (retryTimer) { clearT(retryTimer); retryTimer = null; }
        if (win && typeof win.removeEventListener === 'function') win.removeEventListener('appcontrol', onAppControl);
        if (ws) { try { ws.close(); } catch (e) { /* ignorar */ } ws = null; }
        open = false;
      },
      isChannelOpen: function () { return open; },
      channelUrl: channelUrl
    };
  }

  return { createCastReceiver: createCastReceiver, defaultChannelUrl: defaultChannelUrl, CLIENT_NAME: CLIENT_NAME };
}));
