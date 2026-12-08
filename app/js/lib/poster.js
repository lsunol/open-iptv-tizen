/* poster: pintado de pósters de película con respaldo (degradado + icono + iniciales) y carga diferida de la imagen.
 * La imagen no se pide al instante: se programa con retardo y token; si el nodo se recicla antes, se cancela
 * (en la TV evita decodificar pósters grandes de filas por las que solo se pasa). UMD, ES2018, sin dependencias.
 * paint(box, name, url, { doc, icon(name)->Node, delay, setTimeout, clearTimeout, raf }) · clear(box)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(require('./logo.js')); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.poster = factory(root.Iptv.logo); }
}(typeof self !== 'undefined' ? self : this, function (logoLib) {
  'use strict';

  var DELAY = 120;

  function release(box) {
    if (box._timer) { (box._clearT || clearTimeout)(box._timer); box._timer = null; }
    var img = box._img;
    if (img) {
      img.onload = img.onerror = null;
      if (img.removeAttribute) img.removeAttribute('src'); // libera la decodificación
      box._img = null;
    }
    while (box.firstChild) box.removeChild(box.firstChild);
  }

  function clear(box) { box._tok = (box._tok || 0) + 1; release(box); }

  function paint(box, name, url, o) {
    o = o || {};
    var doc = o.doc || (typeof document !== 'undefined' ? document : null);
    var setT = o.setTimeout || setTimeout;
    box._clearT = o.clearTimeout || clearTimeout;
    var tok = box._tok = (box._tok || 0) + 1;
    release(box);
    var fb = doc.createElement('span');
    fb.className = 'poster-fb';
    fb.style.background = logoLib.gradient(name);
    if (o.icon) fb.appendChild(o.icon('film'));
    var b = doc.createElement('b');
    b.textContent = logoLib.initials(name);
    fb.appendChild(b);
    box.appendChild(fb);
    if (!logoLib.usableUrl(url)) return;
    var delay = o.delay === undefined ? DELAY : o.delay;
    box._timer = setT(function () {
      box._timer = null;
      if (box._tok !== tok) return; // el nodo se reutilizó para otra película
      var img = new (doc.defaultView && doc.defaultView.Image ? doc.defaultView.Image : Image)();
      box._img = img;
      img.className = 'poster-img';
      img.alt = '';
      img.onload = function () {
        if (box._tok !== tok) return;
        box.appendChild(img);
        var raf = o.raf || (typeof requestAnimationFrame !== 'undefined' ? requestAnimationFrame : function (f) { setT(f, 16); });
        raf(function () { if (box._tok === tok) img.className = 'poster-img on'; });
      };
      // onerror: se queda el respaldo
      img.src = String(url).trim();
    }, delay);
  }

  return { paint: paint, clear: clear, DELAY: DELAY };
}));
