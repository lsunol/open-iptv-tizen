/* app: arranque y cableado del shell (T-11). Solo se ejecuta en navegador/TV (usa DOM). ES2018.
 * Orden de scripts en index.html: lib → adapters → ui → app.js.
 */
(function () {
  'use strict';
  var I = window.Iptv;

  var host = {
    show: function (rec) {
      var el = rec.instance.el;
      if (!el.parentNode) document.getElementById('screens').appendChild(el);
      el.hidden = false;
      document.body.setAttribute('data-screen', rec.name);
      ctx.focus.enter(el);
    },
    hide: function (rec) { if (rec.instance.el) rec.instance.el.hidden = true; },
    destroy: function (rec) { var el = rec.instance.el; if (el && el.parentNode) el.parentNode.removeChild(el); }
  };

  var ctx = { sourcesLib: I.sources, sourceCheck: I.sourceCheck, platform: I.platform, summaries: {}, sectionModel: I.sectionModel, logoLib: I.logo };
  ctx.focus = I.focus.createFocus({ doc: document });
  ctx.router = I.router.createRouter({
    host: host,
    toast: function (m, ms) { ctx.ui.toast(m, ms, 'info'); },
    exit: function () { I.platform.exitApp(); }
  });
  ctx.ui = I.components.createComponents({ doc: document, focus: ctx.focus, router: ctx.router });
  ctx.http = I.http.http;
  ctx.store = I.storage.createStore({ onWarning: function (m) { ctx.ui.toast(m, 4000); } });

  var state = { sources: ctx.store.loadSources() };
  ctx.getState = function () { return state; };
  ctx.setSources = function (s) { state.sources = s; ctx.store.saveSources(s); };

  // Último canal; si su fuente ya no existe: aviso visible y se descarta (AC-24).
  ctx.validatedLastChannel = function () {
    var last = ctx.store.loadLastChannel();
    if (last && !I.sources.lastChannelSourceExists(state.sources, last)) {
      ctx.store.clearLastChannel();
      ctx.ui.toast('El último canal ya no está disponible; se ha descartado', 4000, 'info');
      return null;
    }
    return last;
  };
  ctx.ui.vlist = function (o) { o.doc = document; o.focus = ctx.focus; return I.vlist.create(o); };
  ctx.ui.vgrid = function (o) { o.doc = document; o.focus = ctx.focus; return I.vgrid.create(o); };
  // Reproducir un canal (el guardado del último canal lo hace la pantalla del reproductor en cada cambio).
  ctx.playChannel = function (channel, list, index, source, kind, onIndex) {
    ctx.router.push('player', { channel: channel, list: list, index: index, sourceId: source && source.id,
      kind: kind || 'live', onIndex: onIndex });
  };
  // Modelo del catálogo (live/vod) de una fuente: caché de sesión + petición compartida si ya hay una en curso.
  // `label` != null → muestra el indicador de carga (primer plano); null → segundo plano, sin indicador.
  var inflight = {};
  function getModel(src, k, label) {
    var cache = ctx.sectionCache = ctx.sectionCache || {};
    var key = I.sectionModel.sourceKey(src);
    if (cache[k] && cache[k].key === key) return Promise.resolve(cache[k].model);
    var fk = k + '|' + key;
    var p = inflight[fk];
    if (!p) {
      p = inflight[fk] = I.sectionModel.load(src, k, { http: ctx.http }).then(function (m) {
        delete inflight[fk];
        cache[k] = { key: key, model: m };
        return m;
      }, function (e) { delete inflight[fk]; throw e; });
    }
    return label ? ctx.ui.loading.track(p, label) : p;
  }
  function sameLast(a, b) { return !!(a && b && a.sourceId === b.sourceId && a.kind === b.kind && a.id === b.id); }
  function rerenderHome() {
    var home = ctx.router.current();
    if (home && home.name === 'home' && home.instance && home.instance.render) home.instance.render();
  }
  function discardLast(last) {
    if (!sameLast(ctx.store.loadLastChannel(), last)) return; // ya cambió (p. ej. se reprodujo otro canal)
    ctx.store.clearLastChannel();
    ctx.ui.toast('El último canal ya no está disponible; se ha descartado', 4000, 'info');
    rerenderHome();
    var h = ctx.router.current();
    if (h && h.name === 'home' && !ctx.router.modalCount() && !ctx.focus.current()) ctx.focus.enter(h.instance.el);
  }

  // AC-24: confirma en segundo plano que el último canal sigue existiendo, sin bloquear Inicio. Si el catálogo
  // aún no está cargado se descarga sin indicador; solo si se confirma que falta se quita "Continuar" con aviso.
  // Un fallo de red no descarta nada (puede ser un problema temporal).
  var verifying = {};
  ctx.verifyLastChannel = function () {
    var last = ctx.store.loadLastChannel();
    if (!last) return;
    var src = I.sources.find(state.sources, last.sourceId);
    if (!src) return; // fuente borrada: lo resuelve validatedLastChannel (síncrono)
    var k = last.kind === 'vod' ? 'vod' : 'live';
    var vk = k + '|' + last.sourceId + '|' + last.id;
    if (verifying[vk]) return;
    verifying[vk] = true;
    getModel(src, k, null).then(function (m) {
      delete verifying[vk];
      if (!I.zap.findChannel(m, last.id)) discardLast(last);
    }, function () { delete verifying[vk]; });
  };

  // "Continuar": carga la fuente del último canal si hace falta y lo reproduce; si ya no existe, aviso y descarta (AC-23/24).
  var resolvingLast = false;
  ctx.playLast = function () {
    var last = ctx.validatedLastChannel();
    if (!last) { rerenderHome(); return; }
    if (resolvingLast) return;
    var src = I.sources.find(state.sources, last.sourceId);
    if (!src) { discardLast(last); return; }
    var k = last.kind === 'vod' ? 'vod' : 'live';
    resolvingLast = true;
    getModel(src, k, k === 'vod' ? 'Cargando películas…' : 'Cargando canales…').then(function (m) {
      resolvingLast = false;
      var f = I.zap.findChannel(m, last.id);
      if (!f) { discardLast(last); return; }
      ctx.playChannel(f.channel, f.list, f.index, src, last.kind);
    }, function (err) {
      resolvingLast = false;
      ctx.ui.toast('No se pudo cargar la fuente: ' + I.redact.safeMessage(err), 4000, 'error');
    });
  };

  ctx.router.register('home', I.screenHome.create(ctx));
  var stub = I.screenStub.create(ctx);
  ctx.router.register('sources', I.screenSources.create(ctx));
  var section = I.screenSection.create(ctx);
  ctx.router.register('section', function (params, router) {
    return params.kind === 'live' || params.kind === 'vod' ? section(params, router) : stub(params, router);
  });
  ctx.router.register('player', I.screenPlayer.create(ctx));

  // Teclas
  I.keys.registerKeys();
  document.addEventListener('keydown', function (ev) {
    var action = I.keymap.mapKey(ev);
    if (!action) return;
    var inText = I.keymap.isTextTarget(ev.target);
    // En un campo de texto, Izquierda/Derecha mueven el cursor y Enter pasa al campo siguiente (cierra el IME).
    if (inText && (action === 'LEFT' || action === 'RIGHT')) return;
    ev.preventDefault();
    if (action === 'BACK') { ctx.router.back(); return; }
    var cur0 = ctx.router.current();
    if (!ctx.router.modalCount() && cur0 && cur0.instance && typeof cur0.instance.onKey === 'function' &&
        cur0.instance.onKey(action, ev)) return;
    if (inText && action === 'OK') { ctx.focus.handle('DOWN'); return; }
    if (action === 'OK') {
      var cur = ctx.focus.current() || document.activeElement;
      if (cur && typeof cur.click === 'function' && cur !== document.body) cur.click();
      return;
    }
    ctx.focus.handle(action);
  });
  // App en segundo plano (AC-22): el reproductor cierra avplay y se vuelve a la lista.
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) return;
    var c = ctx.router.current();
    if (c && c.name === 'player') ctx.router.pop();
  });
  window.addEventListener('error', function (e) {
    if (window.console) console.error('Error no capturado:', I.redact.safeMessage(e.error || e.message));
  });

  // Primer arranque sin fuentes → directo a Fuentes (Inicio queda debajo para que Atrás funcione).
  ctx.router.push('home');
  if (state.sources.sources.length === 0) ctx.router.push('sources', { kind: 'sources' });

  // "Enviar al televisor" desde el móvil (docs/CAST-RECEIVER.md): reproduce el payload directamente; Atrás vuelve
  // a la lista. Un canal nuevo con el reproductor abierto lo sustituye. El mismo id por dos vías se ignora.
  var castDedup = I.cast.createDedup();
  ctx.playCast = function (p) {
    if (castDedup(p.id)) return false;
    var channel = I.cast.toChannel(p);
    var params = { channel: channel, list: [channel], index: 0, kind: p.kind, cast: true,
      onCastState: function (s, code) { if (ctx.castReceiver) ctx.castReceiver.status(p.id, s, code); } };
    var cur = ctx.router.current();
    if (cur && cur.name === 'player') ctx.router.replace('player', params); else ctx.router.push('player', params);
    return true;
  };
  // "Enviar fuente al televisor" (docs/CAST-RECEIVER.md §2b): confirmación con OK en la TV, comprobación de la
  // conexión y alta (o actualización) como fuente activa. Una sola a la vez. El resultado vuelve al móvil emisor.
  var sourceDedup = I.cast.createDedup();
  var pendingSource = false, pendingSourceId = '';
  function acceptSource(f, report) {
    var existing = I.castSource.findExisting(state.sources, f);
    var check = I.castSource.needsCheck(existing, f)
      ? ctx.ui.loading.track(I.sourceCheck.checkSource(f, { http: ctx.http }), 'Comprobando la fuente…')
      : Promise.resolve({ ok: true, summary: null });
    check.then(function (r) {
      pendingSource = false;
      if (!r.ok) {
        report('error', r.error.code);
        ctx.ui.modal({ icon: 'triangle-alert', title: 'No se pudo añadir "' + f.name + '"',
          message: r.error.title + '. ' + r.error.message });
        return;
      }
      var a = I.castSource.apply(state.sources, f);
      if (!a.ok) { report('error', 'BAD_SOURCE'); ctx.ui.toast('La fuente enviada no es válida', 4000, 'error'); return; }
      ctx.setSources(a.state);
      if (r.summary) ctx.summaries[a.source.id] = r.summary;
      report(a.updated ? 'updated' : 'added');
      var cur = ctx.router.current();
      if (!cur || cur.name !== 'player') ctx.router.reset('home');
      ctx.ui.toast((a.updated ? 'Fuente actualizada y activa: ' : 'Fuente añadida y activa: ') + a.source.name +
        (r.summary ? ' (' + I.sourceCheck.summaryText(r.summary) + ')' : ''), 4000, 'ok');
    });
  }
  ctx.receiveSource = function (p, from) {
    // El móvil reenvía el mismo id si no le llegó el ack: con su diálogo abierto se vuelve a confirmar la recepción.
    if (pendingSource && p.id && p.id === pendingSourceId) return true;
    if (sourceDedup(p.id)) return false;
    if (pendingSource) return { code: 'BUSY', message: 'La TV está confirmando otra fuente' };
    var f = p.fields;
    var d = I.castSource.describe(f, I.castSource.findExisting(state.sources, f));
    var report = function (st, code) { if (ctx.castReceiver) ctx.castReceiver.sourceStatus(p.id, st, code, from); };
    var decided = false;
    function decline() {
      if (decided) return;
      decided = true; pendingSource = false;
      report('declined');
    }
    pendingSource = true; pendingSourceId = p.id;
    ctx.ui.modal({
      icon: f.type === 'xtream' ? 'server' : 'link', tone: 'info', title: d.title, message: d.message,
      buttons: [
        { label: d.confirm, icon: 'check', primary: true, onClick: function () { decided = true; acceptSource(f, report); } },
        { label: 'Cancelar', onClick: function () { decline(); ctx.ui.toast('Fuente descartada', 2500, 'info'); } }
      ],
      // Atrás o cambio de pantalla = descartar. onClose llega antes que onClick del botón: se decide en el siguiente tick.
      onClose: function () { setTimeout(decline, 0); }
    });
    return true;
  };

  ctx.castReceiver = I.castReceiver.createCastReceiver({
    tizen: typeof tizen !== 'undefined' ? tizen : undefined,
    window: window,
    WebSocket: I.platform.isTizen() && typeof WebSocket !== 'undefined' ? WebSocket : null,
    onPayload: function (p) { return ctx.playCast(p); },
    onInvalid: function (err) { ctx.ui.toast('No se puede abrir lo enviado desde el móvil: ' + err.message, 5000, 'error'); },
    onSource: function (p, from) { return ctx.receiveSource(p, from); },
    log: function (m) { if (window.console) console.log(m); }
  });
  ctx.castReceiver.start();

  window.__iptv = ctx; // inspección en e2e/QA (sin credenciales: solo referencias)
}());
