/* platform: acceso a tizen.* / webapis.* con fallback de escritorio. Nunca lanza. ES2018.
 * Todas las funciones aceptan env = { tizen, window } para tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.platform = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function getTizen(env) {
    if (env && 'tizen' in env) return env.tizen;
    return typeof tizen !== 'undefined' ? tizen : undefined;
  }

  function isTizen(env) {
    var t = getTizen(env);
    return !!(t && t.application);
  }

  // Sale de la app. Devuelve true si lo intentó vía tizen.application; false si usó el fallback de escritorio.
  function exitApp(env) {
    var t = getTizen(env);
    try {
      if (t && t.application && typeof t.application.getCurrentApplication === 'function') {
        t.application.getCurrentApplication().exit();
        return true;
      }
    } catch (e) { /* cae al fallback */ }
    try {
      var w = (env && env.window) || (typeof window !== 'undefined' ? window : null);
      if (w && typeof w.close === 'function') w.close();
    } catch (e2) { /* ignorar */ }
    return false;
  }

  function appId(env) {
    var t = getTizen(env);
    try { return t && t.application ? t.application.getCurrentApplication().appInfo.id : null; } catch (e) { return null; }
  }

  return { isTizen: isTizen, exitApp: exitApp, appId: appId };
}));
