/* focus: gestor de foco por zonas (Chromium 76 no tiene navegación espacial). AC-27.
 * Marcado: contenedores [data-zone] (data-axis="v"|"h", por defecto v) con hijos .focusable.
 * Dentro de la zona el movimiento es por índice (modelo nav); con las flechas del otro eje se pasa a la zona
 * anterior/siguiente (orden del DOM), así todo elemento es alcanzable y no hay trampas de foco.
 * Foco real = element.focus({preventScroll:true}) + clase .focused.
 * createFocus({ doc }) -> { enter(scope), pushScope(el), popScope(), handle(action), focusFirst(), focusEl(el), current(), refresh() }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(require('../lib/nav.js')); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.focus = factory(root.Iptv.nav); }
}(typeof self !== 'undefined' ? self : this, function (navLib) {
  'use strict';

  var SEL = '.focusable';

  function createFocus(opts) {
    var doc = opts.doc;
    var scope = null;
    var scopes = [];                 // pila de ámbitos (modales encima de la pantalla)
    var memory = new WeakMap();      // zona -> índice recordado
    var scopeLast = new WeakMap();   // ámbito -> último elemento enfocado
    var marked = null;

    function usable(el) { return !el.disabled && !el.hidden && el.getAttribute('aria-hidden') !== 'true'; }
    function itemsOf(zone) { return Array.prototype.filter.call(zone.querySelectorAll(SEL), usable); }
    function zones() {
      if (!scope) return [];
      var zs = Array.prototype.slice.call(scope.querySelectorAll('[data-zone]')).filter(function (z) { return itemsOf(z).length > 0; });
      if (!zs.length && itemsOf(scope).length) return [scope];
      return zs;
    }
    function locate(el) {
      var zs = zones();
      for (var i = 0; i < zs.length; i++) {
        var its = itemsOf(zs[i]);
        var j = its.indexOf(el);
        if (j >= 0) return { zones: zs, zi: i, zone: zs[i], items: its, index: j };
      }
      return null;
    }

    function focusEl(el) {
      if (!el) return false;
      if (marked && marked !== el) marked.classList.remove('focused');
      try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
      el.classList.add('focused');
      marked = el;
      try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e2) { /* ignorar */ }
      var loc = locate(el);
      if (loc) memory.set(loc.zone, loc.index);
      if (scope) scopeLast.set(scope, el);
      return true;
    }

    function focusZone(zone) {
      var its = itemsOf(zone);
      if (!its.length) return false;
      var i = memory.has(zone) ? memory.get(zone) : 0;
      if (i >= its.length) i = its.length - 1;
      return focusEl(its[i]);
    }

    // Zona con data-initial (si tiene elementos) tiene prioridad como foco inicial; si no, la primera.
    function focusFirst() {
      var zs = zones();
      for (var i = 0; i < zs.length; i++) if (zs[i].hasAttribute('data-initial')) return focusZone(zs[i]);
      return zs.length ? focusZone(zs[0]) : false;
    }

    // Activa un ámbito (pantalla) y enfoca lo último recordado o el primer elemento.
    function enter(el) {
      scope = el;
      var last = scopeLast.get(el);
      if (last && el.contains(last) && usable(last) && locate(last)) return focusEl(last);
      return focusFirst();
    }

    function pushScope(el) { if (scope) scopes.push(scope); return enter(el); }
    function popScope() {
      var prev = scopes.pop();
      if (prev && doc.body.contains(prev)) return enter(prev);
      scope = null;
      return false;
    }

    function current() {
      var a = doc.activeElement;
      return a && locate(a) ? a : null;
    }

    // Reajusta el foco tras cambiar el contenido del ámbito (lista re-renderizada, etc.).
    function refresh() {
      if (!scope) return false;
      if (current()) return true;
      return focusFirst();
    }

    function handle(action) {
      var isDir = ['UP', 'DOWN', 'LEFT', 'RIGHT'].indexOf(action) >= 0;
      var cur = current();
      if (!cur) return isDir ? focusFirst() : false;
      var loc = locate(cur);
      // Zonas con gestión propia (listas virtuales, búsqueda): zone._onKey(action, el) -> true si consume la tecla.
      if (typeof loc.zone._onKey === 'function' && loc.zone._onKey(action, cur)) return true;
      if (!isDir) return false;
      var axis = loc.zone.getAttribute('data-axis') === 'h' ? 'h' : 'v';
      var dir = (action === 'UP' || action === 'LEFT') ? -1 : 1;
      var along = axis === 'v' ? (action === 'UP' || action === 'DOWN') : (action === 'LEFT' || action === 'RIGHT');
      if (along) {
        var l = navLib.createList({ count: loc.items.length, visible: loc.items.length });
        l.setIndex(loc.index);
        if (l.move(dir)) focusEl(loc.items[l.index]);
        return true;
      }
      var nz = loc.zones[loc.zi + dir];
      if (nz) focusZone(nz);
      return true;
    }

    // Fija el elemento que recibirá el foco al volver a entrar en un ámbito (p. ej. tras cerrar el reproductor).
    function remember(scopeEl, el) { if (scopeEl && el) scopeLast.set(scopeEl, el); }

    return { remember: remember, enter: enter, pushScope: pushScope, popScope: popScope, handle: handle, focusFirst: focusFirst,
      focusEl: focusEl, current: current, refresh: refresh };
  }

  return { createFocus: createFocus };
}));
