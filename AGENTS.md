# Open IPTV for Samsung TV — instructions for AI agents

Two audiences, one file:

1. **[Install on the user's Samsung TV](#install-on-the-users-samsung-tv-for-ai-agents)** — a user said
   "install this on my TV". Follow that section end to end (Claude Code, pi, opencode, GitHub Copilot, …).
2. **[Development guide](#development-guide)** — you were asked to change the code.

## Install on the user's Samsung TV (for AI agents)

Goal: build the app from this repository, sign it with the **user's own** Samsung certificate and install it on
the user's Samsung TV. The user does not need to know Tizen, but a few steps can only be done by a person
(Samsung account login, TV remote, passwords). **Ask for those explicitly, one at a time, and wait for the reply.**
Run everything from the repository root. Machine-specific values go only in `.env.local` (git-ignored).

### Prerequisites

| Need | Check |
|---|---|
| Samsung TV, **2021 model or newer (Tizen 6.0+)**, switched on | Ask the user for the model year if unsure |
| TV and PC on the **same Wi-Fi/LAN** | The user knows the TV's IP (on the TV: Settings → General → Network → Network Status → IP Settings) |
| **Node.js 20+** (the project is tested on 22) and JDK 17 | `node -v`, `java -version` |
| Tizen CLI (`tizen-cli tizen-sdk …`) and the Tizen SDK **with the TV extension** | `tizen-cli tizen-sdk --doctor` |
| A **Samsung account** (free) | Only the user can log in (step 3) |

If `tizen-cli` is missing, install the standalone CLI of Samsung's
[tizen-agent-skills](https://github.com/Samsung/tizen-agent-skills) by following its
[Quick Start](https://github.com/samsung/tizen-agent-skills/blob/main/tizen-sdk-skills/README.md#quick-start)
(use its README; do not invent install commands). `tools/deploy.mjs` looks for the launcher at
`~/.agents/vendor/tizen-agent-skills/tizen-sdk-skills/tizen-cli/dist/bin/tizen-sdk.js`; if it lives elsewhere,
set `TIZEN_SDK_JS` (see [docs/TOOLCHAIN.md](docs/TOOLCHAIN.md) §1). Then, with that CLI:

```bash
tizen-cli tizen-sdk check-node        # Node.js is usable by the CLI
tizen-cli tizen-sdk sdk-install       # Tizen SDK (skip if --doctor already reports it)
tizen-cli tizen-sdk tv-sdk-install    # TV extension (needed to sign for Samsung TVs); re-run to verify "success"
tizen-cli tizen-sdk --doctor          # final sanity check
```

`sdb` lives in `<tizen-sdk>/tools/` (`%USERPROFILE%\tizen-sdk\tools\sdb.exe` on Windows by default; override with
`TIZEN_SDB`). Below, `<TV_IP>` is the TV's IP and `<DEV_PC_IP>` the IP of this PC on the same LAN.

### What the agent can do / what only the user can do

| Step | Agent | Only the user |
|---|---|---|
| Install/verify Node, Tizen CLI, SDK, TV extension | ✅ | — |
| Developer Mode on the TV (remote control, Apps → `1 2 3 4 5`) | Tells the user exactly what to press | ✅ (no remote API for it) |
| Find the PC's IP (`DEV_PC_IP`) | ✅ (`ipconfig` / `ip addr`) | Types it in the TV dialog |
| `sdb` connect, read the **DUID** | ✅ | — |
| Samsung account login for the certificate | Starts the command | ✅ signs in in the browser |
| Certificate passwords | Never sees them | ✅ types them locally (prompt or password file) |
| Create `.env.local`, build, sign, install, launch | ✅ | — |
| Confirm the app and its icon appear on the TV | Can check the deploy result | ✅ looks at the TV screen |
| Accept the pairing prompt on the TV (optional step 7) | — | ✅ |
| Add playlists / Xtream accounts | — | ✅ (their own sources; do not ask for them in chat) |

### Steps

#### 1. Developer Mode on the TV (user, manual)

Find the PC's IP (`DEV_PC_IP`), then ask the user, in these words:

> On the TV remote: open **Apps**, then press **1 2 3 4 5**. Turn **Developer mode ON**, type **\<DEV_PC_IP\>** as
> the *Host PC IP*, press OK and **restart the TV (power off and on)**. Tell me when it is back and what the TV's
> IP address is.

Do not continue until the user confirms.

#### 2. Connect and read the DUID

```bash
tizen-cli tizen-sdk remote-device --action connect --ip <TV_IP> --port 26101
sdb -s <TV_IP>:26101 shell 0 getduid          # prints the DUID: store it as TV_DUID in .env.local (step 4)
```

(`sdb` is in the Tizen SDK `tools/` directory if it is not on `PATH`. `tizen-cli tizen-sdk certificate-manager
--action acquire-duid --serial <TV_IP>:26101` returns the same DUID.) Use the DUID printed by `sdb`, **not** the
`uuid` from the TV's HTTP API on port 8001: that one does not work for certificates.

#### 3. Samsung certificate and signing profile (user logs in; passwords never in chat)

Retail TVs only install apps signed with a Samsung author certificate **plus** a distributor certificate that
lists the TV's DUID. If your harness has the skill `tizen-certificate-manager`, use it (it follows the same
rules); the equivalent commands are below and in [docs/TOOLCHAIN.md](docs/TOOLCHAIN.md) §3.

**Password handling.** Never ask for, accept or echo a certificate password in chat or in a command argument. If
the user pastes one anyway, say once that it is now in the transcript and suggest choosing a different one. Offer
two options and let the user pick:

- **Interactive:** give the user one copy-paste-ready command for their own terminal (all known values filled in,
  with `--prompt-password`) and let them run it.
- **Password file:** create an empty file **outside the repository** containing only
  `TIZEN_CERTIFICATE_PASSWORD=`, restrict its permissions, and ask the user to type the password after `=` locally
  and say only "ready". Then pass `--password-file <path>` instead of `--prompt-password`.
  **Never read, print, edit or commit that file.**

Commands (the first one opens the browser for the Samsung login; the user must complete it):

```bash
# 1) Author certificate
tizen-cli tizen-sdk certificate-manager --action generate-samsung-author --profile-name iptv-tyzen --identity "<user's name>" --country <ES> --prompt-password

# 2) Distributor certificate bound to the TV (<TV_DUID> from step 2)
tizen-cli tizen-sdk certificate-manager --action generate-samsung-distributor --profile-name iptv-tyzen --duid-list "<TV_DUID>" --privilege Public --prompt-password

# 3) Active signing profile (no passwords: it uses the ones stored with the certificates)
tizen-cli tizen-sdk certificate-manager --action create-samsung-profile --profile-name iptv-tyzen --privilege Public --active

# Check: the list must contain iptv-tyzen
tizen-cli tizen-sdk certificate-manager --action list-profiles
```

`iptv-tyzen` is the default profile name of `tools/deploy.mjs` (`--profile <name>` selects another one). If the
user already has a Samsung profile whose distributor certificate lists this TV's DUID, reuse it with `--profile`.

#### 4. Create `.env.local`

```bash
cp .env.local.example .env.local
```

Set in `.env.local` (plain `KEY=value`, no quotes): `TV_IP`, `TV_SDB_PORT` (default `26101`), `TV_DUID`,
`DEV_PC_IP`. Leave the optional `IPTV_*` playlist variables empty. `.env.local` is git-ignored; real environment
variables with the same names win over it.

#### 5. Build, sign, install and launch

```bash
node tools/deploy.mjs --build-only    # optional dry run: build + sign → .buildResult/IptvTyzen.wgt, no TV needed
node tools/deploy.mjs                 # build from a clean copy of app/, sign, sdb connect, install, launch
```

`deploy.mjs` prints one JSON object on stdout. Success is `{"success":true,"appId":"IptvTyzen0.IptvTyzen",…}` with
exit code 0. Other exit codes: `1` bad arguments or missing `.env.local` values, `2` signing profile not
found/invalid, `3` build failed, `4` install or launch failed. Reinstalling the app clears its saved sources.

#### 6. Verify

1. `deploy.mjs` returned `"success":true` with `appId` `IptvTyzen0.IptvTyzen`.
2. Ask the user to look at the TV: **Open IPTV** should be open (the app ships empty, so it starts on the
   *Fuentes* — sources — screen) and, after pressing Home, it should appear in the apps row **with its own icon**
   (not a generic placeholder). Do not claim success before the user confirms.
3. Optional machine check: `GET http://<TV_IP>:8001/api/v2/applications/IptvTyzen0.IptvTyzen` returns `200` with
   `"running":true` while the app is open (`404` means it is not installed).

#### 7. Optional: pair with Open IPTV for Android ("Send to TV")

Tell the user: open [Open IPTV for Android](https://github.com/lsunol/my-iptv-player), play a channel or a movie
and use **Send to TV**. The first time, the TV may ask whether to **allow the device**: accept it once on the TV
(afterwards it is listed under Settings → General → External Device Manager → Device Connection Manager → Device
List). The stream should start in this app. The protocol and what is verified so far are in
[docs/CAST-RECEIVER.md](docs/CAST-RECEIVER.md); `node tools/verify-cast-receiver.mjs` probes the launch paths.
The user adds their own sources inside the app or in the Android app: never ask for URLs or Xtream credentials
in chat.

### Common errors

| Symptom | Cause → fix |
|---|---|
| `remote-device connect` / `sdb connect` fails or times out | Developer Mode is off, or the TV was not restarted after enabling it → redo step 1. Also check that TV and PC are on the same network and the IP is right (TV IPs can change: use a DHCP reservation). |
| Connects, but install fails with *connection refused* or the device is not listed | The **Host PC IP** in the TV's Developer Mode dialog is not this PC's current IP (laptop changed network, DHCP lease changed, VPN adapter) → enter the current `DEV_PC_IP` in the TV dialog and restart the TV. |
| Port `26101` unreachable (`Test-NetConnection <TV_IP> -Port 26101` or `nc -vz <TV_IP> 26101` fails) | PC firewall or router (AP/client isolation, guest Wi-Fi, VLAN) blocks it → allow outbound TCP 26101, use a non-isolated network, or connect the PC by cable. |
| Install fails with a *certificate*, *signature* or *invalid certificate* error | The distributor certificate does not list this TV's DUID (wrong DUID, `uuid` used instead of the `sdb` DUID, or another TV) → regenerate the distributor certificate and profile with the correct `<TV_DUID>` (step 3, commands 2–3). A signed `.wgt` is **not** transferable between TVs/users. |
| `deploy.mjs` exits with code 2 (`PROFILE_NOT_FOUND`) | No valid signing profile named `iptv-tyzen` → `certificate-manager --action list-profiles`, redo step 3, or pass `--profile <name>`. (The message says docs/TOOLCHAIN.md "§5"; the certificate section is §3.) |
| Exit code 1 with `TV_IP is not set` | `.env.local` missing or values empty → step 4. |
| `tizen-sdk.js` not found | The launcher is not at its default path → set `TIZEN_SDK_JS` (docs/TOOLCHAIN.md §1). |
| The `1 2 3 4 5` dialog does not show up | Be on the **Apps** screen and use the remote's number pad (the "123" / number button on remotes without physical digits). |

### Safety rules

- **Never commit** `.env.local`, `.tv-token`, certificates (`.p12`, `.pfx`, `.key`, `.pem`), password files or
  built `.wgt` files (all git-ignored; keep it that way). Do not force-add ignored files.
- **Do not publish or share a signed `.wgt`**: it is tied to the user's certificate and the TV's DUID, and cannot
  be installed on other TVs.
- **Never paste into chat, logs, issues or commits**: passwords, certificate files, Samsung account data, IPTV
  playlist URLs, Xtream servers/usernames/passwords, tokens. Do not ask the user to paste them either.
- The app ships **empty** and provides no content; do not suggest or add playlists or channels.
- If you changed any tracked file, run `node tools/check-secrets.mjs` before finishing. A plain install changes
  no tracked file.
- Use documentation IPs (`192.0.2.x`, `198.51.100.x`) in any example you write down, never the user's real ones.

---

## Development guide

Simple IPTV app (Tizen web app, `.wgt`) for Samsung TV ("Open IPTV"). It is not a production-grade product: the
goal is that it **works on the TV** and every feature is **tested**.

### Environment

Machine-specific data is **not in the repo**: it lives in `.env.local` (git-ignored; template in
`.env.local.example`) or in environment variables, and scripts read it through `tools/lib/env.mjs`
(environment variable > `.env.local`, with a clear error when something is missing).

| Item | Where |
|---|---|
| Reference test TV | Samsung QN95A (2021), Tizen 6.0, 3840x2160 (the web app renders at 1920x1080) |
| TV IP, sdb port | `TV_IP`, `TV_SDB_PORT` (default `26101`); remote-control API on `8001` (ws) / `8002` (wss) |
| DUID (certificate; `sdb shell 0 getduid`) | `TV_DUID` (the `uuid` of the 8001 API does NOT work for the certificate) |
| Developer mode | ON; developer IP = `DEV_PC_IP` (this PC's IP) |
| Host | Windows 11 (Git Bash + PowerShell), Node 22, JDK 17 |
| Tizen tooling | `tizen-cli tizen-sdk <cmd>` (Samsung tizen-agent-skills, standalone). Tizen SDK in `%USERPROFILE%\tizen-sdk` by default |

Never write real IPs, DUIDs, UDNs, serial numbers or credentials in the repo, docs, tests or logs
(`node tools/check-secrets.mjs`). In tests use documentation IPs (`192.0.2.x`, `198.51.100.x`).

### Tizen skills: project level only

The 21 `tizen-*` skills (from Samsung tizen-agent-skills) may live in `.agents/skills/` of a local clone, but they
are **not versioned** (`.agents/` and `.claude/skills/` are in `.gitignore`; the licence of those skills has not
been verified). pi, opencode and Copilot read them from there. **Never** install them in user-level skill
directories (`~/.agents/skills`, `~/.claude/skills`, `~/.pi/agent/skills`, `~/.copilot/skills`): they would load
in every agent of every project. Claude Code only reads `.claude/skills/`, so use local junctions/symlinks there
pointing to `.agents/skills/<name>` (also git-ignored). A fresh clone has neither folder; they come from installing
Samsung tizen-agent-skills into the project. The installation steps above work without them (the CLI commands are
enough).

PowerShell, from the repo root, no admin rights:

```powershell
Get-ChildItem .agents\skills -Directory | ForEach-Object {
  New-Item -ItemType Junction -Path ".claude\skills\$($_.Name)" -Target $_.FullName }
```

The CLI itself (`~/.local/bin/tizen-*` → `~/.agents/vendor/tizen-agent-skills`) is user-level on purpose: it is an
executable, not context. If reinstalling/updating tizen-agent-skills re-links skills at user level, move them here
and delete those links.

### Stack and code rules

- HTML + CSS + JavaScript, **no framework and no mandatory bundler**. Code must work on the Tizen 6.0 web engine
  (Chromium ~76): no `?.`/`??` without transpiling unless verified, no recent web APIs. ES2018 is the safe ceiling
  (`node tools/check-compat.mjs`).
- Navigation is 100 % remote-control driven (D-pad, OK, Back = keyCode 10009, media keys registered with
  `tizen.tvinputdevice.registerKey`). Every interactive element must be focusable and show a visible focus ring.
- Playback uses `webapis.avplay` on the TV, behind a `player` interface with a mock / `<video>` implementation
  for desktop browsers.
- Playlist sources: M3U/M3U8 by URL and Xtream Codes (`player_api.php`). Credentials only in the TV's
  `localStorage`; never in the repo, logs or fixtures.
- Layout: `app/` (web app: `config.xml`, `index.html`, `js/`, `css/`), `tests/` (unit with `node --test`, browser
  e2e, fixtures), `tools/` (Node/PowerShell build/deploy/TV-control scripts), `docs/` (SPEC, PLAN, QA reports).
- Helper scripts: Node or PowerShell with no external dependencies unless the PLAN justifies it.
- Checks before finishing: `node --test tests/unit`, `node tools/check-compat.mjs`, `node tools/check-secrets.mjs`.

### Agent workflow (pi: `.pi/agents/`)

1. `iptv-architect` → `docs/SPEC.md` (features + acceptance criteria with `AC-xx` IDs) and `docs/PLAN.md`.
2. `tizen-env` → toolchain: SDK + TV extension, Samsung certificate, signing profile, `sdb connect`, and
   `tools/deploy` (build → sign → install → launch).
3. `iptv-dev` → implements one PLAN task at a time, with unit tests.
4. `iptv-tester` → unit tests + e2e in desktop Chrome (1920x1080, arrows = remote, avplay mocked).
5. `tv-qa` → deploys to the real TV and verifies the `AC-xx` on the device (CDP/Web Inspector, keys over
   WebSocket, captures).
6. `iptv-reviewer` → code review against the SPEC and Tizen compatibility.

Every verification leaves evidence in `docs/qa/` (command run, output, capture if any) and marks the `AC-xx` as
PASS/FAIL. Nothing is assumed without evidence.

### Releases ("push the changes" = publish a version)

Owner rule (2026-12-19, also in `~/AGENTS.md`): when asked to upload/push the changes and the app changed, publish a
new version, not only a commit. Bump `version` in `app/config.xml` and `package.json` (feature → minor, fixes only →
patch), rename `## Unreleased` in `CHANGELOG.md` to `## X.Y.Z`, run the checks (`node --test tests/unit`,
`node tools/check-compat.mjs`, `node tools/check-secrets.mjs`) and `node tools/deploy.mjs --build-only`, commit, tag
`vX.Y.Z`, push commit and tag, and `gh release create vX.Y.Z --latest` titled "Open IPTV for Samsung TV X.Y.Z" with
the CHANGELOG notes. **Never attach a signed `.wgt`** (it is tied to one certificate and TV; the notes say so). If the
change affects the Android app's website (`lsunol/my-iptv-player`, `website/`), update it too. Redeploying to the TV
clears its saved sources: ask before doing it.

### Actions that require the user

- Samsung account login (browser) to issue the Samsung author/distributor certificate.
- Certificate passwords: never in chat or arguments; use the interactive prompt or the password-file flow of the
  `tizen-certificate-manager` skill.
- Accept the remote-control pairing on the TV (WebSocket 8002) the first time.
- Real IPTV URLs/credentials: the user enters them in the app or in a git-ignored local file (`.env.local`).
