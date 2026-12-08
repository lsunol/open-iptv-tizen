# Tizen toolchain setup

How to build, sign, install and debug the app from a PC. Machine-specific values (TV IP, sdb port, DUID, PC IP)
are **not** in the repository: they live in `.env.local` (copy `.env.local.example`) or in environment variables,
and are read by `tools/lib/env.mjs`. In this document they appear as `<TV_IP>`, `<TV_DUID>`, `<DEV_PC_IP>`.

Tested on Windows 11 (Git Bash + PowerShell), Node 22, JDK 17, against a Samsung QN95A (2021, Tizen 6.0).

## 1. Tizen CLI (`tizen-cli`)

`tools/deploy.mjs` drives the standalone launcher of Samsung's
[tizen-agent-skills](https://github.com/Samsung/tizen-agent-skills) (CLI `tizen-cli tizen-sdk <command>`).
Install that CLI following its own README, then make sure the launcher script exists, or point to it with
`TIZEN_SDK_JS` (default: `~/.agents/vendor/tizen-agent-skills/tizen-sdk-skills/tizen-cli/dist/bin/tizen-sdk.js`).

Install the Tizen SDK and its TV extension through the same CLI (see its documentation for the exact install
commands and options). The defaults used by the scripts:

| Item | Default location | Override |
|---|---|---|
| Tizen SDK | `%USERPROFILE%\tizen-sdk` | — |
| `sdb` | `%USERPROFILE%\tizen-sdk\tools\sdb.exe` | `TIZEN_SDB` |
| Launcher script | see above | `TIZEN_SDK_JS` |

Sanity check:

```bash
tizen-cli tizen-sdk --doctor
```

## 2. Put the TV in Developer Mode

1. On the TV: Apps → press `1 2 3 4 5` on the remote → **Developer mode: ON**, **Host PC IP** = your PC's IP
   (`DEV_PC_IP` in `.env.local`). Restart the TV.
2. Fill `.env.local`: `TV_IP`, `TV_SDB_PORT` (default `26101`), `DEV_PC_IP`.
3. Connect and read the DUID of the TV:

```bash
tizen-cli tizen-sdk remote-device --action connect --ip <TV_IP> --port 26101
sdb -s <TV_IP>:26101 shell 0 getduid        # → <TV_DUID>; store it as TV_DUID in .env.local
```

The DUID printed by `sdb` is the one the certificate needs. The `uuid` returned by the TV's HTTP API (port 8001)
is a different identifier and does **not** work for the certificate.

## 3. Samsung certificate and signing profile

Retail Samsung TVs only install apps signed with a Samsung author certificate plus a distributor certificate that
lists the DUID of the TV. Run these in your own terminal: they open the browser for the Samsung Account login and
ask for a password interactively (never pass passwords as arguments).

```powershell
# 1) Author certificate (browser login with your Samsung Account)
tizen-cli tizen-sdk certificate-manager --action generate-samsung-author --profile-name iptv-tyzen --identity "<your name>" --country <ES> --prompt-password

# 2) Distributor certificate bound to your TV
tizen-cli tizen-sdk certificate-manager --action generate-samsung-distributor --profile-name iptv-tyzen --duid-list "<TV_DUID>" --privilege Public --prompt-password

# 3) Active signing profile (no passwords: it uses the ones stored with the certificates)
tizen-cli tizen-sdk certificate-manager --action create-samsung-profile --profile-name iptv-tyzen --privilege Public --active

# Check
tizen-cli tizen-sdk certificate-manager --action list-profiles
```

The profile name `iptv-tyzen` is the default of `tools/deploy.mjs` (`--profile <name>` to use another one).
Because the distributor certificate is tied to the DUIDs you list, **a signed `.wgt` cannot be shared**: every
user builds and signs with their own certificate.

## 4. Daily workflow

```bash
node tools/deploy.mjs                # build from a clean copy of app/, sign, sdb connect, install, launch
node tools/deploy.mjs --build-only   # build and sign only → .buildResult/IptvTyzen.wgt (no TV needed)
node tools/tv-debug.mjs              # relaunch in debug mode and forward CDP to http://127.0.0.1:9222/json
node tools/tv-seed.mjs               # load the sources from .env.local into the app via CDP (credentials are not printed)
node tools/cdp.mjs eval|press|console   # state, keys (Escape = Back, 427/428 = CH±) and console over CDP
node tools/tv-remote.mjs KEY_UP      # remote-control keys over WebSocket (needs one-time pairing on the TV)
```

Notes:

- Reinstalling the app **clears its `localStorage`** (saved sources).
- `tizen-sdk webapp-debug` does not recognise the app on the tested TV, hence `tools/tv-debug.mjs`
  (`sdb shell 0 debug <appId>` + `sdb forward`).
- `Page.captureScreenshot` times out on the tested TV: no screenshots over CDP.
- The WebSocket remote (`tools/tv-remote.mjs`) needs to be paired once (the TV asks for confirmation) and stores
  its token in `.tv-token` (git-ignored). It is optional: keys can also be injected over CDP.

See `docs/SIMULATOR.md` for the TV emulator and Chromium 76 alternatives when no TV is available.
