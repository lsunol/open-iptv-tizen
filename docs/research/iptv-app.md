# Research: Simple IPTV Web App for Samsung Tizen TV (Tizen 6.0, 2021 QN95A, Chromium ~76-85)

## Summary
Building a plain HTML/CSS/JS IPTV app for Samsung Tizen 6.0 (2021 QN95A) requires using the AVPlay API (`webapis.avplay`) for reliable HLS/MPEG-TS live and MP4/MKV VOD playback, as the native HTML5 `<video>` has limited adaptive streaming and codec support on Chromium 76-85. The `config.xml` must declare privileges for `internet`, `tv.inputdevice`, `avplay`, and optionally `download`/`filesystem`; use `<access origin="*" subdomains="true"/>` plus a CSP allowing `connect-src http: https:` and `media-src http: https:` for cross-origin streams. Remote control handling uses `tizen.tvinputdevice.registerKeyBatch()` (post-2016) for keys like `MediaPlayPause` (10252), `ChannelUp` (427), `ChannelDown` (428), `ColorF0Red` (403), `Back` (10009), and D-pad arrows (37-40). Parse M3U extended format (`#EXTINF` with `tvg-id`, `tvg-logo`, `group-title`) and consume Xtream Codes `player_api.php` endpoints (`get_live_categories`, `get_live_streams`, `get_vod_categories`, `get_vod_streams`, `get_series`, `get_series_info`, `get_short_epg`). Reference implementations: **OpenIPTV** (MIT, full-featured), **perfect-iptv** (MIT, clean architecture with Node unit tests + Playwright UI tests), **sky-iptv-tizen** (MIT, minimal ES5-compatible for Tizen 6.0). Test parsers with Node's built-in `node:test` runner; test UI on desktop Chrome 1920×1080 with keyboard arrows simulating the remote and a local mock server shimming `webapis.avplay` and the Xtream API.

---

## Findings

### 1. Playback on Tizen: AVPlay vs HTML5 `<video>`

| Aspect | AVPlay (`webapis.avplay`) | HTML5 `<video>` / hls.js |
|--------|---------------------------|--------------------------|
| **HLS (.m3u8) live** | Native, hardware-accelerated, supports live seek via `seekTo()`/`jumpForward()` if server provides past segments [1] | Works via hls.js (MSE) but CPU-heavy on 2021 TVs; native `<video src="...m3u8">` works but no quality/buffer control [5] |
| **MPEG-TS (.ts) live** | Supported via `setStreamingProperty('IS_LIVE', 'true')` and `SET_MODE_4K` [2] | Not natively playable in `<video>`; requires transmuxing via hls.js/mux.js |
| **MP4/MKV VOD** | Full support including MKV (common for VOD), multiple audio/subtitle tracks via `getTotalTrackInfo()`/`setSelectTrack()` [2] | MP4 yes; MKV no (Chromium 76-85 lacks MKV support) |
| **DRM (PlayReady/Widevine)** | Required for protected content; `setDrm()` in IDLE state [2] | Possible via EME but complex; AVPlay is the supported path |
| **Trick play (speed/seek)** | `setSpeed(-16..+16)` for HLS/DASH/Smooth; `seekTo()`, `jumpForward/Backward()` [2] | Limited to what MSE/hls.js provides |
| **Display model** | `<object type="application/avplayer">` + `setDisplayRect(x,y,w,h)` in **1920×1080 base coords** regardless of app resolution [2] | Standard `<video>` with CSS layout |

**Recommendation:** Use AVPlay as primary player for all stream types on Tizen 6.0. Fall back to hls.js + `<video>` only for non-DRM HLS if AVPlay fails (e.g., CORS issues). The `perfect-iptv` app implements this dual-engine strategy [8].

**Sources:** [1] Samsung Developer – Adaptive Streaming; [2] Samsung Developer – Playback Using AVPlay; [5] WebKoding – Playing HLS on Samsung Tizen and LG webOS.

### 2. `config.xml` Privileges, Access, and CSP

**Required privileges** (from Samsung docs and real apps [3, 6, 7]):
```xml
<tizen:privilege name="http://tizen.org/privilege/internet" />
<tizen:privilege name="http://tizen.org/privilege/tv.inputdevice" />
<tizen:privilege name="http://developer.samsung.com/privilege/avplay" />
<!-- Optional but common in IPTV apps -->
<tizen:privilege name="http://tizen.org/privilege/download" />
<tizen:privilege name="http://tizen.org/privilege/filesystem.read" />
<tizen:privilege name="http://tizen.org/privilege/filesystem.write" />
<tizen:privilege name="http://developer.samsung.com/privilege/network.public" />
```

**Network access** (both OpenIPTV and perfect-iptv use wildcard because stream/logo hosts are user-supplied):
```xml
<access origin="*" subdomains="true" />
<tizen:allow-navigation>*</tizen:allow-navigation>  <!-- sky-iptv-tizen adds this -->
```

**Content-Security-Policy** — critical: once `<tizen:content-security-policy>` exists, `<access>` no longer governs network; restate wildcards in CSP [6]:
```xml
<tizen:content-security-policy>
  default-src 'self';
  script-src 'self';               <!-- 'wasm-unsafe-eval' if using WASM (OpenIPTV) -->
  style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob: http: https:;
  media-src 'self' data: blob: http: https:;   <!-- allows HTTP/HTTPS streams -->
  connect-src 'self' http: https:;             <!-- API + playlist + segment fetches -->
  font-src 'self' data:;
  object-src 'self';             <!-- required for <object type="application/avplayer"> -->
  frame-src 'none';
  base-uri 'self';
</tizen:content-security-policy>
```

**HTTP (non-HTTPS) streams:** Packaged Tizen apps (`.wgt`) run from `file://` origin. The TV **allows HTTP streams** if CSP `media-src` and `connect-src` include `http:` [5, 6]. However, the hosted HTTPS demo (browser) cannot load HTTP streams due to Mixed Content blocking. The `perfect-iptv` app retries eligible HTTPS failures over HTTP on the packaged TV app [8].

**Sources:** [3] Samsung Developer – Configuring Web Applications; [5] WebKoding – Playing HLS on Samsung Tizen; [6] OpenIPTV `config.xml`; [7] sky-iptv-tizen `config.xml`; [8] perfect-iptv `config.xml` and README.

### 3. Remote Control Handling

**Prerequisite:** `<tizen:privilege name="http://tizen.org/privilege/tv.inputdevice" />` [4].

**Key registration** (use `registerKeyBatch` for 2016+ models, improves launch time [4]):
```js
const keys = [
  'MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop',
  'MediaRewind', 'MediaFastForward', 'MediaTrackPrevious', 'MediaTrackNext',
  'ChannelUp', 'ChannelDown', 'ChannelList',
  'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue',
  'Back', 'Exit', 'Enter',
  'ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown',
  'VolumeUp', 'VolumeDown', 'VolumeMute',
  '0','1','2','3','4','5','6','7','8','9'
];
tizen.tvinputdevice.registerKeyBatch(keys);
```

**Key codes** (from `keydown` event `event.keyCode`) [4]:
| Key | keyCode | Key | keyCode |
|-----|---------|-----|---------|
| ArrowLeft | 37 | MediaPlayPause | 10252 |
| ArrowUp | 38 | ChannelUp | 427 |
| ArrowRight | 39 | ChannelDown | 428 |
| ArrowDown | 40 | ColorF0Red | 403 |
| Enter | 13 | ColorF1Green | 404 |
| Back | 10009 | ColorF2Yellow | 405 |
| VolumeUp | 447 | ColorF3Blue | 406 |
| VolumeDown | 448 | MediaRewind | 412 |
| VolumeMute | 449 | MediaFastForward | 417 |

**Handling:**
```js
document.body.addEventListener('keydown', (e) => {
  switch (e.keyCode) {
    case 10009: /* Back */ handleBack(); break;
    case 10252: /* MediaPlayPause */ togglePlayPause(); break;
    case 427: /* ChannelUp */ nextChannel(); break;
    case 428: /* ChannelDown */ prevChannel(); break;
    case 403: /* Red */ toggleFavourites(); break;
    // D-pad: let spatial navigation handle focus, or manually move focus
  }
});
```

**Spatial navigation (D-pad focus):** Tizen 6.0 Chromium 76 **does not support** CSS `spatial-navigation` or `nav-*` properties. Implement a lightweight focus manager: maintain a grid of focusable elements per screen, move focus on ArrowUp/Down/Left/Right by nearest-neighbor or row/column logic. OpenIPTV and perfect-iptv use custom focus managers; `norigin-spatial-navigation` (MIT) is a production-ready library for this [4, 6, 9].

**Sources:** [4] Samsung Developer – Remote Control; [6] OpenIPTV remote button reference; [8] perfect-iptv `js/keys.js`; [9] NoriginMedia/Norigin-Spatial-Navigation.

### 4. IPTV Playlist Sources

#### M3U/M3U8 Extended Format
- Starts with `#EXTM3U`; optional `url-tvg="..."` or `x-tvg-url="..."` for EPG URL [10].
- Each channel: `#EXTINF:-1 tvg-id="..." tvg-name="..." tvg-logo="..." group-title="...",Display Name` followed by stream URL [10, 11].
- Attributes: `tvg-id` (EPG match key), `tvg-name`, `tvg-logo`, `group-title`, `tvg-chno` (channel number), `tvg-shift` (timeshift), `catchup`, `catchup-source`, `http-user-agent`, `http-referrer` [10, 11].
- Parser pattern: split lines, detect `#EXTINF:`, extract `key="value"` pairs via regex, next non-comment line = URL [10, 11].

#### Xtream Codes API (`player_api.php`)
All requests: `GET http://host:port/player_api.php?username=X&password=Y&action=ACTION` [12, 13].
| Action | Returns |
|--------|---------|
| (none) | `{ user_info, server_info }` — auth + server metadata including `allowed_output_formats: ["m3u8","ts"]` |
| `get_live_categories` | `[{ category_id, category_name, parent_id }]` |
| `get_live_streams` | `[{ num, name, stream_type:"live", stream_id, stream_icon, epg_channel_id, added, category_id, custom_sid, tv_archive, direct_source, tv_archive_duration }]` |
| `get_vod_categories` | `[{ category_id, category_name, parent_id }]` |
| `get_vod_streams` | `[{ num, name, stream_type:"movie", stream_id, stream_icon, rating, added, category_id, container_extension (mp4/mkv/avi), ... }]` |
| `get_series_categories` | `[{ category_id, category_name, parent_id }]` |
| `get_series` | `[{ num, name, series_id, cover, plot, cast, director, genre, releaseDate, last_modified, rating, episode_run_time, category_id }]` |
| `get_series_info?series_id=X` | `{ seasons:[{season_number,name}], info:{...}, episodes:{"1":[{id,episode_num,title,container_extension,season,info:{duration,plot}},...] } }` |
| `get_vod_info?vod_id=X` | `{ info:{...}, movie_data:{stream_id,name,container_extension} }` |
| `get_short_epg?stream_id=X&limit=N` | `{ epg_listings:[{id,epg_id,title(base64),lang,start,end,description(base64),channel_id,start_timestamp,stop_timestamp,now_playing,has_archive}] }` |
| `get_simple_data_table?stream_id=X` | Full EPG for channel |

**Stream URL construction** (from `server_info` + stream entry):
- Live HLS: `http://host:port/live/username/password/stream_id.m3u8`
- Live TS: `http://host:port/live/username/password/stream_id.ts`
- Movie: `http://host:port/movie/username/password/stream_id.container_extension`
- Series: `http://host:port/series/username/password/series_id/season/episode.container_extension`
- Timeshift/catchup: `http://host:port/streaming/timeshift.php?stream_id=X&start=TS&end=TS` → 302 to HLS [13, 8].

#### XMLTV EPG (Optional)
- XML with `<tv>` root → `<channel id="...">` + `<programme channel="..." start="YYYYMMDDHHMMSS +ZZZZ" stop="...">` with `<title>`, `<desc>`, `<credits>`, `<category>`, `<icon>`, `<episode-num system="xmltv_ns">` [14, 15].
- Match to M3U/Xtream channels via `tvg-id` ↔ `channel id` [14, 15].
- Time format: `20260206180000 +0000` (UTC offset) [14].
- M3U header `url-tvg="https://epg.provider/epg.xml.gz"` points to the XMLTV feed [10].

**Sources:** [10] UniPlayer – Complete M3U Playlist Format Reference; [11] MyTVPlayer – M3U Plus vs M3U; [12] Xtream-Masters – Player API Documentation; [13] perfect-iptv `mock/server.js` (complete mock implementation); [14] XMLTV Wiki – XMLTVFormat; [15] UniPlayer – Complete XMLTV Format Reference.

### 5. Existing Open-Source Tizen IPTV Apps (GitHub)

| Repo | License | Key Characteristics |
|------|---------|---------------------|
| **shayanline/OpenIPTV** | MIT | Full-featured: M3U + Xtream, EPG, catchup, favorites, search, multi-language, remote-access UI, WASM playlist repair. Modern build (Vite, TypeScript). `config.xml` is a gold-standard reference [6]. |
| **iTzFaisal/perfect-iptv** | MIT | **Best for learning architecture**: clean ES modules (`js/lib/` pure logic, `js/core.js` app state), Node `node:test` unit tests, Playwright UI tests against local mock Xtream server + `webapis.avplay` shim. Targets Tizen 6.0+. Dual AVPlay/hls.js engine [8, 16, 17]. |
| **sanwhere/sky-iptv-tizen** | MIT | **Minimal, ES5-compatible** (no `?.`, `??`, `gap`, `inset` — works on Chromium 76). Single-file modules, `localStorage` + `IndexedDB` cache, AVPlay wrapper, audio/subtitle switching. No EPG. Great for "simple" baseline [7, 18]. |
| **christopherklint97/streamvault** | MIT | React/Preact + TypeScript + Vite, requires Node backend. Not standalone. |
| **Knikt/APL-TV-for-TizenOS** | MIT | Multi-platform (Tizen, webOS, Android TV), Apple TV style, React/TypeScript. Overkill for simple app. |
| **Rakjsu/NeoStream-TV** | MIT | React 19 + TypeScript + Vite, Tizen + webOS, parental controls, themes. Framework-heavy. |
| **SamsungDForum/SampleWebApps-PlayerAvplay** | Apache-2.0 | Official Samsung AVPlay sample. Minimal, shows lifecycle, listeners, DRM, trick play. Good for AVPlay API reference [2, 19]. |

**Sources:** [6] OpenIPTV GitHub; [7] sky-iptv-tizen GitHub; [8] perfect-iptv GitHub; [16] perfect-iptv `package.json` (test scripts); [17] perfect-iptv `test/unit/catalog.test.js`; [18] sky-iptv-tizen README (compat notes); [19] SamsungDForum/SampleWebApps-PlayerAvplay.

### 6. Suggested Minimal File Structure

```
iptv-tyzen/
├── config.xml                    # Tizen manifest (privileges, CSP, access)
├── index.html                    # App shell, loads webapis.js, links CSS/JS
├── css/
│   └── app.css                   # 1920x1080 fixed layout, focus styles, 10-foot UI
├── js/
│   ├── app.js                    # Boot, auth, screen routing
│   ├── player.js                 # AVPlay wrapper + hls.js fallback, unified API
│   ├── keys.js                   # Key code constants, registerKeyBatch()
│   ├── focus.js                  # Spatial navigation focus manager (D-pad)
│   ├── m3u.js                    # M3U extended parser (pure function, Node-testable)
│   ├── xtream.js                 # Xtream Codes API client (fetch + HTTP retry)
│   ├── catalog.js                # Sort/filter/recent logic (pure, Node-testable)
│   ├── store.js                  # localStorage/IndexedDB for settings, cache, favorites
│   ├── epg.js                    # XMLTV parser + match to channels (optional)
│   └── util.js                   # Helpers (time fmt, search fold, URL build)
├── mock/
│   ├── server.js                 # Local Xtream API mock + webapis.avplay shim
│   └── media/
│       └── stream.m3u8           # Tiny HLS fixture for UI tests
├── test/
│   └── unit/
│       ├── m3u.test.js           # node:test for M3U parser
│       ├── xtream.test.js        # node:test for Xtream client (mock fetch)
│       ├── catalog.test.js       # node:test for sort/filter/recent
│       └── fixtures/             # JSON fixtures (live-streams.json, etc.)
├── scripts/
│   ├── test-ui.js                # Playwright UI tests against mock server
│   └── package.sh                # Build .wgt (tizen CLI)
├── package.json                  # Scripts: test:unit, test, serve, package
└── LICENSE                       # MIT
```

### 7. Testing Approach

#### Unit Tests (Node `node:test` — stable since Node 20, zero deps [20, 21])
- Pure modules (`m3u.js`, `xtream.js`, `catalog.js`, `epg.js`) export functions; no DOM/Tizen APIs.
- Run: `node --test test/unit` (or `npm run test:unit`).
- Example pattern (from perfect-iptv [17]):
```js
// test/unit/catalog.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const catalog = require('../../js/lib/catalog.js');
const fixtures = require('./fixtures/vod-streams.json');

test('sortCatalog sorts A-Z without mutating input', () => {
  const original = fixtures.map(i => i.name);
  assert.deepEqual(catalog.sortCatalog(fixtures, 'name-asc').map(i => i.name),
    ['Nightfall', 'The Last Orbit']);
  assert.deepEqual(fixtures.map(i => i.name), original);
});
```

#### Browser/UI Tests (Desktop Chrome 1920×1080 + Playwright)
- Start mock server: `node mock/server.js` (serves app + Xtream API + `webapis.js` shim + HLS fixture).
- Mock `webapis.avplay` in `mock/server.js` (served at `/$WEBAPIS/webapis/webapis.js`) [16]:
```js
// Minimal shim for desktop testing
window.webapis = window.webapis || {};
window.webapis.avplay = {
  open: (url) => console.log('[avplay] open', url),
  setListener: (l) => { window._avplayListener = l; },
  setDisplayRect: (x,y,w,h) => {},
  prepareAsync: (ok,err) => setTimeout(ok, 50),
  play: () => { window._avplayListener?.oncurrentplaytime?.(0); },
  pause: () => {},
  stop: () => {},
  close: () => {},
  getCurrentTime: () => 0,
  getDuration: () => 0,
  seekTo: (t,ok) => ok?.(),
  jumpForward: (t,ok) => ok?.(),
  jumpBackward: (t,ok) => ok?.(),
  setSpeed: (s) => {},
  getTotalTrackInfo: () => [],
  setSelectTrack: (type,idx) => {},
  setStreamingProperty: (k,v) => {},
  getStreamingProperty: (k) => '',
  setDrm: () => {},
  setExternalSubtitlePath: () => {},
  setDisplayMethod: () => {},
};
```
- Playwright config: `channel: 'chrome'`, viewport `{width:1920, height:1080}`, simulate remote via `page.keyboard.press('ArrowRight')` etc. (key codes match Tizen [4]).
- Test flow: login → live grid → focus navigation → play live → seek/pause → back navigation [16].
- Run: `npm test` (full suite) or `SMOKE=1 npm test` (login, live, play, reload).

#### On-Device Testing
- Enable Developer Mode on TV (Apps → `12345` → Developer Mode → enter PC IP).
- Install via **Apps2Samsung** (cross-platform, re-signs `.wgt` per TV) or **TizenBrew Installer** [6].
- Remote Web Inspector: `http://<tv-ip>:7011` (Chromium DevTools) for console, network, elements.

---

## Contradictions
None found. Official Samsung docs, community guides, and three independent open-source apps (OpenIPTV, perfect-iptv, sky-iptv-tizen) align on:
- AVPlay as primary playback API for Tizen 6.0.
- Required privileges: `internet`, `tv.inputdevice`, `avplay`.
- `<access origin="*" subdomains="true"/>` + CSP with `connect-src http: https:` and `media-src http: https:`.
- `registerKeyBatch` for remote keys; Back = 10009.
- Xtream Codes `player_api.php` endpoints and stream URL patterns.
- M3U extended attributes (`tvg-id`, `tvg-logo`, `group-title`).

---

## Missing Evidence
| Topic | Gap |
|-------|-----|
| **Tizen 6.0 specific AVPlay limitations** | Dolby OptiView article lists limitations per Tizen version but the Tizen 6.0 (2021) row is not explicitly detailed in the fetched excerpt [1]. Need to verify HLS byte-range, session keys, and MKV codec support on QN95A. |
| **HTTP stream CORS on 2021 firmware** | Samsung FAQ says "send requests to external servers" requires `<access>` + privilege [3], but real-world HTTP stream playback on packaged app vs. hosted demo differs. perfect-iptv notes "packaged TV app retries eligible HTTPS failures once over HTTP" [8] — confirm on QN95A. |
| **Spatial navigation library compatibility** | `norigin-spatial-navigation` claims Tizen support [9] but no version matrix for Tizen 6.0 Chromium 76. May need a minimal custom focus manager (sky-iptv-tizen approach). |
| **XMLTV EPG integration in a simple app** | Optional per requirements; no open-source simple Tizen app includes full XMLTV parsing + matching. Would need to implement or borrow from OpenIPTV (WASM-based). |

---

## Sources

### Kept (authoritative / directly relevant)
1. **Samsung Developer – Adaptive Streaming** — HLS/MPEG-DASH/Smooth support matrix, file extensions. (https://developer.samsung.com/smarttv/develop/guides/multimedia/adaptive-streaming.html)
2. **Samsung Developer – Playback Using AVPlay** — Complete AVPlay lifecycle, methods, listeners, `setDisplayRect` in 1920×1080 coords, trick play, audio tracks, DRM. (https://developer.samsung.com/smarttv/develop/guides/multimedia/media-playback/using-avplay.html)
3. **Samsung Developer – Configuring Web Applications** — `config.xml` structure, privilege tables (internet, tv.inputdevice, avplay, etc.). (https://developer.samsung.com/smarttv/develop/guides/fundamentals/configuring-tv-applications.html)
4. **Samsung Developer – Remote Control** — Key names, key codes, `registerKey`/`registerKeyBatch`, privilege requirement. (https://developer.samsung.com/smarttv/develop/guides/user-interaction/remote-control.html)
5. **WebKoding – Playing HLS on Samsung Tizen and LG webOS** — Native vs hls.js decision, `canPlayType` trap, CSP for packaged apps (`Access-Control-Allow-Origin` on segments), HTTP stream allowance. (https://webkodingtheme.com/blog/hls-on-samsung-tizen-and-lg-webos)
6. **shayanline/OpenIPTV** (MIT) — Full-featured reference app; `config.xml` with detailed comments on privileges, CSP, `access origin="*"`, `object-src 'self'`. (https://github.com/shayanline/OpenIPTV)
7. **sanwhere/sky-iptv-tizen** (MIT) — Minimal ES5-compatible app for Tizen 6.0; `config.xml`, `js/m3u.js`, `js/player.js`, `js/keys.js`, compat notes (no `gap`, `inset`, `?.`, `??`). (https://github.com/sanwhere/sky-iptv-tizen)
8. **iTzFaisal/perfect-iptv** (MIT) — Clean architecture, Node `node:test` unit tests, Playwright UI tests, local mock Xtream server + `webapis.avplay` shim, dual AVPlay/hls.js engine, HTTP retry logic. (https://github.com/iTzFaisal/perfect-iptv)
9. **NoriginMedia/Norigin-Spatial-Navigation** (MIT) — Production spatial navigation library for Tizen/webOS/others. (https://github.com/noriginmedia/norigin-spatial-navigation)
10. **UniPlayer – Complete M3U Playlist Format Reference** — `#EXTM3U` header, `#EXTINF` attributes (`tvg-id`, `tvg-logo`, `group-title`, `url-tvg`). (https://uniplayer.net/docs/specs/m3u/)
11. **MyTVPlayer – M3U Plus vs M3U** — Clarifies extended M3U attributes origin (Winamp convention, not RFC 8216). (https://mytvplayer.app/en/learn/m3u-plus-vs-m3u)
12. **Xtream-Masters – Player API Documentation** — Official endpoint list, auth, actions. (https://xtream-masters.com/api-doc/player_api.php)
13. **perfect-iptv `mock/server.js`** — Complete runnable Xtream API mock with all actions, stream URL patterns, EPG generation, `webapis.js` shim, CORS headers. (https://github.com/iTzFaisal/perfect-iptv/blob/main/mock/server.js)
14. **XMLTV Wiki – XMLTVFormat** — DTD, `<channel>`, `<programme>`, timestamp format `YYYYMMDDHHMMSS +ZZZZ`. (https://wiki.xmltv.org/index.php/XMLTVFormat)
15. **UniPlayer – Complete XMLTV Format Reference** — All elements/attributes, EPG matching via `tvg-id`. (https://uniplayer.net/docs/specs/xml/)
16. **perfect-iptv `package.json`** — Scripts: `test:unit` (node --test), `test` (Playwright), `serve` (mock server). (https://github.com/iTzFaisal/perfect-iptv/blob/main/package.json)
17. **perfect-iptv `test/unit/catalog.test.js`** — Idiomatic `node:test` patterns: `test()`, `assert.deepEqual`, fixtures, pure function testing. (https://github.com/iTzFaisal/perfect-iptv/blob/main/test/unit/catalog.test.js)
18. **sky-iptv-tizen README** — Explicit Chromium 76 compatibility constraints (no flex `gap`, no `inset`, no optional chaining). (https://github.com/sanwhere/sky-iptv-tizen)
19. **SamsungDForum/SampleWebApps-PlayerAvplay** (Apache-2.0) — Official minimal AVPlay sample. (https://github.com/SamsungDForum/SampleWebApps-PlayerAvplay)
20. **Node.js Docs – Test Runner (`node:test`)** — Stable since v20, `node --test`, `test()`, `assert`, mocking, coverage. (https://nodejs.org/api/test.html)
21. **Node.js Learn – Using Node.js's Test Runner** — Practical guide, file naming (`*.test.js`), CLI flags. (https://nodejs.org/learn/test-runner/using-test-runner)

### Rejected / Deprioritized
- **Dolby OptiView – Exhaustive List of Samsung Tizen's AVPlay Limitations** — Valuable but version-specific table for Tizen 6.0 not fully visible in excerpt; use as supplementary only.
- **Tizen 6.0 Compliance Specification PDF** — Too low-level; privileges and APIs covered by Samsung Developer guides.
- **Stack Overflow threads (Origin: file://, Angular/Tizen fetch)** — Superseded by official docs and working app configs.
- **Framework-heavy apps (streamvault, APL-TV, NeoStream-TV)** — Not "plain HTML/CSS/JS"; useful for UI inspiration only.
- **THEO Webinar PDF (Supporting Tizen 2.4)** — Obsolete for Tizen 6.0 target.

---

## Next Steps
1. **Verify AVPlay MKV support on QN95A** — Check Samsung "General Specifications" for Tizen 6.0 codec table (MP4, MKV, codecs).
2. **Test HTTP stream playback on device** — Deploy a minimal `.wgt` with AVPlay opening an HTTP HLS stream; confirm no CORS/CSP block.
3. **Prototype focus manager** — Build a 50-line spatial navigation module (row/column grid) and test with Playwright keyboard simulation before committing to a library.
4. **Implement M3U parser with `node:test`** — Start with fixtures from perfect-iptv (`live-streams.json`, `vod-streams.json` adapted to M3U text).
5. **Set up mock server** — Adapt perfect-iptv `mock/server.js` for your project structure; add `webapis.avplay` shim that emits `oncurrentplaytime` for progress bar testing.