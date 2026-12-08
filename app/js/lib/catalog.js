/* catalog: grupos, búsqueda y ventana virtual (puro, sin DOM ni tizen). UMD: window.Iptv.catalog | module.exports. ES2018. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(require('./util.js')); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.catalog = factory(root.Iptv.util); }
}(typeof self !== 'undefined' ? self : this, function (util) {
  'use strict';

  var NO_GROUP = 'Sin grupo';
  var MIN_QUERY = 2;

  // Agrupa por channel.group preservando el orden de primera aparición de los grupos
  // y el orden original de los canales dentro de cada uno.
  // -> [{ name, count, channels: [canal...] }]
  function group(channels) {
    var out = [], byName = Object.create(null);
    var list = channels || [];
    for (var i = 0; i < list.length; i++) {
      var ch = list[i];
      var name = (ch && ch.group) || NO_GROUP;
      var g = byName[name];
      if (!g) { g = byName[name] = { name: name, count: 0, channels: [] }; out.push(g); }
      g.channels.push(ch);
      g.count++;
    }
    return out;
  }

  // Búsqueda por nombre en toda la lista, sin mayúsculas ni acentos.
  // Consulta (recortada) < 2 caracteres -> null (sin filtro activo).
  // Si no, array de canales (orden original); cada uno conserva su .group.
  function search(channels, query, minLen) {
    var q = util.fold(query).trim();
    if (q.length < (minLen || MIN_QUERY)) return null;
    var out = [], list = channels || [];
    for (var i = 0; i < list.length; i++) {
      if (util.fold(list[i] && list[i].name).indexOf(q) !== -1) out.push(list[i]);
    }
    return out;
  }

  // Ventana virtual: rango [start, end) de a lo sumo `size` elementos que contiene `index`.
  // Estable: el inicio avanza en saltos de size/2, así moverse de uno en uno no cambia el rango en cada paso.
  // -> { start, end, offset } (offset = start, para posicionar el relleno superior).
  function window(total, index, size) {
    total = Math.max(0, Math.floor(total) || 0);
    size = Math.max(1, Math.floor(size) || 1);
    if (total === 0) return { start: 0, end: 0, offset: 0 };
    if (size >= total) return { start: 0, end: total, offset: 0 };
    var idx = util.clamp(Math.floor(index) || 0, 0, total - 1);
    var step = Math.max(1, Math.floor(size / 2));
    var start = Math.max(0, (Math.floor(idx / step) - 1) * step);
    start = Math.min(start, total - size);
    // garantiza que idx cae dentro (en saltos de step con size>=2*step esto ya se cumple)
    if (idx >= start + size) start = idx - size + 1;
    if (idx < start) start = idx;
    return { start: start, end: start + size, offset: start };
  }

  return { group: group, search: search, window: window, NO_GROUP: NO_GROUP, MIN_QUERY: MIN_QUERY };
}));
