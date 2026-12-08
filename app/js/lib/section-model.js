/* section-model: modelo puro de la pantalla de sección (Directo): carga de canales (M3U/Xtream), grupos y vistas
 * (grupo / búsqueda). Sin DOM ni tizen; http inyectado. UMD. ES2018. AC-12, AC-13, AC-14.
 *
 * loadLive(source, { http }) -> Promise<{ channels, groups }>   (grupos: [{name,count,channels}] en orden de la fuente)
 * viewFor(model, groupIndex, query) -> { mode:'group'|'search', items:[canal], group?, query? }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./xtream.js'), require('./m3u.js'), require('./catalog.js'));
  } else { var I = root.Iptv = root.Iptv || {}; I.sectionModel = factory(I.xtream, I.m3u, I.catalog); }
}(typeof self !== 'undefined' ? self : this, function (xtreamLib, m3uLib, catalogLib) {
  'use strict';

  // Clave de caché de una fuente: cambia si cambia cualquier dato de conexión (solo se usa en memoria).
  function sourceKey(src) {
    if (!src) return '';
    return [src.id, src.type, src.url || '', src.server || '', src.username || '', src.password || ''].join('\u0001');
  }

  // Numera y da id a los canales (M3U no trae id): num = tvg-chno o posición.
  function decorate(channels) {
    for (var i = 0; i < channels.length; i++) {
      var c = channels[i];
      if (c.id === undefined || c.id === null || c.id === '') c.id = c.tvgId || String(i + 1);
      c.num = Number(c.chno) || (i + 1);
    }
    return channels;
  }

  // Reordena grupos según el orden de las categorías (Xtream) y descarta las vacías.
  function orderGroups(groups, categoryNames) {
    var pos = Object.create(null);
    categoryNames.forEach(function (n, i) { if (pos[n] === undefined) pos[n] = i; });
    var known = [], rest = [];
    groups.forEach(function (g) { (pos[g.name] !== undefined ? known : rest).push(g); });
    known.sort(function (a, b) { return pos[a.name] - pos[b.name]; });
    return known.concat(rest);
  }

  function loadXtream(src, http, kind) {
    var client = xtreamLib.create({ http: http, server: src.server, username: src.username, password: src.password });
    return client.auth().then(function () {
      return kind === 'vod' ? Promise.all([client.vodCategories(), client.vodStreams()])
        : Promise.all([client.liveCategories(), client.liveStreams()]);
    }).then(function (r) {
      var names = Object.create(null);
      r[0].forEach(function (c) { names[c.id] = c.name; });
      var channels = r[1].map(function (s) {
        s.group = names[s.group] || catalogLib.NO_GROUP;
        return s;
      });
      decorate(channels);
      return { channels: channels, groups: orderGroups(catalogLib.group(channels), r[0].map(function (c) { return c.name; })) };
    });
  }

  function loadM3u(src, http, kind) {
    return Promise.resolve().then(function () { return http(String(src.url).trim(), { timeout: 30000 }); }).then(function (res) {
      if (res.status < 200 || res.status >= 300) { var e = new Error('El servidor respondió HTTP ' + res.status); e.code = 'HTTP'; throw e; }
      var items = m3uLib.parse(res.body).channels.filter(function (c) { return kind === 'vod' ? c.kind === 'vod' : c.kind === 'live'; });
      decorate(items);
      return { channels: items, groups: catalogLib.group(items) };
    });
  }

  // kind: 'live' (por defecto) | 'vod'. Mismo modelo { channels, groups } para ambos (AC-25).
  function load(src, kind, deps) {
    if (!src) return Promise.reject(Object.assign(new Error('No hay fuente activa'), { code: 'NO_SOURCE' }));
    var k = kind === 'vod' ? 'vod' : 'live';
    return src.type === 'xtream' ? loadXtream(src, deps.http, k) : loadM3u(src, deps.http, k);
  }
  function loadLive(src, deps) { return load(src, 'live', deps); }
  function loadVod(src, deps) { return load(src, 'vod', deps); }

  function viewFor(model, groupIndex, query) {
    var found = catalogLib.search(model.channels, query || '');
    if (found) return { mode: 'search', items: found, query: query };
    var g = model.groups[groupIndex] || model.groups[0];
    return { mode: 'group', items: g ? g.channels : [], group: g || null };
  }

  return { load: load, loadVod: loadVod, loadLive: loadLive, viewFor: viewFor, sourceKey: sourceKey, orderGroups: orderGroups, decorate: decorate };
}));
