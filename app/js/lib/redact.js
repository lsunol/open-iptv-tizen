/* redact: oculta credenciales en texto/URLs antes de loguear o mostrar. UMD, puro. ES2018. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.redact = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function redact(input) {
    if (input === null || input === undefined) return '';
    var s = String(input);
    // scheme://user:pass@host  y  scheme://token@host
    s = s.replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s\/?#@]+@/gi, '$1***:***@');
    // query con username/password/token (también en JSON/ texto: "password":"x" y password: x)
    s = s.replace(/([?&;\s]|^)(username|user|password|passwd|pass|pwd|token|api_key|apikey|auth|secret)=([^&#\s"'<>]*)/gi, '$1$2=***');
    s = s.replace(/(["'])(username|user|password|passwd|pass|pwd|token|api_key|apikey|auth|secret)\1\s*:\s*(["'])(?:(?!\3).)*\3/gi, '$1$2$1:$3***$3');
    // rutas Xtream /live|movie|series/<user>/<pass>/<id>
    s = s.replace(/(\/(?:live|movie|series|timeshift)\/)[^\/\s?#]+\/[^\/\s?#]+(?=\/)/gi, '$1***/***');
    return s;
  }

  // Mensaje seguro de un Error/valor cualquiera.
  function safeMessage(err) {
    if (err && typeof err === 'object' && err.message !== undefined) return redact(err.message);
    return redact(err);
  }

  return { redact: redact, safeMessage: safeMessage };
}));
