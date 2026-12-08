#!/usr/bin/env node
// Guardarraíl de secretos del repo (AC-32): busca credenciales reales en ficheros versionables.
// Uso: node tools/check-secrets.mjs   -> exit 0 limpio, 1 con hallazgos. Nunca imprime el valor encontrado.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

// Valores de prueba/placeholder permitidos.
const SAFE = /^(demo|bad|test|user|username|pass|password|u|p|x|y|xxx+|\*+|example|usuario|clave|contrase[nñ]a|changeme)$/i;
const isSafe = (v) => !v || SAFE.test(v) || /[<>{}$%]|^\.\.\.$|\*\*\*/.test(v);

const FORBIDDEN_FILES = [/\.p12$/i, /\.pfx$/i, /(^|\/)\.env(?!\.local\.example$)(\.[\w.-]+)?$/i, /(^|\/)\.tv-token$/i, /\.(key|pem)$/i, /\.wgt$/i];
const BINARY = /\.(png|jpg|jpeg|gif|webp|ico|mp4|ts|m4s|mkv|avi|zip|wgt)$/i;

export function scanText(file, text) {
  const out = [];
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    const add = (rule) => out.push({ file, line: i + 1, rule });
    let m;
    const reUserinfo = /\b[a-z][a-z0-9+.-]*:\/\/([^\s\/?#@:]+):([^\s\/?#@]+)@/gi;
    while ((m = reUserinfo.exec(line))) if (!isSafe(m[1]) || !isSafe(m[2])) add('url-userinfo');
    const reQuery = /[?&;\s](username|password|user|pass|pwd|token|api_key)=([^&#\s"'`|<>)]*)/gi;
    while ((m = reQuery.exec(line))) if (!isSafe(m[2])) add('query-credential');
    const rePath = /\/(?:live|movie|series|timeshift)\/([^\/\s?#"'`]+)\/([^\/\s?#"'`]+)\/[^\s"'`]*/gi;
    while ((m = rePath.exec(line))) if (!isSafe(m[1]) || !isSafe(m[2])) add('xtream-path');
    if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(line)) add('private-key');
    if (/\b(?:AKIA|ghp_|github_pat_|xox[bp]-)[A-Za-z0-9_-]{12,}/.test(line)) add('api-token');
  });
  return out;
}

export function scanFileName(file) {
  const norm = file.replace(/\\/g, '/');
  return FORBIDDEN_FILES.some((re) => re.test(norm)) ? [{ file, line: 0, rule: 'forbidden-file' }] : [];
}

function listFiles(root) {
  const g = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' });
  if (g.status === 0 && g.stdout.trim()) return g.stdout.split('\n').filter(Boolean).map((f) => join(root, f));
  const acc = [];
  const walk = (d) => {
    for (const n of readdirSync(d)) {
      if (n === '.git' || n === 'node_modules') continue;
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p); else acc.push(p);
    }
  };
  walk(root);
  return acc;
}

export function checkRepo(root) {
  const findings = [];
  for (const f of listFiles(root)) {
    let st;
    try { st = statSync(f); } catch (e) { continue; } // borrado pero aún en el índice
    if (!st.isFile()) continue;
    const rel = relative(root, f);
    findings.push(...scanFileName(rel));
    if (BINARY.test(f) || st.size > 5 * 1024 * 1024) continue;
    findings.push(...scanText(rel, readFileSync(f, 'utf8')));
  }
  return findings;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const findings = checkRepo(root);
  for (const f of findings) console.error(`${f.file}:${f.line}  [${f.rule}]`);
  if (findings.length) { console.error(`check-secrets: ${findings.length} hallazgo(s)`); process.exit(1); }
  console.log('check-secrets: OK');
}
