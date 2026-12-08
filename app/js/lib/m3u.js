/* m3u: parser M3U/M3U8 puro (sin DOM ni tizen). UMD: window.Iptv.m3u | module.exports. ES2018. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.m3u = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var NO_GROUP = 'Sin grupo';
  var VOD_EXT = /\.(mp4|mkv|avi)$/i;

  // Error tipado: code = 'EMPTY' | 'NO_HEADER'.
  function M3uError(code, message) {
    var e = new Error(message);
    e.name = 'M3uError';
    e.code = code;
    return e;
  }

  // Atributos key="v" | key='v' | key=v (sin espacios).
  function parseAttrs(s) {
    var out = {};
    var re = /([A-Za-z0-9_.-]+)=(?:"([^"]*)"|'([^']*)'|([^\s",]*))/g;
    var m;
    while ((m = re.exec(s)) !== null) {
      out[m[1].toLowerCase()] = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : m[4]);
    }
    return out;
  }

  // "#EXTINF:-1 attrs...,Nombre" -> { attrs, name }. La coma separadora es la primera fuera de comillas.
  function parseExtinf(line) {
    var body = line.slice(line.indexOf(':') + 1);
    var quote = null, cut = -1, i, c;
    for (i = 0; i < body.length; i++) {
      c = body.charAt(i);
      if (quote) { if (c === quote) quote = null; }
      else if (c === '"' || c === "'") {
        // solo es comilla de atributo si va justo tras '='
        if (i > 0 && body.charAt(i - 1) === '=') quote = c;
      } else if (c === ',') { cut = i; break; }
    }
    var head = cut < 0 ? body : body.slice(0, cut);
    var name = cut < 0 ? '' : body.slice(cut + 1).trim();
    return { attrs: parseAttrs(head), name: name };
  }

  function classify(url) {
    var path = String(url).split(/[?#]/)[0];
    if (/\/(movie|series)\//i.test(path) || VOD_EXT.test(path)) return 'vod';
    return 'live';
  }

  function parse(text) {
    if (text === null || text === undefined) throw M3uError('EMPTY', 'La lista M3U está vacía');
    var s = String(text);
    if (s.charCodeAt(0) === 0xFEFF) s = s.slice(1);
    if (!/\S/.test(s)) throw M3uError('EMPTY', 'La lista M3U está vacía');
    var lines = s.split(/\r\n|\r|\n/);
    var first = 0;
    while (first < lines.length && !lines[first].trim()) first++;
    var header = lines[first].trim();
    if (!/^#EXTM3U/i.test(header)) throw M3uError('NO_HEADER', 'No es una lista M3U válida (falta #EXTM3U)');
    var hattrs = parseAttrs(header.slice(7));
    var epgUrl = hattrs['x-tvg-url'] || hattrs['url-tvg'] || '';

    var channels = [];
    var pending = null;
    for (var i = first + 1; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      if (line.charAt(0) === '#') {
        if (/^#EXTINF:/i.test(line)) pending = parseExtinf(line); // un EXTINF sin URL se sustituye por el siguiente
        continue; // #EXTVLCOPT, #EXTGRP y demás: ignorados
      }
      if (!pending) continue; // URL sin EXTINF: se descarta
      var a = pending.attrs;
      var name = pending.name || a['tvg-name'] || '';
      channels.push({
        name: name,
        url: line,
        tvgId: a['tvg-id'] || '',
        tvgName: a['tvg-name'] || '',
        logo: a['tvg-logo'] || '',
        chno: a['tvg-chno'] || '',
        group: (a['group-title'] || '').trim() || NO_GROUP,
        kind: classify(line)
      });
      pending = null;
    }
    return { channels: channels, epgUrl: epgUrl };
  }

  return { parse: parse, classify: classify, M3uError: M3uError, NO_GROUP: NO_GROUP };
}));
