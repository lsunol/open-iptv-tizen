/**
 * Harness e2e de escritorio (T-04).
 * Lanza mock-server + Chrome con CDP, expone helpers: press, focused, screenshot, consoleLog, eval, waitFor.
 * Compatible con Node 22 (WebSocket global).
 * No toca app/: usa un directorio temporal en os.tmpdir() que combina app/ + tests/e2e/pages/
 * y un perfil de Chrome en os.tmpdir().
 */

import { spawn } from 'node:child_process';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, rmSync, cpSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { CdpClient } from '../../tools/cdp.mjs';

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');
const APP_ROOT = resolve(REPO, 'app');
const TEST_PAGES_ROOT = resolve(REPO, 'tests', 'e2e', 'pages');
const MOCK_SERVER = resolve(REPO, 'tools', 'mock-server.mjs');
const QA_DIR = resolve(REPO, 'docs', 'qa');
const SHIM_FILE = resolve(REPO, 'tests', 'support', 'webapis-shim.js');
// Stub de tizen para pruebas (registro de teclas y salida de app). Registra en window.__tizen.
const TIZEN_STUB = `(function () {
  var reg = { batch: null, keys: [], exited: 0 };
  window.__tizen = reg;
  window.tizen = {
    tvinputdevice: {
      registerKeyBatch: function (keys, ok) { reg.batch = keys.slice(); if (ok) ok(); },
      registerKey: function (k) { reg.keys.push(k); }
    },
    application: {
      getCurrentApplication: function () { return { exit: function () { reg.exited++; }, appInfo: { id: 'IptvTyzen0.IptvTyzen' } }; }
    }
  };
}());`;

function dirname(url) {
  const p = new URL(url).pathname;
  return resolve(p, '..');
}

function copyDirSync(src, dest) {
  if (!existsSync(src)) return;
  mkdirSync(dest, { recursive: true });
  cpSync(src, dest, { recursive: true });
}

export class E2EHarness {
  constructor(options = {}) {
    this.chromePath = options.chromePath || this._findChrome();
    this.mockPort = options.mockPort || 0; // 0 = puerto efímero
    this.cdpPort = options.cdpPort || 9222;
    this.chromeArgs = options.chromeArgs || [];
    this.headless = options.headless !== false;
    // Chrome < 112 (p.ej. Chromium 76 para paridad con la TV) no entiende --headless=new: usa --headless clásico.
    this.headlessLegacy = options.headlessLegacy === true;
    this.width = options.width || 1920;
    this.height = options.height || 1080;
    this.mockProcess = null;
    this.chromeProcess = null;
    this.cdp = null;
    this.mockBaseUrl = null;
    this.targetId = null;
    this.tempRoot = null;
    this.chromeUserDataDir = null;
  }

  _findChrome() {
    const candidates = [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      '/usr/bin/google-chrome',
      '/usr/bin/chromium',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ];
    const fs = require('node:fs');
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    throw new Error('Chrome no encontrado. Instala Chrome o pasa --chrome-path.');
  }

  async start() {
    // 1. Crear directorio temporal combinado: app/ + tests/e2e/pages/
    this.tempRoot = join(tmpdir(), 'iptv-e2e-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8));
    mkdirSync(this.tempRoot, { recursive: true });
    console.log(`[harness] Directorio temporal: ${this.tempRoot}`);

    // Copiar app/ al directorio temporal
    copyDirSync(APP_ROOT, join(this.tempRoot, 'app'));
    // Copiar tests/e2e/pages/ al directorio temporal (como /pages)
    copyDirSync(TEST_PAGES_ROOT, join(this.tempRoot, 'pages'));
    // index.html carga "$WEBAPIS/webapis/webapis.js" relativo a /app/ (en la TV lo aporta el firmware).
    // El mock solo sirve esa ruta en /$WEBAPIS/..., así que en el temporal se coloca el shim en /app/$WEBAPIS/...
    this.writeWebapis(false);

    // 2. Arrancar mock-server con el directorio temporal como root
    await this._startMockServer();

    // 3. Arrancar Chrome con remote-debugging (perfil en tmpdir)
    await this._startChrome();

    // 4. Conectar CDP
    await this._connectCdp();

    // 5. Obtener target de la página
    await this._getPageTarget();

    return this;
  }

  /** Escribe el shim de webapis en la ruta que usa index.html. withTizen: añade stub de tizen (ver installTizenStub). */
  writeWebapis(withTizen) {
    const dir = join(this.tempRoot, 'app', '$WEBAPIS', 'webapis');
    mkdirSync(dir, { recursive: true });
    const shim = readFileSync(SHIM_FILE, 'utf8');
    writeFileSync(join(dir, 'webapis.js'), withTizen ? shim + '\n' + TIZEN_STUB : shim, 'utf8');
  }

  /** Stub de tizen.tvinputdevice / tizen.application (solo tests; el firmware de la TV lo aporta). Llamar antes de goto(app). */
  installTizenStub() {
    this.writeWebapis(true);
  }

  _startMockServer() {
    return new Promise((resolve, reject) => {
      // Servir desde el directorio temporal (que contiene app/ y pages/)
      const args = ['--port', String(this.mockPort), '--root', this.tempRoot];
      this.mockProcess = spawn('node', [MOCK_SERVER, ...args], {
        stdio: ['ignore', 'pipe', 'pipe'],
        cwd: REPO,
      });

      let output = '';
      this.mockProcess.stdout.on('data', (d) => {
        output += d.toString();
        const m = output.match(/mock-server escuchando en (https?:\/\/[^:\s]+:(\d+))/);
        if (m) {
          this.mockBaseUrl = m[1];
          this.mockPort = parseInt(m[2], 10);
          console.log(`[harness] Mock server: ${this.mockBaseUrl}`);
          resolve();
        }
      });
      this.mockProcess.stderr.on('data', (d) => console.error(`[mock] ${d}`));
      this.mockProcess.on('error', reject);
      this.mockProcess.on('exit', (code) => {
        if (code !== 0 && code !== null) console.log(`[harness] Mock server exited with ${code}`);
      });

      // Timeout de seguridad
      setTimeout(() => reject(new Error('Timeout arrancando mock-server')), 10000);
    });
  }

  _startChrome() {
    return new Promise((resolve, reject) => {
      this.chromeUserDataDir = join(tmpdir(), 'chrome-e2e-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8));
      const args = [
        `--remote-debugging-port=${this.cdpPort}`,
        `--window-size=${this.width},${this.height}`,
        `--user-data-dir=${this.chromeUserDataDir}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--disable-background-networking',
        '--disable-sync',
        '--disable-translate',
        '--metrics-recording-only',
        '--disable-default-apps',
        ...this.chromeArgs,
      ];
      if (this.headless) args.push(this.headlessLegacy ? '--headless' : '--headless=new');

      this.chromeProcess = spawn(this.chromePath, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: false,
        windowsHide: true,
      });

      this.chromeProcess.stdout.on('data', (d) => console.log(`[chrome] ${d}`));
      this.chromeProcess.stderr.on('data', (d) => console.error(`[chrome] ${d}`));
      this.chromeProcess.on('error', reject);
      this.chromeProcess.on('exit', (code) => {
        if (code !== 0 && code !== null) console.log(`[harness] Chrome exited with ${code}`);
      });

      // Esperar a que el puerto CDP responda
      const check = async () => {
        for (let i = 0; i < 30; i++) {
          try {
            const res = await fetch(`http://localhost:${this.cdpPort}/json/version`);
            if (res.ok) { console.log('[harness] Chrome CDP listo'); return resolve(); }
          } catch {}
          await new Promise(r => setTimeout(r, 500));
        }
        reject(new Error('Timeout esperando CDP en Chrome'));
      };
      check();
    });
  }

  async _connectCdp() {
    const version = await fetch(`http://localhost:${this.cdpPort}/json/version`).then(r => r.json());
    this.cdp = new CdpClient(version.webSocketDebuggerUrl);
    await this.cdp.connect();
    console.log('[harness] CDP conectado');
  }

  async _getPageTarget() {
    const targets = await this.cdp.listTargets();
    const page = targets.find(t => t.type === 'page');
    if (!page) throw new Error('No hay target de tipo page');
    this.targetId = page.targetId;
    console.log(`[harness] Target page: ${this.targetId} (${page.url})`);
  }

  // --- Helpers de alto nivel ---

  /** Navega a una ruta relativa al mock server (ej: '/pages/smoke.html') */
  async goto(path) {
    const url = new URL(path, this.mockBaseUrl).href;
    await this.cdp.navigate(url, this.targetId);
    // Esperar a que la página esté interactiva
    await this.waitFor(() => this.eval('document.readyState === "interactive" || document.readyState === "complete"'));
    return this;
  }

  /**
   * Evalúa expresión en la página y devuelve el valor (byValue).
   * Si la evaluación lanza (SyntaxError, excepción, promesa rechazada) → lanza Error y el test FALLA.
   * No usa cdp.eval() porque ese descarta exceptionDetails y devolvería el objeto de error (truthy) en falso.
   * null/undefined se devuelven tal cual (no como objeto CDP).
   */
  async eval(expr) {
    const session = await this.cdp.send('Target.attachToTarget', { targetId: this.targetId, flatten: true });
    const sid = session.sessionId;
    try {
      const res = await this.cdp.send('Runtime.evaluate', {
        expression: expr,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true
      }, sid);
      if (res.exceptionDetails) {
        const ex = res.exceptionDetails.exception || {};
        const msg = ex.description || res.exceptionDetails.text || 'excepción desconocida';
        throw new Error(`eval en página falló: ${String(msg).split('\n')[0]}`);
      }
      const r = res.result || {};
      if ('value' in r) return r.value;
      if (r.type === 'undefined') return undefined;
      return r;
    } finally {
      await this.cdp.send('Target.detachFromTarget', { sessionId: sid, targetId: this.targetId }).catch(() => {});
    }
  }

  /** Escribe texto como teclado real: keyDown con texto + keyUp por carácter (la app recibe keydown/input). */
  async typeText(text) {
    const session = await this.cdp.send('Target.attachToTarget', { targetId: this.targetId, flatten: true });
    const sid = session.sessionId;
    try {
      for (const ch of String(text)) {
        const code = ch.toUpperCase().charCodeAt(0);
        await this.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', windowsVirtualKeyCode: code, nativeVirtualKeyCode: code, key: ch, text: ch, unmodifiedText: ch, autoRepeat: false }, sid);
        await this.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: code, nativeVirtualKeyCode: code, key: ch, autoRepeat: false }, sid);
        await new Promise(r => setTimeout(r, 30));
      }
    } finally {
      await this.cdp.send('Target.detachFromTarget', { sessionId: sid, targetId: this.targetId }).catch(() => {});
    }
    return this;
  }

  /** Envía una pulsación de tecla (nombre o keyCode) */
  async press(key) {
    await this.cdp.press(key, this.targetId);
    // Pequeña pausa para que la app procese
    await new Promise(r => setTimeout(r, 50));
    return this;
  }

  /**
   * CPU throttling (Emulation.setCPUThrottlingRate). Se mantiene una sesión CDP abierta mientras dure el throttling
   * (el override es por sesión y se perdería al desadjuntar). rate=1 lo desactiva.
   */
  async setCpuThrottle(rate) {
    if (!this._throttleSid) {
      const session = await this.cdp.send('Target.attachToTarget', { targetId: this.targetId, flatten: true });
      this._throttleSid = session.sessionId;
    }
    await this.cdp.send('Emulation.setCPUThrottlingRate', { rate }, this._throttleSid);
    if (rate === 1) {
      await this.cdp.send('Target.detachFromTarget', { sessionId: this._throttleSid, targetId: this.targetId }).catch(() => {});
      this._throttleSid = null;
    }
  }

  /** Instala en la página la sonda de latencia de tecla: keydown (captura) → segundo requestAnimationFrame posterior. Idempotente. */
  async installLatencyProbe() {
    await this.eval(`(() => {
      if (window.__lat) return true;
      var lat = window.__lat = { t0: 0, t1: 0, seq: 0, done: 0 };
      window.addEventListener('keydown', function () {
        var n = ++lat.seq; lat.t0 = performance.now();
        requestAnimationFrame(function () { requestAnimationFrame(function () { if (n === lat.seq) { lat.t1 = performance.now(); lat.done = n; } }); });
      }, true);
      return true;
    })()`);
  }

  /** Pulsa una tecla y devuelve los ms hasta el 2.º rAF posterior (percibido: tecla → pintado del cambio). Requiere installLatencyProbe(). */
  async pressTimed(key) {
    const before = await this.eval('window.__lat.seq');
    await this.cdp.press(key, this.targetId);
    await this.waitFor(() => this.eval(`window.__lat.done > ${before}`), 5000, 20);
    return this.eval('Math.round((window.__lat.t1 - window.__lat.t0) * 10) / 10');
  }

  /** Devuelve el elemento enfocado (selector o null) */
  async focused() {
    return this.eval(`
      (() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const parts = [];
        if (el.id) parts.push('#' + el.id);
        if (el.className) parts.push('.' + String(el.className).split(/\s+/).join('.'));
        if (el.tagName) parts.unshift(el.tagName.toLowerCase());
        const sel = parts.join(' ');
        const rect = el.getBoundingClientRect();
        return { selector: sel, tag: el.tagName, id: el.id, class: el.className, rect: { x: rect.x, y: rect.y, w: rect.width, h: rect.height } };
      })()
    `);
  }

  /** Captura de pantalla y guarda en docs/qa/ con timestamp */
  async screenshot(name) {
    const fs = await import('node:fs');
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const file = join(QA_DIR, `${name}-${ts}.png`);
    if (!fs.existsSync(QA_DIR)) fs.mkdirSync(QA_DIR, { recursive: true });
    const buf = await this.cdp.screenshot(this.targetId);
    fs.writeFileSync(file, buf);
    console.log(`[harness] Screenshot: ${file}`);
    return file;
  }

  /** Lee logs de consola del navegador */
  async consoleLog(clear = false) {
    return this.cdp.console(this.targetId, clear);
  }

  /** Espera a que una condición se cumpla (polling cada 100ms, timeout 10s) */
  async waitFor(fn, timeout = 10000, interval = 100) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const result = await fn();
      if (result) return result;
      await new Promise(r => setTimeout(r, interval));
    }
    throw new Error(`waitFor timeout (${timeout}ms)`);
  }

  /** Espera a que un selector exista en el DOM */
  async waitForSelector(selector, timeout = 10000) {
    return this.waitFor(async () => {
      const exists = await this.eval(`!!document.querySelector(${JSON.stringify(selector)})`);
      return exists || null;
    }, timeout);
  }

  /** Cierra todo y limpia directorios temporales */
  async close() {
    const errors = [];
    if (this.cdp) { try { this.cdp.close(); } catch (e) { errors.push(e); } }
    if (this.chromeProcess) {
      this.chromeProcess.kill('SIGTERM');
      await new Promise(r => setTimeout(r, 500));
      if (!this.chromeProcess.killed) this.chromeProcess.kill('SIGKILL');
    }
    if (this.mockProcess) {
      this.mockProcess.kill('SIGTERM');
      await new Promise(r => setTimeout(r, 500));
      if (!this.mockProcess.killed) this.mockProcess.kill('SIGKILL');
    }
    // Limpiar directorios temporales
    if (this.tempRoot && existsSync(this.tempRoot)) {
      try { rmSync(this.tempRoot, { recursive: true, force: true }); console.log('[harness] Eliminado directorio temporal'); } catch {}
    }
    if (this.chromeUserDataDir && existsSync(this.chromeUserDataDir)) {
      try { rmSync(this.chromeUserDataDir, { recursive: true, force: true }); console.log('[harness] Eliminado perfil Chrome temporal'); } catch {}
    }
    if (errors.length) throw errors[0];
  }
}

export async function createHarness(options) {
  const h = new E2EHarness(options);
  await h.start();
  return h;
}