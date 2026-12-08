/* screen-player: reproductor en directo a pantalla completa (T-15). AC-15…AC-24, AC-28, AC-33.
 * params: { channel, list, index, sourceId, kind, onIndex(i), cast, onCastState(state, code) }.
 * cast = true: contenido enviado desde el móvil (un único elemento; el error no sugiere CH±). Un único player por pantalla; zapping = reabrir.
 * Teclas (instance.onKey): CH+/↑ = siguiente canal, CH-/↓ = anterior (circular), Play/Pausa/Stop, cualquier otra
 * muestra el overlay. Overlay ≤ 216 px abajo (20 %), se oculta a los 4 s. Error → mensaje + Reintentar / Atrás.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(require('../lib/zap.js')); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.screenPlayer = factory(root.Iptv.zap); }
}(typeof self !== 'undefined' ? self : this, function (zap) {
  'use strict';

  function create(ctx) {
    return function (params, router) {
      var ui = ctx.ui, focus = ctx.focus;
      var list = params.list && params.list.length ? params.list : [params.channel];
      var index = typeof params.index === 'number' && list[params.index] ? params.index : 0;
      var kind = params.kind || 'live';
      var el = ui.el('div', 'screen screen-player');
      var overlay = ui.el('div', 'player-overlay');
      overlay.setAttribute('aria-live', 'polite');
      var vod = kind === 'vod';
      var oNum = ui.el('span', 'po-num'), oName = ui.el('span', 'po-name'), oGroup = ui.el('span', 'po-group'),
        oStatus = ui.el('span', 'po-status');
      var hasIcons = typeof ui.icon === 'function';
      var row = ui.el('div', 'po-row');
      // Directo: logo del canal; VOD: botón de estado (▶/⏸). Sin iconos/logoLib (tests con DOM falso) se omiten.
      var oLogo = null, oState = null, pauseBadge = null;
      if (!vod && ctx.logoLib) { oLogo = ui.el('span', 'logo'); row.appendChild(oLogo); }
      if (vod && hasIcons) {
        oState = ui.el('div', 'po-state');
        row.appendChild(oState);
        pauseBadge = ui.el('div', 'pause-badge');
        pauseBadge.appendChild(ui.icon('play'));
      }
      var main = ui.el('div', 'po-main');
      var line1 = ui.el('div', 'po-line1');
      if (!vod) line1.appendChild(oNum);
      line1.appendChild(oName);
      var line2 = ui.el('div', 'po-line2');
      var oBadge = null;
      if (!vod) { oBadge = ui.el('span', 'badge-live', 'EN DIRECTO'); line2.appendChild(oBadge); }
      line2.appendChild(oGroup); line2.appendChild(oStatus);
      var oTime = ui.el('span', 'po-time'), bar = ui.el('div', 'po-bar'), fill = ui.el('div', 'po-bar-fill'), thumb = ui.el('div', 'po-bar-thumb');
      bar.appendChild(fill); bar.appendChild(thumb);
      line2.appendChild(oTime);
      main.appendChild(line1); main.appendChild(line2);
      row.appendChild(main);
      overlay.appendChild(row);
      // (AC-35, futuro) aquí iría .po-side.po-live con AHORA/DESPUÉS; sin EPG no se pinta ninguna columna.
      if (vod) { overlay.appendChild(bar); el.classList.add('vod'); }
      if (pauseBadge) el.appendChild(pauseBadge);
      el.appendChild(overlay);
      var errBox = null;

      var player = window.Iptv.player.createPlayer();
      var destroyed = false, overlayTimer = null, endLoad = null;
      var tried = [], curUrl = '', hasError = false, started = false;

      function ch() { return list[index]; }

      function showOverlay() {
        overlay.hidden = false;
        if (overlayTimer) clearTimeout(overlayTimer);
        overlayTimer = setTimeout(function () { overlayTimer = null; overlay.hidden = true; }, zap.OVERLAY_MS);
      }
      function setStatus(s) {
        oStatus.textContent = zap.statusText(s);
        el.setAttribute('data-state', s);
        if (oState && oState._st !== (s === 'playing')) {
          oState._st = s === 'playing';
          while (oState.firstChild) oState.removeChild(oState.firstChild);
          oState.appendChild(ui.icon(oState._st ? 'pause' : 'play'));
        }
      }
      function updateProgress() {
        if (!vod) return;
        var t = player.getTime(), d = player.getDuration();
        oTime.textContent = zap.formatTime(t) + ' / ' + (d > 0 ? zap.formatTime(d) : '--:--');
        var pct = zap.progressPct(t, d) + '%';
        fill.style.width = pct;
        thumb.style.left = pct;
      }
      function fillOverlay() {
        var c = ch();
        oNum.textContent = c.num !== undefined && c.num !== '' ? String(c.num) : String(index + 1);
        oName.textContent = c.name || '';
        oGroup.textContent = c.group || '';
        if (oLogo) ctx.logoLib.paint(oLogo, c.name, c.logo);
        setStatus(player.getState());
        updateProgress();
      }

      // AC-33: si la carga supera 300 ms, bloque centrado (logo + nombre + spinner) en lugar del overlay global.
      var loadTimer = null, centerBox = null;
      function finishLoad() {
        if (loadTimer) { clearTimeout(loadTimer); loadTimer = null; }
        if (centerBox && centerBox.parentNode) centerBox.parentNode.removeChild(centerBox);
        centerBox = null;
      }
      function beginLoad() {
        finishLoad();
        loadTimer = setTimeout(function () {
          loadTimer = null;
          if (destroyed || hasError) return;
          var c = ch();
          centerBox = ui.el('div', 'player-center');
          centerBox.setAttribute('role', 'status');
          if (ctx.logoLib) {
            var lg = ui.el('span', 'logo logo-c');
            ctx.logoLib.paint(lg, c.name, c.logo);
            centerBox.appendChild(lg);
          }
          centerBox.appendChild(ui.el('h2', 'pc-name', c.name || ''));
          centerBox.appendChild(ui.el('p', 'pc-sub', vod ? 'Cargando la película…' : 'Conectando con el canal…'));
          centerBox.appendChild(ui.el('div', 'spinner'));
          el.appendChild(centerBox);
        }, 300);
      }
      function clearError() {
        hasError = false;
        if (errBox && errBox.parentNode) errBox.parentNode.removeChild(errBox);
        errBox = null;
      }

      function openUrl(url) {
        curUrl = url;
        beginLoad();
        player.open({ url: url, kind: kind, title: ch().name });
      }

      // Abre el canal i desde cero (formato original, reintento de formato disponible).
      function start(i) {
        index = i;
        clearError();
        tried = [];
        castPlayingSent = false;
        var c = ch();
        var f = zap.liveFormat(c.url);
        if (f) tried.push(f);
        if (params.sourceId) ctx.store.saveLastChannel(params.sourceId, kind, c);
        if (params.onIndex) params.onIndex(i);
        fillOverlay();
        showOverlay();
        openUrl(c.url);
      }

      function onError() {
        if (destroyed) return;
        finishLoad();
        var r = kind === 'live' ? zap.retryUrl(curUrl, tried) : null; // AC-20: una sola vez, con el otro formato
        if (r) { tried.push(r.format); openUrl(r.url); return; }
        hasError = true;
        setStatus('error');
        if (params.onCastState) params.onCastState('error', lastErrCode);
        errBox = ui.errorView({
          icon: 'triangle-alert', tone: 'error',
          title: 'No se puede reproducir ' + (ch().name || (vod ? 'la película' : 'el canal')),
          message: params.cast ? 'Comprueba la conexión o vuelve a enviarlo desde el móvil.'
            : vod ? 'Comprueba la conexión o prueba con otra película.' : 'Comprueba la conexión o prueba con otro canal (CH+ / CH-).',
          actions: [
            { label: 'Reintentar', icon: 'refresh-cw', primary: true, onClick: function () { start(index); } },
            { label: 'Atrás', icon: 'arrow-left', onClick: function () { router.back(); } }
          ]
        });
        errBox.classList.add('player-error');
        el.appendChild(errBox);
        if (overlayTimer) { clearTimeout(overlayTimer); overlayTimer = null; }
        overlay.hidden = true; // el error ocupa la pantalla; el overlay (estado "Error") sigue en el DOM
        focus.enter(el);
      }

      var lastErrCode = '', castPlayingSent = false;
      player.on('state', function (s) {
        if (destroyed) return;
        setStatus(s);
        if (s === 'playing') {
          finishLoad();
          if (params.onCastState && !castPlayingSent) { castPlayingSent = true; params.onCastState('playing'); }
        }
        updateProgress();
      });
      player.on('time', updateProgress);
      // Fin del stream en VOD: vuelve a la lista (AC-26).
      player.on('ended', function () { if (!destroyed && vod) router.back(); });
      player.on('error', function (e) { lastErrCode = (e && e.code) || ''; onError(); });

      function zapBy(dir) {
        var n = zap.wrapIndex(index, list.length, dir);
        if (n < 0 || (list.length === 1 && !hasError)) { showOverlay(); return; }
        start(n);
      }

      return {
        el: el,
        onShow: function () { if (!destroyed && !started) { started = true; start(index); } },
        // Devuelve true si consume la tecla (app.js la llama antes del manejo genérico).
        onKey: function (action) {
          switch (action) {
            case 'LEFT': case 'RW': case 'RIGHT': case 'FF':
              if (hasError && (action === 'LEFT' || action === 'RIGHT')) return false; // botones del error
              showOverlay();
              if (vod && !hasError) {
                player.seekBy((action === 'LEFT' || action === 'RW' ? -1 : 1) * zap.SEEK_MS);
                updateProgress();
              }
              return true;
            case 'OK':
              if (hasError) return false;
              showOverlay();
              if (vod) { if (player.getState() === 'playing') player.pause(); else player.play(); }
              return true;
            case 'CH_UP': case 'UP': if (vod) { showOverlay(); return true; } zapBy(1); return true;
            case 'CH_DOWN': case 'DOWN': if (vod) { showOverlay(); return true; } zapBy(-1); return true;
            case 'PLAY_PAUSE':
              showOverlay();
              if (player.getState() === 'playing') player.pause(); else player.play();
              return true;
            case 'PLAY': showOverlay(); player.play(); return true;
            case 'PAUSE': showOverlay(); player.pause(); return true;
            case 'STOP': router.back(); return true;
            default:
              showOverlay();
              return true;
          }
        },
        destroy: function () {
          destroyed = true;
          if (overlayTimer) { clearTimeout(overlayTimer); overlayTimer = null; }
          finishLoad();
          player.close();
        }
      };
    };
  }

  return { create: create };
}));
