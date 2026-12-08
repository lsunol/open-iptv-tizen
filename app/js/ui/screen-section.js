/* screen-section: sección Directo (T-13). Búsqueda arriba, columna de grupos (con contador) a la izquierda, lista
 * virtual de canales y panel de vista previa (UX v2 F2). Películas (kind 'vod') usa una rejilla virtual de pósters (vgrid, F3). Con ≥2 letras en la búsqueda la lista pasa a ser plana (todos los grupos).
 * Foco inicial en el primer grupo; Derecha/OK pasa a canales; Izquierda/Atrás vuelve a grupos; Atrás sale de la búsqueda.
 * Zonas (data-zone): search · groups · channels. Sirve también Películas (kind 'vod', T-16); Series sigue provisional.
 * create(ctx) -> factory(params, router) -> { el, onShow, onBack, destroy }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../lib/section-model.js'), require('../lib/logo.js'), require('../lib/poster.js'));
  } else { root.Iptv = root.Iptv || {}; root.Iptv.screenSection = factory(root.Iptv.sectionModel, root.Iptv.logo, root.Iptv.poster); }
}(typeof self !== 'undefined' ? self : this, function (modelLib, logoLib, posterLib) {
  'use strict';

  var VISIBLE = 16, ROW_H = 56, SEARCH_DELAY = 250, COLS = 8, POSTER_ROWS = 3, POSTER_ROW_H = 292, POSTER_COL_W = 172, PREVIEW_DELAY = 150;
  var TITLES = { live: 'TV en directo', vod: 'Películas' };
  var ICONS = { live: 'tv', vod: 'clapperboard' };
  // Textos por tipo de sección (Directo / Películas).
  var TEXTS = {
    live: { loading: 'Cargando canales…', fail: 'No se pudieron cargar los canales', noSource: 'para ver la TV en directo',
      emptyTitle: 'Sin canales', empty: 'La fuente activa no contiene canales en directo.', search: 'Buscar canal (mín. 2 letras)',
      searchLabel: 'Buscar canal', unit: 'canales', unit1: 'canal' },
    vod: { loading: 'Cargando películas…', fail: 'No se pudieron cargar las películas', noSource: 'para ver películas',
      emptyTitle: 'Sin películas', empty: 'La fuente activa no contiene películas (VOD).', search: 'Buscar película (mín. 2 letras)',
      searchLabel: 'Buscar película', unit: 'películas', unit1: 'película' }
  };

  function now() { return typeof performance !== 'undefined' ? performance.now() : Date.now(); }

  function create(ctx) {
    var cache = ctx.sectionCache = ctx.sectionCache || {};
    return function (params, router) {
      var ui = ctx.ui, focus = ctx.focus;
      var kind = params.kind === 'vod' ? 'vod' : 'live';
      var T = TEXTS[kind];
      var el = ui.el('div', 'screen screen-section k-' + kind);
      el.setAttribute('data-kind', kind);
      var body = ui.el('div', 'section-body');
      var source = null;
      var fromPlayer = false;
      var model = null, groupIdx = 0, query = '', timer = null, destroyed = false, started = false;
      var chMemory = {};            // vista (grupo/búsqueda) -> índice de canal recordado
      var view = { mode: 'group', items: [] };
      var groupsList = null, chList = null, input = null, status = null, empty = null, pos = null, pv = null;
      var inst;

      var secTitle = ui.el('div', 'sec-title');
      var secIc = ui.el('span', 'sec-ic');
      secIc.appendChild(ui.icon(ICONS[kind], 'i-m'));
      secTitle.appendChild(secIc);
      secTitle.appendChild(ui.el('h1', 'title', TITLES[kind] || 'Sección'));
      el.appendChild(secTitle);
      el.appendChild(body);

      function active() { var c = router.current(); return !destroyed && !!c && c.instance === inst; }
      function clearBody() { while (body.firstChild) body.removeChild(body.firstChild); groupsList = chList = input = pv = null; }

      function showError(title, message, actions, icon, tone) {
        clearBody();
        var pc = ui.el('div', 'page-center');
        pc.appendChild(ui.errorView({ title: title, message: message, actions: actions, icon: icon, tone: tone }));
        body.appendChild(pc);
        if (active()) focus.enter(el);
      }

      function errorFor(err) {
        var code = err && err.code;
        if (code === 'NO_SOURCE') return ['No hay fuente activa', 'Añade o activa una fuente en Fuentes ' + T.noSource + '.', true, 'list-video'];
        if (code === 'AUTH') return ['Credenciales rechazadas', 'Usuario o contraseña incorrectos. Revisa la fuente.', false, 'lock'];
        if (code === 'TIMEOUT') return ['El servidor no responde', 'Tiempo de espera agotado. Comprueba la conexión.', false, 'wifi-off'];
        if (code === 'NETWORK') return ['Error de red', 'No se pudo conectar con el servidor. Comprueba la conexión.', false, 'wifi-off'];
        if (code === 'EMPTY' || code === 'NO_HEADER') return ['Lista no válida', String(err.message), false, 'triangle-alert'];
        return [T.fail, String(err && err.message ? err.message : 'Error desconocido'), false, 'triangle-alert'];
      }

      function load(force) {
        source = ctx.sourcesLib.getActive(ctx.getState().sources);
        var key = modelLib.sourceKey(source);
        if (!force && cache[kind] && cache[kind].key === key) { build(cache[kind].model, 0); return; }
        var t0 = Date.now();
        skeleton();
        modelLib.load(source, kind, { http: ctx.http }).then(function (m) {
          if (destroyed) return;
          cache[kind] = { key: key, model: m };
          ctx.perf = ctx.perf || {};
          ctx.perf.loadMs = Date.now() - t0;
          build(m, 0);
        }, function (err) {
          if (destroyed) return;
          var e = errorFor(err);
          var acts = [];
          if (e[2]) acts.push({ label: 'Ir a Fuentes', primary: true, onClick: function () { router.push('sources', { kind: 'sources' }); } });
          else acts.push({ label: 'Reintentar', primary: true, icon: 'refresh-cw', onClick: function () { load(true); } });
          acts.push({ label: 'Volver', onClick: function () { router.back(); } });
          showError(e[0], e[1], acts, e[3], e[2] ? 'info' : 'error');
        });
      }

      // Esqueleto de carga (UX v2): buscador inerte, 10 filas (o 10 pósters) apagadas y estado "Cargando…"; sin overlay global.
      function skeleton() {
        clearBody();
        var head = ui.el('div', 'section-head');
        var fake = ui.el('div', 'field-input search-input', '');
        fake.style.width = '836px';
        head.appendChild(fake);
        var st = ui.el('div', 'section-status', T.loading);
        st.style.color = 'var(--ac-hi)';
        head.appendChild(st);
        body.appendChild(head);
        var cols = ui.el('div', 'section-cols');
        function skCol(cls, w) {
          var col = ui.el('div', 'col ' + cls);
          var vl = ui.el('div', 'vlist');
          vl.style.height = (VISIBLE * ROW_H) + 'px';
          for (var k = 0; k < VISIBLE; k++) {
            var sk = ui.el('div', 'skel');
            sk.style.top = (k * ROW_H) + 'px'; sk.style.height = (ROW_H - 6) + 'px'; sk.style.webkitAnimationDelay = sk.style.animationDelay = (k * 0.08) + 's';
            var b1 = ui.el('i'); b1.style.left = '24px'; b1.style.width = (60 + (k % 3) * 16) + 'px';
            var b2 = ui.el('i'); b2.style.left = (w > 500 ? 136 : 24) + 'px'; b2.style.width = Math.max(80, w - 260 - ((k * 37) % 120)) + 'px';
            sk.appendChild(b1); sk.appendChild(b2); vl.appendChild(sk);
          }
          col.appendChild(vl);
          return col;
        }
        cols.appendChild(skCol('col-groups', 320));
        if (kind === 'vod') {
          var cp = ui.el('div', 'col-posters');
          for (var p = 0; p < COLS * POSTER_ROWS; p++) {
            var pk = ui.el('div', 'skel');
            pk.style.left = (24 + (p % COLS) * POSTER_COL_W) + 'px'; pk.style.top = (24 + Math.floor(p / COLS) * POSTER_ROW_H) + 'px';
            pk.style.width = '156px'; pk.style.height = '234px'; pk.style.right = 'auto'; pk.style.webkitAnimationDelay = pk.style.animationDelay = (p * 0.07) + 's';
            cp.appendChild(pk);
          }
          cols.appendChild(cp);
        } else {
          cols.appendChild(skCol('col-channels', 836));
          var pvs = ui.el('aside', 'preview');
          pvs.style.opacity = '0.55';
          var scr = ui.el('div', 'pv-screen');
          scr.style.background = 'var(--bg-3)';
          pvs.appendChild(scr);
          cols.appendChild(pvs);
        }
        body.appendChild(cols);
      }

      function groupName() { var g = model.groups[groupIdx]; return g ? g.name : ''; }
      function viewKey() { return view.mode === 'search' ? '\u0000search:' + query : groupName(); }

      // Fila de grupo: 3 hijos (num, nombre, pista). Fila de canal: 4 (num, logo, nombre, pista).
      function setRow(row, num, name, hint, withLogo, logoUrl) {
        var n = withLogo ? 4 : 3;
        var kids = row.children;
        if (kids.length !== n) {
          while (row.firstChild) row.removeChild(row.firstChild);
          row.appendChild(ui.el('span', 'row-num'));
          if (withLogo) row.appendChild(ui.el('span', 'logo'));
          row.appendChild(ui.el('span', 'row-name'));
          row.appendChild(ui.el('span', 'row-hint'));
          kids = row.children;
        }
        var k = 0;
        kids[k++].textContent = num;
        if (withLogo) logoLib.paint(kids[k++], name, logoUrl);
        kids[k++].textContent = name; kids[k].textContent = hint;
      }

      function build(m, gi) {
        var t0 = now();
        model = m; groupIdx = gi; query = '';
        clearBody();
        if (!m.channels.length) {
          showError(T.emptyTitle, T.empty + ' Prueba con otra fuente.', [
            { label: 'Ir a Fuentes', primary: true, onClick: function () { router.push('sources', { kind: 'sources' }); } },
            { label: 'Volver', onClick: function () { router.back(); } }], ICONS[kind], 'info');
          return;
        }
        var head = ui.el('div', 'section-head');
        var sz = ui.el('div', 'search-zone');
        sz.setAttribute('data-zone', 'search');
        sz.setAttribute('data-axis', 'h');
        input = ui.el('input', 'field-input focusable search-input');
        input.type = 'text';
        input.placeholder = T.search;
        input.setAttribute('aria-label', T.searchLabel);
        input.setAttribute('autocomplete', 'off');
        input.addEventListener('input', function () {
          if (timer) clearTimeout(timer);
          timer = setTimeout(function () { timer = null; applyQuery(); }, SEARCH_DELAY);
        });
        sz.appendChild(input);
        sz._onKey = function (action) {
          if (action === 'DOWN') {
            if (timer) { clearTimeout(timer); timer = null; applyQuery(); }
            if (view.mode === 'search') focusChannels(); else focusGroups();
            return true;
          }
          return false;
        };
        head.appendChild(sz);
        status = ui.el('div', 'section-status', '');
        head.appendChild(status);
        pos = ui.el('div', 'list-pos', '');
        if (kind === 'vod') head.appendChild(pos);
        body.appendChild(head);

        var cols = ui.el('div', 'section-cols');
        groupsList = ui.vlist({ name: 'groups', rowClass: 'group-row', visible: VISIBLE, rowHeight: ROW_H,
          fill: function (row, i) {
            var g = m.groups[i];
            row.classList.toggle('active', i === groupIdx && view.mode === 'group');
            setRow(row, '', g.name, String(g.count));
          },
          onActive: function (i) { selectGroup(i); },
          onSelect: function (i) { selectGroup(i); focusChannels(); },
          onEdge: function (a) {
            if (a === 'UP') focusSearch();
            else if (a === 'RIGHT') focusChannels();
          } });
        groupsList.el.setAttribute('data-initial', '');
        groupsList.el.classList.add('groups-zone');
        var colG = ui.el('div', 'col col-groups');
        colG.appendChild(groupsList.el);
        cols.appendChild(colG);
        empty = ui.el('div', 'empty-msg', '');
        empty.hidden = true;
        var onActiveCh = function (i) { chMemory[viewKey()] = i; updatePos(); schedulePreview(i); };
        var onSelectCh = function (i) { chMemory[viewKey()] = i; updatePos(); openChannel(i); };
        var onEdgeCh = function (a) {
          if (a === 'UP') focusSearch();
          else if (a === 'LEFT') focusGroups();
        };
        if (kind === 'vod') {
          chList = ui.vgrid({ name: 'channels', cols: COLS, visibleRows: POSTER_ROWS, rowHeight: POSTER_ROW_H, colWidth: POSTER_COL_W,
            fill: function (card, i) { fillPoster(card, view.items[i]); },
            onActive: onActiveCh, onSelect: onSelectCh, onEdge: onEdgeCh });
          chList.el.classList.add('channels-zone');
          chList.el.appendChild(empty);
          cols.appendChild(chList.el);
        } else {
          chList = ui.vlist({ name: 'channels', rowClass: 'channel-row', visible: VISIBLE, rowHeight: ROW_H,
            fill: function (row, i) {
              var c = view.items[i];
              setRow(row, String(c.num), c.name, view.mode === 'search' ? c.group : '', true, c.logo);
            },
            onActive: onActiveCh, onSelect: onSelectCh, onEdge: onEdgeCh });
          chList.el.classList.add('channels-zone');
          var colC = ui.el('div', 'col col-channels');
          colC.appendChild(chList.el);
          colC.appendChild(empty);
          cols.appendChild(colC);
          cols.appendChild(buildPreview());
        }
        body.appendChild(cols);

        groupsList.setCount(m.groups.length, gi);
        refreshView();
        var ms = Math.round(now() - t0);
        ctx.perf = ctx.perf || {};
        ctx.perf.renderMs = ms;
        el.setAttribute('data-render-ms', String(ms));
        el.setAttribute('data-ready', '1');
        if (active()) focus.enter(el);
      }

      // Tarjeta de póster: .poster (arte + insignia de nota) + título. Los nodos se reciclan: solo cambia el contenido.
      function fillPoster(card, c) {
        if (!card.firstChild) {
          var poster = ui.el('span', 'poster');
          poster.appendChild(ui.el('span', 'poster-art'));
          var badge = ui.el('span', 'poster-badge');
          badge.appendChild(ui.icon('star'));
          badge.appendChild(ui.el('span', 'poster-rating'));
          poster.appendChild(badge);
          card.appendChild(poster);
          card.appendChild(ui.el('span', 'pcard-t'));
        }
        var art = card.firstChild.firstChild, badge2 = card.firstChild.lastChild;
        var r = rating(c.rating);
        badge2.hidden = !r;
        badge2.lastChild.textContent = r;
        card.lastChild.textContent = c.name;
        card.setAttribute('aria-label', c.name);
        posterLib.paint(art, c.name, c.logo, { doc: document, icon: function (n) { return ui.icon(n); } });
      }
      // Nota de Xtream ("7.4", "0", "") -> texto con un decimal o '' si no hay valor útil.
      function rating(v) {
        var n = parseFloat(v);
        return isFinite(n) && n > 0 ? n.toFixed(1) : '';
      }

      // Panel de vista previa del canal enfocado (sin EPG: la línea "Sin guía" ocupa su sitio; AC-35 la rellenará).
      function buildPreview() {
        var a = ui.el('aside', 'preview');
        var scr = ui.el('div', 'pv-screen');
        scr.appendChild(ui.el('span', 'badge-live', 'EN DIRECTO'));
        scr.appendChild(ui.el('span', 'logo logo-xl'));
        scr.appendChild(pos);
        a.appendChild(scr);
        a.appendChild(ui.el('h2', 'pv-name'));
        var meta = ui.el('div', 'pv-meta');
        meta.appendChild(ui.el('span', 'chip pv-group'));
        meta.appendChild(ui.el('span', 'chip pv-num'));
        a.appendChild(meta);
        a.appendChild(ui.el('div', 'pv-sep'));
        a.appendChild(ui.el('p', 'pv-none', 'Sin guía de programación para este canal.'));
        var cta = ui.el('div', 'pv-cta');
        cta.appendChild(ui.el('i', '', 'OK'));
        cta.appendChild(document.createTextNode('Ver ahora'));
        a.appendChild(cta);
        pv = a; pvShown = null;
        return a;
      }

      // Debounce (~150 ms): con pulsaciones seguidas solo se actualiza el panel al parar; y no se repinta si es el mismo canal.
      var pvTimer = null, pvShown = null;
      function schedulePreview(i) {
        if (!pv) return;
        if (pvTimer) clearTimeout(pvTimer);
        pvTimer = setTimeout(function () { pvTimer = null; updatePreview(i); }, PREVIEW_DELAY);
      }

      function updatePreview(i) {
        if (!pv) return;
        if (pvTimer) { clearTimeout(pvTimer); pvTimer = null; }
        var c = view.items[i];
        if (c && c === pvShown && !pv.hidden) return;
        pvShown = c || null;
        pv.hidden = !c;
        if (!c) return;
        var scr = pv.firstChild;
        scr.style.background = logoLib.gradient(c.name);
        logoLib.paint(scr.childNodes[1], c.name, c.logo);
        pv.childNodes[1].textContent = c.name;
        var meta = pv.childNodes[2];
        meta.firstChild.textContent = c.group || '';
        meta.firstChild.hidden = !c.group;
        meta.lastChild.textContent = 'Canal ' + c.num;
      }

      function refreshView() {
        view = modelLib.viewFor(model, groupIdx, query);
        var n = view.items.length;
        chList.setCount(n, n ? Math.min(chMemory[viewKey()] || 0, n - 1) : 0);
        groupsList.paint();
        el.classList.toggle('searching', view.mode === 'search');
        if (view.mode === 'search') {
          status.textContent = n + (n === 1 ? ' resultado' : ' resultados');
          if (!empty.firstChild) {
            var eic = ui.el('div', 'empty-ic');
            eic.appendChild(ui.icon('search', 'i-l'));
            empty.appendChild(eic);
            empty.appendChild(ui.el('div', 'em-t', 'Sin resultados'));
            empty.appendChild(ui.el('div', 'em-s'));
          }
          empty.lastChild.textContent = 'No hay ' + T.unit + ' que contengan «' + query.trim() + '». Prueba con otro nombre.';
          empty.hidden = n > 0;
        } else {
          status.textContent = model.channels.length + ' ' + (model.channels.length === 1 ? T.unit1 : T.unit) + ' en ' + model.groups.length + (model.groups.length === 1 ? ' grupo' : ' grupos') +
            (query.trim().length === 1 ? ' · escribe al menos 2 letras' : '');
          empty.hidden = true;
        }
        updatePos();
        updatePreview(chList.index());
        // Si la fila enfocada desaparece (p. ej. búsqueda sin resultados) el foco no puede quedar perdido.
        if (active() && view.mode === 'search' && !n && !focus.current()) focusSearch();
      }

      function updatePos() {
        pos.textContent = view.items.length ? (chList.index() + 1) + ' / ' + view.items.length : '';
      }

      function selectGroup(i) {
        if (i === groupIdx && view.mode === 'group') return;
        groupIdx = i;
        query = ''; input.value = '';
        refreshView();
      }

      function applyQuery() {
        var q = input.value;
        if (q === query) return;
        query = q;
        refreshView();
      }

      function focusGroups() { return groupsList.focusCurrent(); }
      function focusChannels() { return view.items.length ? chList.focusCurrent() : false; }
      function focusSearch() { return focus.focusEl(input); }

      function openChannel(i) {
        var c = view.items[i];
        if (!c) return;
        fromPlayer = true;
        // El zapping mueve el índice de la lista, así al volver (Atrás) el foco está en el canal que se veía (AC-18).
        ctx.playChannel(c, view.items, i, source, kind, function (n) {
          if (destroyed || !chList || !view.items[n]) return;
          chList.setIndex(n); chMemory[viewKey()] = n; updatePos(); schedulePreview(n);
        });
      }

      inst = {
        el: el,
        onShow: function () {
          if (!started) { started = true; load(false); return; }
          if (fromPlayer && chList) {   // de vuelta del reproductor: el foco al canal que se veía
            fromPlayer = false;
            var row = chList.currentRow();
            if (row) focus.remember(el, row);
          }
        },
        onBack: function () {
          if (!input) return false;
          if (timer) { clearTimeout(timer); timer = null; }
          if (query || input.value) {   // salir de la búsqueda
            input.value = ''; query = '';
            refreshView();
            focusGroups();
            return true;
          }
          if (chList.hasFocus()) { focusGroups(); return true; }
          return false;
        },
        destroy: function () { destroyed = true; if (timer) clearTimeout(timer); }
      };
      return inst;
    };
  }

  return { create: create, VISIBLE: VISIBLE, ROW_H: ROW_H, TITLES: TITLES };
}));
