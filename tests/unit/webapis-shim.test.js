'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const install = require(path.join(__dirname, '..', 'support', 'webapis-shim.js'));

function fresh() { const win = {}; install(win); return win; }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const throwsState = (fn) => assert.throws(fn, (e) => e.name === 'InvalidStateError' && e.code === 11);

test('shim: estado inicial NONE y métodos en estado inválido lanzan', () => {
  const w = fresh(); const a = w.webapis.avplay;
  assert.strictEqual(a.getState(), 'NONE');
  throwsState(() => a.prepareAsync());
  throwsState(() => a.play());
  throwsState(() => a.stop());
  throwsState(() => a.setListener({}));
  a.close(); // idempotente
  assert.strictEqual(w.__avplay.instances, 0);
});

test('shim: open -> IDLE; play en IDLE y doble open lanzan', () => {
  const w = fresh(); const a = w.webapis.avplay;
  a.open('http://x/a.mp4');
  assert.strictEqual(a.getState(), 'IDLE');
  assert.strictEqual(w.__avplay.instances, 1);
  throwsState(() => a.play());
  throwsState(() => a.open('http://x/b.mp4'));
  throwsState(() => a.getDuration());
  a.close();
  assert.strictEqual(a.getState(), 'NONE');
});

test('shim: secuencia completa open/prepareAsync/play/pause/stop/close', async () => {
  const w = fresh(); const a = w.webapis.avplay; w.__avplay.config.autoTick = false;
  const events = [];
  a.open('http://x/a.mp4');
  a.setListener({ onbufferingcomplete: () => events.push('buf'), oncurrentplaytime: (t) => events.push('t' + t), onstreamcompleted: () => events.push('end') });
  a.setDisplayRect(0, 0, 1920, 1080);
  await new Promise((ok, err) => a.prepareAsync(ok, err));
  assert.strictEqual(a.getState(), 'READY');
  assert.strictEqual(a.getDuration(), 60000);
  throwsState(() => a.pause());
  a.play();
  assert.strictEqual(a.getState(), 'PLAYING');
  w.__avplay.tick(1000);
  assert.strictEqual(a.getCurrentTime(), 1000);
  a.pause();
  assert.strictEqual(a.getState(), 'PAUSED');
  w.__avplay.tick(1000); // pausado: no avanza
  assert.strictEqual(a.getCurrentTime(), 1000);
  a.play();
  a.jumpForward(5000);
  assert.strictEqual(a.getCurrentTime(), 6000);
  a.jumpBackward(99999);
  assert.strictEqual(a.getCurrentTime(), 0);
  w.__avplay.tick(60000);
  assert.ok(events.includes('buf') && events.includes('end'));
  a.stop();
  assert.strictEqual(a.getState(), 'IDLE');
  a.close();
  const calls = w.__avplay.log.map((e) => e.call);
  assert.deepStrictEqual(calls.slice(0, 4), ['open', 'setListener', 'setDisplayRect', 'prepareAsync']);
  assert.strictEqual(w.__avplay.opened, 1);
  assert.ok(w.__avplay.log.some((e) => e.note === 'THROW InvalidStateError'));
});

test('shim: m3u8 dura 20 s; el tiempo avanza solo con autoTick', async () => {
  const w = fresh(); const a = w.webapis.avplay;
  a.open('http://x/live/demo/demo/1.m3u8');
  await new Promise((ok, err) => a.prepareAsync(ok, err));
  assert.strictEqual(a.getDuration(), 20000);
  a.play();
  await wait(600);
  assert.ok(a.getCurrentTime() >= 250, 'time=' + a.getCurrentTime());
  a.stop(); a.close();
});

test('shim: prepareAsync con URL "fail" invoca errorCallback y onerror, y queda en IDLE', async () => {
  const w = fresh(); const a = w.webapis.avplay; let lerr = null;
  a.open('http://x/fail/stream.m3u8');
  a.setListener({ onerror: (e) => { lerr = e; } });
  const err = await new Promise((ok, no) => a.prepareAsync(() => ok(null), ok));
  assert.ok(err && /CONNECTION_FAILED/.test(err.message));
  assert.ok(lerr);
  assert.strictEqual(a.getState(), 'IDLE');
  throwsState(() => a.play());
  a.close();
});

test('shim: close durante prepareAsync cancela el callback; reset limpia', async () => {
  const w = fresh(); const a = w.webapis.avplay; let called = false;
  a.open('http://x/a.mp4');
  a.prepareAsync(() => { called = true; });
  a.close();
  await wait(80);
  assert.strictEqual(called, false);
  w.__avplay.reset();
  assert.strictEqual(w.__avplay.log.length, 0);
});
