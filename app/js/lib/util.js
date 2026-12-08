/* util: utilidades puras (sin DOM ni tizen). UMD mínimo: window.Iptv.util | module.exports. ES2018. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.util = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Minúsculas + sin acentos/diacríticos (para búsqueda). "Canción" -> "cancion".
  function fold(s) {
    if (s === null || s === undefined) return '';
    var t = String(s);
    if (t.normalize) t = t.normalize('NFD');
    return t.replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

  function utf8Encode(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        var d = str.charCodeAt(i + 1);
        if (d >= 0xdc00 && d <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; }
      }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }

  function utf8Decode(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length;) {
      var b = bytes[i++], c;
      if (b < 0x80) c = b;
      else if (b >= 0xc0 && b < 0xe0) { c = ((b & 31) << 6) | (bytes[i++] & 63); }
      else if (b >= 0xe0 && b < 0xf0) { c = ((b & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63); }
      else if (b >= 0xf0) { c = ((b & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63); }
      else c = 0xfffd;
      if (c >= 0x10000) { c -= 0x10000; s += String.fromCharCode(0xd800 + (c >> 10), 0xdc00 + (c & 1023)); }
      else s += String.fromCharCode(c);
    }
    return s;
  }

  // String Unicode -> base64 de sus bytes UTF-8.
  function b64EncodeUtf8(str) {
    var b = utf8Encode(String(str)), out = '';
    for (var i = 0; i < b.length; i += 3) {
      var n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
      out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] +
        (i + 1 < b.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < b.length ? B64[n & 63] : '=');
    }
    return out;
  }

  // base64 (admite url-safe y sin relleno) -> string Unicode. Entrada inválida -> ''.
  function b64DecodeUtf8(b64) {
    if (b64 === null || b64 === undefined) return '';
    var s = String(b64).replace(/[\s=]+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    if (/[^A-Za-z0-9+/]/.test(s) || s.length % 4 === 1) return '';
    var bytes = [], buf = 0, bits = 0;
    for (var i = 0; i < s.length; i++) {
      buf = (buf << 6) | B64.indexOf(s[i]); bits += 6;
      if (bits >= 8) { bits -= 8; bytes.push((buf >> bits) & 255); buf &= (1 << bits) - 1; }
    }
    return utf8Decode(bytes);
  }

  var seq = 0;
  // Id corto único (no criptográfico): tiempo + contador + azar.
  function uid(prefix) {
    seq = (seq + 1) % 1679616;
    return (prefix || '') + Date.now().toString(36) + seq.toString(36) + Math.floor(Math.random() * 1296).toString(36);
  }

  // Hash estable (djb2) de un string -> base36. Para ids de canal M3U sin id propio.
  function hashId(str) {
    var h = 5381, s = String(str);
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  function clamp(n, min, max) { return Math.min(Math.max(n, min), max); }

  return { fold: fold, b64EncodeUtf8: b64EncodeUtf8, b64DecodeUtf8: b64DecodeUtf8, uid: uid, hashId: hashId, clamp: clamp };
}));
