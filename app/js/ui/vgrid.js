/* vgrid: rejilla virtual de tarjetas (pósters) con pool de nodos fijo: (visibleRows + 2) × cols (20 con 2 filas × 5).
 * El movimiento es por índice (←→ ±1, ↑↓ ±cols, CH± = página); la ventana se desplaza con transform: translateY (GPU).
 * Mismo contrato que vlist: create({ doc, focus, name, cols, visibleRows, rowHeight, colWidth, fill, onSelect, onActive, onEdge })
 * -> { el, setCount(n, index?), setIndex, index, count, firstRow, rows, nodeCount, paint, focusCurrent, currentRow, hasFocus }
 * fill(card, i) solo se llama cuando el nodo cambia de elemento (o tras setCount).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.vgrid = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Lógica pura de movimiento. Devuelve índice destino, o { edge: 'LEFT'|'UP' } si hay que salir de la rejilla, o -1 (sin cambio).
  function targetIndex(action, i, n, cols, pageRows) {
    var col = i % cols, row = Math.floor(i / cols), last = Math.floor((n - 1) / cols);
    switch (action) {
      case 'LEFT': return col > 0 ? i - 1 : { edge: 'LEFT' };
      case 'RIGHT': return i + 1 < n ? i + 1 : -1;
      case 'UP': return row > 0 ? i - cols : { edge: 'UP' };
      case 'DOWN': return i + cols < n ? i + cols : (row < last ? n - 1 : -1);
      case 'CH_DOWN': return Math.min(n - 1, i + pageRows * cols);
      case 'CH_UP': return Math.max(0, i - pageRows * cols);
      default: return -1;
    }
  }

  // Primera fila de la ventana: la mínima variación que mantiene la fila del foco dentro de las `vis` filas visibles.
  function windowFirstRow(first, row, vis, totalRows) {
    if (row < first) first = row;
    else if (row >= first + vis) first = row - vis + 1;
    return Math.max(0, Math.min(first, Math.max(0, totalRows - vis)));
  }

  function create(o) {
    var doc = o.doc, focus = o.focus;
    var cols = o.cols, vis = o.visibleRows, rowH = o.rowHeight, colW = o.colWidth || 272;
    var poolRows = vis + 2;
    var count = 0, index = -1, first = 0, gen = 0;
    var zone = doc.createElement('div');
    zone.className = 'vgrid col-posters';
    zone.setAttribute('data-zone', o.name);
    var grid = doc.createElement('div');
    grid.className = 'pgrid';
    zone.appendChild(grid);
    // La ventana recorta con overflow:hidden, pero scrollIntoView (focus.focusEl) podría desplazarla: se anula.
    function resetScroll() { zone.scrollTop = 0; zone.scrollLeft = 0; }
    if (zone.addEventListener) zone.addEventListener('scroll', resetScroll);

    var cards = [];
    for (var k = 0; k < poolRows * cols; k++) {
      var c = doc.createElement('button');
      c.type = 'button';
      c.className = 'focusable pcard';
      c.hidden = true;
      c._i = -1; c._g = -1;
      c.addEventListener('click', onClick);
      grid.appendChild(c);
      cards.push(c);
    }

    function totalRows() { return count ? Math.ceil(count / cols) : 0; }

    function onClick(ev) {
      var i = Number(ev.currentTarget.getAttribute('data-index'));
      if (isNaN(i)) return;
      index = i; first = windowFirstRow(first, Math.floor(i / cols), vis, totalRows());
      paint(); focusCurrent();
      if (o.onSelect) o.onSelect(index);
    }

    function paint() {
      var transform = 'translateY(' + (-first * rowH) + 'px)';
      grid.style.webkitTransform = transform; grid.style.transform = transform;
      var r0 = Math.max(0, first - 1), r1 = Math.min(totalRows() - 1, first + vis);
      var used = {};
      for (var r = r0; r <= r1; r++) {
        for (var cc = 0; cc < cols; cc++) {
          var i = r * cols + cc;
          if (i >= count) break;
          var slot = (r % poolRows) * cols + cc, card = cards[slot];
          used[slot] = true;
          card.hidden = false;
          if (card._i !== i || card._g !== gen) {
            card._i = i; card._g = gen;
            card.setAttribute('data-index', String(i));
            card.style.left = (cc * colW) + 'px';
            card.style.top = (r * rowH) + 'px';
            o.fill(card, i);
          }
        }
      }
      for (var s = 0; s < cards.length; s++) {
        if (!used[s]) {
          if (!cards[s].hidden) { cards[s].hidden = true; cards[s].removeAttribute('data-index'); cards[s]._i = -1; }
        }
      }
    }

    function currentRow() {
      if (index < 0) return null;
      var card = cards[(Math.floor(index / cols) % poolRows) * cols + (index % cols)];
      return card && card._i === index && !card.hidden ? card : null;
    }
    function focusCurrent() {
      var card = currentRow();
      var ok = card ? focus.focusEl(card) : false;
      resetScroll();
      return ok;
    }

    function moveTo(n) {
      if (n === index) return;
      index = n;
      first = windowFirstRow(first, Math.floor(n / cols), vis, totalRows());
      paint(); focusCurrent();
      if (o.onActive) o.onActive(index);
    }

    zone._onKey = function (action) {
      if (!count) return false;
      if (['LEFT', 'RIGHT', 'UP', 'DOWN', 'CH_UP', 'CH_DOWN'].indexOf(action) < 0) return false;
      var t = targetIndex(action, index, count, cols, vis);
      if (t !== null && typeof t === 'object') { if (o.onEdge) o.onEdge(t.edge); return true; }
      if (t >= 0) moveTo(t);
      return true;
    };

    return {
      el: zone,
      setCount: function (n, i) {
        count = Math.max(0, n | 0); gen++;
        index = count ? Math.min(Math.max(i === undefined ? 0 : i, 0), count - 1) : -1;
        first = count ? windowFirstRow(Math.min(first, Math.max(0, totalRows() - vis)), Math.floor(index / cols), vis, totalRows()) : 0;
        paint();
      },
      setIndex: function (i) {
        if (!count) return;
        index = Math.min(Math.max(i | 0, 0), count - 1);
        first = windowFirstRow(first, Math.floor(index / cols), vis, totalRows());
        paint();
      },
      index: function () { return index; },
      count: function () { return count; },
      firstRow: function () { return first; },
      rows: function () { return cards; },
      nodeCount: function () { return cards.length; },
      paint: paint,
      focusCurrent: focusCurrent,
      currentRow: currentRow,
      hasFocus: function () { return cards.indexOf(doc.activeElement) >= 0; }
    };
  }

  return { create: create, targetIndex: targetIndex, windowFirstRow: windowFirstRow };
}));
