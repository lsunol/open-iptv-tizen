/* player-html5: adaptador de la interfaz player sobre <video> (escritorio, uso manual; mp4/m3u8 nativo). T-14. ES2018.
 * env = { document, video, setTimeout, clearTimeout, timeoutMs }.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(require('./player.js')); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.playerHtml5 = factory(root.Iptv.player); }
}(typeof self !== 'undefined' ? self : this, function (P) {
  'use strict';
  var ERR = P.ERR, ST = P.STATE;

  function createHtml5Player(env) {
    env = env || {};
    var doc = 'document' in env ? env.document : (typeof document !== 'undefined' ? document : null);
    var setT = env.setTimeout || function (f, ms) { return setTimeout(f, ms); };
    var clearT = env.clearTimeout || function (h) { clearTimeout(h); };
    var timeoutMs = env.timeoutMs || P.PREPARE_TIMEOUT_MS;
    var em = P.createEmitter();
    var video = env.video || null;
    var owned = false;
    var state = ST.IDLE, kind = 'live', session = 0, timer = null, opened = false;
    var handlers = {};

    function setState(s) { if (state !== s) { state = s; em.emit('state', s); } }
    function clearTimer() { if (timer != null) { clearT(timer); timer = null; } }
    function ensureVideo() {
      if (!video && doc && doc.createElement) {
        video = doc.createElement('video');
        video.style.cssText = 'position:absolute;left:0;top:0;width:1920px;height:1080px;z-index:-1;background:#000';
        if (doc.body) doc.body.appendChild(video);
        owned = true;
      }
      return video;
    }
    function bind(my) {
      var on = function (name, fn) { handlers[name] = function (ev) { if (my === session) fn(ev); }; video.addEventListener(name, handlers[name]); };
      on('canplay', function () {
        if (state !== ST.LOADING) return;
        clearTimer();
        var p; try { p = video.play(); } catch (e) { fail(P.mapError(e, 'playback')); return; }
        if (p && typeof p.catch === 'function') p.catch(function (e) { if (my === session) fail(P.mapError(e, 'playback')); });
        setState(ST.PLAYING);
      });
      on('timeupdate', function () { em.emit('time', Math.round((video.currentTime || 0) * 1000)); });
      on('waiting', function () { em.emit('buffering', true); });
      on('playing', function () { em.emit('buffering', false); });
      on('ended', function () { setState(ST.ENDED); em.emit('ended'); });
      on('error', function () {
        var e = video.error;
        fail(P.mapError(e && e.code === 2 ? 'NETWORK' : (e && e.message) || 'MEDIA_ERROR', state === ST.LOADING ? 'prepare' : 'playback'));
      });
    }
    function unbind() {
      if (video) for (var k in handlers) { if (Object.prototype.hasOwnProperty.call(handlers, k)) video.removeEventListener(k, handlers[k]); }
      handlers = {};
    }
    function release() {
      session++; clearTimer(); unbind();
      if (video && opened) {
        try { video.pause(); } catch (e) { /* noop */ }
        try { video.removeAttribute('src'); video.load(); } catch (e2) { /* noop */ }
      }
      opened = false;
    }
    function fail(err) {
      if (state === ST.ERROR) return;
      release(); setState(ST.ERROR); em.emit('error', err);
    }
    function open(opts) {
      release();
      kind = opts && opts.kind === 'vod' ? 'vod' : 'live';
      if (!opts || !opts.url || !ensureVideo()) { setState(ST.ERROR); em.emit('error', P.makeError(ERR.OPEN_FAILED, 'sin URL o sin <video>')); return; }
      setState(ST.LOADING);
      var my = session;
      bind(my);
      try { video.src = String(opts.url); video.load(); opened = true; } catch (e) { fail(P.mapError(e, 'open')); return; }
      timer = setT(function () { timer = null; if (my === session) fail(P.makeError(ERR.PREPARE_TIMEOUT, 'sin canplay en ' + timeoutMs + ' ms')); }, timeoutMs);
    }
    function play() {
      if (!opened || state !== ST.PAUSED) return false;
      try { video.play(); } catch (e) { return false; }
      setState(ST.PLAYING); return true;
    }
    function pause() {
      if (!opened || state !== ST.PLAYING) return false;
      try { video.pause(); } catch (e) { return false; }
      setState(ST.PAUSED); return true;
    }
    function stop() { release(); setState(ST.IDLE); }
    function close() {
      release();
      if (owned && video && video.parentNode) { try { video.parentNode.removeChild(video); } catch (e) { /* noop */ } video = null; owned = false; }
      setState(ST.IDLE);
    }
    function seekBy(ms) {
      if (kind !== 'vod' || !opened || !ms || (state !== ST.PLAYING && state !== ST.PAUSED)) return false;
      try { video.currentTime = Math.max(0, (video.currentTime || 0) + ms / 1000); } catch (e) { return false; }
      return true;
    }
    return {
      open: open, play: play, pause: pause, stop: stop, close: close, seekBy: seekBy,
      getState: function () { return state; },
      getTime: function () { return opened && video ? Math.round((video.currentTime || 0) * 1000) : 0; },
      getDuration: function () { var d = opened && video ? video.duration : 0; return isFinite(d) ? Math.round(d * 1000) : 0; },
      setRect: function (x, y, w, h) { if (video && video.style) { video.style.left = x + 'px'; video.style.top = y + 'px'; video.style.width = w + 'px'; video.style.height = h + 'px'; } },
      on: em.on, kind: 'html5'
    };
  }

  return { createHtml5Player: createHtml5Player };
}));
