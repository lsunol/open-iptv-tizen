/* http: adaptador XHR con timeout obligatorio. Contrato de xtream.js:
 *   http(url, { timeout }) -> Promise<{ status, body }>; rechaza con Error de .code 'TIMEOUT' | 'NETWORK'.
 * createHttp({ XMLHttpRequest }) permite inyectar el XHR (tests). Sin DOM ni tizen. ES2018.
 * Nota: el reintento http<->https por TLS (PLAN §1) no se hace aquí; se decide en la capa de fuentes (T-12).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.http = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFAULT_TIMEOUT = 20000;

  function httpError(code, message) {
    var e = new Error(message);
    e.code = code;
    e.name = code === 'TIMEOUT' ? 'TimeoutError' : 'NetworkError';
    return e;
  }

  function createHttp(env) {
    env = env || {};
    return function http(url, opts) {
      var timeout = (opts && opts.timeout > 0) ? opts.timeout : DEFAULT_TIMEOUT;
      var XHR = env.XMLHttpRequest || (typeof XMLHttpRequest !== 'undefined' ? XMLHttpRequest : null);
      return new Promise(function (resolve, reject) {
        if (!XHR) { reject(httpError('NETWORK', 'XMLHttpRequest no disponible')); return; }
        var done = false, timer = null, xhr;
        function finish(fn, v) {
          if (done) return;
          done = true;
          if (timer) clearTimeout(timer);
          fn(v);
        }
        try {
          xhr = new XHR();
          xhr.open('GET', String(url), true);
          xhr.responseType = 'text';
          xhr.timeout = timeout; // además del temporizador propio (algunos motores lo ignoran)
          xhr.onload = function () {
            finish(resolve, { status: xhr.status, body: typeof xhr.responseText === 'string' ? xhr.responseText : '' });
          };
          xhr.onerror = function () { finish(reject, httpError('NETWORK', 'Error de red')); };
          xhr.onabort = function () { finish(reject, httpError('NETWORK', 'Petición cancelada')); };
          xhr.ontimeout = function () { finish(reject, httpError('TIMEOUT', 'Tiempo de espera agotado')); };
          timer = setTimeout(function () {
            finish(reject, httpError('TIMEOUT', 'Tiempo de espera agotado'));
            try { xhr.abort(); } catch (e) { /* ignorar */ }
          }, timeout);
          xhr.send();
        } catch (e) {
          finish(reject, httpError('NETWORK', 'No se pudo iniciar la petición'));
        }
      });
    };
  }

  return { createHttp: createHttp, http: createHttp(), DEFAULT_TIMEOUT: DEFAULT_TIMEOUT };
}));
