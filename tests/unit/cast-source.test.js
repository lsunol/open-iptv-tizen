'use strict';
// "Enviar fuente al televisor": payload cast.source (docs/CAST-RECEIVER.md §2b) y su recepción por el canal.
const test = require('node:test');
const assert = require('node:assert/strict');
const cs = require('../../app/js/lib/cast-source.js');
const sources = require('../../app/js/lib/sources.js');
const { createCastReceiver } = require('../../app/js/adapters/cast-receiver.js');

const X = { v: 1, id: 's1', type: 'xtream', name: 'Mi proveedor', server: 'http://198.51.100.7:8080/', username: 'user1', password: 'p4ss word' };
const M = { v: 1, id: 's2', type: 'm3u', name: 'Lista', url: 'http://192.0.2.10/lista.m3u?list=k9' };

test('parse: xtream y m3u (objeto o JSON en texto) → campos de formulario', () => {
  const x = cs.parse(X);
  assert.equal(x.ok, true);
  assert.deepEqual(x.payload, { id: 's1', fields: { type: 'xtream', name: 'Mi proveedor', server: 'http://198.51.100.7:8080/', username: 'user1', password: 'p4ss word' } });
  const m = cs.parse(JSON.stringify(M));
  assert.equal(m.ok, true);
  assert.deepEqual(m.payload.fields, { type: 'm3u', name: 'Lista', url: 'http://192.0.2.10/lista.m3u?list=k9' });
});

test('parse: sin nombre usa el host; la contraseña no se recorta', () => {
  const r = cs.parse(Object.assign({}, X, { name: '  ', password: ' a ' }));
  assert.equal(r.payload.fields.name, '198.51.100.7:8080');
  assert.equal(r.payload.fields.password, ' a ');
});

test('parse: rechazos con códigos legibles y sin credenciales en el mensaje', () => {
  const cases = [
    ['nope', 'BAD_FORMAT'],
    [[1], 'BAD_FORMAT'],
    [Object.assign({}, X, { v: 2 }), 'BAD_VERSION'],
    [Object.assign({}, X, { type: 'stalker' }), 'BAD_TYPE'],
    [Object.assign({}, X, { password: '' }), 'BAD_SOURCE'],
    [Object.assign({}, X, { server: 'ftp://198.51.100.7' }), 'BAD_SOURCE'],
    [Object.assign({}, M, { url: '' }), 'BAD_SOURCE'],
    [Object.assign({}, M, { url: 'http://h/' + 'a'.repeat(5000) }), 'TOO_LARGE'],
    ['{"x":"' + 'a'.repeat(9000) + '"}', 'TOO_LARGE']
  ];
  for (const [raw, code] of cases) {
    const r = cs.parse(raw);
    assert.equal(r.ok, false, code);
    assert.equal(r.error.code, code);
    assert.ok(!/user1|p4ss|k9/.test(r.error.message), r.error.message);
  }
});

test('findExisting / needsCheck: misma URL M3U o mismo servidor+usuario Xtream', () => {
  let st = sources.emptyState();
  st = sources.add(st, { type: 'xtream', name: 'Viejo', server: 'HTTP://198.51.100.7:8080', username: 'user1', password: 'old' }).state;
  st = sources.add(st, { type: 'm3u', name: 'L', url: 'http://192.0.2.10/lista.m3u?list=k9' }).state;
  const fx = cs.parse(X).payload.fields;
  const ex = cs.findExisting(st, fx);
  assert.equal(ex && ex.name, 'Viejo');
  assert.equal(cs.needsCheck(ex, fx), true); // contraseña distinta
  assert.equal(cs.needsCheck(ex, Object.assign({}, fx, { password: 'old', name: 'Otro' })), false);
  assert.equal(cs.findExisting(st, Object.assign({}, fx, { username: 'user2' })), null);
  const fm = cs.parse(M).payload.fields;
  assert.ok(cs.findExisting(st, fm));
  assert.equal(cs.needsCheck(cs.findExisting(st, fm), fm), false);
  assert.equal(cs.findExisting(st, Object.assign({}, fm, { url: 'http://192.0.2.10/otra.m3u' })), null);
  assert.equal(cs.needsCheck(null, fm), true);
});

test('apply: añade como activa; si existe, actualiza sin duplicar y la activa', () => {
  let st = sources.add(sources.emptyState(), { type: 'm3u', name: 'Primera', url: 'http://192.0.2.1/a.m3u' }).state;
  const fx = cs.parse(X).payload.fields;
  const a = cs.apply(st, fx);
  assert.equal(a.ok, true);
  assert.equal(a.updated, false);
  assert.equal(a.state.sources.length, 2);
  assert.equal(a.state.activeId, a.source.id);
  const st2 = sources.setActive(a.state, a.state.sources[0].id).state;
  const b = cs.apply(st2, Object.assign({}, fx, { name: 'Renombrada', password: 'nueva' }));
  assert.equal(b.updated, true);
  assert.equal(b.state.sources.length, 2);
  assert.equal(b.source.id, a.source.id);
  assert.equal(b.source.name, 'Renombrada');
  assert.equal(b.source.password, 'nueva');
  assert.equal(b.state.activeId, a.source.id);
});

test('describe: textos del diálogo sin credenciales ni ruta', () => {
  const fx = cs.parse(X).payload.fields;
  const d = cs.describe(fx, null);
  assert.equal(d.title, '¿Añadir la fuente "Mi proveedor"?');
  assert.equal(d.confirm, 'Añadir');
  assert.match(d.message, /Xtream Codes · http:\/\/198\.51\.100\.7:8080\./);
  const dm = cs.describe(cs.parse(M).payload.fields, { id: 'x' });
  assert.equal(dm.confirm, 'Actualizar');
  assert.ok(!/user1|p4ss|k9|lista\.m3u/.test(d.message + dm.message), d.message + dm.message);
});

// ---- receptor ----
function fakeWS() {
  const inst = [];
  function WS(url) { this.url = url; this.sent = []; inst.push(this); }
  WS.prototype.send = function (m) { this.sent.push(JSON.parse(m)); };
  WS.prototype.close = function () {};
  WS.instances = inst;
  return WS;
}
const sentEvents = (ws) => ws.sent.map((m) => [m.params.event, JSON.parse(m.params.data), m.params.to]);
const fakeWindow = () => ({ location: { search: '' }, addEventListener() {}, removeEventListener() {} });
function openReceiver(onSource, logs) {
  const WS = fakeWS();
  const r = createCastReceiver({ tizen: undefined, window: fakeWindow(), WebSocket: WS, onSource, log: (m) => logs && logs.push(m) });
  r.start();
  const ws = WS.instances[0];
  ws.onmessage({ data: JSON.stringify({ event: 'ms.channel.connect', data: {} }) });
  ws.sent.length = 0;
  return { r, ws };
}

test('receptor: cast.source → onSource(payload, from) y ack ok al emisor; sourceStatus va al emisor', () => {
  const got = [], logs = [];
  const { r, ws } = openReceiver((p, from) => { got.push([p.id, p.fields.type, from]); return true; }, logs);
  ws.onmessage({ data: JSON.stringify({ event: 'cast.source', data: JSON.stringify(X), from: 'phone1' }) });
  assert.deepEqual(got, [['s1', 'xtream', 'phone1']]);
  r.sourceStatus('s1', 'added', '', 'phone1');
  assert.deepEqual(sentEvents(ws), [
    ['cast.ack', { id: 's1', ok: true, via: 'channel' }, 'phone1'],
    ['cast.source.status', { id: 's1', state: 'added', code: '' }, 'phone1']
  ]);
  assert.ok(logs.every((m) => !/user1|p4ss|198\.51/.test(m)), logs.join('\n'));
});

test('receptor: cast.source no válida, ocupada o duplicada', () => {
  let res = { code: 'BUSY', message: 'La TV está confirmando otra fuente' };
  const { ws } = openReceiver(() => res);
  ws.onmessage({ data: JSON.stringify({ event: 'cast.source', data: { type: 'xtream', server: 'http://198.51.100.7' }, from: 'p' }) });
  ws.onmessage({ data: JSON.stringify({ event: 'cast.source', data: X, from: 'p' }) });
  res = false;
  ws.onmessage({ data: JSON.stringify({ event: 'cast.source', data: X, from: 'p' }) });
  const ev = sentEvents(ws);
  assert.equal(ev.length, 2);
  assert.equal(ev[0][1].ok, false);
  assert.equal(ev[0][1].code, 'BAD_SOURCE');
  assert.deepEqual(ev[1], ['cast.ack', { id: 's1', ok: false, via: 'channel', code: 'BUSY', message: 'La TV está confirmando otra fuente' }, 'p']);
});

test('receptor: sin onSource la fuente se rechaza (UNSUPPORTED); por appControl/URL nunca se acepta', () => {
  const { ws } = openReceiver(undefined);
  ws.onmessage({ data: JSON.stringify({ event: 'cast.source', data: X, from: 'p' }) });
  assert.equal(sentEvents(ws)[0][1].code, 'UNSUPPORTED');
  const tz = { application: { getCurrentApplication: () => ({ getRequestedAppControl: () => ({ appControl: { data: [{ key: 'PAYLOAD', value: [JSON.stringify(X)] }] } }) }) } };
  const calls = [];
  const r = createCastReceiver({ tizen: tz, window: fakeWindow(), WebSocket: null, onPayload: () => { calls.push('play'); return true; }, onSource: () => { calls.push('source'); return true; } });
  assert.equal(r.start(), null);
  assert.deepEqual(calls, []);
});
