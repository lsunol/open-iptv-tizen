#!/usr/bin/env node
/**
 * Runner e2e de escritorio (T-04).
 * Uso: node tests/e2e/run.mjs [--only smoke|shell|...] [--headed] [--chrome-path <path>] [--cdp-port <port>]
 * Carga tests/e2e/*.e2e.mjs (o el filtro --only) y los ejecuta con el harness.
 * Cada test exporta una función `default` que recibe el harness y devuelve Promise<void>.
 */

import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { readdirSync, statSync } from 'node:fs';
import { createHarness } from './harness.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');

function parseArgs(argv) {
  const o = { only: null, headed: false, headlessLegacy: false, chromePath: null, cdpPort: 9222 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--only') o.only = argv[++i];
    else if (a === '--headed') o.headed = true;
    else if (a === '--headless-legacy') o.headlessLegacy = true;
    else if (a === '--chrome-path') o.chromePath = argv[++i];
    else if (a === '--cdp-port') o.cdpPort = parseInt(argv[++i], 10);
    else if (a === '-h' || a === '--help') { usage(); process.exit(0); }
  }
  return o;
}

function usage() {
  console.log(`Uso: node tests/e2e/run.mjs [opciones]
Opciones:
  --only <nombre>     Ejecuta solo el test <nombre> (sin .e2e.mjs), ej: --only smoke
  --headed            No usar headless (Chrome visible)
  --headless-legacy   Usa --headless clásico (Chrome < 112, p.ej. Chromium 76)
  --chrome-path <path> Ruta a chrome.exe
  --cdp-port <puerto>  Puerto CDP (default 9222)
  -h, --help          Ayuda
`);
}

async function loadTests(filter) {
  const files = readdirSync(HERE).filter(f => f.endsWith('.e2e.mjs'));
  const tests = [];
  for (const f of files) {
    const name = f.replace('.e2e.mjs', '');
    if (filter && name !== filter) continue;
    const mod = await import(`file://${resolve(HERE, f)}`);
    if (typeof mod.default === 'function') {
      tests.push({ name, fn: mod.default });
    } else {
      console.warn(`[run] ${f} no exporta default function, ignorado`);
    }
  }
  return tests;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const tests = await loadTests(opts.only);

  if (tests.length === 0) {
    console.log(opts.only ? `No se encontró test: ${opts.only}` : 'No hay tests .e2e.mjs en tests/e2e/');
    process.exit(opts.only ? 1 : 0);
  }

  console.log(`[run] Tests a ejecutar: ${tests.map(t => t.name).join(', ')}`);

  let harness = null;
  let passed = 0;
  let failed = 0;

  for (const test of tests) {
    console.log(`\n[run] >>> ${test.name} <<<`);
    try {
      harness = await createHarness({
        headless: !opts.headed,
        headlessLegacy: opts.headlessLegacy,
        chromePath: opts.chromePath,
        cdpPort: opts.cdpPort,
      });
      await test.fn(harness);
      console.log(`[run] ✓ ${test.name} PASSED`);
      passed++;
    } catch (e) {
      console.error(`[run] ✗ ${test.name} FAILED: ${e.message}`);
      if (e.stack) console.error(e.stack);
      if (harness) {
        try { await harness.screenshot(`fail-${test.name}`); } catch {}
      }
      failed++;
    } finally {
      if (harness) {
        try { await harness.close(); } catch (e) { console.error('[run] Error cerrando harness:', e.message); }
        harness = null;
      }
    }
  }

  console.log(`\n[run] Resumen: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => { console.error('[run] Fatal:', e); process.exit(1); });