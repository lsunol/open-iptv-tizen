/* validate: validación pura de formularios de fuentes (AC-08). UMD. ES2018. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.validate = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MSG = {
    required: 'Este campo es obligatorio',
    url: 'Introduce una URL http:// o https:// válida',
    type: 'Tipo de fuente no válido'
  };

  // true si es http(s)://host[:puerto][/...] con host no vacío y sin espacios.
  function isHttpUrl(v) {
    if (typeof v !== 'string') return false;
    var s = v.trim();
    var m = /^https?:\/\/([^\/?#\s]+)([\/?#]\S*)?$/i.exec(s);
    if (!m) return false;
    var auth = m[1], at = auth.lastIndexOf('@');
    var host = at >= 0 ? auth.slice(at + 1) : auth;
    host = host.replace(/:\d*$/, '');
    return host.replace(/^\[|\]$/g, '').length > 0 && !/^[:.]/.test(host);
  }

  function blank(v) { return v === undefined || v === null || String(v).trim() === ''; }

  // fields: { type:'m3u'|'xtream', name, url | server, username, password }
  // -> { ok, errors: { campo: mensaje } }
  function validateSource(f) {
    var errors = {};
    f = f || {};
    if (f.type !== 'm3u' && f.type !== 'xtream') { errors.type = MSG.type; return { ok: false, errors: errors }; }
    if (blank(f.name)) errors.name = MSG.required;
    var urlField = f.type === 'm3u' ? 'url' : 'server';
    if (blank(f[urlField])) errors[urlField] = MSG.required;
    else if (!isHttpUrl(f[urlField])) errors[urlField] = MSG.url;
    if (f.type === 'xtream') {
      if (blank(f.username)) errors.username = MSG.required;
      if (blank(f.password)) errors.password = MSG.required;
    }
    return { ok: Object.keys(errors).length === 0, errors: errors };
  }

  return { isHttpUrl: isHttpUrl, validateSource: validateSource, MESSAGES: MSG };
}));
