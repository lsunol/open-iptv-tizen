/* cast-source: "Enviar fuente al televisor" (evento cast.source del móvil) → fuente M3U/Xtream. UMD, puro. ES2018.
 * Contrato: docs/CAST-RECEIVER.md §2b. Payload v1 (JSON):
 *   { v:1, id, type:'m3u', name, url } | { v:1, id, type:'xtream', name, server, username, password }
 * Solo llega por el canal (nunca por appControl/REST/URL: lleva credenciales). Nunca registrar url/server/usuario/contraseña.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./validate.js'), require('./sources.js'));
  } else { root.Iptv = root.Iptv || {}; root.Iptv.castSource = factory(root.Iptv.validate, root.Iptv.sources); }
}(typeof self !== 'undefined' ? self : this, function (validate, sourcesLib) {
  'use strict';

  var VERSION = 1;
  var MAX_RAW = 8192;
  var MAX_URL = 4096;
  var MAX_NAME = 200;
  var MAX_CRED = 512;
  var MAX_ID = 64;

  function fail(code, message) { return { ok: false, error: { code: code, message: message } }; }
  function str(v) { return typeof v === 'string' ? v.trim() : (typeof v === 'number' ? String(v) : ''); }

  // Solo origen (sin usuario, ruta ni query) para mostrar en pantalla.
  function displayHost(url) {
    var m = /^(https?:\/\/)(?:[^\/?#@]*@)?([^\/?#]+)/i.exec(String(url || '').trim());
    return m ? m[1].toLowerCase() + m[2] : '';
  }

  function toObject(raw) {
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
    if (typeof raw !== 'string') return null;
    try { var o = JSON.parse(raw); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch (e) { return null; }
  }

  // → { ok:true, payload:{ id, fields:{type,name,url|server,username,password} } } | { ok:false, error:{code,message} }
  function parse(raw) {
    if (typeof raw === 'string' && raw.length > MAX_RAW) return fail('TOO_LARGE', 'La fuente enviada es demasiado grande');
    var o = toObject(raw);
    if (!o) return fail('BAD_FORMAT', 'La fuente enviada no tiene un formato válido');
    if (o.v !== undefined && Number(o.v) !== VERSION) return fail('BAD_VERSION', 'Versión de envío no compatible: actualiza la app');
    var type = str(o.type).toLowerCase();
    if (type !== 'm3u' && type !== 'xtream') return fail('BAD_TYPE', 'Tipo de fuente no compatible');
    var f = { type: type };
    if (type === 'm3u') {
      f.url = str(o.url);
      if (f.url.length > MAX_URL) return fail('TOO_LARGE', 'La dirección de la lista es demasiado larga');
    } else {
      f.server = str(o.server);
      f.username = str(o.username);
      f.password = typeof o.password === 'string' ? o.password : str(o.password);
      if (f.server.length > MAX_URL || f.username.length > MAX_CRED || f.password.length > MAX_CRED) {
        return fail('TOO_LARGE', 'Los datos de la fuente son demasiado largos');
      }
    }
    f.name = str(o.name).slice(0, MAX_NAME) || displayHost(type === 'm3u' ? f.url : f.server).replace(/^https?:\/\//, '');
    var v = validate.validateSource(f);
    if (!v.ok) return fail('BAD_SOURCE', 'Faltan datos de la fuente o no son válidos');
    var id = (typeof o.id === 'string' || typeof o.id === 'number') ? String(o.id).slice(0, MAX_ID) : '';
    return { ok: true, payload: { id: id, fields: f } };
  }

  function sameUrl(a, b) {
    var x = String(a || '').trim().replace(/\/+$/, ''), y = String(b || '').trim().replace(/\/+$/, '');
    // esquema y host no distinguen mayúsculas; la ruta sí
    var re = /^(https?:\/\/[^\/?#]+)(.*)$/i, mx = re.exec(x), my = re.exec(y);
    if (mx && my) return mx[1].toLowerCase() === my[1].toLowerCase() && mx[2] === my[2];
    return x === y;
  }

  // Fuente ya guardada que corresponde a la recibida (misma URL M3U, o mismo servidor + usuario Xtream), o null.
  function findExisting(state, fields) {
    var list = state && state.sources ? state.sources : [];
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (s.type !== fields.type) continue;
      if (s.type === 'm3u' && sameUrl(s.url, fields.url)) return s;
      if (s.type === 'xtream' && sameUrl(s.server, fields.server) && s.username === str(fields.username)) return s;
    }
    return null;
  }

  // ¿Cambia algo que obliga a comprobar la conexión antes de guardar?
  function needsCheck(existing, fields) {
    if (!existing) return true;
    if (fields.type === 'm3u') return !sameUrl(existing.url, fields.url);
    return !sameUrl(existing.server, fields.server) || existing.username !== str(fields.username) || existing.password !== fields.password;
  }

  // Añade (o actualiza si ya existe) y la deja como activa. → { ok, state, source, updated } | { ok:false, errors }
  function apply(state, fields) {
    var existing = findExisting(state, fields);
    var r = existing ? sourcesLib.update(state, existing.id, fields) : sourcesLib.add(state, fields);
    if (!r.ok) return { ok: false, errors: r.errors, state: state };
    var a = sourcesLib.setActive(r.state, r.source.id);
    return { ok: true, state: a.state, source: r.source, updated: !!existing };
  }

  // Textos del diálogo de confirmación (sin credenciales: solo nombre, tipo y origen).
  function describe(fields, existing) {
    var kind = fields.type === 'xtream' ? 'Xtream Codes' : 'Lista M3U';
    var host = displayHost(fields.type === 'xtream' ? fields.server : fields.url);
    return {
      title: (existing ? '¿Actualizar la fuente "' : '¿Añadir la fuente "') + fields.name + '"?',
      message: 'Enviada desde el móvil · ' + kind + (host ? ' · ' + host : '') + '. ' +
        (existing ? 'Ya está en esta TV: se actualizarán sus datos' : 'Se comprobará la conexión') +
        ' y pasará a ser la fuente activa.',
      confirm: existing ? 'Actualizar' : 'Añadir'
    };
  }

  return {
    VERSION: VERSION, MAX_RAW: MAX_RAW, parse: parse, findExisting: findExisting, needsCheck: needsCheck,
    apply: apply, describe: describe, displayHost: displayHost
  };
}));
