/* screen-home: Inicio (UX v2 "Spotlight Noche"): cabecera (marca, fuente activa, reloj), héroe "Seguir viendo" y
 * 4 teselas grandes con icono: TV en directo · Películas · Series · Fuentes.
 * Sin fuentes: Inicio redirige a Fuentes (lo decide app.js). AC-23/24 (parte UI: "Continuar" y aviso).
 * create(ctx) -> factory(params, router) -> { el, onShow, render, destroy }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.screenHome = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 12345 -> "12 345" (espacio fino no separable)
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f'); }
  function plural(n, one, many) { return fmt(n) + ' ' + (n === 1 ? one : many); }

  // Entradas del menú (puro): [{id,label,hint,icon,tint,sub,tag}] según haya fuentes y último canal válido.
  // state.counts (opcional, del catálogo en caché de sesión): { live: { channels, groups }, vod: { channels } }.
  function menuModel(state) {
    var items = [], c = state.counts || {};
    var sc = state.sourceCount;
    var srcLabel = sc + (sc === 1 ? ' fuente' : ' fuentes');
    if (state.lastChannel) {
      items.push({ id: 'continue', label: 'Continuar: ' + state.lastChannel.name, hint: 'Último canal', icon: 'play', tint: 'continue', sub: 'Último canal' });
    }
    items.push({ id: 'live', label: 'TV en directo', icon: 'tv', tint: 'live',
      sub: c.live ? plural(c.live.channels, 'canal', 'canales') + ' · ' + plural(c.live.groups, 'grupo', 'grupos') : 'Canales y grupos' });
    items.push({ id: 'vod', label: 'Películas', icon: 'clapperboard', tint: 'vod',
      sub: c.vod ? plural(c.vod.channels, 'película', 'películas') : 'Catálogo de cine' });
    items.push({ id: 'series', label: 'Series', icon: 'tv-minimal-play', tint: 'series', sub: 'Temporadas y episodios', tag: 'Próximamente' });
    items.push({ id: 'sources', label: 'Fuentes', hint: srcLabel, icon: 'list-video', tint: 'sources', sub: srcLabel });
    return items;
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function clockText(d) { return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }

  // Resumen del catálogo en caché de la fuente de clave `key` (null si aún no se ha cargado nada).
  function countsFrom(cache, key) {
    var out = null;
    ['live', 'vod'].forEach(function (k) {
      var e = cache && cache[k];
      if (!e || e.key !== key || !e.model) return;
      out = out || {};
      out[k] = { channels: e.model.channels.length, groups: e.model.groups.length };
    });
    return out;
  }

  function create(ctx) {
    return function (params, router) {
      var ui = ctx.ui;
      var el = ui.el('div', 'screen screen-home');
      var clockTimer = null, clockEl = null;

      function go(id) {
        if (id === 'continue') return ctx.playLast();
        router.push(id === 'sources' ? 'sources' : 'section', { kind: id });
      }
      function clear() { while (el.firstChild) el.removeChild(el.firstChild); }
      function stopClock() { if (clockTimer) { clearInterval(clockTimer); clockTimer = null; } }
      function tickClock() { if (clockEl) clockEl.textContent = clockText(new Date()); }

      function brand() {
        var box = ui.el('div', 'brand');
        var mk = ui.icon('brand', 'brand-mark'); // símbolo propio del sprite (#brand)
        mk.setAttribute('class', 'brand-mark');
        box.appendChild(mk);
        box.appendChild(ui.el('div', 'brand-name', 'Open IPTV'));
        return box;
      }

      function heroButton(it, last) {
        var b = ui.el('button', 'focusable menu-item hero');
        b.type = 'button';
        b.setAttribute('data-id', 'continue');
        b.setAttribute('aria-label', it.label);
        var lg = ui.el('span', 'logo logo-lg');
        if (ctx.logoLib) ctx.logoLib.paint(lg, last.name, '');
        else lg.textContent = last.name.charAt(0);
        b.appendChild(lg);
        var tx = ui.el('span', 'hero-txt');
        tx.appendChild(ui.el('p', 'hero-k', 'Seguir viendo'));
        tx.appendChild(ui.el('h2', 'hero-t', last.name));
        var s = ui.el('p', 'hero-s');
        if (last.kind === 'vod') s.textContent = 'Película · pulsa OK para verla';
        else { s.appendChild(ui.el('span', 'badge-live', 'EN DIRECTO')); s.appendChild(ui.el('span', 'hero-sub', '\u00a0 Último canal visto')); }
        tx.appendChild(s);
        b.appendChild(tx);
        var g = ui.el('span', 'hero-go');
        g.appendChild(ui.icon('play'));
        b.appendChild(g);
        b.addEventListener('click', function () { go('continue'); });
        return b;
      }

      function heroInfo(active, counts) {
        var h = ui.el('div', 'hero hero-info');
        var ic = ui.el('span', 'hero-ic');
        ic.appendChild(ui.icon('shield-check', 'i-l'));
        h.appendChild(ic);
        var tx = ui.el('span', 'hero-txt');
        tx.appendChild(ui.el('p', 'hero-k', 'Todo listo'));
        tx.appendChild(ui.el('h2', 'hero-t', active ? 'Fuente «' + active.name + '» activa' : 'Sin fuente activa'));
        var parts = [];
        if (counts && counts.live) parts.push(plural(counts.live.channels, 'canal', 'canales'));
        if (counts && counts.vod) parts.push(plural(counts.vod.channels, 'película', 'películas'));
        tx.appendChild(ui.el('p', 'hero-s', parts.length ? parts.join(' · ') : 'Elige una sección para empezar'));
        h.appendChild(tx);
        return h;
      }

      function tile(it) {
        var b = ui.el('button', 'btn focusable menu-item tile t-' + it.id);
        b.type = 'button';
        b.setAttribute('data-id', it.id);
        b.setAttribute('aria-label', it.label + (it.sub ? '. ' + it.sub : ''));
        var ic = ui.el('span', 'tile-ic');
        ic.appendChild(ui.icon(it.icon, 'i-l'));
        b.appendChild(ic);
        if (it.tag) b.appendChild(ui.el('span', 'tile-tag', it.tag));
        var tx = ui.el('span', 'tile-txt');
        tx.appendChild(ui.el('span', 'tile-lbl', it.label));
        tx.appendChild(ui.el('span', 'tile-sub', it.sub));
        b.appendChild(tx);
        b.addEventListener('click', function () { go(it.id); });
        return b;
      }

      function render() {
        var st = ctx.getState();
        var last = ctx.validatedLastChannel(); // avisa y descarta si ya no existe (AC-24)
        var active = ctx.sourcesLib.getActive(st.sources);
        var key = active && ctx.sectionModel ? ctx.sectionModel.sourceKey(active) : null;
        var counts = key ? countsFrom(ctx.sectionCache, key) : null;
        var items = menuModel({ lastChannel: last, sourceCount: st.sources.sources.length, counts: counts });
        stopClock();
        clear();

        var top = ui.el('header', 'home-top');
        top.appendChild(brand());
        var meta = ui.el('div', 'home-meta');
        if (active) {
          var chip = ui.el('div', 'src-chip');
          chip.appendChild(ui.icon('link', 'i-s'));
          chip.appendChild(ui.el('span', 'src-name', active.name));
          meta.appendChild(chip);
        }
        clockEl = ui.el('div', 'clock', clockText(new Date()));
        meta.appendChild(clockEl);
        top.appendChild(meta);
        el.appendChild(top);
        clockTimer = setInterval(tickClock, 30000);

        // Altura fija: con "Continuar" el héroe es enfocable; sin él, una tarjeta informativa de la misma caja.
        if (last) {
          var zc = ui.el('div', null);
          zc.setAttribute('data-zone', 'continue');
          zc.setAttribute('data-axis', 'h'); // ↓ baja a las teselas (otro eje = zona siguiente)
          zc.appendChild(heroButton(items[0], last));
          el.appendChild(zc);
        } else {
          el.appendChild(heroInfo(active, counts));
        }
        var menu = ui.el('div', 'tiles menu');
        menu.setAttribute('data-zone', 'menu');
        menu.setAttribute('data-axis', 'h');
        items.forEach(function (it) { if (it.id !== 'continue') menu.appendChild(tile(it)); });
        el.appendChild(menu);
        var kb = ui.el('div', 'kbar');
        [['OK', 'Elegir'], ['◀ ▶', 'Mover'], ['Atrás', 'Salir']].forEach(function (k) {
          var sp = ui.el('span', null);
          sp.appendChild(ui.el('i', null, k[0]));
          sp.appendChild(ui.el('span', 'kb-t', k[1]));
          kb.appendChild(sp);
        });
        el.appendChild(kb);
      }

      return { el: el, onShow: function () { render(); if (ctx.verifyLastChannel) ctx.verifyLastChannel(); }, render: render,
        menuModel: menuModel, destroy: stopClock };
    };
  }

  return { create: create, menuModel: menuModel, countsFrom: countsFrom, clockText: clockText, fmt: fmt };
}));
