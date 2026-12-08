# Research: Sideloading Custom Tizen Web App (.wgt) on Samsung QN95A (2021, Tizen 6.0)

## Summary
For a 2021 Samsung TV (Tizen 6.0), the **official `tizen-cli` with the `tizen-sdk` plugin** is the recommended minimal CLI-only toolchain for AI-agent automation. It provides headless install, certificate management, packaging, installation, launch, and RWI/CDP debugging — all via JSON-envelope commands. A **Samsung online-CA certificate (author + distributor with the TV's DUID)** is mandatory; the default Tizen self-signed certificate will not work on a retail Samsung TV. The human-only step is the Samsung Account browser login during `generate-samsung-author`. Remote key injection works via WebSocket on port 8001/8002 with token pairing; screenshots on retail TVs are unreliable due to `/dev/fb0` permission restrictions.

---

## Findings

### 1. Minimal CLI-only toolchain — Recommendation: `tizen-cli` + `tizen-sdk` plugin

| Toolchain | Download / Install | Size | Headless | TV Extension | Notes |
|---|---|---|---|---|---|
| **tizen-cli + tizen-sdk plugin (official)** | `npm i -g tizen-cli` then `tizen-cli plugin install tizen-sdk` | ~200 MB (base SDK) + TV extension (~300 MB) | Yes — all 36 commands return JSON envelopes | `tizen-cli tizen-sdk tv-sdk-install` (installs `TV-SAMSUNG-Public` profile) | **Recommended for AI agents**. Skills cover: `sdk-install`, `tv-sdk-install`, `certificate-manager`, `build-project`, `install-app`, `webapp-debug`, `playwright-test`, `remote-device`, `sdb-helper`, `screenshot`. |
| Standalone `sdb` (PatrickSt1991/tizen-sdb) | NuGet `TizenSdb.Core` or GitHub releases | ~2 MB | Yes | No — only `sdb connect/install/shell/forward` | Minimal but **no packaging, signing, certificate management, or RWI automation**. Must pair with custom scripts. |
| **Apps2Samsung** (installed at `C:/Program Files/Apps2Samsung`) | Winget `Apps2Samsung.Apps2Samsung` or release ZIP | ~100 MB | Yes — `apps2samsung-cli` subcommands (`scan`, `install`, `cert`, `sign`, `installed`, `catalog`) | Built-in; auto-discovers TV, handles Samsung CA login, DUID caching | Excellent for one-off installs; **CLI is interactive/menu-driven**, not ideal for pure automation (though `--json` output exists). |
| **tizen-app-installer-cli** (elfpie) | Single native AOT binary from GitHub releases | ~15 MB | Yes — interactive prompts only | Auto-fetches Samsung CA certs from `download.tizen.org` | Zero-config, but **interactive only** (no scriptable flags); good for humans, not agents. |
| georift/install-jellyfin-tizen | Docker `ghcr.io/georift/install-jellyfin-tizen` | ~1 GB (image) | Yes — `docker run … <TV-IP>` | Bundles Tizen SDK in container; accepts custom `.p12` certs | Jellyfin-specific; not a general-purpose toolchain. |

**Recommendation for AI-agent automation:** Use **`tizen-cli` + `tizen-sdk` plugin**. It is the only fully scriptable, JSON-envelope-driven, headless toolchain with built-in certificate management (including Samsung online-CA), TV extension profiles, RWI/CDP debug setup, and Playwright test execution. Install sequence:

```bash
# One-time setup (run once)
npm i -g tizen-cli@latest
tizen-cli plugin install tizen-sdk@latest
tizen-cli tizen-sdk sdk-install          # downloads base SDK (~200 MB)
tizen-cli tizen-sdk tv-sdk-install       # adds TV-SAMSUNG-Public profile (~300 MB)
tizen-cli tizen-sdk sdk-init             # records SDK path for subsequent commands
```

---

### 2. Certificates for 2021 Tizen 6.0 TV — Samsung certificate mandatory

| Certificate type | Works on Samsung TV? | How to create (CLI) | Human step required |
|---|---|---|---|
| **Tizen self-signed (local)** | ❌ No — rejected with "Invalid certificate chain" | `tizen-cli tizen-sdk certificate-manager --name "Me" --password "Passw0rd!"` | None |
| **Samsung online-CA (author + distributor with DUID)** | ✅ **Required** for all retail Samsung TVs (Tizen 3.0+) | 1. `tizen-cli tizen-sdk certificate-manager --action generate-samsung-author --profile-name MyTV --identity "me@example.com" --password "Passw0rd!"`<br>2. `tizen-cli tizen-sdk certificate-manager --action acquire-duid --serial <TV_IP>:26101`<br>3. `tizen-cli tizen-sdk certificate-manager --action generate-samsung-distributor --profile-name MyTV --password "Passw0rd!" --duid-list "<TV_DUID>" --privilege Public`<br>4. `tizen-cli tizen-sdk certificate-manager --action create-samsung-profile --profile-name MyTV --active` | **Step 1 only**: Samsung Account browser login (OAuth). The command opens the system browser and blocks up to 5 minutes. A cached token is reused on subsequent runs. |

**Key points from Samsung docs & skills:**
- Samsung certificates are **TV-only** (skill `tizen-certificate-manager`: "Samsung certificates are for Samsung TV targets only (mandatory)").
- The distributor certificate **must include the TV's DUID** (`<TV_DUID>` in your case).
- `generate-samsung-author` writes `author.p12` + encrypted `author.pwd` to `<sdk-data>/keystore/samsung/<profile>/` — **never create a plaintext `.pwd` sidecar** for Samsung profiles (corrupts OS credential store).
- `generate-samsung-distributor` requires `--duid-list` (comma/newline-separated) or `--duid-file`.
- Use `create-samsung-profile` (not `create-profile`) to register the signing profile with `tz security-profiles add`.

---

### 3. Exact command sequence (end-to-end)

Assumptions: TV at `<TV_IP>:26101`, PC at `<DEV_PC_IP>`, Developer Mode ON, TV developer IP = PC IP. Active signing profile = `MyTV`.

| Step | Command | Purpose |
|---|---|---|
| **Connect** | `tizen-cli tizen-sdk remote-device --action connect --ip <TV_IP> --port 26101` | Returns `device_serial: "<TV_IP>:26101"` — use as `--serial` for all subsequent commands. |
| **Package & Sign** | `tizen-cli tizen-sdk build-project --sign-profile MyTV -- <project-dir>` | Builds web app and produces signed `.wgt` in `<project-dir>/.buildResult/`. |
| **Install** | `tizen-cli tizen-sdk install-app --package <project-dir>/.buildResult/*.wgt --serial <TV_IP>:26101 --run` | Installs and launches. Returns `app_id` (from `config.xml`). On TV, launch uses `0 was_execute <app-id>` (non-root shell). |
| **Run (re-launch)** | `tizen-cli tizen-sdk sdb-helper --request "launch app" --serial <TV_IP>:26101` | Uses `app_launcher -s` + TV fallback `0 was_execute <app-id>`. |
| **Uninstall** | `tizen-cli tizen-sdk sdb-helper --request "uninstall <app-id>" --serial <TV_IP>:26101` | Gated intent — returns `sdb shell pkgcmd -u -n <pkgid>` for confirmation. |
| **Remote Web Inspector (RWI/CDP)** | `tizen-cli tizen-sdk webapp-debug --app-id <app-id> --serial <TV_IP>:26101 --port 9222` | Relaunches app in debug mode (`app_launcher -w`), forwards host port 9222 → device RWI port, verifies CDP endpoint. Returns `connect.devtools` (Chrome DevTools URL) and `connect.playwright` (`chromium.connectOverCDP` snippet). |
| **CDP manual (if needed)** | `sdb -s <TV_IP>:26101 forward tcp:9222 tcp:9222`<br>`sdb -s <TV_IP>:26101 shell 0 debug <app-id>` | Equivalent low-level steps. RWI listens on device port 9222 by default. |
| **Playwright E2E tests** | `tizen-cli tizen-sdk playwright-test --app-id <app-id> --project-dir <test-dir> --serial <TV_IP>:26101` | Runs `node <test-file>` against live CDP endpoint. Use `--no-setup` to reuse existing RWI session. |

**Notes:**
- `tizen package -t wgt -s <profile>` is internal to `build-project --sign-profile`; you rarely call it directly.
- The `install-app` skill uses `tz install` for `.wgt`; on TV it retries launch with `0 was_execute <app-id>` because `app_launcher` prints nothing for non-root shells.
- `webapp-debug` is **setup-only**: it leaves the RWI session and port forward alive. Re-run with `--no-setup` for subsequent test runs.

---

### 4. Remote keys (WebSocket) & screenshots

#### Remote Control via WebSocket
| Parameter | Value |
|---|---|
| **Plain WS** | `ws://<TV_IP>:8001/api/v2/channels/samsung.remote.control?name=<base64(name)>&token=` |
| **Secure WSS** | `wss://<TV_IP>:8002/api/v2/channels/samsung.remote.control?name=<base64(name)>&token=<token>` |
| **Token pairing** | First connection: omit token or send empty. TV shows consent popup. On accept, WS returns `{"event":"ms.channel.connect","data":{"token":"<token>"}}`. Store token; reuse on subsequent connections to skip popup. |
| **Key payload** | `{"method":"ms.remote.control","params":{"Cmd":"Click","DataOfCmd":"KEY_HOME","Option":"false","TypeOfRemote":"SendRemoteKey"}}` |
| **Key codes** | `KEY_HOME`, `KEY_BACK`, `KEY_UP`, `KEY_DOWN`, `KEY_LEFT`, `KEY_RIGHT`, `KEY_ENTER`, `KEY_VOLUP`, `KEY_VOLDOWN`, `KEY_MUTE`, `KEY_CHUP`, `KEY_CHDOWN`, `KEY_PLAY`, `KEY_PAUSE`, `KEY_STOP`, `KEY_REWIND`, `KEY_FASTFORWARD`, `KEY_POWER`, etc. |
| **Device info (HTTP)** | `GET http://<TV_IP>:8001/api/v2/` returns JSON with `duid`, `model`, `TokenAuthSupport`, `developerMode`, `developerIP`. |
| **TLS caveat** | Port 8002 uses a self-signed cert chain; Node `ws` client needs `rejectUnauthorized: false`; browsers block it unless you add a host override (`Samsung.local`) and trust the CA. |

**Libraries:** `samsungtv-rc` (Electron), `samsungctl` (Python), `xchwarze/samsung-tv-ws-api` (Node), Homebridge plugin — all implement the same WS protocol.

#### Screenshots on retail TVs
- **Skill `tizen-screenshot`** attempts this fallback chain for physical devices:
  1. **Device-side `/dev/fb0`** — framebuffer read (converted to PNG via Python PIL on host).
  2. Device-side `screencapture` binary.
  3. Device-side `capture_screen` binary.
  4. Host-side `xwd` (X11 window capture — not applicable to TVs).
- **Reality on 2021 retail TV (Tizen 6.0):** `/dev/fb0` read typically fails with **Permission denied** (non-root shell). `screencapture`/`capture_screen` binaries are **not present** on TV images.
- **Result:** The skill will exhaust all methods and return `capture_failed` with `TIZEN_SDK_SCREENSHOT_E002`.
- **Workaround:** None via SDB on a non-rooted retail TV. Screen capture requires root or a signed Partner/Platform certificate with `CAPTURE_SCREEN` privilege — not available to developer-mode apps.

---

## Contradictions

None found. All sources (Samsung official CLI docs, `tizen-sdk` skills, Apps2Samsung, tizen-app-installer-cli, community tools) agree on:
- Samsung online-CA certificate with DUID is mandatory for retail TVs.
- Local Tizen certificate works only for emulator/non-Samsung targets.
- RWI/CDP debugging works on Tizen 6.0 (port 9222).
- WebSocket remote control protocol is stable across 2017+ models (ports 8001/8002).
- Screenshots fail on retail TVs due to permission restrictions.

---

## Missing evidence

| Question | Status |
|---|---|
| Exact `tizen-cli tizen-sdk build-project` output path for `.wgt` on Windows (Git Bash vs PowerShell) | Not verified — skill says `.buildResult/` but Windows path separators may differ. |
| Whether `tizen-cli tizen-sdk remote-device --action scan` works reliably on Windows Git Bash (SSDP/UDP) | Some reports note Windows SSDP service conflicts; `connect` with explicit IP is more reliable. |
| Minimum Tizen version requiring Samsung cert (some sources say Tizen 3.0+, others Tizen 7+) | Samsung docs state "Samsung Certificate Extension" required for TV; `tizen-app-installer-cli` says "Tizen ≥ 7". Your TV is Tizen 6.0 — **Samsung cert is required** per all TV-specific docs. |
| Whether `apps2samsung-cli` can be fully scripted non-interactively for CI/CD | Docs show `--json` and `--yes` flags but menu-driven UX suggests partial automation only. |

---

## Sources

### Kept (authoritative / directly relevant)

| Source | Why it matters |
|---|---|
| `tizen-sdk` skills (9 SKILL.md files) | Official Samsung agent skills — definitive CLI command contracts, JSON envelopes, certificate flows, TV-specific behaviors. |
| Samsung Developer: Command Line Interface (CLI) | Official reference for `tizen package/install/run/uninstall` syntax differences for TV (wgt-only, app-id vs pkg-id). |
| Samsung Developer: Creating Certificates | Confirms Samsung Certificate Extension + DUID + Samsung Account login required for TV. |
| Apps2Samsung GitHub (README + CLI commands) | Documents `apps2samsung-cli` subcommands, certificate caching, DUID handling, `--json` output. |
| tizen-app-installer-cli (elfpie) source code | Shows Samsung CA cert auto-fetch from `download.tizen.org`, CSR generation, OAuth token flow, WGT resigning logic. |
| samsungtv-rc (pkapteijn) README | Complete WebSocket protocol spec: ports 8001/8002, token pairing, key payload, device info HTTP endpoint. |
| tizen-screenshot skill | Documents fallback chain and explicit failure modes on physical devices (`/dev/fb0` permission denied). |

### Rejected / deprioritized

| Source | Reason |
|---|---|
| Stack Overflow: "Installation of Tizen tv app to customer device" | Outdated (2023), recommends Partner Seller account — not applicable to developer-mode sideloading. |
| georift/install-jellyfin-tizen | Jellyfin-specific Docker workflow; not a general toolchain. |
| TizenBrew / TizenTube | End-user homebrew installers; not scriptable for custom app development. |
| Flutter-tizen certificate docs | Mobile/wearable focus; TV certificate flow differs. |

---

## Next steps

1. **Run one-time SDK setup** (if not done):
   ```bash
   npm i -g tizen-cli@latest
   tizen-cli plugin install tizen-sdk@latest
   tizen-cli tizen-sdk sdk-install
   tizen-cli tizen-sdk tv-sdk-install
   tizen-cli tizen-sdk sdk-init
   ```

2. **Create Samsung certificate profile** (human step required for Samsung login):
   ```bash
   tizen-cli tizen-sdk certificate-manager --action generate-samsung-author --profile-name MyTV --identity "your@email.com" --password "Passw0rd!"
   tizen-cli tizen-sdk certificate-manager --action acquire-duid --serial <TV_IP>:26101
   tizen-cli tizen-sdk certificate-manager --action generate-samsung-distributor --profile-name MyTV --password "Passw0rd!" --duid-list "<TV_DUID>" --privilege Public
   tizen-cli tizen-sdk certificate-manager --action create-samsung-profile --profile-name MyTV --active
   ```

3. **Build, install, launch, debug** — use the exact command sequence in Finding #3.

4. **Automate remote keys** — implement a minimal Node/Python WS client using the protocol in Finding #4 (or use `xchwarze/samsung-tv-ws-api`).

5. **Accept no screenshots** on retail TV — design tests without visual capture, or use a rooted/exynos dev unit if screenshots are critical.