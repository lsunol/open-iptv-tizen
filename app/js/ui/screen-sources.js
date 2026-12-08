/* screen-sources: gestión de fuentes (T-12). Vistas internas: lista · detalle · formulario · error.
 * Alta M3U/Xtream con validación en línea y comprobación previa (descarga/autenticación), activar, editar y
 * borrar (con confirmación). Inputs nativos: en la TV el IME aparece al enfocarlos. Solo textContent.
 * Cada vista es una única zona vertical (los inputs reservan Izquierda/Derecha para el cursor).
 * create(ctx) -> factory(params, router) -> { el, onShow, onBack, destroy }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(require('../lib/validate.js')); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.screenSources = factory(root.Iptv.validate); }
}(typeof self !== 'undefined' ? self : this, function (validateLib) {
  'use strict';

  var TYPE_LABEL = { m3u: 'M3U', xtream: 'Xtream' };
  var FIELDS = {
    m3u: [
      { key: 'name', label: 'Nombre', hint: 'Mi lista' },
      { key: 'url', label: 'URL de la lista (M3U/M3U8)', hint: 'http://…/lista.m3u' }
    ],
    xtream: [
      { key: 'name', label: 'Nombre', hint: 'Mi proveedor' },
      { key: 'server', label: 'Servidor', hint: 'http://servidor:puerto' },
      { key: 'username', label: 'Usuario', hint: '' },
      { key: 'password', label: 'Contraseña', hint: '', secret: true }
    ]
  };

  // Puro: solo origen (sin ruta ni query, que pueden llevar credenciales) para mostrar en pantalla.
  function displayHost(url) {
    var m = /^(https?:\/\/)(?:[^\/?#@]*@)?([^\/?#]+)/i.exec(String(url || '').trim());
    return m ? m[1].toLowerCase() + m[2] : '';
  }

  // Puro: ¿cambió algo que obliga a volver a comprobar la fuente?
  function connectionChanged(old, fields) {
    var keys = old.type === 'xtream' ? ['server', 'username', 'password'] : ['url'];
    for (var i = 0; i < keys.length; i++) {
      var a = String(old[keys[i]] || ''), b = String(fields[keys[i]] === undefined || fields[keys[i]] === null ? '' : fields[keys[i]]);
      if (keys[i] !== 'password') { a = a.trim().replace(/\/+$/, ''); b = b.trim().replace(/\/+$/, ''); }
      if (a !== b) return true;
    }
    return false;
  }

  // Puro: texto del toast tras guardar. "y activa" solo si la fuente nueva quedó realmente activa (P1-5).
  function savedMessage(editing, state, source, summaryText) {
    var base = editing ? 'Fuente actualizada' : 'Fuente añadida' + (state.activeId === source.id ? ' y activa' : '') + ': ' + source.name;
    return base + (summaryText ? ' (' + summaryText + ')' : '');
  }

  function create(ctx) {
    var sc = ctx.sourceCheck;
    return function (params, router) {
      var ui = ctx.ui;
      var el = ui.el('div', 'screen screen-sources');
      var token = 0;   // invalida comprobaciones en curso al cambiar de vista
      var busy = false;
      var view = 'list';
      var formApi = null;

      function sources() { return ctx.getState().sources; }
      function summaries() { return ctx.summaries; }

      function clear() { token++; busy = false; formApi = null; while (el.firstChild) el.removeChild(el.firstChild); }
      var TINT = { m3u: 'linear-gradient(155deg,#3d8bff,#2b5fd0)', xtream: 'linear-gradient(155deg,#8b6cff,#5a3fd0)' };
      var TYPE_ICON = { m3u: 'link', xtream: 'server' };
      function withIcon(node, name, cls) { if (ui.icon) node.appendChild(ui.icon(name, cls)); return node; }
      // Cabecera con chip de icono (tint = tipo de la fuente; por defecto pizarra) + h1.title.
      function head(title, iconName, type) {
        var t = ui.el('div', 'sec-title k-src');
        var ic = ui.el('span', 'sec-ic');
        if (type) ic.style.background = TINT[type];
        withIcon(ic, iconName || 'list-video', 'i-m');
        t.appendChild(ic);
        t.appendChild(ui.el('h1', 'title', title));
        return t;
      }
      // o: { icon, type, subtitle, card }; devuelve la zona principal (zone._cols = contenedor de columnas)
      function begin(name, title, o) {
        o = o || {};
        clear(); view = name;
        el.setAttribute('data-view', name);
        el.appendChild(head(title, o.icon, o.type));
        var cols = ui.el('div', 'src-cols');
        var main = ui.el('div', o.card ? 'form-card' : 'src-main');
        if (o.subtitle !== undefined) main.appendChild(ui.el('p', 'subtitle', o.subtitle));
        var zone = ui.el('div', 'menu sources-zone');
        zone.setAttribute('data-zone', 'main');
        main.appendChild(zone); cols.appendChild(main); el.appendChild(cols);
        zone._cols = cols;
        return zone;
      }
      function done() { ctx.focus.enter(el); }
      // Fila de acción. o.icon: icono Lucide; o.add: fila "añadir" con borde discontinuo; o.danger: texto/icono en rojo.
      function act(zone, label, action, fn, cls, o) {
        o = o || {};
        var b = ui.button('', fn, (cls || 'menu-item') + (o.add ? ' add' : ''));
        if (o.icon && ui.icon) {
          var mi = ui.el('span', o.danger ? 'mi-ic mi-danger' : 'mi-ic');
          mi.appendChild(ui.icon(o.icon, 'i-m'));
          b.appendChild(mi);
        }
        b.appendChild(ui.el('span', o.danger ? 'mi-t mi-danger' : 'mi-t', label));
        b.setAttribute('data-action', action);
        zone.appendChild(b);
        return b;
      }

      // Panel de ficha (lista/detalle): icono, nombre, host, cifras y pista. Solo textContent.
      function stat(num, lbl) {
        var d = ui.el('div', 'sp-stat'); d.appendChild(ui.el('b', null, num)); d.appendChild(ui.el('span', null, lbl)); return d;
      }
      function fillPanel(panel, s) {
        while (panel.firstChild) panel.removeChild(panel.firstChild);
        if (!s) return;
        var ic = ui.el('div', 'sp-ic'); ic.style.background = TINT[s.type];
        withIcon(ic, TYPE_ICON[s.type], 'i-l');
        panel.appendChild(ic);
        panel.appendChild(ui.el('h2', 'sp-name', s.name));
        panel.appendChild(ui.el('p', 'sp-host', displayHost(s.type === 'xtream' ? s.server : s.url)));
        var sm = summaries()[s.id];
        var stats = ui.el('div', 'sp-stats');
        if (sm) { stats.appendChild(stat(String(sm.channels), sm.channels === 1 ? 'CANAL' : 'CANALES')); stats.appendChild(stat(String(sm.groups), sm.groups === 1 ? 'GRUPO' : 'GRUPOS')); }
        stats.appendChild(stat(TYPE_LABEL[s.type], 'TIPO'));
        panel.appendChild(stats);
        if (sources().activeId === s.id) { var a = ui.el('p', 'sp-help'); a.appendChild(ui.el('span', 'chip chip-active', 'Activa')); panel.appendChild(a); }
        var hp = ui.el('p', 'sp-help sp-hint');
        withIcon(hp, 'circle-play', 'i-s');
        hp.appendChild(ui.el('span', null, 'Pulsa OK para activarla, editarla o borrarla.'));
        panel.appendChild(hp);
      }
      function attachPanel(zone, s0, getSource) {
        var panel = ui.el('aside', 'src-panel');
        zone._cols.appendChild(panel);
        fillPanel(panel, s0);
        zone.addEventListener('focusin', function (ev) {
          var t = ev.target, id = t && t.getAttribute && t.getAttribute('data-id');
          if (id) fillPanel(panel, getSource(id));
        });
        return panel;
      }

      // ---------- lista ----------
      function showList() {
        var st = sources();
        if (!st.sources.length) { showEmpty(); return; }
        var zone = begin('list', 'Fuentes', { subtitle: 'Selecciona una fuente para activarla, editarla o borrarla' });
        st.sources.forEach(function (s) {
          var b = ui.button('', function () { showDetail(s.id); }, 'menu-item source-item');
          b.setAttribute('data-id', s.id);
          var mi = ui.el('span', 'mi-ic ' + s.type);
          withIcon(mi, TYPE_ICON[s.type], 'i-m');
          b.appendChild(mi);
          b.appendChild(ui.el('span', 'mi-t', s.name));
          var parts = [summaries()[s.id] ? sc.summaryText(summaries()[s.id]) : TYPE_LABEL[s.type]];
          var meta = ui.el('span', 'hint source-meta');
          if (st.activeId === s.id) meta.appendChild(ui.el('span', 'chip chip-active', 'Activa'));
          meta.appendChild(ui.el('span', 'source-info', parts.join(' · ')));
          b.appendChild(meta);
          zone.appendChild(b);
        });
        act(zone, 'Añadir lista M3U', 'add-m3u', function () { showForm({ type: 'm3u' }); }, 'menu-item', { add: true, icon: 'plus' });
        act(zone, 'Añadir Xtream Codes', 'add-xtream', function () { showForm({ type: 'xtream' }); }, 'menu-item', { add: true, icon: 'plus' });
        act(zone, 'Volver', 'close', function () { router.back(); }, 'menu-item', { add: true, icon: 'arrow-left' });
        var first = st.activeId ? ctx.sourcesLib.find(st, st.activeId) : null;
        attachPanel(zone, first || st.sources[0], function (id) { return ctx.sourcesLib.find(sources(), id); });
        done();
      }

      // Primer arranque: estado vacío con acciones grandes.
      function showEmpty() {
        clear(); view = 'list';
        el.setAttribute('data-view', 'list');
        el.appendChild(head('Fuentes'));
        var c = ui.el('div', 'page-center');
        var e = ui.el('div', 'empty');
        var ic = ui.el('div', 'empty-ic'); withIcon(ic, 'list-video', 'i-xl'); e.appendChild(ic);
        e.appendChild(ui.el('h2', 'empty-title', 'Añade tu primera fuente'));
        e.appendChild(ui.el('p', 'empty-message', 'Conecta una lista M3U o tu cuenta Xtream Codes para ver canales y películas en esta TV.'));
        var zone = ui.el('div', 'menu sources-zone empty-actions');
        zone.setAttribute('data-zone', 'main');
        function big(label, action, fn, cls, iname) {
          var b = ui.button('', fn, 'menu-item ' + cls);
          withIcon(b, iname, 'i-s');
          b.appendChild(ui.el('span', 'mi-t', label));
          b.setAttribute('data-action', action);
          zone.appendChild(b);
        }
        big('Añadir lista M3U', 'add-m3u', function () { showForm({ type: 'm3u' }); }, 'primary', 'link');
        big('Añadir Xtream Codes', 'add-xtream', function () { showForm({ type: 'xtream' }); }, '', 'server');
        big('Volver', 'close', function () { router.back(); }, '', 'arrow-left');
        e.appendChild(zone); c.appendChild(e); el.appendChild(c);
        done();
      }

      // ---------- detalle ----------
      function showDetail(id) {
        var s = ctx.sourcesLib.find(sources(), id);
        if (!s) { showList(); return; }
        var active = sources().activeId === id;
        var zone = begin('detail', s.name, { type: s.type, icon: TYPE_ICON[s.type], subtitle: TYPE_LABEL[s.type] + ' · ' + displayHost(s.type === 'xtream' ? s.server : s.url) +
          (summaries()[id] ? ' · ' + sc.summaryText(summaries()[id]) : '') + (active ? ' · Activa' : '') });
        var ab = act(zone, active ? 'Es la fuente activa' : 'Usar como fuente activa', 'activate', function () {
          var r = ctx.sourcesLib.setActive(sources(), id);
          if (r.ok) { ctx.setSources(r.state); ui.toast('Fuente activa: ' + s.name, 2500, 'ok'); }
          showDetail(id);
        }, 'menu-item', { icon: 'circle-check' });
        if (active) ab.className += ' is-active';
        var ed = act(zone, 'Editar', 'edit', function () { showForm({ type: s.type, id: id }); }, 'menu-item', { icon: 'pencil' });
        act(zone, 'Borrar', 'delete', function () { confirmDelete(s); }, 'menu-item', { icon: 'trash-2', danger: true });
        act(zone, 'Volver', 'back', function () { showList(); }, 'menu-item', { add: true, icon: 'arrow-left' });
        attachPanel(zone, s, function () { return s; });
        done();
        if (active) ctx.focus.focusEl(ed);
      }

      function confirmDelete(s) {
        ui.modal({
          icon: 'trash-2', tone: 'error',
          title: '¿Borrar "' + s.name + '"?',
          message: 'Se eliminará la fuente y sus credenciales de este dispositivo. Esta acción no se puede deshacer.',
          buttons: [
            { label: 'Cancelar' },
            { label: 'Borrar', icon: 'trash-2', primary: true, danger: true, onClick: function () {
              var r = ctx.sourcesLib.remove(sources(), s.id);
              if (r.ok) {
                delete summaries()[s.id];
                ctx.setSources(r.state);
                var a = ctx.sourcesLib.getActive(r.state);
                ui.toast(a ? 'Fuente borrada. Activa: ' + a.name : 'Fuente borrada. Sin fuente activa', 3000, 'info');
              }
              showList();
            } }
          ]
        });
      }

      // ---------- formulario ----------
      // o: { type, id? (edición), draft? (valores a conservar tras un error) }
      function showForm(o) {
        var editing = o.id ? ctx.sourcesLib.find(sources(), o.id) : null;
        var vals = o.draft || editing || {};
        var zone = begin('form', editing ? 'Editar fuente' : (o.type === 'xtream' ? 'Nueva fuente Xtream' : 'Nueva lista M3U'), { card: true, type: o.type, icon: TYPE_ICON[o.type] });
        var inputs = {}, errs = {};
        function setError(key, msg) {
          var er = errs[key];
          while (er.firstChild) er.removeChild(er.firstChild);
          if (msg) { withIcon(er, 'circle-alert', 'i-s'); er.appendChild(ui.el('span', null, msg)); }
          if (msg) inputs[key].setAttribute('aria-invalid', 'true'); else inputs[key].removeAttribute('aria-invalid');
        }
        FIELDS[o.type].forEach(function (f) {
          var wrap = ui.el('div', 'field');
          wrap.appendChild(ui.el('label', 'field-label', f.label));
          var inp = ui.el('input', 'field-input focusable');
          inp.type = f.secret ? 'password' : 'text';
          inp.value = vals[f.key] === undefined || vals[f.key] === null ? '' : String(vals[f.key]);
          inp.placeholder = f.hint || '';
          inp.name = 'f-' + f.key;
          inp.setAttribute('data-field', f.key);
          inp.setAttribute('autocomplete', 'off');
          inp.setAttribute('autocapitalize', 'off');
          inp.setAttribute('spellcheck', 'false');
          inp.setAttribute('aria-label', f.label);
          inp.addEventListener('input', function () { setError(f.key, ''); });
          var err = ui.el('p', 'field-error', '');
          err.setAttribute('data-error-for', f.key);
          err.setAttribute('role', 'alert');
          inputs[f.key] = inp; errs[f.key] = err;
          wrap.appendChild(inp); wrap.appendChild(err);
          zone.appendChild(wrap);
        });
        function read() {
          var f = { type: o.type };
          FIELDS[o.type].forEach(function (d) { f[d.key] = inputs[d.key].value; });
          return f;
        }
        function commit(f, summary) {
          var r = editing ? ctx.sourcesLib.update(sources(), editing.id, f) : ctx.sourcesLib.add(sources(), f);
          if (!r.ok) { Object.keys(r.errors).forEach(function (k) { if (errs[k]) setError(k, r.errors[k]); }); return; }
          ctx.setSources(r.state);
          if (summary) summaries()[r.source.id] = summary;
          ui.toast(savedMessage(editing, r.state, r.source, summary ? sc.summaryText(summary) : ''), 3500, 'ok');
          showList();
        }
        function submit() {
          if (busy) return;
          var f = read();
          var v = validateLib.validateSource(f);
          FIELDS[o.type].forEach(function (d) { setError(d.key, v.errors[d.key] || ''); });
          if (!v.ok) {
            var first = FIELDS[o.type].filter(function (d) { return v.errors[d.key]; })[0];
            if (first) ctx.focus.focusEl(inputs[first.key]);
            return;
          }
          if (editing && !connectionChanged(editing, f)) { commit(f, null); return; }
          var my = ++token; busy = true;
          ui.loading.track(sc.checkSource(f, { http: ctx.http }), 'Comprobando la fuente…').then(function (r) {
            if (my !== token) return; // el usuario salió de la vista
            busy = false;
            if (r.ok) commit(f, r.summary); else showError(r.error, f, o);
          });
        }
        var actions = ui.el('div', 'form-actions');
        var sb = ui.button(editing ? 'Guardar' : 'Comprobar y guardar', submit, 'primary');
        sb.setAttribute('data-action', 'save');
        var cb = ui.button('Cancelar', function () { if (editing) showDetail(editing.id); else showList(); });
        cb.setAttribute('data-action', 'cancel');
        actions.appendChild(sb); actions.appendChild(cb);
        zone.appendChild(actions);
        // Panel de ayuda a la derecha (no enfocable)
        var help = ui.el('aside', 'src-panel form-help');
        [['keyboard', 'Pulsa <b>OK</b> en un campo para abrir el teclado en pantalla.'],
          ['lock', 'Las credenciales se guardan solo en esta TV y no se muestran en pantalla.'],
          ['shield-check', 'Antes de guardar se comprueba la conexión con el servidor.']].forEach(function (n) {
          var p = ui.el('p', 'sp-note'); withIcon(p, n[0]);
          var sp = ui.el('span');
          n[1].split(/<\/?b>/).forEach(function (t, k) { if (!t) return; sp.appendChild(k % 2 ? ui.el('b', null, t) : ui.el('span', null, t)); });
          p.appendChild(sp); help.appendChild(p);
        });
        zone._cols.appendChild(help);
        formApi = { submit: submit };
        done();
      }

      // ---------- error (AC-31): Reintentar / Volver al formulario ----------
      function showError(error, draft, o) {
        clear(); view = 'error';
        el.setAttribute('data-view', 'error');
        el.appendChild(head('Fuentes', TYPE_ICON[o.type], o.type));
        var ev = ui.errorView({
          icon: error.code === 'AUTH' ? 'lock' : (error.code === 'NETWORK' || error.code === 'TIMEOUT' ? 'wifi-off' : 'triangle-alert'), tone: 'error',
          title: error.title,
          message: error.message,
          actions: [
            { label: 'Reintentar', icon: 'refresh-cw', primary: true, onClick: function () { showForm({ type: o.type, id: o.id, draft: draft }); formApi.submit(); } },
            { label: 'Volver al formulario', onClick: function () { showForm({ type: o.type, id: o.id, draft: draft }); } }
          ]
        });
        ev.setAttribute('data-error-code', error.code);
        var pc = ui.el('div', 'page-center');
        pc.appendChild(ev);
        el.appendChild(pc);
        done();
      }

      return {
        el: el,
        onShow: function () { if (view === 'list' || !el.firstChild) showList(); },
        // Atrás: cualquier subvista vuelve a la lista (cancela una comprobación en curso); en la lista sale de la pantalla.
        onBack: function () { if (view === 'list') return false; showList(); return true; },
        destroy: function () { token++; },
        _view: function () { return view; }
      };
    };
  }

  return { create: create, savedMessage: savedMessage, displayHost: displayHost, connectionChanged: connectionChanged, FIELDS: FIELDS };
}));
