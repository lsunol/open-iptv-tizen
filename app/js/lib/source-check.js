/* source-check: comprueba una fuente antes de guardarla (descarga + parseo / autenticación) y traduce los
 * fallos a mensajes legibles (AC-06, AC-07, AC-31). Puro: el http se inyecta. UMD. ES2018.
 * checkSource(fields, { http, timeout? }) -> Promise<{ ok:true, summary:{channels,groups} } | { ok:false, error:{code,title,message} }>
 * Nunca rechaza y nunca incluye URLs ni credenciales en los mensajes.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./xtream.js'), require('./m3u.js'), require('./catalog.js'), require('./redact.js'));
  } else { var I = root.Iptv = root.Iptv || {}; I.sourceCheck = factory(I.xtream, I.m3u, I.catalog, I.redact); }
}(typeof self !== 'undefined' ? self : this, function (xtreamLib, m3uLib, catalogLib, redactLib) {
  'use strict';

  var TIMEOUT = 20000;

  function fail(code, title, message) {
    return { ok: false, error: { code: code, title: title, message: redactLib.redact(message) } };
  }

  // Traduce cualquier error (XtreamError, M3uError, http) a { code, title, message }.
  function describeError(err) {
    var code = err && err.code;
    var msg = err && err.message ? String(err.message) : 'Error desconocido';
    switch (code) {
      case 'AUTH': return fail('AUTH', 'Credenciales rechazadas', 'Usuario o contraseña incorrectos');
      case 'TIMEOUT': return fail('TIMEOUT', 'El servidor no responde', 'Tiempo de espera agotado (' + (TIMEOUT / 1000) + ' s). Comprueba la dirección y la conexión.');
      case 'NETWORK': return fail('NETWORK', 'Error de red', 'No se pudo conectar con el servidor. Comprueba la dirección y la conexión.');
      case 'HTTP': return fail('HTTP', 'Error del servidor', msg);
      case 'EMPTY': case 'NO_HEADER': return fail(code, 'Lista no válida', msg);
      default: return fail('BAD_RESPONSE', 'Respuesta no válida', msg);
    }
  }

  function checkM3u(fields, http, timeout) {
    return Promise.resolve().then(function () { return http(String(fields.url).trim(), { timeout: timeout }); })
      .then(function (res) {
        if (res.status < 200 || res.status >= 300) { var e = new Error('El servidor respondió HTTP ' + res.status); e.code = 'HTTP'; throw e; }
        var parsed = m3uLib.parse(res.body);
        if (!parsed.channels.length) { var e2 = new Error('La lista no contiene canales'); e2.code = 'EMPTY'; throw e2; }
        return { ok: true, summary: { channels: parsed.channels.length, groups: catalogLib.group(parsed.channels).length } };
      });
  }

  function checkXtream(fields, http, timeout) {
    return Promise.resolve().then(function () {
      var x = xtreamLib.create({ http: http, server: fields.server, username: fields.username, password: fields.password, timeout: timeout });
      return x.auth().then(function () { return Promise.all([x.liveCategories(), x.liveStreams()]); }).then(function (r) {
        return { ok: true, summary: { channels: r[1].length, groups: r[0].length } };
      });
    });
  }

  function checkSource(fields, opts) {
    var http = opts.http, timeout = opts.timeout || TIMEOUT;
    var p = fields.type === 'xtream' ? checkXtream(fields, http, timeout) : checkM3u(fields, http, timeout);
    return p.then(null, describeError);
  }

  function summaryText(s) {
    if (!s) return '';
    return s.channels + (s.channels === 1 ? ' canal' : ' canales') + ' · ' + s.groups + (s.groups === 1 ? ' grupo' : ' grupos');
  }

  return { checkSource: checkSource, describeError: describeError, summaryText: summaryText, TIMEOUT: TIMEOUT };
}));
