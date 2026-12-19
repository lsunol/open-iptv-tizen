# Changelog

## Unreleased

- **Receive a source from the phone:** Open IPTV for Android can send one saved list (M3U URL or Xtream account) over
  the `dev.lluissunol.openiptv.cast` channel (`cast.source`, `docs/CAST-RECEIVER.md` §2b). The TV asks for confirmation
  with OK, checks the connection, saves it as the active source (or updates the existing one, without duplicates) and
  reports the result to the phone. Only accepted over the channel; credentials are never logged.

## 1.1.1

- Launcher icon is now square (512×512): the TV launcher draws it in a square tile, and the 512×423 version looked stretched vertically. Verified on a Samsung QN95A.

## 1.1.0

- Renamed to **Open IPTV**: new 512×423 icon and the Open IPTV look and feel (palette and brand shared with the Android app).
- New **"Send to TV" receiver**: plays the stream sent by Open IPTV for Android (launch parameters, hot relaunch,
  and the `dev.lluissunol.openiptv.cast` channel). Contract in `docs/CAST-RECEIVER.md`.
- Tooling: machine-specific settings (TV IP, sdb port, DUID, PC IP) now come from environment variables or the
  git-ignored `.env.local` via `tools/lib/env.mjs`; nothing personal is stored in the repository.
- Prepared for public release (GPL-3.0-or-later, README, `.env.local.example`).

## 1.0.0

- First working version: Live TV and Movies from M3U and Xtream Codes sources, `avplay` playback, remote-control
  navigation, sources screen.
