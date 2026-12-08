/* components: toast, loading (con retardo), vista de error, modal y botones. Solo textContent (nada de innerHTML).
 * createLoadingTracker es puro (sin DOM) y testeable; createComponents({doc, focus, router}) usa el DOM.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.components = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var LOADING_DELAY = 300; // AC-33: indicador solo si la carga supera 300 ms

  // Muestra el indicador si hay trabajo pendiente tras `delay` ms; lo oculta cuando termina el último (éxito o fallo).
  function createLoadingTracker(opts) {
    var show = opts.show, hide = opts.hide;
    var delay = opts.delay === undefined ? LOADING_DELAY : opts.delay;
    var setT = opts.setTimeout || setTimeout, clearT = opts.clearTimeout || clearTimeout;
    var pending = 0, timer = null, visible = false;

    function start(label) {
      pending++;
      if (pending === 1) {
        timer = setT(function () { timer = null; if (pending > 0) { visible = true; show(label); } }, delay);
      }
    }
    function end() {
      if (pending > 0) pending--;
      if (pending === 0) {
        if (timer !== null) { clearT(timer); timer = null; }
        if (visible) { visible = false; hide(); }
      }
    }
    return {
      track: function (promise, label) {
        start(label);
        return Promise.resolve(promise).then(function (v) { end(); return v; }, function (e) { end(); throw e; });
      },
      isVisible: function () { return visible; },
      pending: function () { return pending; }
    };
  }

  function createComponents(deps) {
    var doc = deps.doc, focus = deps.focus, router = deps.router;
    var toastTimer = null;

    function el(tag, cls, text) {
      var e = doc.createElement(tag);
      if (cls) e.className = cls;
      if (text !== undefined && text !== null) e.textContent = String(text);
      return e;
    }

    // Icono del sprite inline de index.html (Lucide): <svg class="i cls"><use href="#i-name"/></svg>. Solo se invoca si se pide icono.
    var SVGNS = 'http://www.w3.org/2000/svg', XLINK = 'http://www.w3.org/1999/xlink';
    function icon(name, cls) {
      var s = doc.createElementNS(SVGNS, 'svg');
      s.setAttribute('class', 'i' + (cls ? ' ' + cls : ''));
      s.setAttribute('aria-hidden', 'true');
      var u = doc.createElementNS(SVGNS, 'use');
      u.setAttributeNS(XLINK, 'xlink:href', '#i-' + name);
      u.setAttribute('href', '#i-' + name);
      s.appendChild(u);
      return s;
    }

    // iconName opcional: sin él, className queda exactamente "btn focusable [cls]".
    function button(label, onClick, cls, iconName) {
      var b = el('button', 'btn focusable' + (cls ? ' ' + cls : ''), iconName ? null : label);
      if (iconName) { b.appendChild(icon(iconName)); b.appendChild(doc.createTextNode(String(label))); }
      b.type = 'button';
      if (onClick) b.addEventListener('click', onClick);
      return b;
    }

    // #toast = contenedor a todo el ancho; se recrea .toast-pill en cada aviso para repetir la animación de entrada.
    var TOAST_ICON = { ok: 'check', info: 'info', error: 'circle-alert' };
    function toast(message, ms, type) {
      var t = doc.getElementById('toast');
      if (!t) return;
      var ty = TOAST_ICON[type] ? type : 'ok';
      while (t.firstChild) t.removeChild(t.firstChild);
      var pill = el('div', 'toast-pill ' + ty);
      var ic = el('span', 'toast-ic');
      if (doc.createElementNS) ic.appendChild(icon(TOAST_ICON[ty]));
      pill.appendChild(ic);
      pill.appendChild(el('span', 'toast-msg', message));
      t.appendChild(pill);
      t.className = 'toast visible';
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { t.className = 'toast'; toastTimer = null; }, ms || 3000);
    }

    var loadingEl = null;
    var loading = createLoadingTracker({
      show: function (label) {
        loadingEl = doc.getElementById('loading');
        if (!loadingEl) return;
        loadingEl.querySelector('.loading-text').textContent = label || 'Cargando…';
        loadingEl.className = 'loading visible';
      },
      hide: function () { if (loadingEl) loadingEl.className = 'loading'; }
    });

    // Panel de error con acciones (AC-31): [{label, onClick}]. Los botones forman una zona horizontal.
    function errorView(o) {
      // Con o.icon: estado vacío/error v2 centrado con icono; sin él, el panel v1 (pantallas aún no migradas).
      var box = el('div', 'error-view' + (o.icon ? ' empty' : ''));
      box.setAttribute('role', 'alert');
      if (o.icon) {
        var ico = el('div', 'empty-ic' + (o.tone === 'error' ? ' err' : ''));
        ico.appendChild(icon(o.icon, 'i-xl'));
        box.appendChild(ico);
      }
      box.appendChild(el('h2', 'error-title', o.title || 'Ha ocurrido un error'));
      box.appendChild(el('p', 'error-message', o.message || ''));
      var row = el('div', 'button-row');
      row.setAttribute('data-zone', 'actions');
      row.setAttribute('data-axis', 'h');
      (o.actions || []).forEach(function (a) { row.appendChild(button(a.label, a.onClick, a.primary ? 'primary' : '', a.icon)); });
      box.appendChild(row);
      return box;
    }

    // Modal con foco atrapado en su ámbito; Atrás lo cierra (lo gestiona el router). buttons: [{label,onClick,primary,danger}]
    function modal(o) {
      var host = doc.getElementById('modal-root');
      var overlay = el('div', 'modal-overlay');
      var dlg = el('div', 'modal');
      dlg.setAttribute('role', 'dialog');
      if (o.icon) {
        var head = el('div', 'modal-head');
        var mi = el('div', 'modal-ic' + (o.tone === 'info' ? ' info' : ''));
        mi.appendChild(icon(o.icon, 'i-m'));
        head.appendChild(mi);
        head.appendChild(el('h2', 'modal-title', o.title || ''));
        dlg.appendChild(head);
      } else dlg.appendChild(el('h2', 'modal-title', o.title || ''));
      if (o.message) dlg.appendChild(el('p', 'modal-message', o.message));
      var row = el('div', 'button-row');
      row.setAttribute('data-zone', 'modal-actions');
      row.setAttribute('data-axis', 'h');
      var handle = { el: overlay, close: function () {
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        focus.popScope();
        if (o.onClose) o.onClose();
      } };
      (o.buttons || [{ label: 'Aceptar', primary: true }]).forEach(function (b) {
        row.appendChild(button(b.label, function () {
          router.closeModal(handle);
          if (b.onClick) b.onClick();
        }, (b.primary ? 'primary' : '') + (b.danger ? ' danger' : ''), b.icon));
      });
      dlg.appendChild(row);
      overlay.appendChild(dlg);
      host.appendChild(overlay);
      router.openModal(handle);
      focus.pushScope(dlg);
      return handle;
    }

    return { el: el, icon: icon, button: button, toast: toast, loading: loading, errorView: errorView, modal: modal };
  }

  return { createLoadingTracker: createLoadingTracker, createComponents: createComponents, LOADING_DELAY: LOADING_DELAY };
}));
