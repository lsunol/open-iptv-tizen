'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const install = require(path.join(__dirname, '..', 'support', 'webapis-shim.js'));
const P = require('../../app/js/adapters/player.js');
const { createAvplayPlayer } = require('../../app/js/adapters/player-avplay.js');
const { createHtml5Player } = require('../../app/js/adapters/player-html5.js');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function setup(extra) {
  const win = {}; install(win);
  const env = Object.assign({ avplay: win.webapis.avplay, document: null }, extra);
  const p = createAvplayPlayer(env);
  const events = { error: [], state: [], ended: 0, time: [], buffering: [] };
  p.on('error', (e) => events.error.push(e));
  p.on('state', (s) => events.state.push(s));
  p.on('ended', () => events.ended++);
  p.on('time', (t) => events.time.push(t));
  p.on('buffering', (b) => events.buffering.push(b));
  return { win, av: win.__avplay, p, events };
}
const calls = (av) => av.log.map((e) => e.call);
const invalid = (av) => av.log.filter((e) => e.note && /THROW/.test(e.note));
const until = async (fn, ms = 1000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('timeout esperando condición'); await wait(5); } };

test('AC-15: secuencia open -> setListener -> setDisplayRect 1920x1080 -> prepareAsync -> play, estado PLAYING y tiempo creciente', async () => {
  const { av, p, events } = setup();
  p.open({ url: 'http://x/live/u/p/1.m3u8', kind: 'live', title: 'A' });
  assert.equal(p.getState(), 'loading');
  await until(() => p.getState() === 'playing');
  const seq = calls(av).filter((c) => ['open', 'setListener', 'setDisplayRect', 'prepareAsync', 'play'].includes(c));
  assert.deepEqual(seq, ['open', 'setListener', 'setDisplayRect', 'prepareAsync', 'play']);
  assert.deepEqual(av.rect, [0, 0, 1920, 1080]);
  assert.equal(av.state, 'PLAYING');
  assert.equal(av.instances, 1);
  av.tick(500); av.tick(500);
  assert.ok(p.getTime() >= 1000);
  assert.deepEqual(events.time.slice(-2), [500, 1000]);
  assert.deepEqual(events.state, ['loading', 'playing']);
  assert.deepEqual(events.buffering, [true, false]);
  assert.ok(p.getDuration() > 0);
  assert.equal(invalid(av).length, 0);
  p.close();
});

test('pause/play solo en estados válidos; nunca llamadas inválidas', async () => {
  const { av, p } = setup();
  assert.equal(p.play(), false); assert.equal(p.pause(), false); // sin sesión
  p.open({ url: 'http://x/a.m3u8' });
  assert.equal(p.pause(), false);                                  // en IDLE/loading
  await until(() => p.getState() === 'playing');
  assert.equal(p.play(), false);                                   // ya PLAYING
  assert.equal(p.pause(), true); assert.equal(av.state, 'PAUSED'); assert.equal(p.getState(), 'paused');
  assert.equal(p.pause(), false);
  assert.equal(p.play(), true); assert.equal(av.state, 'PLAYING');
  p.close();
  assert.equal(p.play(), false); assert.equal(p.pause(), false); assert.equal(p.seekBy(1000), false);
  assert.equal(invalid(av).length, 0);
});

test('close() idempotente: stop()+close() una vez, después nada', async () => {
  const { av, p } = setup();
  p.open({ url: 'http://x/a.m3u8' });
  await until(() => p.getState() === 'playing');
  p.close(); p.close(); p.stop();
  const c = calls(av);
  assert.equal(c.filter((x) => x === 'stop').length, 1);
  assert.equal(c.filter((x) => x === 'close').length, 1);
  assert.ok(c.indexOf('stop') < c.indexOf('close'));
  assert.equal(av.state, 'NONE'); assert.equal(av.instances, 0);
  assert.equal(p.getState(), 'idle');
  assert.equal(p.getTime(), 0); assert.equal(p.getDuration(), 0);
  assert.equal(invalid(av).length, 0);
});

test('close() durante prepareAsync cancela: no llega a play ni a error', async () => {
  const { av, p, events } = setup();
  av.config.prepareDelay = 50;
  p.open({ url: 'http://x/a.m3u8' });
  p.close();
  await wait(120);
  assert.equal(calls(av).includes('play'), false);
  assert.equal(events.error.length, 0);
  assert.equal(av.state, 'NONE');
  assert.equal(invalid(av).length, 0);
});

test('zapping: open sobre sesión viva cierra antes; una sola instancia y la sesión vieja no interfiere', async () => {
  const { av, p, events } = setup();
  p.open({ url: 'http://x/1.m3u8' });
  await until(() => p.getState() === 'playing');
  p.open({ url: 'http://x/2.m3u8' });
  p.open({ url: 'http://x/3.m3u8' });
  assert.equal(av.instances, 1);
  await until(() => p.getState() === 'playing');
  assert.equal(av.url, 'http://x/3.m3u8');
  assert.equal(av.opened, 3);
  assert.equal(events.error.length, 0);
  const c = calls(av);
  assert.equal(c.filter((x) => x === 'play').length, 2); // 1.m3u8 y 3.m3u8
  assert.equal(invalid(av).length, 0);
  p.close();
});

test('AC-21: error de prepareAsync (URL fail) -> un único error, sesión cerrada', async () => {
  const { av, p, events } = setup();
  p.open({ url: 'http://x/fail/1.m3u8' });
  await until(() => events.error.length > 0);
  await wait(30);
  assert.equal(events.error.length, 1);
  assert.equal(events.error[0].code, P.ERR.NETWORK); // PLAYER_ERROR_CONNECTION_FAILED
  assert.equal(p.getState(), 'error');
  assert.equal(av.state, 'NONE');
  assert.equal(invalid(av).length, 0);
  // reintento tras error
  p.open({ url: 'http://x/ok.m3u8' });
  await until(() => p.getState() === 'playing');
  p.close();
});

test('AC-21: onerror en reproducción -> PLAYBACK_ERROR y cierre; errores desconocidos', async () => {
  const { av, p, events } = setup();
  p.open({ url: 'http://x/a.m3u8' });
  await until(() => p.getState() === 'playing');
  av.fail('PLAYER_ERROR_INVALID_OPERATION');
  assert.equal(events.error.length, 1);
  assert.equal(events.error[0].code, P.ERR.PLAYBACK_ERROR);
  assert.equal(av.state, 'NONE');
  assert.equal(p.getState(), 'error');
  p.open({ url: 'http://x/b.m3u8' });
  await until(() => p.getState() === 'playing');
  av.fail('PLAYER_ERROR_CONNECTION_FAILED');
  assert.equal(events.error[1].code, P.ERR.NETWORK);
  av.fail('x'); // sin sesión: ignorado
  assert.equal(events.error.length, 2);
  assert.equal(invalid(av).length, 0);
});

test('AC-21: timeout de 15 s de prepareAsync -> PREPARE_TIMEOUT y cierre', async () => {
  const timers = [];
  const { av, p, events } = setup({ setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout: (h) => { timers[h - 1] = null; } });
  av.config.prepareDelay = 100000; // el shim nunca llega a preparar
  p.open({ url: 'http://x/slow.m3u8' });
  const t = timers.find(Boolean);
  assert.equal(t.ms, 15000);
  t.f();
  assert.equal(events.error.length, 1);
  assert.equal(events.error[0].code, P.ERR.PREPARE_TIMEOUT);
  assert.equal(p.getState(), 'error');
  assert.equal(av.state, 'NONE');
  assert.equal(invalid(av).length, 0);
});

test('el timeout se cancela al preparar bien', async () => {
  const timers = [];
  const { av, p } = setup({ setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout: (h) => { timers[h - 1] = null; } });
  p.open({ url: 'http://x/a.m3u8' });
  await until(() => p.getState() === 'playing');
  assert.equal(timers.filter(Boolean).length, 0);
  p.close();
});

test('open sin URL -> OPEN_FAILED; open que lanza -> OPEN_FAILED sin dejar instancia', () => {
  const { av, p, events } = setup();
  p.open({});
  assert.equal(events.error[0].code, P.ERR.OPEN_FAILED);
  assert.equal(p.getState(), 'error');
  const bad = { getState: () => 'NONE', open() { throw new Error('boom'); }, stop() {}, close() {} };
  const q = createAvplayPlayer({ avplay: bad, document: null });
  const errs = []; q.on('error', (e) => errs.push(e));
  q.open({ url: 'http://x' });
  assert.equal(errs[0].code, P.ERR.OPEN_FAILED);
  assert.equal(av.instances, 0);
});

test('fin de stream -> estado ended + evento; close posterior limpia', async () => {
  const { av, p, events } = setup();
  av.config.duration = 1000; av.config.autoTick = false;
  p.open({ url: 'http://x/a.mp4', kind: 'vod' });
  await until(() => p.getState() === 'playing');
  av.tick(1000);
  assert.equal(p.getState(), 'ended');
  assert.equal(events.ended, 1);
  p.close();
  assert.equal(av.state, 'NONE');
  assert.equal(invalid(av).length, 0);
});

test('seekBy: solo VOD y en estado válido; usa jumpForward/jumpBackward', async () => {
  const { av, p } = setup();
  av.config.autoTick = false;
  p.open({ url: 'http://x/a.mp4', kind: 'vod' });
  assert.equal(p.seekBy(10000), false);          // aún IDLE
  await until(() => p.getState() === 'playing');
  assert.equal(p.seekBy(10000), true); assert.equal(av.time, 10000);
  assert.equal(p.seekBy(-4000), true); assert.equal(av.time, 6000);
  assert.equal(p.seekBy(0), false);
  p.open({ url: 'http://x/live.m3u8', kind: 'live' });
  await until(() => p.getState() === 'playing');
  assert.equal(p.seekBy(10000), false);          // directo: no
  p.close();
  assert.equal(invalid(av).length, 0);
});

test('setRect reaplica el rectángulo con sesión viva y no llama sin ella', async () => {
  const { av, p } = setup();
  p.setRect(0, 0, 640, 360);
  assert.equal(calls(av).filter((c) => c === 'setDisplayRect').length, 0);
  p.open({ url: 'http://x/a.m3u8' });
  await until(() => p.getState() === 'playing');
  p.setRect(10, 20, 640, 360);
  assert.deepEqual(av.rect, [10, 20, 640, 360]);
  p.close();
  assert.equal(invalid(av).length, 0);
});

test('body.playing y <object avplayer> con document simulado; se limpian al cerrar', async () => {
  const classes = new Set(); const children = [];
  const body = {
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
    appendChild: (e) => { children.push(e); e.parentNode = body; },
    removeChild: (e) => children.splice(children.indexOf(e), 1),
  };
  const doc = { body, querySelector: () => null, createElement: () => ({ style: {}, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }) };
  const { p } = setup({ document: doc });
  p.open({ url: 'http://x/a.m3u8' });
  assert.ok(classes.has('playing'));
  assert.equal(children[0].attrs.type, 'application/avplayer');
  await until(() => p.getState() === 'playing');
  p.close();
  assert.ok(!classes.has('playing'));
  assert.equal(children.length, 0);
});

test('AC-22: stop()+close() al pasar a segundo plano deja la instancia en NONE sin errores', async () => {
  const { av, p, events } = setup();
  p.open({ url: 'http://x/a.m3u8' });
  await until(() => p.getState() === 'playing');
  p.close(); // lo que hará app en visibilitychange hidden
  assert.equal(av.instances, 0);
  assert.equal(events.error.length, 0);
});

test('mapError: fases y códigos', () => {
  assert.equal(P.mapError('PLAYER_ERROR_CONNECTION_FAILED', 'prepare').code, 'NETWORK');
  assert.equal(P.mapError('PLAYER_ERROR_NOT_SUPPORTED_FILE', 'prepare').code, 'PREPARE_FAILED');
  assert.equal(P.mapError('PLAYER_ERROR_NOT_SUPPORTED_FILE', 'playback').code, 'PLAYBACK_ERROR');
  assert.equal(P.mapError(new Error('x'), 'open').code, 'OPEN_FAILED');
  assert.equal(P.mapError(undefined, 'playback').code, 'PLAYBACK_ERROR');
});

test('factory: avplay presente -> avplay; ausente -> html5', () => {
  const win = {}; install(win);
  assert.equal(P.createPlayer({ avplay: win.webapis.avplay, document: null }).kind, 'avplay');
  assert.equal(P.createPlayer({ avplay: null, document: null }).kind, 'html5');
});

// ---- html5 ----
function fakeVideo() {
  const l = {};
  return {
    l, style: {}, currentTime: 0, duration: 100, error: null, src: '',
    addEventListener(n, f) { l[n] = f; }, removeEventListener(n) { delete l[n]; },
    play() { return Promise.resolve(); }, pause() {}, load() {},
    removeAttribute() { this.src = ''; },
  };
}

test('html5: canplay -> playing, pause/play, seek, ended, close idempotente', () => {
  const v = fakeVideo();
  const p = createHtml5Player({ video: v, document: null });
  const ev = []; p.on('state', (s) => ev.push(s)); let ended = 0; p.on('ended', () => ended++);
  p.open({ url: 'http://x/a.mp4', kind: 'vod' });
  assert.equal(p.getState(), 'loading');
  v.l.canplay();
  assert.equal(p.getState(), 'playing');
  v.currentTime = 5;
  assert.equal(p.getTime(), 5000); assert.equal(p.getDuration(), 100000);
  assert.equal(p.seekBy(10000), true); assert.equal(v.currentTime, 15);
  assert.equal(p.pause(), true); assert.equal(p.play(), true);
  v.l.ended(); assert.equal(ended, 1);
  p.close(); p.close();
  assert.equal(p.getState(), 'idle');
  assert.deepEqual(ev, ['loading', 'playing', 'paused', 'playing', 'ended', 'idle']);
  assert.equal(Object.keys(v.l).length, 0);
});

test('html5: error y timeout de 15 s', () => {
  const v = fakeVideo(); const timers = [];
  const p = createHtml5Player({ video: v, document: null, setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout: (h) => { timers[h - 1] = null; } });
  const errs = []; p.on('error', (e) => errs.push(e));
  p.open({ url: 'http://x/a.mp4' });
  assert.equal(timers[0].ms, 15000);
  timers[0].f();
  assert.equal(errs[0].code, 'PREPARE_TIMEOUT');
  p.open({ url: 'http://x/b.mp4' });
  v.error = { code: 2 }; v.l.error();
  assert.equal(errs[1].code, 'NETWORK');
  p.open({});
  assert.equal(errs[2].code, 'OPEN_FAILED');
});
