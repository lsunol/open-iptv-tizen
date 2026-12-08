#!/usr/bin/env node
// Vigila que app/ no use sintaxis/APIs fuera de Chromium ~76 (AC-02).
// Uso: node tools/check-compat.mjs [dir=app]   -> exit 0 limpio, 1 con violaciones.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, extname, resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const JS_RULES = [
  { id: 'optional-chaining', re: /\?\.(?!\d)/, msg: 'optional chaining (?.)' },
  { id: 'nullish', re: /\?\?/, msg: 'nullish coalescing (??)' },
  { id: 'replaceAll', re: /\.replaceAll\s*\(/, msg: 'String.prototype.replaceAll' },
  { id: 'at', re: /\.at\s*\(/, msg: 'Array/String .at()' },
  { id: 'hasOwn', re: /\bObject\s*\.\s*hasOwn\b/, msg: 'Object.hasOwn' },
  { id: 'structuredClone', re: /\bstructuredClone\b/, msg: 'structuredClone' },
  { id: 'abortsignal-timeout', re: /\bAbortSignal\s*\.\s*timeout\b/, msg: 'AbortSignal.timeout' },
  { id: 'import-export', re: /(^|[;}\s])(import\s*[\w{*'"(]|export\s+(default|const|let|var|function|class|async|\{|\*))/, msg: 'ES modules (import/export)' },
  { id: 'private-field', re: /(^|[\s;{}(])#[A-Za-z_]\w*\s*(=|;|\()/, msg: 'campos privados de clase (#x)' },
  { id: 'top-level-await', re: /(^|\n)\s*await\s/, msg: 'await a nivel superior' },
  { id: 'bigint-literal', re: /\b\d+n\b/, msg: 'literal BigInt' },
];
export const CSS_RULES = [
  { id: 'gap', re: /(^|[;{\s])(row-|column-)?gap\s*:/, msg: 'propiedad gap (sin soporte en flex)' },
  { id: 'inset', re: /(^|[;{\s])inset(-[a-z]+)*\s*:/, msg: 'propiedad inset' },
  { id: 'aspect-ratio', re: /(^|[;{\s])aspect-ratio\s*:/, msg: 'aspect-ratio' },
  { id: 'is-where-has', re: /:(is|where|has)\s*\(/, msg: 'selector :is()/:where()/:has()' },
  { id: 'css-nesting', re: /(^|[;{])\s*&\s*[.:#\w\s>+~\[]+\{/, msg: 'CSS nesting (&)' },
];

// Sustituye comentarios y contenido de strings por espacios (conserva saltos de línea y offsets).
export function stripJs(src) {
  let out = '', i = 0;
  const n = src.length;
  const blank = (s) => s.replace(/[^\n]/g, ' ');
  let prevSig = ''; // último carácter significativo, para distinguir regex de división
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { let j = src.indexOf('\n', i); if (j < 0) j = n; out += blank(src.slice(i, j)); i = j; continue; }
    if (c === '/' && d === '*') { let j = src.indexOf('*/', i + 2); j = j < 0 ? n : j + 2; out += blank(src.slice(i, j)); i = j; continue; }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < n && src[j] !== c) { if (src.charCodeAt(j) === 92) j++; if (c !== '`' && src[j] === '\n') break; j++; }
      j = Math.min(j + 1, n);
      out += c + blank(src.slice(i + 1, j - 1)) + (src[j - 1] === c ? c : '');
      i = j; prevSig = c; continue;
    }
    if (c === '/' && (prevSig === '' || /[(,=:[!&|?{};+\-*%<>~^]/.test(prevSig))) {
      let j = i + 1, inClass = false;
      while (j < n && src[j] !== '\n') {
        if (src.charCodeAt(j) === 92) { j += 2; continue; }
        if (src[j] === '[') inClass = true; else if (src[j] === ']') inClass = false;
        else if (src[j] === '/' && !inClass) break;
        j++;
      }
      if (src[j] === '/') { out += '/' + blank(src.slice(i + 1, j)) + '/'; i = j + 1; prevSig = '/'; continue; }
    }
    out += c;
    if (!/\s/.test(c)) prevSig = c;
    i++;
  }
  return out;
}

export function stripCss(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(["'])(?:\\.|(?!\1)[^\\\n])*\1/g, (m) => m[0] + ' '.repeat(m.length - 2) + m[0]);
}

function scan(text, rules, file, lineOffset, out) {
  const lines = text.split('\n');
  lines.forEach((line, idx) => {
    for (const r of rules) if (r.re.test(line)) out.push({ file, line: idx + 1 + lineOffset, rule: r.id, msg: r.msg });
  });
}

// Devuelve [{file,line,rule,msg}] para un fichero (.js/.css/.html).
export function scanSource(file, text) {
  const out = [];
  const ext = extname(file).toLowerCase();
  if (ext === '.js' || ext === '.mjs') scan(stripJs(text), JS_RULES, file, 0, out);
  else if (ext === '.css') scan(stripCss(text), CSS_RULES, file, 0, out);
  else if (ext === '.html' || ext === '.htm') {
    const re = /<(script|style)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
    let m;
    while ((m = re.exec(text))) {
      const off = text.slice(0, m.index + m[0].indexOf('>') + 1).split('\n').length - 1;
      if (m[1].toLowerCase() === 'script') {
        if (/type\s*=\s*["']?module/i.test(m[2])) out.push({ file, line: off + 1, rule: 'module-script', msg: '<script type="module">' });
        scan(stripJs(m[3]), JS_RULES, file, off, out);
      } else scan(stripCss(m[3]), CSS_RULES, file, off, out);
    }
  }
  return out;
}

function walk(dir, acc) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, acc);
    else if (/\.(js|mjs|css|html?)$/i.test(name)) acc.push(p);
  }
  return acc;
}

export function checkDir(dir) {
  const violations = [];
  const files = walk(dir, []);
  for (const f of files) violations.push(...scanSource(f, readFileSync(f, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')));
  return { files: files.length, violations };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const dir = resolve(process.argv[2] || join(root, 'app'));
  const { files, violations } = checkDir(dir);
  for (const v of violations) console.error(`${relative(process.cwd(), v.file)}:${v.line}  [${v.rule}] ${v.msg}`);
  if (violations.length) { console.error(`check-compat: ${violations.length} violación(es) en ${files} fichero(s)`); process.exit(1); }
  console.log(`check-compat: OK (${files} ficheros en ${relative(process.cwd(), dir) || '.'})`);
}
