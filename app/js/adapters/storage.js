/* storage: persistencia en localStorage (prefijo iptv.v1.) con esquema versionado y fallback en memoria.
 * createStore({ storage?, onWarning? }). Si no hay localStorage (o lanza) usa memoria. Nunca lanza.
 * Datos corruptos / versión desconocida -> defaults + aviso (onWarning(msg) y store.warnings). AC-10, AC-11.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(require('../lib/sources.js'), require('../lib/redact.js')); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.storage = factory(root.Iptv.sources, root.Iptv.redact); }
}(typeof self !== 'undefined' ? self : this, function (sourcesLib, redactLib) {
  'use strict';

  var PREFIX = 'iptv.v1.';
  var SCHEMA = 1;

  function memoryStorage() {
    var m = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
      setItem: function (k, v) { m[k] = String(v); },
      removeItem: function (k) { delete m[k]; }
    };
  }

  function detect() {
    try {
      var ls = typeof localStorage !== 'undefined' ? localStorage : null;
      if (!ls) return null;
      var k = PREFIX + 'probe';
      ls.setItem(k, '1'); ls.removeItem(k);
      return ls;
    } catch (e) { return null; }
  }

  function createStore(opts) {
    opts = opts || {};
    var backend = opts.storage || detect();
    var persistent = !!backend;
    var warnings = [];
    if (!backend) backend = memoryStorage();

    function warn(msg) {
      warnings.push(msg);
      if (typeof opts.onWarning === 'function') { try { opts.onWarning(msg); } catch (e) { /* ignorar */ } }
    }

    function rawGet(name) { try { return backend.getItem(PREFIX + name); } catch (e) { return null; } }
    function rawSet(name, v) {
      try { backend.setItem(PREFIX + name, v); return true; }
      catch (e) { warn('No se pudo guardar (' + redactLib.safeMessage(e) + ')'); return false; }
    }
    function rawRemove(name) { try { backend.removeItem(PREFIX + name); } catch (e) { /* ignorar */ } }

    function readJson(name) {
      var t = rawGet(name);
      if (t === null || t === undefined) return { missing: true };
      try { return { value: JSON.parse(t) }; }
      catch (e) { warn('Datos guardados corruptos (' + name + '); se usan valores por defecto'); rawRemove(name); return { missing: true }; }
    }

    // Comprueba el esquema; si es desconocido, descarta todo y avisa.
    function init() {
      var t = rawGet('schema');
      if (t === null || t === undefined) {
        if (rawGet('sources') !== null || rawGet('lastChannel') !== null) {
          warn('Datos guardados sin versión; se usan valores por defecto');
          rawRemove('sources'); rawRemove('lastChannel');
        }
        rawSet('schema', String(SCHEMA));
        return;
      }
      if (String(t).trim() !== String(SCHEMA)) {
        warn('Versión de datos desconocida; se usan valores por defecto');
        rawRemove('sources'); rawRemove('lastChannel');
        rawSet('schema', String(SCHEMA));
      }
    }
    init();

    function loadSources() {
      var r = readJson('sources');
      if (r.missing) return sourcesLib.emptyState();
      var v = r.value;
      if (!v || typeof v !== 'object' || !Array.isArray(v.sources)) {
        warn('Lista de fuentes no válida; se usan valores por defecto'); rawRemove('sources');
        return sourcesLib.emptyState();
      }
      var clean = sourcesLib.sanitizeState(v);
      if (clean.sources.length !== v.sources.length) warn('Se descartaron fuentes no válidas');
      return clean;
    }

    function saveSources(state) {
      return rawSet('sources', JSON.stringify({ sources: state.sources, activeId: state.activeId }));
    }

    function loadLastChannel() {
      var r = readJson('lastChannel');
      if (r.missing) return null;
      var c = sourcesLib.sanitizeLastChannel(r.value);
      if (!c) { warn('Último canal no válido; se descarta'); rawRemove('lastChannel'); }
      return c;
    }

    // Guarda solo {sourceId, kind, id, name} (nunca credenciales/URLs).
    function saveLastChannel(sourceId, kind, channel) {
      var c = sourcesLib.makeLastChannel(sourceId, kind, channel);
      if (!c) return false;
      return rawSet('lastChannel', JSON.stringify(c));
    }

    function clearLastChannel() { rawRemove('lastChannel'); }

    return {
      loadSources: loadSources, saveSources: saveSources,
      loadLastChannel: loadLastChannel, saveLastChannel: saveLastChannel, clearLastChannel: clearLastChannel,
      isPersistent: function () { return persistent; },
      warnings: warnings,
      takeWarnings: function () { return warnings.splice(0, warnings.length); }
    };
  }

  return { createStore: createStore, PREFIX: PREFIX, SCHEMA: SCHEMA, memoryStorage: memoryStorage };
}));
