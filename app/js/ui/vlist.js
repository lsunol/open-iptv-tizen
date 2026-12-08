/* vlist: lista virtual de filas de altura fija con pool de nodos (≤ `visible` filas en el DOM, sea cual sea el total).
 * El movimiento es por índice (modelo nav), no por geometría. El foco real lo da el gestor de foco; aquí se
 * conecta la zona con zone._onKey (ver focus.js). create({ doc, focus, name, rowClass, visible, rowHeight, fill, onSelect, onActive, onEdge })
 * -> { el, setCount(n, index?), index(), count(), start(), rows(), paint(), focusCurrent(), setIndex(i), nodeCount() }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(require('../lib/nav.js')); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.vlist = factory(root.Iptv.nav); }
}(typeof self !== 'undefined' ? self : this, function (navLib) {
  'use strict';

  function create(o) {
    var doc = o.doc, focus = o.focus;
    var visible = o.visible, rowH = o.rowHeight;
    var list = navLib.createList({ count: 0, visible: visible, pageSize: Math.max(1, visible - 1) });
    var zone = doc.createElement('div');
    zone.className = 'vlist';
    zone.setAttribute('data-zone', o.name);
    zone.style.height = (visible * rowH) + 'px';
    var rows = [];
    for (var k = 0; k < visible; k++) {
      var r = doc.createElement('button');
      r.type = 'button';
      r.className = 'btn focusable row' + (o.rowClass ? ' ' + o.rowClass : '');
      r.style.top = (k * rowH) + 'px';
      r.style.height = (rowH - 6) + 'px';
      r.hidden = true;
      r.addEventListener('click', onClick);
      zone.appendChild(r);
      rows.push(r);
    }

    function onClick(ev) {
      var i = Number(ev.currentTarget.getAttribute('data-index'));
      if (isNaN(i)) return;
      list.setIndex(i); paint();
      focusCurrent();
      if (o.onSelect) o.onSelect(list.index);
    }

    function paint() {
      var rg = list.windowRange();
      for (var k = 0; k < rows.length; k++) {
        var i = rg.start + k, row = rows[k];
        if (i < rg.end) {
          row.hidden = false;
          row.setAttribute('data-index', String(i));
          o.fill(row, i, i === list.index);
        } else {
          row.hidden = true;
          row.removeAttribute('data-index');
        }
      }
    }

    function currentRow() {
      if (list.index < 0) return null;
      return rows[list.index - list.windowRange().start] || null;
    }
    function focusCurrent() {
      var row = currentRow();
      return row ? focus.focusEl(row) : false;
    }

    function moved(changed) {
      if (!changed) return;
      paint();
      focusCurrent();
      if (o.onActive) o.onActive(list.index);
    }

    zone._onKey = function (action) {
      if (!list.count) return false;
      switch (action) {
        case 'DOWN': moved(list.move(1)); return true;
        case 'UP':
          if (list.index <= 0) { if (o.onEdge) o.onEdge('UP'); return true; }
          moved(list.move(-1)); return true;
        case 'CH_DOWN': moved(list.page(1)); return true;
        case 'CH_UP': moved(list.page(-1)); return true;
        case 'LEFT': case 'RIGHT': if (o.onEdge) o.onEdge(action); return true;
        default: return false;
      }
    };

    return {
      el: zone,
      setCount: function (n, index) {
        list.setCount(n);
        list.setIndex(index === undefined ? 0 : index);
        paint();
      },
      setIndex: function (i) { list.setIndex(i); paint(); },
      index: function () { return list.index; },
      count: function () { return list.count; },
      start: function () { return list.start; },
      rows: function () { return rows; },
      nodeCount: function () { return rows.length; },
      paint: paint,
      focusCurrent: focusCurrent,
      currentRow: currentRow,
      hasFocus: function () { return rows.indexOf(doc.activeElement) >= 0; }
    };
  }

  return { create: create };
}));
