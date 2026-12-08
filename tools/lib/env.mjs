/**
 * tools/lib/env.mjs — loads machine-specific settings (TV IP, sdb port, DUID, ...) without dependencies.
 * Precedence: process environment variable > `.env.local` (git-ignored, see `.env.local.example`).
 * Nothing personal lives in the repository: scripts ask this module and fail with a clear message when a value is missing.
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const ENV_FILE = resolve(ROOT, '.env.local');
export const DEFAULT_SDB_PORT = '26101';

/** Parses `KEY=value` lines (comments with #, optional single/double quotes). */
export function parseEnvText(text) {
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return out;
}

/** Reads a `.env.local`-style file; returns {} when it does not exist. */
export function readEnvFile(file = ENV_FILE) {
  return existsSync(file) ? parseEnvText(readFileSync(file, 'utf8')) : {};
}

/** Value of `name` (environment first, then the file) or '' when unset/empty. */
export function getEnv(name, { env = process.env, file = ENV_FILE } = {}) {
  if (env[name]) return env[name];
  return readEnvFile(file)[name] || '';
}

/** Like getEnv but throws a readable error when the value is missing. */
export function requireEnv(name, opts = {}) {
  const v = getEnv(name, opts);
  if (!v) {
    throw new Error(`${name} is not set. Define it as an environment variable or in .env.local (copy .env.local.example and fill it in).`);
  }
  return v;
}

/**
 * The TV to talk to: { ip, sdbPort, serial }. `serial` is TV_SERIAL when set (e.g. `emulator-26101`),
 * otherwise `<TV_IP>:<TV_SDB_PORT>` (TV_SDB_PORT defaults to 26101).
 */
export function tvTarget(opts = {}) {
  const ip = requireEnv('TV_IP', opts);
  const sdbPort = getEnv('TV_SDB_PORT', opts) || DEFAULT_SDB_PORT;
  const serial = getEnv('TV_SERIAL', opts) || `${ip}:${sdbPort}`;
  return { ip, sdbPort, serial };
}
