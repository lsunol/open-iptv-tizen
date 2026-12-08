'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const s = require('../../app/js/lib/sources.js');

const M3U = { type: 'm3u', name: ' Lista ', url: ' http://a.com/l.m3u ' };
const XT = { type: 'xtream', name: 'X', server: 'http://h.com:80/', username: 'usr', password: 'p w' };

test('add: normaliza, primera fuente queda activa, inválida no cambia estado', () => {
  const st0 = s.emptyState();
  const r = s.add(st0, M3U);
  assert.equal(r.ok, true);
  assert.equal(r.source.name, 'Lista');
  assert.equal(r.source.url, 'http://a.com/l.m3u');
  assert.equal(r.state.activeId, r.source.id);
  assert.equal(st0.sources.length, 0);
  const r2 = s.add(r.state, XT);
  assert.equal(r2.state.activeId, r.source.id);
  assert.equal(r2.source.server, 'http://h.com:80');
  assert.equal(r2.source.password, 'p w');
  const bad = s.add(r2.state, { type: 'm3u', name: '', url: 'x' });
  assert.equal(bad.ok, false);
  assert.equal(bad.state, r2.state);
});
test('update: edita campos, mantiene tipo/id, valida', () => {
  const a = s.add(s.emptyState(), XT);
  const u = s.update(a.state, a.source.id, { password: 'nueva', type: 'm3u' });
  assert.equal(u.ok, true);
  assert.equal(u.source.type, 'xtream');
  assert.equal(u.source.password, 'nueva');
  assert.equal(u.source.id, a.source.id);
  assert.equal(s.update(a.state, a.source.id, { username: '' }).ok, false);
  assert.equal(s.update(a.state, 'nope', {}).ok, false);
});
test('remove y setActive: reasigna activa', () => {
  let st = s.add(s.emptyState(), M3U).state;
  const b = s.add(st, XT); st = b.state;
  const aId = st.sources[0].id;
  assert.equal(s.getActive(st).id, aId);
  st = s.setActive(st, b.source.id).state;
  assert.equal(s.getActive(st).id, b.source.id);
  assert.equal(s.setActive(st, 'zz').ok, false);
  st = s.remove(st, b.source.id).state;
  assert.equal(st.activeId, aId);
  st = s.remove(st, aId).state;
  assert.equal(st.activeId, null);
  assert.equal(s.getActive(st), null);
  assert.equal(s.remove(st, 'x').ok, false);
});
test('sanitizeState: descarta inválidas/duplicadas y corrige activa', () => {
  const st = s.sanitizeState({ activeId: 'zz', sources: [
    { id: 'a', type: 'm3u', name: 'n', url: 'http://a.com' },
    { id: 'a', type: 'm3u', name: 'dup', url: 'http://a.com' },
    { id: 'b', type: 'm3u', name: '', url: 'x' }, null, 5] });
  assert.equal(st.sources.length, 1);
  assert.equal(st.activeId, 'a');
  assert.deepEqual(s.sanitizeState(null), s.emptyState());
});
test('lastChannel: solo sourceId/kind/id/name, sin credenciales (AC-23/32)', () => {
  const c = s.makeLastChannel('s1', 'live', { id: 42, name: 'La 1', url: 'http://h/live/user/pass/42.m3u8', password: 'pass' });
  assert.deepEqual(c, { sourceId: 's1', kind: 'live', id: '42', name: 'La 1' });
  const n = s.makeLastChannel('s1', 'live', { id: 1, name: 'http://u:pass@h/x password=test' });
  assert.ok(!/u:pass|=test/.test(n.name) && n.name.includes('***'), n.name);
  assert.equal(s.makeLastChannel('', 'live', { id: 1 }), null);
  assert.equal(s.makeLastChannel('s', 'live', {}), null);
  assert.deepEqual(s.sanitizeLastChannel({ sourceId: 's', id: 'x', name: 'n', url: 'http://u:p@h', token: 't' }), { sourceId: 's', kind: 'live', id: 'x', name: 'n' });
  assert.equal(s.sanitizeLastChannel('x'), null);
  assert.equal(s.sanitizeLastChannel({ id: 1 }), null);
});
test('lastChannelSourceExists', () => {
  const a = s.add(s.emptyState(), M3U);
  assert.equal(s.lastChannelSourceExists(a.state, { sourceId: a.source.id }), true);
  assert.equal(s.lastChannelSourceExists(a.state, { sourceId: 'x' }), false);
  assert.equal(s.lastChannelSourceExists(a.state, null), false);
});
