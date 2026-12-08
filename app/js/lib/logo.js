/* logo: helpers puros para el logo de canal con respaldo de iniciales (UX-REVIEW P1-2). UMD. ES2018. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.logo = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Tono 0..359 estable a partir del nombre.
  function hue(s) {
    s = String(s === undefined || s === null ? '' : s);
    var h = 0, i;
    for (i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
    return h;
  }

  // Hasta 2 letras mayúsculas: iniciales de las dos primeras palabras, o las dos primeras letras de una sola.
  function initials(name) {
    var s = String(name === undefined || name === null ? '' : name)
      // quita prefijos de proveedor tipo "|ES| ", "[ES] ", "(UK) ", "ES: ", "ES - "
      .replace(/^\s*(?:[|\[(][^|\])]{1,6}[|\])]\s*|[A-Z]{2,3}\s*[:\-]\s+)+/, '');
    var w = s.replace(/[^0-9A-Za-zÁÉÍÓÚÑÜáéíóúñü ]/g, ' ').split(' ').filter(Boolean);
    if (!w.length) return '?';
    return (w[0].charAt(0) + (w[1] ? w[1].charAt(0) : w[0].charAt(1))).toUpperCase();
  }

  function gradient(name) {
    var h = hue(name);
    return 'linear-gradient(135deg,hsl(' + h + ',55%,42%),hsl(' + ((h + 40) % 360) + ',55%,32%))';
  }

  // Solo http(s) es una URL de logo utilizable.
  function usableUrl(u) { return typeof u === 'string' && /^https?:\/\//i.test(u.trim()); }

  // Pinta el logo en `box` (span reutilizado por el pool de filas). `doc` inyectable para tests.
  function paint(box, name, url, doc) {
    var tok = box._tok = (box._tok || 0) + 1;
    if (box.classList) box.classList.remove('has-img');
    box.style.background = gradient(name);
    while (box.firstChild) box.removeChild(box.firstChild);
    box.textContent = initials(name);
    if (!usableUrl(url)) return;
    var img = new (doc ? doc.defaultView.Image : Image)();
    img.onload = function () {
      if (box._tok !== tok) return; // la fila se reutilizó para otro canal
      box.textContent = '';
      box.style.background = ''; // el fondo claro de las imágenes lo da el CSS (.logo.has-img)
      if (box.classList) box.classList.add('has-img');
      box.appendChild(img);
    };
    img.src = url.trim(); // onerror: se queda el respaldo de iniciales
  }

  return { hue: hue, initials: initials, gradient: gradient, usableUrl: usableUrl, paint: paint };
}));
