#!/usr/bin/env node
/**
 * tools/deploy.mjs
 * Build .wgt from app/, sign with profile, install on TV, launch.
 * Usage: node tools/deploy.mjs [--profile <name>] [--serial <ip:port>] [--help]
 *
 * Exit codes: 0 = success, 1 = general error, 2 = profile not found, 3 = build failed, 4 = install failed, 5 = launch failed
 */

import { spawnSync } from 'node:child_process';
import { resolve, relative } from 'node:path';
import { cpSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { tvTarget } from './lib/env.mjs';

const __dirname = resolve(fileURLToPath(import.meta.url), '..');
const PROJECT_ROOT = resolve(__dirname, '..');
const APP_DIR = resolve(PROJECT_ROOT, 'app');
const DEFAULT_PROFILE = 'iptv-tyzen';
// Launcher standalone de Samsung tizen-agent-skills (ver docs/TOOLCHAIN.md). Sobrescribible con TIZEN_SDK_JS.
const TIZEN_SDK_JS = process.env.TIZEN_SDK_JS || resolve(process.env.USERPROFILE || process.env.HOME || '', '.agents/vendor/tizen-agent-skills/tizen-sdk-skills/tizen-cli/dist/bin/tizen-sdk.js');

function printHelp() {
    console.log(`Usage: node tools/deploy.mjs [options]

Build, sign, install and launch the IPTV web app on Samsung TV.

Options:
  --profile <name>     Signing profile name (default: ${DEFAULT_PROFILE})
  --serial <ip:port>   Target device serial (default: <TV_IP>:<TV_SDB_PORT> from the environment or .env.local)
  --build-only         Build and sign only; copy the .wgt to .buildResult/IptvTyzen.wgt (no TV needed)
  --help               Show this help and exit

Output:
  JSON object on stdout with fields:
    - success: boolean
    - wgtPath: string (path to built .wgt)
    - appId: string (installed app id)
    - deviceSerial: string
    - error: string (if success=false)
    - errorCode: string (if success=false)

Exit codes:
  0  success
  1  general error (invalid args, missing tools)
  2  signing profile not found (see docs/TOOLCHAIN.md §5)
  3  build failed
  4  install failed
  5  launch failed
`);
}

function runCmd(cmd, args, opts = {}) {
    const fullCmd = `${cmd} ${args.join(' ')}`;
    console.error(`[deploy] Running: ${fullCmd}`);
    const res = spawnSync(cmd, args, {
        encoding: 'utf8',
        maxBuffer: 10 * 1024 * 1024,
        ...opts,
    });
    if (res.error) {
        console.error(`[deploy] Command failed to start: ${res.error.message}`);
        return { ok: false, stdout: '', stderr: res.error.message, code: -1 };
    }
    return { ok: res.status === 0, stdout: res.stdout?.trim() || '', stderr: res.stderr?.trim() || '', code: res.status };
}

function parseJsonEnvelope(output) {
    // tizen-sdk imprime UN envelope JSON (multilínea) en stdout; los logs van a stderr.
    try { return JSON.parse(output); } catch { /* sigue */ }
    const a = output.indexOf('{'), b = output.lastIndexOf('}');
    if (a < 0 || b <= a) return null;
    try { return JSON.parse(output.slice(a, b + 1)); } catch { return null; }
}

function main() {
    const args = process.argv.slice(2);
    let profile = DEFAULT_PROFILE;
    let serial = null;
    let buildOnly = false;

    for (let i = 0; i < args.length; i++) {
        if (args[i] === '--help' || args[i] === '-h') {
            printHelp();
            process.exit(0);
        } else if (args[i] === '--profile' && i + 1 < args.length) {
            profile = args[++i];
        } else if (args[i] === '--serial' && i + 1 < args.length) {
            serial = args[++i];
        } else if (args[i] === '--build-only') {
            buildOnly = true;
        } else {
            console.error(`Unknown option: ${args[i]}`);
            printHelp();
            process.exit(1);
        }
    }

    // 1. Build project with signing profile
    console.error(`[deploy] Building app with profile "${profile}"...`);
    // Compila desde una copia limpia de app/ (el build deja Debug/, .tizen-rds/ y tizen_web_project.yaml junto al proyecto
    // y los volvería a empaquetar en la siguiente .wgt).
    const STAGE = resolve(tmpdir(), 'iptv-tyzen-build', 'app');
    rmSync(resolve(STAGE, '..'), { recursive: true, force: true });
    mkdirSync(STAGE, { recursive: true });
    const SKIP = /^(Debug|Release|\.buildResult|\.tizen-rds|\.sign)([\\/]|$)|^tizen_web_project\.yaml$/;
    cpSync(APP_DIR, STAGE, { recursive: true, filter: (src) => !SKIP.test(relative(APP_DIR, src)) });
    const buildRes = runCmd(process.execPath, [TIZEN_SDK_JS, 'build-project', '--project', STAGE, '--sign-profile', profile]);
    if (!buildRes.ok) {
        const env = parseJsonEnvelope(buildRes.stdout);
        const msg = env?.errors?.[0]?.message || buildRes.stderr || buildRes.stdout || 'Build failed';
        // Check for profile not found error
        if (msg.includes('signing_profile_invalid') || msg.includes('TIZEN_SDK_CERT_E021') ||
            msg.includes('profile') && (msg.includes('not found') || msg.includes('does not exist') || msg.includes('invalid'))) {
            console.error(JSON.stringify({
                success: false,
                error: `Signing profile "${profile}" not found or invalid. Create it following docs/TOOLCHAIN.md §5 (certificate-manager generate-samsung-author, generate-samsung-distributor, create-samsung-profile).`,
                errorCode: 'PROFILE_NOT_FOUND',
            }));
            process.exit(2);
        }
        console.error(JSON.stringify({
            success: false,
            error: `Build failed: ${msg}`,
            errorCode: 'BUILD_FAILED',
        }));
        process.exit(3);
    }

    const buildEnv = parseJsonEnvelope(buildRes.stdout);
    const artifacts = buildEnv?.result?.artifacts || [];
    const wgtArtifact = artifacts.find(a => a.path.endsWith('.wgt')) || artifacts[0];
    if (!wgtArtifact) {
        console.error(JSON.stringify({
            success: false,
            error: 'No .wgt artifact found in build output',
            errorCode: 'NO_ARTIFACT',
        }));
        process.exit(3);
    }
    const wgtPath = wgtArtifact.path;
    console.error(`[deploy] Built: ${wgtPath}`);
    if (buildOnly) {
        // Copia firmada en .buildResult/ (ignorado por git) para instalarla luego sin recompilar.
        const outDir = resolve(PROJECT_ROOT, '.buildResult');
        mkdirSync(outDir, { recursive: true });
        const out = resolve(outDir, 'IptvTyzen.wgt');
        cpSync(wgtPath, out);
        console.log(JSON.stringify({ success: true, buildOnly: true, wgtPath: out }));
        process.exit(0);
    }

    // 2. Install on device
    if (!serial) {
        try { serial = tvTarget().serial; } catch (e) {
            console.error(JSON.stringify({ success: false, error: e.message, errorCode: 'NO_TV_CONFIG' }));
            process.exit(1);
        }
    }
    console.error(`[deploy] Installing on ${serial}...`);
    // Asegura la conexión sdb (el servidor sdb se reinicia y pierde las conexiones remotas).
    // Solo para IP:puerto (TV por red); un emulador (emulator-NNNN) ya aparece en sdb devices.
    if (/^\d+\.\d+\.\d+\.\d+(:\d+)?$/.test(serial)) {
        const [ip, port] = serial.split(':');
        runCmd(process.execPath, [TIZEN_SDK_JS, 'remote-device', '--action', 'connect', '--ip', ip, '--port', port || '26101']);
    }
    const installRes = runCmd(process.execPath, [TIZEN_SDK_JS, 'install-app', '--package', wgtPath, '--serial', serial, '--run']);
    if (!installRes.ok) {
        const env = parseJsonEnvelope(installRes.stdout);
        const msg = env?.errors?.[0]?.message || installRes.stderr || installRes.stdout || 'Install failed';
        console.error(JSON.stringify({
            success: false,
            error: `Install/launch failed: ${msg}`,
            errorCode: 'INSTALL_FAILED',
            wgtPath,
        }));
        process.exit(4);
    }

    const installEnv = parseJsonEnvelope(installRes.stdout);
    const appId = installEnv?.result?.app_id || 'unknown';
    const deviceSerial = installEnv?.result?.device_serial || serial;

    // 3. Success output
    console.error(`[deploy] Success: app ${appId} launched on ${deviceSerial}`);
    console.log(JSON.stringify({
        success: true,
        wgtPath,
        appId,
        deviceSerial,
    }));
}

main();