/* nav: modelo puro de navegación en listas. AC-29. ES2018.
 * var l = createList({ count, pageSize, visible, wrap, index }); estado inmutable hacia fuera:
 * l.index, l.count, l.start (primer índice de la ventana visible), l.windowRange() -> {start,end}.
 * Métodos: move(delta) (clamp o wrap), next/prev, page(±1), home/end, setIndex, setCount, remember(key)/restore(key).
 * Devuelven true si el índice cambió. count=0 -> index=-1.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.nav = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function createList(opts) {
    opts = opts || {};
    var count = Math.max(0, opts.count | 0);
    var visible = Math.max(1, opts.visible | 0 || 1);
    var pageSize = Math.max(1, opts.pageSize | 0 || visible);
    var wrap = !!opts.wrap;
    var index = count ? 0 : -1;
    var start = 0;
    var memory = {};

    function clampIdx(i) { return count ? Math.min(Math.max(i, 0), count - 1) : -1; }
    function fixWindow() {
      if (index < 0) { start = 0; return; }
      if (index < start) start = index;
      else if (index >= start + visible) start = index - visible + 1;
      start = Math.max(0, Math.min(start, Math.max(0, count - visible)));
    }
    function set(i) {
      var n = clampIdx(i);
      var changed = n !== index;
      index = n; fixWindow();
      return changed;
    }
    var self = {
      get index() { return index; },
      get count() { return count; },
      get start() { return start; },
      get wrap() { return wrap; },
      windowRange: function () { return { start: start, end: count ? Math.min(count, start + visible) : 0 }; },
      setIndex: function (i) { return set(i | 0); },
      move: function (delta) {
        if (!count) return false;
        var t = index + delta;
        if (wrap) t = ((t % count) + count) % count;
        return set(t);
      },
      next: function () { return self.move(1); },
      prev: function () { return self.move(-1); },
      page: function (dir) {
        if (!count) return false;
        return set(index + (dir < 0 ? -pageSize : pageSize)); // las páginas siempre hacen clamp
      },
      home: function () { return set(0); },
      end: function () { return set(count - 1); },
      setCount: function (n) {
        count = Math.max(0, n | 0);
        index = count ? Math.min(Math.max(index, 0), count - 1) : -1;
        fixWindow();
      },
      remember: function (key) { memory[key] = index; },
      restore: function (key) {
        return Object.prototype.hasOwnProperty.call(memory, key) ? set(memory[key]) : false;
      }
    };
    return self;
  }

  return { createList: createList };
}));
