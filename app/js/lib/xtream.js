/* xtream: cliente Xtream Codes (player_api.php) con http inyectado. Puro, sin DOM ni tizen. UMD. ES2018.
 *
 * http: function(url, { timeout }) -> Promise<{ status:number, body:string }>.
 *   Si rechaza: err.code === 'TIMEOUT' (o name 'TimeoutError') -> TIMEOUT; cualquier otro -> NETWORK.
 * Errores: XtreamError con .code in AUTH | NETWORK | BAD_RESPONSE | TIMEOUT. Mensajes siempre redactados.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(require('./redact.js')); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.xtream = factory(root.Iptv.redact); }
}(typeof self !== 'undefined' ? self : this, function (redactLib) {
  'use strict';

  var DEFAULT_TIMEOUT = 20000;
  var FORMATS = ['m3u8', 'ts'];

  function XtreamError(code, message, extra) {
    var e = new Error(redactLib.redact(message));
    e.name = 'XtreamError';
    e.code = code;
    if (extra && extra.status !== undefined) e.status = extra.status;
    return e;
  }

  function normBase(server) {
    var s = String(server || '').trim().replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(s)) throw XtreamError('BAD_RESPONSE', 'Servidor Xtream no válido (se esperaba http:// o https://)');
    return s;
  }

  function enc(v) { return encodeURIComponent(String(v)); }
  function str(v) { return v === undefined || v === null ? '' : String(v); }

  function formatsOf(auth) {
    var f = auth && auth.allowed_output_formats;
    if (typeof f === 'string') f = f.split(',');
    if (!Array.isArray(f)) return [];
    return f.map(function (x) { return String(x).trim().toLowerCase(); }).filter(Boolean);
  }

  // m3u8 si el servidor lo permite (o no informa); si no, ts.
  function chooseFormat(allowed) {
    if (!allowed || !allowed.length) return 'm3u8';
    return allowed.indexOf('m3u8') >= 0 ? 'm3u8' : 'ts';
  }

  // Reintento único m3u8<->ts (AC-20). null si ya se probó el otro o el formato es desconocido.
  function nextFormat(current, tried) {
    var i = FORMATS.indexOf(String(current || '').toLowerCase());
    if (i < 0) return null;
    var other = FORMATS[1 - i];
    if (tried && tried.indexOf(other) >= 0) return null;
    return other;
  }

  function create(opts) {
    opts = opts || {};
    var http = opts.http;
    if (typeof http !== 'function') throw new TypeError('xtream.create: falta http');
    var base = normBase(opts.server);
    var username = str(opts.username);
    var password = str(opts.password);
    var timeout = opts.timeout || DEFAULT_TIMEOUT;
    var allowed = [];

    function apiUrl(action, params) {
      var u = base + '/player_api.php?username=' + enc(username) + '&password=' + enc(password);
      if (action) u += '&action=' + enc(action);
      if (params) Object.keys(params).forEach(function (k) {
        if (params[k] !== undefined && params[k] !== null && params[k] !== '') u += '&' + enc(k) + '=' + enc(params[k]);
      });
      return u;
    }

    function request(action, params) {
      var url = apiUrl(action, params);
      return Promise.resolve().then(function () { return http(url, { timeout: timeout }); }).then(null, function (err) {
        var timedOut = err && (err.code === 'TIMEOUT' || err.name === 'TimeoutError');
        throw XtreamError(timedOut ? 'TIMEOUT' : 'NETWORK',
          timedOut ? 'Tiempo de espera agotado al contactar con el servidor'
                   : 'No se pudo conectar con el servidor: ' + redactLib.safeMessage(err));
      }).then(function (res) {
        var status = res && res.status;
        if (status === 401 || status === 403) throw XtreamError('AUTH', 'El servidor rechazó las credenciales (HTTP ' + status + ')', { status: status });
        if (typeof status === 'number' && (status < 200 || status >= 300)) throw XtreamError('BAD_RESPONSE', 'El servidor respondió HTTP ' + status, { status: status });
        var text = res && res.body;
        if (typeof text !== 'string') throw XtreamError('BAD_RESPONSE', 'Respuesta vacía del servidor');
        try { return JSON.parse(text); }
        catch (e) { throw XtreamError('BAD_RESPONSE', /^\s*</.test(text) ? 'El servidor devolvió HTML en lugar de JSON' : 'La respuesta no es JSON válido'); }
      });
    }

    function list(action, params) {
      return request(action, params).then(function (d) {
        if (Array.isArray(d)) return d;
        // Algunos paneles devuelven {} / false / null cuando no hay datos.
        if (d === null || d === false || (d && typeof d === 'object' && !Object.keys(d).length)) return [];
        throw XtreamError('BAD_RESPONSE', 'Se esperaba una lista en la respuesta de ' + action);
      });
    }

    function categories(action) {
      return list(action).then(function (a) {
        return a.filter(function (c) { return c && c.category_id !== undefined; }).map(function (c) {
          return { id: str(c.category_id), name: str(c.category_name).trim() || 'Sin nombre' };
        });
      });
    }

    function auth() {
      return request('').then(function (d) {
        var ui = d && d.user_info;
        if (!ui || typeof ui !== 'object') throw XtreamError('BAD_RESPONSE', 'Respuesta de autenticación sin user_info');
        if (Number(ui.auth) !== 1) throw XtreamError('AUTH', 'Credenciales no válidas');
        if (ui.status && String(ui.status).toLowerCase() !== 'active') throw XtreamError('AUTH', 'Cuenta no activa (' + str(ui.status) + ')');
        allowed = formatsOf(ui);
        return {
          username: str(ui.username),
          status: str(ui.status),
          expDate: ui.exp_date ? Number(ui.exp_date) || null : null,
          maxConnections: Number(ui.max_connections) || null,
          allowedFormats: allowed.slice(),
          format: chooseFormat(allowed)
        };
      });
    }

    function liveUrl(id, format) {
      return base + '/live/' + enc(username) + '/' + enc(password) + '/' + enc(id) + '.' + (format || chooseFormat(allowed));
    }
    function movieUrl(id, ext) {
      return base + '/movie/' + enc(username) + '/' + enc(password) + '/' + enc(id) + '.' + enc(ext || 'mp4');
    }
    function episodeUrl(id, ext) {
      return base + '/series/' + enc(username) + '/' + enc(password) + '/' + enc(id) + '.' + enc(ext || 'mp4');
    }

    function liveStreams(categoryId) {
      return list('get_live_streams', { category_id: categoryId }).then(function (a) {
        return a.filter(function (s) { return s && s.stream_id !== undefined; }).map(function (s) {
          var id = str(s.stream_id);
          return { id: id, name: str(s.name).trim() || ('Canal ' + id), logo: str(s.stream_icon), group: str(s.category_id),
            epgId: str(s.epg_channel_id), kind: 'live', url: liveUrl(id) };
        });
      });
    }
    function vodStreams(categoryId) {
      return list('get_vod_streams', { category_id: categoryId }).then(function (a) {
        return a.filter(function (s) { return s && s.stream_id !== undefined; }).map(function (s) {
          var id = str(s.stream_id);
          var ext = str(s.container_extension) || 'mp4';
          return { id: id, name: str(s.name).trim() || ('Película ' + id), logo: str(s.stream_icon), group: str(s.category_id),
            rating: str(s.rating), ext: ext, kind: 'vod', url: movieUrl(id, ext) };
        });
      });
    }
    function seriesList(categoryId) {
      return list('get_series', { category_id: categoryId }).then(function (a) {
        return a.filter(function (s) { return s && s.series_id !== undefined; }).map(function (s) {
          return { id: str(s.series_id), name: str(s.name).trim() || ('Serie ' + s.series_id), logo: str(s.cover), group: str(s.category_id),
            plot: str(s.plot), rating: str(s.rating), kind: 'series' };
        });
      });
    }
    function seriesInfo(seriesId) {
      return request('get_series_info', { series_id: seriesId }).then(function (d) {
        if (!d || typeof d !== 'object' || Array.isArray(d) || !d.episodes || typeof d.episodes !== 'object') {
          throw XtreamError('BAD_RESPONSE', 'Respuesta de get_series_info sin episodios');
        }
        var nums = Object.keys(d.episodes).map(Number).filter(function (n) { return !isNaN(n); }).sort(function (a, b) { return a - b; });
        return {
          name: str(d.info && d.info.name),
          seasons: nums.map(function (n) {
            var eps = d.episodes[String(n)];
            return {
              number: n,
              episodes: (Array.isArray(eps) ? eps : []).filter(function (e) { return e && e.id !== undefined; }).map(function (e) {
                var ext = str(e.container_extension) || 'mp4';
                return { id: str(e.id), num: Number(e.episode_num) || 0, name: str(e.title).trim() || ('Episodio ' + e.id),
                  ext: ext, kind: 'episode', url: episodeUrl(str(e.id), ext) };
              })
            };
          })
        };
      });
    }

    return {
      auth: auth,
      liveCategories: function () { return categories('get_live_categories'); },
      vodCategories: function () { return categories('get_vod_categories'); },
      seriesCategories: function () { return categories('get_series_categories'); },
      liveStreams: liveStreams,
      vodStreams: vodStreams,
      series: seriesList,
      seriesInfo: seriesInfo,
      liveUrl: liveUrl,
      movieUrl: movieUrl,
      episodeUrl: episodeUrl,
      nextFormat: nextFormat,
      allowedFormats: function () { return allowed.slice(); }
    };
  }

  return { create: create, nextFormat: nextFormat, chooseFormat: chooseFormat, XtreamError: XtreamError, DEFAULT_TIMEOUT: DEFAULT_TIMEOUT };
}));
