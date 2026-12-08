/* router: pila de pantallas + pila de modales + semántica de Atrás (AC-28). Sin DOM: el DOM lo gestiona `host`.
 * createRouter({ host, toast, exit, now, exitWindowMs })
 *   host = { show(rec), hide(rec), destroy(rec) }   rec = { name, params, instance }
 *   register(name, create)  create(params, router) -> instance { el?, onShow?() (antes de host.show), onBack?() -> bool, destroy?() }
 *   push/replace/pop/reset, current(), depth(); openModal(handle{close()}) -> handle; closeModal(handle)
 *   back(): modal -> lo cierra; instance.onBack() true -> consumido; depth>1 -> pop; en la raíz: aviso y,
 *   a la segunda pulsación dentro de la ventana, exit(). Devuelve la acción tomada.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.router = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var EXIT_MSG = 'Pulsa Atrás otra vez para salir';

  function createRouter(opts) {
    opts = opts || {};
    var host = opts.host || { show: function () {}, hide: function () {}, destroy: function () {} };
    var toast = opts.toast || function () {};
    var exit = opts.exit || function () {};
    var now = opts.now || function () { return Date.now(); };
    var windowMs = opts.exitWindowMs || 2000;
    var defs = {};
    var stack = [];
    var modals = [];
    var lastRootBack = -Infinity;
    var api;

    function make(name, params) {
      var def = defs[name];
      if (!def) throw new Error('Pantalla no registrada: ' + name);
      var rec = { name: name, params: params || {}, instance: null };
      rec.instance = def(rec.params, api) || {};
      return rec;
    }
    function top() { return stack.length ? stack[stack.length - 1] : null; }
    function show(rec) {
      // onShow antes de host.show: la pantalla (re)renderiza su contenido y luego el host le da el foco.
      if (rec.instance && typeof rec.instance.onShow === 'function') rec.instance.onShow();
      host.show(rec);
    }
    function destroy(rec) {
      try { if (rec.instance && typeof rec.instance.destroy === 'function') rec.instance.destroy(); } catch (e) { /* ignorar */ }
      host.destroy(rec);
    }
    function closeModal(handle) {
      var i = modals.indexOf(handle);
      if (i < 0) return false;
      modals.splice(i, 1);
      try { handle.close(); } catch (e) { /* ignorar */ }
      return true;
    }
    function closeAllModals() { while (modals.length) closeModal(modals[modals.length - 1]); }

    function push(name, params) {
      closeAllModals();
      var prev = top();
      var rec = make(name, params);
      if (prev) host.hide(prev);
      stack.push(rec);
      show(rec);
      return rec;
    }
    function replace(name, params) {
      closeAllModals();
      var prev = stack.pop();
      if (prev) destroy(prev);
      var rec = make(name, params);
      stack.push(rec);
      show(rec);
      return rec;
    }
    function pop() {
      closeAllModals();
      if (stack.length <= 1) return false;
      destroy(stack.pop());
      show(top());
      return true;
    }
    // Vacía la pila y deja `name` como única pantalla.
    function reset(name, params) {
      closeAllModals();
      while (stack.length) destroy(stack.pop());
      var rec = make(name, params);
      stack.push(rec);
      show(rec);
      return rec;
    }

    function openModal(handle) { modals.push(handle); return handle; }

    function back() {
      if (modals.length) { closeModal(modals[modals.length - 1]); return 'modal'; }
      var t = top();
      if (t && t.instance && typeof t.instance.onBack === 'function' && t.instance.onBack()) return 'screen';
      if (stack.length > 1) { pop(); return 'pop'; }
      var n = now();
      if (n - lastRootBack <= windowMs) { lastRootBack = -Infinity; exit(); return 'exit'; }
      lastRootBack = n;
      toast(EXIT_MSG, windowMs);
      return 'warn';
    }

    api = {
      register: function (name, create) { defs[name] = create; },
      push: push, replace: replace, pop: pop, reset: reset, back: back,
      openModal: openModal, closeModal: closeModal,
      current: top,
      depth: function () { return stack.length; },
      modalCount: function () { return modals.length; },
      EXIT_MSG: EXIT_MSG
    };
    return api;
  }

  return { createRouter: createRouter, EXIT_MSG: EXIT_MSG };
}));
