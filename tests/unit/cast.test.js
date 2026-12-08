'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const cast = require('../../app/js/lib/cast.js');
const { createCastReceiver } = require('../../app/js/adapters/cast-receiver.js');

const P = { v: 1, id: 'n1', url: 'http://host.test/live/u/p/1.m3u8', title: 'La 1 HD', type: 'live' };

test('parsePayload acepta JSON, base64url(JSON) y objeto', () => {
  for (const raw of [JSON.stringify(P), cast.encodeBase64Url(P), P]) {
    const r = cast.parsePayload(raw);
    assert.equal(r.ok, true);
    assert.deepEqual(r.payload, { id: 'n1', url: P.url, title: 'La 1 HD', type: 'live', kind: 'live', logo: '' });
  }
});

test('parsePayload: base64url con UTF-8 y tipos movie/episode → kind vod', () => {
  const r = cast.parsePayload(cast.encodeBase64Url({ url: 'https://h.test/' + 'movie/9.mp4', title: 'Él y ñandú', type: 'movie' }));
  assert.equal(r.ok, true);
  assert.equal(r.payload.title, 'Él y ñandú');
  assert.equal(r.payload.kind, 'vod');
  assert.equal(cast.parsePayload({ url: 'http://h.test/x.mkv', type: 'episode' }).payload.kind, 'vod');
  assert.equal(cast.parsePayload({ url: 'http://h.test/x.ts' }).payload.type, 'live'); // tipo por defecto
});

test('parsePayload rechaza con códigos legibles', () => {
  const cases = [
    ['no-json', 'BAD_FORMAT'],
    [{ title: 'x' }, 'NO_URL'],
    [{ url: 'ftp://h/x' }, 'BAD_URL'],
    [{ url: 'javascript:alert(1)' }, 'BAD_URL'],
    [{ url: 'http://h/a b' }, 'BAD_URL'],
    [{ url: 'http://h/x', type: 'radio' }, 'BAD_TYPE'],
    [{ url: 'http://h/x', v: 2 }, 'BAD_VERSION'],
    [{ url: 'http://h/' + 'a'.repeat(cast.MAX_URL) }, 'TOO_LARGE'],
    ['{' + 'a'.repeat(cast.MAX_RAW) + '}', 'TOO_LARGE']
  ];
  for (const [raw, code] of cases) {
    const r = cast.parsePayload(raw);
    assert.equal(r.ok, false, JSON.stringify(raw).slice(0, 40));
    assert.equal(r.error.code, code);
    assert.ok(r.error.message.length > 5);
  }
});

test('parsePayload recorta el título y descarta logos no http', () => {
  const r = cast.parsePayload({ url: 'http://h/x', title: 't'.repeat(500), logo: 'data:image/png;base64,AAAA' });
  assert.equal(r.payload.title.length, cast.MAX_TITLE);
  assert.equal(r.payload.logo, '');
});

test('appControlCandidates: PAYLOAD primero, luego el resto de claves y la uri', () => {
  const ac = { uri: 'u', data: [{ key: 'other', value: ['a'] }, { key: 'PAYLOAD', value: ['b', 'c'] }] };
  assert.deepEqual(cast.appControlCandidates(ac), ['b', 'c', 'a', 'u']);
  assert.deepEqual(cast.appControlCandidates(null), []);
});

test('extract: payload directo, envoltorio {values}/{payload}/{metaTag} y sin nada para nosotros', () => {
  assert.equal(cast.extract([JSON.stringify(P)]).payload.id, 'n1');
  assert.equal(cast.extract([JSON.stringify({ values: cast.encodeBase64Url(P) })]).payload.id, 'n1');
  assert.equal(cast.extract([JSON.stringify({ payload: P })]).payload.id, 'n1');
  assert.equal(cast.extract([JSON.stringify({ metaTag: JSON.stringify(P) })]).payload.id, 'n1');
  assert.equal(cast.extract(['ruido', '{"otra":1}']), null);
  assert.equal(cast.extract([JSON.stringify({ url: 'ftp://x' })]).error.code, 'BAD_URL');
});

test('createDedup: mismo id dentro de la ventana es duplicado; sin id nunca', () => {
  let t = 0;
  const dup = cast.createDedup(() => t, 1000);
  assert.equal(dup('a'), false);
  assert.equal(dup('a'), true);
  t = 2000;
  assert.equal(dup('a'), false);
  assert.equal(dup(''), false);
  assert.equal(dup(''), false);
});

// ---- receptor ----

function fakeTizen(appControl) {
  return { application: { getCurrentApplication: () => ({ getRequestedAppControl: () => (appControl ? { appControl } : null) }) } };
}
function fakeWindow(search) {
  const l = {};
  return {
    location: { search: search || '' },
    addEventListener: (n, f) => { l[n] = f; },
    removeEventListener: (n) => { delete l[n]; },
    fire: (n) => l[n] && l[n]()
  };
}
function fakeWS() {
  const inst = [];
  function WS(url) { this.url = url; this.sent = []; inst.push(this); }
  WS.prototype.send = function (m) { this.sent.push(JSON.parse(m)); };
  WS.prototype.close = function () {};
  WS.instances = inst;
  return WS;
}
const sentEvents = (ws) => ws.sent.map((m) => [m.params.event, JSON.parse(m.params.data), m.params.to]);

test('receptor: payload de arranque por appControl → onPayload(launch) y ack al conectar el canal', () => {
  const got = [];
  const WS = fakeWS();
  const ac = { data: [{ key: 'PAYLOAD', value: [cast.encodeBase64Url(P)] }] };
  const r = createCastReceiver({ tizen: fakeTizen(ac), window: fakeWindow(), WebSocket: WS, onPayload: (p, via) => { got.push([p.id, via]); return true; } });
  const first = r.start();
  assert.equal(first.id, 'n1');
  assert.deepEqual(got, [['n1', 'launch']]);
  const ws = WS.instances[0];
  assert.match(ws.url, /^ws:\/\/127\.0\.0\.1:8001\/api\/v2\/channels\/dev\.lluissunol\.openiptv\.cast\?name=/);
  ws.onmessage({ data: JSON.stringify({ event: 'ms.channel.connect', data: {} }) });
  const ev = sentEvents(ws);
  assert.deepEqual(ev[0], ['cast.ack', { id: 'n1', ok: true, via: 'launch' }, 'broadcast']);
  assert.deepEqual(ev[1], ['cast.ready', { v: 1 }, 'broadcast']);
});

test('receptor: evento appcontrol (app en ejecución) entrega el nuevo payload', () => {
  const got = [];
  let ac = null;
  const tz = { application: { getCurrentApplication: () => ({ getRequestedAppControl: () => (ac ? { appControl: ac } : null) }) } };
  const win = fakeWindow();
  const r = createCastReceiver({ tizen: tz, window: win, WebSocket: null, onPayload: (p, via) => { got.push([p.title, via]); } });
  assert.equal(r.start(), null);
  ac = { data: [{ key: 'PAYLOAD', value: [JSON.stringify(Object.assign({}, P, { id: 'n2', title: 'Otro' }))] }] };
  win.fire('appcontrol');
  assert.deepEqual(got, [['Otro', 'appcontrol']]);
});

test('receptor: canal → cast.hello responde cast.ready; cast.play entrega y responde ack al emisor', () => {
  const got = [];
  const WS = fakeWS();
  const r = createCastReceiver({ tizen: fakeTizen(null), window: fakeWindow(), WebSocket: WS, onPayload: (p, via) => { got.push([p.id, via]); return true; } });
  r.start();
  const ws = WS.instances[0];
  ws.onmessage({ data: JSON.stringify({ event: 'ms.channel.connect', data: {} }) });
  assert.equal(r.isChannelOpen(), true);
  ws.sent.length = 0;
  ws.onmessage({ data: JSON.stringify({ event: 'cast.hello', from: 'c1' }) });
  ws.onmessage({ data: JSON.stringify({ event: 'cast.play', data: JSON.stringify(P), from: 'c1' }) });
  ws.onmessage({ data: JSON.stringify({ event: 'cast.play', data: { url: 'nope' }, from: 'c1' }) });
  assert.deepEqual(got, [['n1', 'channel']]);
  const ev = sentEvents(ws);
  assert.deepEqual(ev[0], ['cast.ready', { v: 1 }, 'c1']);
  assert.deepEqual(ev[1], ['cast.ack', { id: 'n1', ok: true, via: 'channel' }, 'c1']);
  assert.equal(ev[2][0], 'cast.ack');
  assert.equal(ev[2][1].ok, false);
  assert.equal(ev[2][1].code, 'BAD_URL');
  r.status('n1', 'playing');
  assert.deepEqual(sentEvents(ws)[3], ['cast.status', { id: 'n1', state: 'playing', code: '' }, 'broadcast']);
});

test('receptor: payload inválido avisa con onInvalid y no registra la URL', () => {
  const logs = [], invalid = [];
  const ac = { data: [{ key: 'PAYLOAD', value: [JSON.stringify({ url: 'http://h.test/live/USER/PASS/1.ts', type: 'radio' })] }] };
  const r = createCastReceiver({ tizen: fakeTizen(ac), window: fakeWindow(), WebSocket: null, onPayload: () => true,
    onInvalid: (e, via) => invalid.push([e.code, via]), log: (m) => logs.push(m) });
  r.start();
  assert.deepEqual(invalid, [['BAD_TYPE', 'launch']]);
  assert.ok(logs.every((m) => !/USER|PASS|h\.test/.test(m)), logs.join('\n'));
});

test('receptor: ?cast= en la URL (escritorio) y reconexión del canal con espera creciente', () => {
  const got = [], timers = [];
  const WS = fakeWS();
  const r = createCastReceiver({ tizen: undefined, window: fakeWindow('?cast=' + cast.encodeBase64Url(P)), WebSocket: WS,
    setTimeout: (f, ms) => { timers.push(ms); return { f }; }, clearTimeout: () => {},
    onPayload: (p, via) => { got.push(via); return true; } });
  r.start();
  assert.deepEqual(got, ['url']);
  WS.instances[0].onclose();
  assert.deepEqual(timers, [2000]);
  r.stop();
});

test('receptor: duplicado (onPayload false) no envía ack', () => {
  const WS = fakeWS();
  const r = createCastReceiver({ tizen: fakeTizen(null), window: fakeWindow(), WebSocket: WS, onPayload: () => false });
  r.start();
  const ws = WS.instances[0];
  ws.onmessage({ data: JSON.stringify({ event: 'ms.channel.connect' }) });
  ws.sent.length = 0;
  ws.onmessage({ data: JSON.stringify({ event: 'cast.play', data: P, from: 'c1' }) });
  assert.equal(ws.sent.length, 0);
});
