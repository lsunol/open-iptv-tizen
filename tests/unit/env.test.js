'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const load = () => import('../../tools/lib/env.mjs');
function tmpEnvFile(text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'env-test-'));
  const file = path.join(dir, '.env.local');
  fs.writeFileSync(file, text);
  return file;
}

test('parseEnvText: KEY=value, comments and quotes', async () => {
  const { parseEnvText } = await load();
  const r = parseEnvText('# c\nTV_IP=192.0.2.10\n  TV_DUID = "ABC123" \nEMPTY=\nbad line\n#X=1\n');
  assert.deepEqual(r, { TV_IP: '192.0.2.10', TV_DUID: 'ABC123', EMPTY: '' });
});

test('getEnv: environment variable wins over the file; missing file is fine', async () => {
  const { getEnv } = await load();
  const file = tmpEnvFile('TV_IP=192.0.2.10\n');
  assert.equal(getEnv('TV_IP', { env: {}, file }), '192.0.2.10');
  assert.equal(getEnv('TV_IP', { env: { TV_IP: '198.51.100.7' }, file }), '198.51.100.7');
  assert.equal(getEnv('TV_IP', { env: {}, file: path.join(os.tmpdir(), 'does-not-exist.env') }), '');
});

test('requireEnv: clear error when missing', async () => {
  const { requireEnv } = await load();
  assert.throws(() => requireEnv('TV_IP', { env: {}, file: tmpEnvFile('') }), /TV_IP is not set.*\.env\.local/);
});

test('tvTarget: serial from TV_IP + TV_SDB_PORT (default 26101) or TV_SERIAL override', async () => {
  const { tvTarget } = await load();
  const file = tmpEnvFile('TV_IP=192.0.2.10\n');
  assert.deepEqual(tvTarget({ env: {}, file }), { ip: '192.0.2.10', sdbPort: '26101', serial: '192.0.2.10:26101' });
  assert.equal(tvTarget({ env: { TV_SDB_PORT: '26111' }, file }).serial, '192.0.2.10:26111');
  assert.equal(tvTarget({ env: { TV_SERIAL: 'emulator-26101' }, file }).serial, 'emulator-26101');
  assert.throws(() => tvTarget({ env: {}, file: tmpEnvFile('') }), /TV_IP/);
});
