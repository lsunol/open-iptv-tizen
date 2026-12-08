#!/usr/bin/env node
/**
 * Cliente CDP mínimo con WebSocket global de Node 22 (sin dependencias).
 * Subcomandos: eval, screenshot, press, navigate, console, list-targets
 * Uso:
 *   node tools/cdp.mjs eval "document.title" [--port 9222]
 *   node tools/cdp.mjs screenshot out.png [--port 9222]
 *   node tools/cdp.mjs press Enter [--port 9222] [--target <id>]
 *   node tools/cdp.mjs navigate "http://localhost:8080/" [--port 9222]
 *   node tools/cdp.mjs console [--port 9222] [--target <id>] [--clear]
 *   node tools/cdp.mjs list-targets [--port 9222]
 *
 * Funciona contra Chrome de escritorio (--remote-debugging-port) y contra la TV
 * (puerto reenviado por tools/tv-debug.mjs, por defecto localhost:9222).
 */

import http from 'node:http';

// Mapeo de nombres de tecla a windowsVirtualKeyCode (keyCode Tizen)
const KEY_MAP = {
  'Enter': 13, 'OK': 13,
  'Escape': 27, 'Backspace': 8, 'Back': 10009,
  'Tab': 9,
  'ArrowUp': 38, 'Up': 38,
  'ArrowDown': 40, 'Down': 40,
  'ArrowLeft': 37, 'Left': 37,
  'ArrowRight': 39, 'Right': 39,
  'PageUp': 33, 'CH_UP': 427, 'ChannelUp': 427,
  'PageDown': 34, 'CH_DOWN': 428, 'ChannelDown': 428,
  'Space': 32, 'PlayPause': 10252,
  'Play': 415, 'Pause': 19, 'Stop': 413,
  'ArrowLeft': 37, 'Rewind': 412, 'FastForward': 417,
  'F3': 114, 'Yellow': 405,
  '0': 48, '1': 49, '2': 50, '3': 51, '4': 52, '5': 53, '6': 54, '7': 55, '8': 56, '9': 57,
};

function keyCodeOf(name) {
  const n = String(name).trim();
  if (/^\d+$/.test(n)) return parseInt(n, 10);
  const upper = n.toUpperCase();
  for (const [k, v] of Object.entries(KEY_MAP)) {
    if (k.toUpperCase() === upper) return v;
  }
  // Intenta como código directo
  const parsed = parseInt(n, 10);
  if (!isNaN(parsed)) return parsed;
  throw new Error(`Tecla desconocida: ${name}`);
}

function wsUrlFromHttp(httpUrl) {
  return httpUrl.replace(/^http:/, 'ws:') + '/devtools/browser';
}

async function fetchJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', (c) => data += c);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.id = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.connected = false;
  }

  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = () => {
        this.connected = true;
        resolve();
      };
      this.ws.onerror = (e) => reject(new Error('WebSocket error: ' + e.message));
      this.ws.onclose = () => { this.connected = false; };
      this.ws.onmessage = (msg) => this._onMessage(msg.data);
    });
  }

  _onMessage(data) {
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    if (msg.id && this.pending.has(msg.id)) {
      const { resolve, reject } = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    } else if (msg.method) {
      const listeners = this.listeners.get(msg.method) || [];
      for (const fn of listeners) fn(msg.params);
    }
  }

  send(method, params = {}, sessionId = undefined) {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      const msg = { id, method, params };
      if (sessionId) msg.sessionId = sessionId;
      this.ws.send(JSON.stringify(msg));
      // Timeout de 10s por defecto
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }
      }, 10000);
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }

  off(method, fn) {
    const arr = this.listeners.get(method);
    if (arr) {
      const i = arr.indexOf(fn);
      if (i >= 0) arr.splice(i, 1);
    }
  }

  async eval(expression, targetId = null) {
    // Si no se pasa targetId, usamos el primer target de tipo "page"
    if (!targetId) {
      const targets = await this.send('Target.getTargets');
      const page = targets.targetInfos.find(t => t.type === 'page');
      if (!page) throw new Error('No hay target de tipo page');
      targetId = page.targetId;
    }
    // Adjuntar al target si no está adjunto
    const session = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const sessionId = session.sessionId;
    try {
      const result = await this.send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true
      }, sessionId);
      return result.result?.value ?? result.result;
    } finally {
      await this.send('Target.detachFromTarget', { sessionId, targetId }).catch(() => {});
    }
  }

  async screenshot(targetId = null, format = 'png') {
    if (!targetId) {
      const targets = await this.send('Target.getTargets');
      const page = targets.targetInfos.find(t => t.type === 'page');
      if (!page) throw new Error('No hay target de tipo page');
      targetId = page.targetId;
    }
    const session = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const sessionId = session.sessionId;
    try {
      const result = await this.send('Page.captureScreenshot', { format }, sessionId);
      return Buffer.from(result.data, 'base64');
    } finally {
      await this.send('Target.detachFromTarget', { sessionId, targetId }).catch(() => {});
    }
  }

  async press(keyName, targetId = null) {
    const code = keyCodeOf(keyName);
    if (!targetId) {
      const targets = await this.send('Target.getTargets');
      const page = targets.targetInfos.find(t => t.type === 'page');
      if (!page) throw new Error('No hay target de tipo page');
      targetId = page.targetId;
    }
    const session = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const sessionId = session.sessionId;
    try {
      // keyDown
      await this.send('Input.dispatchKeyEvent', {
        type: 'keyDown',
        windowsVirtualKeyCode: code,
        nativeVirtualKeyCode: code,
        key: keyName,
        code: 'Key' + keyName.toUpperCase(),
        text: keyName.length === 1 ? keyName : '',
        unmodifiedText: keyName.length === 1 ? keyName : '',
        autoRepeat: false
      }, sessionId);
      // keyUp
      await this.send('Input.dispatchKeyEvent', {
        type: 'keyUp',
        windowsVirtualKeyCode: code,
        nativeVirtualKeyCode: code,
        key: keyName,
        code: 'Key' + keyName.toUpperCase(),
        autoRepeat: false
      }, sessionId);
    } finally {
      await this.send('Target.detachFromTarget', { sessionId, targetId }).catch(() => {});
    }
    // Pequeña pausa para asegurar que el evento se procese
    await new Promise(r => setTimeout(r, 50));
  }

  async navigate(url, targetId = null) {
    if (!targetId) {
      const targets = await this.send('Target.getTargets');
      const page = targets.targetInfos.find(t => t.type === 'page');
      if (!page) throw new Error('No hay target de tipo page');
      targetId = page.targetId;
    }
    const session = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const sessionId = session.sessionId;
    try {
      await this.send('Page.enable', {}, sessionId);
      await this.send('Page.navigate', { url }, sessionId);
      // Esperar a que cargue - usar frameStoppedLoading que es más fiable
      await new Promise((resolve, reject) => {
        const onFrameStopped = (params) => {
          // frameStoppedLoading se dispara cuando el frame principal termina de cargar
          resolve();
        };
        this.on('Page.frameStoppedLoading', onFrameStopped);
        setTimeout(() => {
          this.off('Page.frameStoppedLoading', onFrameStopped);
          reject(new Error('Navigation timeout'));
        }, 15000);
      });
    } finally {
      await this.send('Target.detachFromTarget', { sessionId, targetId }).catch(() => {});
    }
  }

  async console(targetId = null, clear = false) {
    if (!targetId) {
      const targets = await this.send('Target.getTargets');
      const page = targets.targetInfos.find(t => t.type === 'page');
      if (!page) throw new Error('No hay target de tipo page');
      targetId = page.targetId;
    }
    const session = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const sessionId = session.sessionId;
    try {
      await this.send('Runtime.enable', {}, sessionId);
      await this.send('Console.enable', {}, sessionId);
      const logs = [];
      const onEntry = (params) => logs.push(params);
      this.on('Console.entryAdded', onEntry);
      if (clear) await this.send('Console.clear', {}, sessionId);
      // Esperar un poco para recoger logs existentes
      await new Promise(r => setTimeout(r, 500));
      this.off('Console.entryAdded', onEntry);
      return logs;
    } finally {
      await this.send('Target.detachFromTarget', { sessionId, targetId }).catch(() => {});
    }
  }

  async listTargets() {
    const result = await this.send('Target.getTargets');
    return result.targetInfos;
  }

  close() {
    if (this.ws) this.ws.close();
    this.connected = false;
  }
}

// Helper para enviar comandos a una sesión específica
function sendWithSession(client, method, params, sessionId) {
  return new Promise((resolve, reject) => {
    const id = client.id++;
    client.pending.set(id, { resolve, reject });
    client.ws.send(JSON.stringify({ id, method, params, sessionId }));
    setTimeout(() => {
      if (client.pending.has(id)) {
        client.pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }
    }, 10000);
  });
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0] === '-h' || args[0] === '--help') {
    console.log(`Uso: node tools/cdp.mjs <comando> [args] [--port 9222] [--host localhost]

Comandos:
  eval <expresión>           Evalúa JS en la página (ej: "document.title")
  screenshot <archivo.png>   Captura pantalla y guarda en archivo
  press <tecla>              Envía pulsación de tecla (Enter, ArrowUp, Escape, Backspace, etc.)
  navigate <url>             Navega a URL
  console [--clear]          Lee logs de consola
  list-targets               Lista targets disponibles

Teclas soportadas: Enter, Escape, Backspace, ArrowUp, ArrowDown, ArrowLeft, ArrowRight,
  PageUp, PageDown, Space, Play, Pause, Stop, F3, 0-9, CH_UP, CH_DOWN, etc.
  También se acepta el keyCode numérico directo (ej: 13, 10009).

Opciones:
  --port <puerto>   Puerto CDP (default: 9222)
  --host <host>     Host CDP (default: localhost)
  --target <id>     Target ID específico (default: primer target tipo "page")
`);
    process.exit(0);
  }

  const cmd = args[0];
  let port = 9222;
  let host = 'localhost';
  let targetId = null;

  for (let i = 1; i < args.length; i++) {
    if (args[i] === '--port') port = parseInt(args[++i], 10);
    else if (args[i] === '--host') host = args[++i];
    else if (args[i] === '--target') targetId = args[++i];
  }

  const httpUrl = `http://${host}:${port}/json/version`;
  let wsUrl;
  try {
    const version = await fetchJson(httpUrl);
    wsUrl = version.webSocketDebuggerUrl;
  } catch {
    wsUrl = `ws://${host}:${port}/devtools/browser`;
  }

  const client = new CdpClient(wsUrl);
  await client.connect();

  try {
    switch (cmd) {
      case 'eval': {
        const expr = args.slice(1).find(a => !a.startsWith('--'));
        if (!expr) throw new Error('Falta expresión');
        const result = await client.eval(expr, targetId);
        console.log(JSON.stringify(result, null, 2));
        break;
      }
      case 'screenshot': {
        const file = args.slice(1).find(a => !a.startsWith('--'));
        if (!file) throw new Error('Falta archivo de salida');
        const buf = await client.screenshot(targetId);
        const fs = await import('node:fs');
        fs.writeFileSync(file, buf);
        console.log(`Captura guardada en ${file} (${buf.length} bytes)`);
        break;
      }
      case 'press': {
        const key = args.slice(1).find(a => !a.startsWith('--'));
        if (!key) throw new Error('Falta tecla');
        await client.press(key, targetId);
        console.log(`Tecla enviada: ${key}`);
        break;
      }
      case 'navigate': {
        const url = args.slice(1).find(a => !a.startsWith('--'));
        if (!url) throw new Error('Falta URL');
        await client.navigate(url, targetId);
        console.log(`Navegado a: ${url}`);
        break;
      }
      case 'console': {
        const clear = args.includes('--clear');
        const logs = await client.console(targetId, clear);
        for (const entry of logs) {
          const argsStr = entry.entry?.args?.map(a => a.value ?? a.description ?? '?').join(' ') || '';
          console.log(`[${entry.entry?.level || 'log'}] ${entry.entry?.source || 'console'} ${entry.entry?.text || argsStr}`);
        }
        if (logs.length === 0) console.log('(sin logs)');
        break;
      }
      case 'list-targets': {
        const targets = await client.listTargets();
        for (const t of targets) {
          console.log(`${t.targetId}  ${t.type}  ${t.title || ''}  ${t.url || ''}`);
        }
        break;
      }
      default:
        throw new Error(`Comando desconocido: ${cmd}`);
    }
  } catch (e) {
    console.error('Error:', e.message);
    process.exitCode = 1;
  } finally {
    client.close();
    // Asegurar que el proceso termine después de cerrar el WebSocket (sin ocultar errores)
    process.exit(process.exitCode || 0);
  }
}

if (process.argv[1] && process.argv[1].endsWith('cdp.mjs')) {
  main().catch(e => { console.error('Error:', e.message); process.exit(1); });
}

// Exportar para uso como módulo (harness e2e)
export { CdpClient, KEY_MAP, keyCodeOf, main };