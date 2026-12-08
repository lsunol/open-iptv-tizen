# Open IPTV for Samsung TV (Tizen)

A simple IPTV player for Samsung smart TVs, and the TV companion of the
[Open IPTV Android app](https://github.com/lsunol/my-iptv-player).

- **Standalone player:** add your own M3U/M3U8 URLs or Xtream Codes accounts and watch them with the remote.
- **"Send to TV" receiver:** from Open IPTV on Android, send the channel or movie you are watching to the TV.

**This app ships empty and provides no content.** No playlists, channels, streams or accounts are included or
suggested: you bring your own legally obtained sources.

Tested on a Samsung QN95A (2021, Tizen 6.0). Package id `IptvTyzen0.IptvTyzen` (the Android app uses it to detect
this app on the TV).

> The user interface is currently in Spanish.

## Features

- **Live TV** grouped by M3U `group-title` / Xtream categories, with search and channel zapping (CH+/CH−).
- **Movies (VOD)** by category, with progress bar and ±10 s seek. **Series** are not implemented yet (the tile is a placeholder).
- Sources: M3U/M3U8 by URL and Xtream Codes (`player_api.php`); several sources, one active at a time.
- Full-screen playback with `webapis.avplay` (HLS, MPEG-TS, MP4...), minimal overlay, "Continue" for the last channel.
- 100 % remote-control navigation (D-pad, OK, Back, media and channel keys) with a visible focus ring.
- Plain HTML/CSS/JavaScript for the Tizen 6.0 web engine (Chromium ~76), no framework and no runtime dependencies.

## "Send to TV" receiver

Open IPTV on Android can hand the current stream URL to this app over the LAN. The protocol (app detection,
payload, channel `dev.lluissunol.openiptv.cast`, error codes) is described in
[docs/CAST-RECEIVER.md](docs/CAST-RECEIVER.md). That contract is still marked provisional: it has not been verified
end to end on every TV model/firmware. `node tools/verify-cast-receiver.mjs` probes the different launch paths on your TV.

## Requirements

- Samsung TV with Tizen 6.0 or newer (2021+), on the same network as your PC.
- **Developer Mode** enabled on the TV, with your PC's IP as the host/developer IP.
- Your own **Samsung developer certificate** (author + distributor certificate bound to your TV's DUID).
- Node.js 22+, JDK 17, and the Tizen toolchain: the SDK with the TV extension plus the `tizen-cli` of Samsung's
  [tizen-agent-skills](https://github.com/samsung/tizen-agent-skills) (follow its
  [Quick Start](https://github.com/samsung/tizen-agent-skills/blob/main/tizen-sdk-skills/README.md#quick-start) for
  the standalone `tizen-sdk` CLI; Tizen Studio can also build and sign the `app/` folder manually).

Step-by-step setup (SDK, Developer Mode, certificate, signing profile): [docs/TOOLCHAIN.md](docs/TOOLCHAIN.md).

## Install with your AI

The easiest way: give your AI coding agent (Claude Code, pi, opencode, GitHub Copilot…) this prompt:

```text
Clone https://github.com/lsunol/open-iptv-tizen and follow AGENTS.md to install the app on my Samsung TV. Ask me for anything only I can do.
```

The agent follows the [install guide in AGENTS.md](AGENTS.md#install-on-the-users-samsung-tv-for-ai-agents): it sets
up the Tizen tooling, reads the TV's DUID, builds, signs and installs the app. It will stop and ask you for the
things only you can do: turning on Developer Mode on the TV, signing in with your Samsung account, and typing
certificate passwords locally (never in the chat). Do not paste playlist URLs or credentials into the chat.

## Build, sign and install manually

The manual route, if you prefer to do it yourself (or your agent cannot run commands):

```bash
git clone https://github.com/lsunol/open-iptv-tizen.git
cd open-iptv-tizen
cp .env.local.example .env.local     # then edit: TV_IP, TV_SDB_PORT, TV_DUID, DEV_PC_IP

node tools/deploy.mjs --build-only   # build + sign → .buildResult/IptvTyzen.wgt (no TV needed)
node tools/deploy.mjs                # build, sign, install and launch on the TV
```

`.env.local` is git-ignored and holds your machine-specific data (TV IP, sdb port, DUID, PC IP). Environment
variables with the same names take precedence. `node tools/deploy.mjs --help` lists the options (`--profile`,
`--serial`). Reinstalling the app clears its saved sources.

### Why there is no signed `.wgt` download

Samsung TVs only install apps signed with a certificate that lists the DUID of the TV. A developer certificate is
therefore tied to the TVs its owner authorised and a signed `.wgt` published here would not install on yours. Each
user builds and signs the app with their own certificate. Publishing to the Samsung TV Seller Office / app store is
not a goal of this project.

## Tests

```bash
node --test tests/unit          # or: npm test   (unit tests, no TV, no network)
npm run test:e2e                # desktop Chrome at 1920x1080 (arrow keys = remote, avplay mocked)
node tools/check-secrets.mjs    # fails if credentials, IPs of your TV or tokens slip into tracked files
node tools/check-compat.mjs     # fails on JavaScript/CSS the Tizen 6.0 engine does not support
```

The e2e suite needs a local Chrome/Chromium (use `--chrome-path <path>` if it is not found). `node tools/mock-server.mjs`
starts a local fake M3U/Xtream server for manual tests. Tests use fake data and documentation IPs only.

## Privacy

- Source URLs and Xtream credentials are stored only in the app's `localStorage` on the TV. They are never sent
  anywhere except to the server you configured, and are redacted from logs and error messages.
- The TV receives from the Android app the stream URL of the channel to play over your local network; nothing goes
  through any third-party server.
- `.env.local`, signing certificates, `.tv-token` and generated `.wgt` files are git-ignored.

## Contributing / project layout

`app/` (web app: `config.xml`, `index.html`, `js/`, `css/`), `tests/` (unit, e2e, fixtures), `tools/` (build,
deploy and TV-control scripts), `docs/` (spec, plan, design notes). Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## License

[GPL-3.0-or-later](LICENSE). Copyright © Lluís Suñol — [lluissunol.dev](https://lluissunol.dev).
Icons in `app/img/icons` come from [Lucide](https://lucide.dev) (see `app/img/LICENSES.txt`).
