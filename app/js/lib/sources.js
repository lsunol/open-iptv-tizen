/* sources: modelo puro de fuentes (CRUD, fuente activa, lastChannel sin credenciales). UMD. ES2018.
 * Estado: { sources: [Source], activeId: string|null }. Las funciones no mutan el estado recibido.
 * Source: { id, type:'m3u'|'xtream', name, url } | { ..., server, username, password }.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./util.js'), require('./validate.js'), require('./redact.js'));
  } else { root.Iptv = root.Iptv || {}; root.Iptv.sources = factory(root.Iptv.util, root.Iptv.validate, root.Iptv.redact); }
}(typeof self !== 'undefined' ? self : this, function (util, validate, redactLib) {
  'use strict';

  function str(v) { return v === undefined || v === null ? '' : String(v).trim(); }

  // Normaliza campos de formulario a una Source (solo los campos de su tipo).
  function normalize(f, id) {
    var s = { id: id, type: f.type, name: str(f.name) };
    if (f.type === 'xtream') {
      s.server = str(f.server).replace(/\/+$/, '');
      s.username = str(f.username);
      s.password = String(f.password === undefined || f.password === null ? '' : f.password);
    } else {
      s.url = str(f.url);
    }
    return s;
  }

  function emptyState() { return { sources: [], activeId: null }; }

  function find(state, id) {
    for (var i = 0; i < state.sources.length; i++) if (state.sources[i].id === id) return state.sources[i];
    return null;
  }

  // -> { ok, errors, state, source }. La primera fuente creada pasa a ser la activa.
  function add(state, fields) {
    var v = validate.validateSource(fields);
    if (!v.ok) return { ok: false, errors: v.errors, state: state };
    var src = normalize(fields, util.uid('s'));
    var next = { sources: state.sources.concat([src]), activeId: state.activeId && find(state, state.activeId) ? state.activeId : src.id };
    return { ok: true, errors: {}, state: next, source: src };
  }

  function update(state, id, fields) {
    var old = find(state, id);
    if (!old) return { ok: false, errors: { id: 'Fuente no encontrada' }, state: state };
    var merged = {}, k;
    for (k in old) merged[k] = old[k];
    for (k in fields) merged[k] = fields[k];
    merged.type = old.type; // el tipo no cambia
    var v = validate.validateSource(merged);
    if (!v.ok) return { ok: false, errors: v.errors, state: state };
    var src = normalize(merged, id);
    return {
      ok: true, errors: {}, source: src,
      state: { sources: state.sources.map(function (s) { return s.id === id ? src : s; }), activeId: state.activeId }
    };
  }

  // Si se borra la activa, pasa a la primera restante (o null).
  function remove(state, id) {
    if (!find(state, id)) return { ok: false, state: state };
    var rest = state.sources.filter(function (s) { return s.id !== id; });
    var active = state.activeId === id ? (rest.length ? rest[0].id : null) : state.activeId;
    return { ok: true, state: { sources: rest, activeId: active } };
  }

  function setActive(state, id) {
    if (!find(state, id)) return { ok: false, state: state };
    return { ok: true, state: { sources: state.sources, activeId: id } };
  }

  function getActive(state) { return state.activeId ? find(state, state.activeId) : null; }

  // Sanea un estado leído de disco: descarta entradas inválidas, ids duplicados y activa inexistente.
  function sanitizeState(raw) {
    var out = emptyState(), seen = {};
    var list = raw && Array.isArray(raw.sources) ? raw.sources : [];
    list.forEach(function (s) {
      if (!s || typeof s !== 'object' || !s.id || typeof s.id !== 'string' || seen[s.id]) return;
      if (!validate.validateSource(s).ok) return;
      seen[s.id] = true;
      out.sources.push(normalize(s, s.id));
    });
    var a = raw && raw.activeId;
    out.activeId = a && seen[a] ? a : (out.sources.length ? out.sources[0].id : null);
    return out;
  }

  // lastChannel: SOLO { sourceId, kind, id, name }. Nunca URLs ni credenciales (AC-23, AC-32).
  function makeLastChannel(sourceId, kind, channel) {
    if (!sourceId || !channel || channel.id === undefined || channel.id === null) return null;
    return {
      sourceId: String(sourceId),
      kind: str(kind) || 'live',
      id: String(channel.id),
      name: redactLib.redact(str(channel.name)).slice(0, 200)
    };
  }

  // Valida un lastChannel leído de disco; devuelve la versión limpia o null.
  function sanitizeLastChannel(raw) {
    if (!raw || typeof raw !== 'object' || !raw.sourceId || raw.id === undefined || raw.id === null || raw.id === '') return null;
    return makeLastChannel(raw.sourceId, raw.kind, { id: raw.id, name: raw.name });
  }

  // ¿Sigue válido? exists(sourceId) -> bool; el canal se comprueba aparte con la lista cargada.
  function lastChannelSourceExists(state, last) { return !!(last && find(state, last.sourceId)); }

  return {
    emptyState: emptyState, find: find, add: add, update: update, remove: remove, setActive: setActive,
    getActive: getActive, sanitizeState: sanitizeState, makeLastChannel: makeLastChannel,
    sanitizeLastChannel: sanitizeLastChannel, lastChannelSourceExists: lastChannelSourceExists
  };
}));
