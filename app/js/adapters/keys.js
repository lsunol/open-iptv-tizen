/* keys: registro de teclas de TV vía tizen.tvinputdevice con fallback seguro (nunca lanza). AC-19.
 * registerKeys(env?) -> { registered:[...], failed:[...], supported:bool }. env = { tizen } (inyectable en tests).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.keys = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var KEY_NAMES = [
    'MediaPlay', 'MediaPause', 'MediaPlayPause', 'MediaStop', 'MediaRewind', 'MediaFastForward',
    'ChannelUp', 'ChannelDown', 'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue',
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'
  ];

  function registerKeys(env) {
    var t = env && 'tizen' in env ? env.tizen : (typeof tizen !== 'undefined' ? tizen : undefined);
    var res = { registered: [], failed: [], supported: false };
    var dev = t && t.tvinputdevice;
    if (!dev) return res;
    res.supported = true;
    try {
      if (typeof dev.registerKeyBatch === 'function') {
        var done = false;
        try { dev.registerKeyBatch(KEY_NAMES.slice(), function () {}, function () {}); done = true; } catch (e) { /* cae a individual */ }
        if (done) { res.registered = KEY_NAMES.slice(); return res; }
      }
      for (var i = 0; i < KEY_NAMES.length; i++) {
        try { dev.registerKey(KEY_NAMES[i]); res.registered.push(KEY_NAMES[i]); }
        catch (e2) { res.failed.push(KEY_NAMES[i]); }
      }
    } catch (e3) { res.supported = false; }
    return res;
  }

  return { KEY_NAMES: KEY_NAMES, registerKeys: registerKeys };
}));
