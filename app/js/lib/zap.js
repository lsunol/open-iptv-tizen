/* zap: lógica pura del reproductor en directo (T-15): zapping circular, reintento de formato Xtream (AC-20),
 * búsqueda del último canal en un modelo (AC-23/24). Sin DOM ni tizen. UMD. ES2018.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(require('./xtream.js')); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.zap = factory(root.Iptv.xtream); }
}(typeof self !== 'undefined' ? self : this, function (xtreamLib) {
  'use strict';

  var OVERLAY_MS = 4000;   // AC-16: el overlay se oculta solo (≤ 5 s)
  var LIVE_URL = /^(.*\/live\/[^\/?#]+\/[^\/?#]+\/[^\/?#.]+)\.(m3u8|ts)([?#].*)?$/i;

  // Índice siguiente/anterior con vuelta al inicio/final (AC-17). dir = +1 | -1.
  function wrapIndex(index, count, dir) {
    if (!count || count < 1) return -1;
    var i = ((Number(index) || 0) + (dir < 0 ? -1 : 1)) % count;
    return i < 0 ? i + count : i;
  }

  // Formato (m3u8|ts) de una URL live de Xtream, o null si no lo es.
  function liveFormat(url) {
    var m = LIVE_URL.exec(String(url || ''));
    return m ? m[2].toLowerCase() : null;
  }

  // Política de reintento (AC-20): dado el formato actual de la URL y los ya probados, devuelve
  // { url, format } con el otro formato, o null si no procede (no es Xtream live o ya se probó el otro).
  // `tried` se compone de los formatos ya intentados (incluido el actual).
  function retryUrl(url, tried) {
    var m = LIVE_URL.exec(String(url || ''));
    if (!m) return null;
    var next = xtreamLib.nextFormat(m[2], tried || [m[2].toLowerCase()]);
    if (!next) return null;
    return { url: m[1] + '.' + next + (m[3] || ''), format: next };
  }

  // Localiza un canal por id en un modelo { channels, groups }: { channel, groupIndex, index, list } | null.
  function findChannel(model, id) {
    if (!model || !model.groups) return null;
    var sid = String(id);
    for (var g = 0; g < model.groups.length; g++) {
      var list = model.groups[g].channels;
      for (var i = 0; i < list.length; i++) {
        if (String(list[i].id) === sid) return { channel: list[i], groupIndex: g, index: i, list: list };
      }
    }
    return null;
  }

  var SEEK_MS = 10000;   // AC-26: salto ±10 s en VOD

  // 3725000 -> "1:02:05"; 65000 -> "1:05"; negativos/NaN -> "0:00".
  function formatTime(ms) {
    var s = Math.floor((Number(ms) > 0 ? Number(ms) : 0) / 1000);
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    var ss = (sec < 10 ? '0' : '') + sec;
    return h > 0 ? h + ':' + (m < 10 ? '0' : '') + m + ':' + ss : m + ':' + ss;
  }

  // Porcentaje 0..100 de la barra de progreso (0 si no hay duración).
  function progressPct(time, duration) {
    var d = Number(duration), t = Number(time);
    if (!(d > 0) || !(t > 0)) return 0;
    return Math.min(100, Math.round(t / d * 1000) / 10);
  }

  function statusText(state) {
    switch (state) {
      case 'loading': return 'Cargando…';
      case 'playing': return 'Reproduciendo';
      case 'paused': return 'En pausa';
      case 'ended': return 'Finalizado';
      case 'error': return 'Error';
      default: return '';
    }
  }

  return { wrapIndex: wrapIndex, liveFormat: liveFormat, retryUrl: retryUrl, findChannel: findChannel,
    statusText: statusText, formatTime: formatTime, progressPct: progressPct, SEEK_MS: SEEK_MS, OVERLAY_MS: OVERLAY_MS };
}));
