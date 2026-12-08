#!/usr/bin/env node
/* Genera los prototipos estáticos de UX v2: docs/ux/v2/*.html + icons/sprite.svg + img/poster-*.svg.
 * Uso: node docs/ux/v2/build.mjs      (sin dependencias; usa app/js/lib/logo.js para iniciales y degradados)
 * Cada página contiene varias variantes (<div class="variant" id="...">); se elige con el hash (#list, #search...).
 */
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const logoLib = require('../../../app/js/lib/logo.js');
const HERE = dirname(fileURLToPath(import.meta.url));
const ICONS = resolve(HERE, 'icons');
mkdirSync(resolve(HERE, 'img'), { recursive: true });

/* ---------- sprite de iconos ---------- */
const names = readdirSync(ICONS).filter((f) => f.endsWith('.svg') && f !== 'sprite.svg').map((f) => f.replace(/\.svg$/, ''));
let sprite = '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>\n';
for (const n of names) {
  const src = readFileSync(resolve(ICONS, n + '.svg'), 'utf8');
  const inner = src.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/\s+/g, ' ').trim();
  sprite += `<symbol id="i-${n}" viewBox="0 0 24 24">${inner}</symbol>\n`;
}
sprite += '<linearGradient id="bm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5db6ff"/><stop offset="1" stop-color="#7c6cff"/></linearGradient></defs></svg>';
writeFileSync(resolve(ICONS, 'sprite.svg'), sprite.replace('width="0" height="0" style="position:absolute" aria-hidden="true"', 'width="0" height="0"'));
const icon = (n, cls = '') => `<svg class="i ${cls}"><use href="#i-${n}"/></svg>`;

/* ---------- pósters SVG locales (arte abstracto) ---------- */
const POSTERS = [
  ['Ciudad en Llamas', '#ff7a45', '#7a1d4e', 'sun'], ['El Último Faro', '#2fa6c9', '#0b2a4a', 'waves'], ['Noche de Neón', '#a855f7', '#1b0b3a', 'city'],
  ['Tierra Salvaje', '#d9a441', '#3b2a12', 'mount'], ['Código Rojo', '#ef4444', '#2a0b10', 'circles'], ['Mar de Sal', '#38bdf8', '#0b3b5a', 'waves'],
  ['Los Insomnes', '#6366f1', '#10112e', 'circles'], ['Horizonte', '#f59e0b', '#3a1d0d', 'sun'], ['Frontera', '#84cc16', '#14290a', 'mount'],
  ['Eco', '#14b8a6', '#06282a', 'city'], ['Sombra Azul', '#3b82f6', '#0a1530', 'mount'], ['La Casa Vacía', '#f472b6', '#2a0f20', 'circles']
];
function posterSvg([title, c1, c2, kind], i) {
  const words = title.split(' ');
  const l1 = words.length > 2 ? words.slice(0, 2).join(' ') : words[0];
  const l2 = words.length > 2 ? words.slice(2).join(' ') : words.slice(1).join(' ');
  let art = '';
  if (kind === 'sun') art = `<circle cx="200" cy="230" r="120" fill="#fff" opacity=".18"/><circle cx="200" cy="230" r="70" fill="#fff" opacity=".28"/><path d="M0 360 L120 260 L210 330 L300 240 L400 340 V600 H0Z" fill="#000" opacity=".35"/>`;
  if (kind === 'waves') art = [0, 1, 2, 3, 4].map((k) => `<path d="M0 ${250 + k * 42} Q100 ${210 + k * 42} 200 ${250 + k * 42} T400 ${250 + k * 42} V600 H0Z" fill="#fff" opacity="${0.05 + k * 0.05}"/>`).join('');
  if (kind === 'city') art = `<rect x="0" y="0" width="400" height="600" fill="url(#g)"/>` + [[30, 300, 60], [100, 240, 50], [160, 330, 70], [240, 200, 60], [310, 280, 70]].map(([x, y, w]) => `<rect x="${x}" y="${y}" width="${w}" height="${520 - y}" fill="#000" opacity=".5"/>`).join('') + `<circle cx="300" cy="130" r="44" fill="#fff" opacity=".3"/>`;
  if (kind === 'mount') art = `<path d="M0 420 L110 230 L190 340 L270 190 L400 410 V600 H0Z" fill="#000" opacity=".30"/><path d="M0 480 L140 330 L250 440 L330 340 L400 450 V600 H0Z" fill="#000" opacity=".35"/><circle cx="300" cy="120" r="50" fill="#fff" opacity=".22"/>`;
  if (kind === 'circles') art = `<circle cx="140" cy="220" r="150" fill="#fff" opacity=".10"/><circle cx="280" cy="300" r="110" fill="#fff" opacity=".12"/><circle cx="200" cy="170" r="60" fill="#fff" opacity=".18"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600" viewBox="0 0 400 600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".78"/></linearGradient></defs><rect width="400" height="600" fill="url(#g)"/>${art}<rect width="400" height="600" fill="url(#s)"/><text x="28" y="${l2 ? 506 : 540}" font-family="Arial, Helvetica, sans-serif" font-weight="800" font-size="50" fill="#fff" letter-spacing="-1">${l1.toUpperCase()}</text>${l2 ? `<text x="28" y="556" font-family="Arial, Helvetica, sans-serif" font-weight="800" font-size="50" fill="#fff" letter-spacing="-1">${l2.toUpperCase()}</text>` : ''}</svg>`;
}
POSTERS.forEach((p, i) => writeFileSync(resolve(HERE, 'img', `poster-${i + 1}.svg`), posterSvg(p, i)));

/* ---------- helpers de marcado ---------- */
const BRAND = `<svg class="brand-mark" viewBox="0 0 64 64"><rect width="64" height="64" rx="18" fill="url(#bm)"/><path d="M25 19.5v25a2 2 0 0 0 3 1.7l20-12.5a2 2 0 0 0 0-3.4L28 17.8a2 2 0 0 0-3 1.7z" fill="#fff"/></svg>`;
const logo = (name, cls = '', style = '') => `<span class="logo ${cls}" style="background:${logoLib.gradient(name)};${style}">${logoLib.initials(name)}</span>`;
const logoImg = (txt, color, cls = '') => `<span class="logo has-img ${cls}"><b style="color:${color}">${txt}</b></span>`;
const KB = (items) => `<div class="kbar">${items.map(([k, t]) => `<span><i>${k}</i>${t}</span>`).join('')}</div>`;
const KB_NAV = KB([['OK', 'Elegir'], ['◀ ▶', 'Mover'], ['Atrás', 'Salir']]);

function page(title, variants, defaultVariant) {
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>${title} · UX v2</title><link rel="stylesheet" href="proto.css"></head>
<body>
${sprite.replace(' aria-hidden="true"', ' aria-hidden="true"')}
${variants.map(([id, html]) => `<div class="variant" id="${id}">${html}</div>`).join('\n')}
<script>
(function () {
  var v = location.hash.slice(1) || '${defaultVariant}';
  var els = document.querySelectorAll('.variant');
  for (var i = 0; i < els.length; i++) els[i].hidden = els[i].id !== v;
}());
</script>
</body></html>
`;
}

/* ---------- INICIO ---------- */
const last = { name: 'Liga Total 1 HD', group: 'Deportes', num: 101 };
function tile(id, ic, label, sub, focused, tag) {
  return `<button class="btn focusable menu-item tile t-${id}${focused ? ' focused' : ''}" data-id="${id}"><span class="tile-art"><span class="tile-glow"></span>${icon(ic, 'tile-wm')}</span>` +
    `<span class="tile-ic">${icon(ic, 'i-l')}</span>${tag ? `<span class="tile-tag">${tag}</span>` : ''}<span class="tile-txt"><span class="tile-lbl">${label}</span><span class="tile-sub">${sub}</span></span></button>`;
}
function home({ hero, focus, toast }) {
  const tint = focus === 'hero' ? 'continue' : focus;
  const heroHtml = hero
    ? `<button class="focusable menu-item hero${focus === 'hero' ? ' focused' : ''}" data-id="continue">${logo(last.name, 'logo-lg')}<span class="hero-txt"><p class="hero-k">Seguir viendo</p><h2 class="hero-t">${last.name}</h2>` +
      `<p class="hero-s"><span class="badge-live">EN DIRECTO</span>&nbsp; ${last.group} · canal ${last.num}</p></span><span class="hero-go">${icon('play')}</span></button>`
    : `<div class="hero hero-info"><span class="hero-ic">${icon('shield-check', 'i-l')}</span><span class="hero-txt"><p class="hero-k">Todo listo</p><h2 class="hero-t">Fuente «Xtream Demo» activa</h2><p class="hero-s">1 111 canales · 213 películas · actualizada hoy</p></span></div>`;
  return `<div class="screen screen-home" data-tint="${tint}" data-screen="home">
  <i class="amb amb-continue"></i><i class="amb amb-live"></i><i class="amb amb-vod"></i><i class="amb amb-series"></i><i class="amb amb-sources"></i>
  <header class="home-top"><div class="brand">${BRAND}<div class="brand-name">IPTV<span>Tyzen</span></div></div>
    <div class="home-meta"><div class="src-chip">${icon('link', 'i-s')}Xtream Demo</div><div class="clock">21:47</div></div></header>
  ${heroHtml}
  <div class="tiles menu" data-zone="menu" data-axis="h">
    ${tile('live', 'tv', 'TV en directo', '1 111 canales · 12 grupos', focus === 'live')}
    ${tile('vod', 'clapperboard', 'Películas', '213 películas', focus === 'vod')}
    ${tile('series', 'tv-minimal-play', 'Series', 'Temporadas y episodios', focus === 'series', 'Próximamente')}
    ${tile('sources', 'list-video', 'Fuentes', '2 fuentes', focus === 'sources')}
  </div>
  ${KB_NAV}
  ${toast ? `<div class="toast"><div class="toast-pill info"><span class="toast-ic">${icon('info')}</span><span class="toast-msg">Pulsa Atrás otra vez para salir</span></div></div>` : ''}
</div>`;
}
writeFileSync(resolve(HERE, 'home.html'), page('Inicio', [
  ['continue', home({ hero: true, focus: 'hero' })],
  ['tiles', home({ hero: false, focus: 'vod' })],
  ['live', home({ hero: true, focus: 'live' })],
  ['toast', home({ hero: true, focus: 'hero', toast: true })]
], 'continue'));

/* ---------- DIRECTO ---------- */
const GROUPS = [['Deportes', 42], ['Noticias', 18], ['Cine y series', 63], ['Infantil', 24], ['Documentales', 31], ['Música', 27], ['Internacional', 120], ['Autonómicos', 12], ['Reality', 14], ['Local', 9]];
const CH = [
  [101, 'Liga Total 1 HD', 'LT1', '#d6342a'], [102, 'Liga Total 2', null], [103, 'Golazo TV', 'GZ', '#0a7d4a'], [104, 'Motor Sport 24', null], [105, 'Tenis Plus', 'T+', '#1f5fbf'],
  [106, 'Baloncesto Arena', null], [107, 'Ciclismo en Directo', null], [108, 'Rugby Mundial', 'RM', '#6b2fa0'], [109, 'eSports Arena', null], [110, 'Deporte Aventura', null]
];
const ROW = 86;
function groupRows(activeIdx, focusedIdx, searching) {
  return GROUPS.map(([n, c], i) => `<button class="btn focusable row group-row${i === activeIdx && !searching ? ' active' : ''}${i === focusedIdx ? ' focused' : ''}" style="top:${i * ROW}px;height:80px"><span class="row-num"></span><span class="row-name">${n}</span><span class="row-hint">${c}</span></button>`).join('');
}
function chRow(i, ch, focused, hint) {
  const [num, name, txt, col] = ch;
  return `<button class="btn focusable row channel-row${focused ? ' focused' : ''}" style="top:${i * ROW}px;height:80px"><span class="row-num">${num}</span>${txt ? logoImg(txt, col) : logo(name)}<span class="row-name">${name}</span><span class="row-hint">${hint || ''}</span></button>`;
}
function preview(ch, pos, hint) {
  const [num, name, txt, col] = ch;
  return `<aside class="preview"><div class="pv-screen" style="background:${logoLib.gradient(name)}"><span class="badge-live">EN DIRECTO</span>${txt ? logoImg(txt, col, 'logo-xl') : `<span class="logo logo-xl" style="background:rgba(255,255,255,.14)">${logoLib.initials(name)}</span>`}<span class="list-pos" style="position:absolute;right:16px;top:16px;top:auto;bottom:14px;background:rgba(5,9,14,.7);border-radius:999px;padding:2px 14px;color:#fff;font-size:24px">${pos}</span></div>
    <h2 class="pv-name">${name}</h2><div class="pv-meta"><span class="chip">${hint}</span><span class="chip">Canal ${num}</span></div><div class="pv-sep"></div>
    <p class="pv-lbl">AHORA</p><p class="pv-now">Jornada 12: Norte – Sur</p><div class="pv-prog"><i></i></div>
    <p class="pv-lbl">DESPUÉS</p><p class="pv-next">21:45 · El tiempo</p>
    <div class="pv-cta"><i>OK</i>Ver ahora</div></aside>`;
}
function previewNoEpg(ch, pos, hint) {
  return preview(ch, pos, hint).replace(/<p class="pv-lbl">AHORA<\/p>[\s\S]*?<\/p><div class="pv-prog"><i><\/i><\/div>\s*<p class="pv-lbl">DESPUÉS<\/p><p class="pv-next">[^<]*<\/p>/, '<p class="pv-none">Sin guía de programación para este canal.</p>');
}
function head(kind, title, ic, status, input, left) {
  return `<div class="sec-title"><span class="sec-ic">${icon(ic, 'i-m')}</span><h1 class="title">${title}</h1></div>
  <div class="section-head"><div class="search-zone" data-zone="search" data-axis="h"><input class="field-input focusable search-input${input.focused ? ' focused' : ''}" placeholder="${input.ph}" value="${input.v || ''}" aria-label="Buscar"></div><div class="section-status">${status}</div></div>`;
}
function live({ search, focusCh = 3, loading, empty, error }) {
  const title = head('live', 'TV en directo', 'tv', loading ? `<span style="color:var(--ac-hi)">Cargando canales…</span>` : (search ? (empty ? '0 resultados' : '7 resultados') : '1 111 canales en 12 grupos'),
    { ph: 'Buscar canal (mín. 2 letras)', v: search || '', focused: !!empty });
  if (error) {
    return `<div class="screen screen-section k-live" data-kind="live">${title.replace(/<div class="section-head">[\s\S]*$/, '')}<div class="page-center"><div class="empty"><div class="empty-ic err">${icon('wifi-off', 'i-xl')}</div><h2 class="empty-title">No se pudieron cargar los canales</h2><p class="empty-message">Tiempo de espera agotado. Comprueba la conexión de la TV y vuelve a intentarlo.</p><div class="button-row"><button class="btn focusable primary focused">${icon('refresh-cw', 'i-s')}Reintentar</button><button class="btn focusable">Volver</button></div></div></div></div>`;
  }
  if (loading) {
    const sk = (n, w) => Array.from({ length: n }, (_, i) => `<div class="skel" style="top:${i * ROW}px;height:80px;animation-delay:${i * 0.08}s"><i style="left:24px;width:${60 + (i % 3) * 16}px"></i><i style="left:${w > 500 ? 136 : 24}px;width:${w - 260 - ((i * 37) % 120)}px"></i></div>`).join('');
    return `<div class="screen screen-section k-live" data-kind="live">${title}<div class="section-cols"><div class="col col-groups"><div class="vlist" style="height:860px">${sk(10, 420)}</div></div><div class="col col-channels"><div class="vlist" style="height:860px">${sk(10, 720)}</div></div>
      <aside class="preview" style="opacity:.55"><div class="pv-screen" style="background:var(--bg-3)"></div></aside></div></div>`;
  }
  let groupsHtml, chHtml, pv;
  if (search) {
    const R = [[101, 'Liga Total 1 HD', 'LT1', '#d6342a', 'Deportes'], [102, 'Liga Total 2', null, '', 'Deportes'], [212, 'Liga de Campeones HD', 'LC', '#0f3d91', 'Internacional'], [213, 'Resumen Liga TV', null, '', 'Noticias'],
      [318, 'Liga Femenina Plus', null, '', 'Deportes'], [319, 'Liga Hockey', null, '', 'Deportes'], [402, 'Radio Liga FM', null, '', 'Música']];
    groupsHtml = groupRows(0, -1, true);
    chHtml = empty ? '' : R.map((c, i) => chRow(i, c, i === 0, c[4])).join('');
    pv = empty ? '' : preview(R[0], '1 / 7', R[0][4]);
    if (empty) chHtml = `<div class="empty-msg" style="padding:80px 28px"><div class="empty-ic" style="width:120px;height:120px;margin:0 0 28px 0">${icon('search', 'i-l')}</div><div style="font-weight:800;font-size:44px;color:var(--tx-1);margin-bottom:12px">Sin resultados</div><div style="font-size:30px">No hay canales que contengan «${search}».<br>Prueba con otro nombre.</div></div>`;
  } else {
    groupsHtml = groupRows(0, focusCh === -1 ? 0 : -1);
    chHtml = CH.map((c, i) => chRow(i, c, i === focusCh)).join('');
    pv = previewNoEpg(CH[focusCh], `${focusCh + 1} / 42`, 'Deportes');
    if (focusCh === 3) pv = preview(CH[focusCh], '4 / 42', 'Deportes');
  }
  return `<div class="screen screen-section k-live${search ? ' searching' : ''}" data-kind="live" data-ready="1">${title}
  <div class="section-cols"><div class="col col-groups"><div class="vlist groups-zone" data-zone="groups" style="height:860px">${groupsHtml}</div></div>
  <div class="col col-channels"><div class="vlist channels-zone" data-zone="channels" style="height:860px">${chHtml}</div></div>${pv}</div></div>`;
}
writeFileSync(resolve(HERE, 'live.html'), page('Directo', [
  ['list', live({ focusCh: 3 })],
  ['search', live({ search: 'liga' })],
  ['empty', live({ search: 'zzxq', empty: true })],
  ['loading', live({ loading: true })],
  ['error', live({ error: true })]
], 'list'));

/* ---------- PELÍCULAS ---------- */
const MOVIES = [
  ['Ciudad en Llamas', 1, '7.4'], ['El Último Faro', 2, '8.1'], ['Noche de Neón', 3, '6.9'], ['Tierra Salvaje', 4, ''], ['Código Rojo', 5, '7.0'],
  ['Mar de Sal', 6, '7.8'], ['Los Insomnes', 7, ''], ['La Cena del Jueves', 0, '6.2'], ['Horizonte', 8, '7.5'], ['Frontera', 9, ''],
  ['Eco', 10, '8.3'], ['Sombra Azul', 11, '7.1'], ['La Casa Vacía', 12, '6.6']
];
const VGROUPS = [['Todas', 213], ['Acción', 34], ['Comedia', 41], ['Drama', 52], ['Terror', 18], ['Ciencia ficción', 22], ['Animación', 16], ['Documental', 14], ['Estrenos', 9], ['Clásicos', 7]];
function pcard(i, m, focused) {
  const [t, p, r] = m;
  const col = i % 5, row = Math.floor(i / 5);
  const art = p ? `<img src="img/poster-${p}.svg" alt="">` : `<span class="poster-fb" style="background:${logoLib.gradient(t)}">${icon('film', 'i')}<b>${logoLib.initials(t)}</b></span>`;
  return `<button class="focusable pcard${focused ? ' focused' : ''}" style="left:${col * 272}px;top:${row * 446}px"><span class="poster">${art}${r ? `<span class="poster-badge">${icon('star')}${r}</span>` : ''}</span><span class="pcard-t">${t}</span></button>`;
}
function vod({ focus = 7, loading, empty }) {
  const title = head('vod', 'Películas', 'clapperboard', loading ? `<span style="color:var(--ac-hi)">Cargando películas…</span>` : '213 películas en 9 grupos', { ph: 'Buscar película (mín. 2 letras)' });
  const grp = VGROUPS.map(([n, c], i) => `<button class="btn focusable row group-row${i === 0 ? ' active' : ''}" style="top:${i * ROW}px;height:80px"><span class="row-num"></span><span class="row-name">${n}</span><span class="row-hint">${c}</span></button>`).join('');
  if (empty) {
    return `<div class="screen screen-section k-vod" data-kind="vod">${title.replace(/<div class="section-head">[\s\S]*$/, '')}<div class="page-center"><div class="empty"><div class="empty-ic">${icon('clapperboard', 'i-xl')}</div><h2 class="empty-title">Sin películas</h2><p class="empty-message">La fuente activa no contiene películas (VOD). Prueba con otra fuente.</p><div class="button-row"><button class="btn focusable primary focused">Ir a Fuentes</button><button class="btn focusable">Volver</button></div></div></div></div>`;
  }
  let grid;
  if (loading) {
    grid = Array.from({ length: 10 }, (_, i) => `<div class="skel" style="left:${(i % 5) * 272}px;top:${Math.floor(i / 5) * 446}px;width:248px;height:372px;animation-delay:${i * 0.07}s;border-radius:20px"></div>`).join('');
  } else grid = MOVIES.slice(0, 10).map((m, i) => pcard(i, m, i === focus)).join('');
  return `<div class="screen screen-section k-vod" data-kind="vod" data-ready="1">${title}
  <div class="section-cols"><div class="col col-groups"><div class="vlist groups-zone" data-zone="groups" style="height:860px">${grp}</div></div>
  <div class="col col-posters"><div class="pgrid">${grid}</div></div></div></div>`;
}
writeFileSync(resolve(HERE, 'vod.html'), page('Películas', [
  ['grid', vod({ focus: 7 })], ['loading', vod({ loading: true })], ['empty', vod({ empty: true })]
], 'grid'));

/* ---------- REPRODUCTOR ---------- */
function playerLive(kind) {
  const ch = ['Liga Total 1 HD', 'LT1', '#d6342a'];
  const light = kind === 'light';
  return `<div class="video-sim${light ? ' light' : ''}"></div><div class="screen screen-player" data-state="playing"><div class="player-overlay">
  <div class="po-row">${logoImg(ch[1], ch[2], 'po-logo').replace('class="logo has-img po-logo"', 'class="logo has-img" style="width:112px;height:112px;border-radius:24px;margin-right:32px"')}
  <div class="po-main"><div class="po-line1"><span class="po-num">101</span><span class="po-name">${ch[0]}</span></div>
  <div class="po-line2"><span class="badge-live">EN DIRECTO</span><span class="po-group">Deportes</span><span class="po-status">Reproduciendo</span></div></div>
  <div class="po-side po-live"><b>AHORA</b><span class="po-title">Jornada 12: Norte – Sur</span><div class="po-mini"><i style="width:42%"></i></div><b>DESPUÉS</b>21:45 · El tiempo</div></div></div></div>`;
}
function playerVod(paused) {
  return `<div class="video-sim"></div><div class="screen screen-player vod" data-state="${paused ? 'paused' : 'playing'}">${paused ? `<div class="pause-badge">${icon('play')}</div>` : ''}
  <div class="player-overlay"><div class="po-row"><div class="po-state">${icon(paused ? 'play' : 'pause')}</div><div class="po-main"><div class="po-line1">Ciudad en Llamas</div>
  <div class="po-line2"><span class="po-group">Acción · 2023</span><span class="po-status" style="color:${paused ? 'var(--warn)' : 'var(--ok)'}">${paused ? 'En pausa' : 'Reproduciendo'}</span><span class="po-time">0:42:10 / 1:48:00</span></div></div></div>
  <div class="po-bar"><div class="po-bar-fill" style="width:39%"></div><div class="po-bar-thumb" style="left:39%"></div></div></div></div>`;
}
function playerLoading() {
  return `<div class="video-sim dark"></div><div class="screen screen-player" data-state="loading"><div class="player-center">${logoImg('LT1', '#d6342a', '').replace('class="logo has-img "', 'class="logo has-img" style="width:180px;height:180px;border-radius:36px;margin:0 0 32px 0"')}<h2 class="pc-name">Liga Total 1 HD</h2><p class="pc-sub">Conectando con el canal…</p><div class="spinner"></div></div></div>`;
}
function playerError() {
  return `<div class="video-sim dark"></div><div class="screen screen-player" data-state="error"><div class="player-error"><div class="empty"><div class="empty-ic err">${icon('triangle-alert', 'i-xl')}</div>
  <h2 class="empty-title">No se puede reproducir Liga Total 1 HD</h2><p class="empty-message">Comprueba la conexión o prueba con otro canal (CH+ / CH−).</p>
  <div class="button-row"><button class="btn focusable primary focused">${icon('refresh-cw', 'i-s')}Reintentar</button><button class="btn focusable">${icon('arrow-left', 'i-s')}Atrás</button></div></div></div></div>`;
}
writeFileSync(resolve(HERE, 'player.html'), page('Reproductor', [
  ['live', playerLive('')], ['light', playerLive('light')], ['vod', playerVod(false)], ['pause', playerVod(true)], ['loading', playerLoading()], ['error', playerError()]
], 'live').replace('<body>', '<body data-p="1">'));

/* ---------- FUENTES / FORMULARIOS / MODAL / TOAST ---------- */
function srcItem(t, name, info, active, focused) {
  return `<button class="btn focusable menu-item source-item${focused ? ' focused' : ''}" data-id="${name}"><span class="mi-ic ${t}">${icon(t === 'm3u' ? 'link' : 'server', 'i-m')}</span><span class="mi-t">${name}</span>` +
    `<span class="hint source-meta">${active ? '<span class="chip chip-active">Activa</span>' : ''}<span class="source-info">${info}</span></span></button>`;
}
function srcPanel(kind) {
  if (kind === 'm3u') return `<aside class="src-panel"><div class="sp-ic" style="background:linear-gradient(155deg,#3d8bff,#2b5fd0)">${icon('link', 'i-l')}</div><h2 class="sp-name">Pruebas M3U</h2><p class="sp-host">http://demo.local:8080</p>
    <div class="sp-stats"><div class="sp-stat"><b>3</b><span>CANALES</span></div><div class="sp-stat"><b>2</b><span>GRUPOS</span></div><div class="sp-stat"><b>M3U</b><span>TIPO</span></div></div><p class="sp-help"><span class="chip chip-active">Activa</span></p><p class="sp-help" style="margin-top:20px">${icon('circle-play', 'i-s')}Pulsa OK para activarla, editarla o borrarla.</p></aside>`;
  return `<aside class="src-panel"><div class="sp-ic" style="background:linear-gradient(155deg,#8b6cff,#5a3fd0)">${icon('server', 'i-l')}</div><h2 class="sp-name">Xtream Demo</h2><p class="sp-host">http://demo.local:8081</p>
    <div class="sp-stats"><div class="sp-stat"><b>1 111</b><span>CANALES</span></div><div class="sp-stat"><b>12</b><span>GRUPOS</span></div></div><p class="sp-help">${icon('circle-play', 'i-s')}Pulsa OK para activarla, editarla o borrarla.</p></aside>`;
}
function sourcesList(empty) {
  const t = `<div class="sec-title k-src"><span class="sec-ic">${icon('list-video', 'i-m')}</span><h1 class="title">Fuentes</h1></div>`;
  if (empty) {
    return `<div class="screen screen-sources" data-view="list">${t}<div class="page-center"><div class="empty"><div class="empty-ic">${icon('list-video', 'i-xl')}</div><h2 class="empty-title">Añade tu primera fuente</h2>
    <p class="empty-message">Conecta una lista M3U o tu cuenta Xtream Codes para ver canales y películas en esta TV.</p><div class="menu sources-zone" data-zone="main" style="width:760px;margin-top:40px">
    <button class="btn focusable menu-item primary focused" data-action="add-m3u" style="justify-content:center">${icon('link', 'i-s')}Añadir lista M3U</button>
    <button class="btn focusable menu-item" data-action="add-xtream" style="justify-content:center">${icon('server', 'i-s')}Añadir Xtream Codes</button></div></div></div></div>`;
  }
  return `<div class="screen screen-sources" data-view="list">${t}
  <div class="src-cols"><div class="src-main"><p class="subtitle">Selecciona una fuente para activarla, editarla o borrarla</p><div class="menu sources-zone" data-zone="main">
  ${srcItem('m3u', 'Pruebas M3U', '3 canales · 2 grupos', true, true)}${srcItem('xtream', 'Xtream Demo', '1 111 canales · 12 grupos', false, false)}
  <button class="btn focusable menu-item add" data-action="add-m3u"><span class="mi-ic">${icon('plus', 'i-m')}</span><span class="mi-t">Añadir lista M3U</span></button>
  <button class="btn focusable menu-item add" data-action="add-xtream"><span class="mi-ic">${icon('plus', 'i-m')}</span><span class="mi-t">Añadir Xtream Codes</span></button>
  <button class="btn focusable menu-item add" data-action="close"><span class="mi-ic">${icon('arrow-left', 'i-m')}</span><span class="mi-t">Volver</span></button></div></div>
  ${srcPanel('m3u')}</div></div>`;
}
function sourcesDetail() {
  return `<div class="screen screen-sources" data-view="detail"><div class="sec-title k-src"><span class="sec-ic" style="background:linear-gradient(155deg,#3d8bff,#2b5fd0)">${icon('link', 'i-m')}</span><h1 class="title">Pruebas M3U</h1></div>
  <div class="src-cols"><div class="src-main"><p class="subtitle">M3U · http://demo.local:8080 · 3 canales · 2 grupos</p><div class="menu sources-zone" data-zone="main">
  <button class="btn focusable menu-item" data-action="activate" style="opacity:.7"><span class="mi-ic">${icon('circle-check', 'i-m')}</span><span class="mi-t">Es la fuente activa</span></button>
  <button class="btn focusable menu-item focused" data-action="edit"><span class="mi-ic">${icon('pencil', 'i-m')}</span><span class="mi-t">Editar</span></button>
  <button class="btn focusable menu-item" data-action="delete"><span class="mi-ic" style="background:rgba(255,122,107,.18);color:var(--er)">${icon('trash-2', 'i-m')}</span><span class="mi-t" style="color:var(--er)">Borrar</span></button>
  <button class="btn focusable menu-item add" data-action="back"><span class="mi-ic">${icon('arrow-left', 'i-m')}</span><span class="mi-t">Volver</span></button></div></div>${srcPanel('m3u')}</div></div>`;
}
function field(key, label, val, ph, err, secret, focused) {
  return `<div class="field"><label class="field-label">${label}</label><input class="field-input focusable${focused ? ' focused' : ''}" data-field="${key}" value="${secret ? '••••••••' : val}" placeholder="${ph}"${err ? ' aria-invalid="true"' : ''}>` +
    `<p class="field-error" data-error-for="${key}">${err ? icon('circle-alert', 'i-s') + err : ''}</p></div>`;
}
function form(withErrors) {
  return `<div class="screen screen-sources" data-view="form"><div class="sec-title k-src"><span class="sec-ic" style="background:linear-gradient(155deg,#8b6cff,#5a3fd0)">${icon('server', 'i-m')}</span><h1 class="title">Nueva fuente Xtream</h1></div>
  <div class="src-cols"><div class="form-card"><div class="menu sources-zone" data-zone="main" style="width:1000px">
  ${field('name', 'Nombre', 'Mi proveedor', 'Mi proveedor', '', false, false)}${field('server', 'Servidor', withErrors ? '' : 'http://demo.local:8081', 'http://servidor:puerto', withErrors ? 'Escribe la dirección del servidor' : '', false, withErrors)}
  ${field('username', 'Usuario', 'demo', '', '', false, !withErrors)}${field('password', 'Contraseña', 'demo', '', '', true, false)}
  <div class="form-actions"><button class="btn focusable primary" data-action="save">Comprobar y guardar</button><button class="btn focusable" data-action="cancel">Cancelar</button></div></div></div>
  <aside class="src-panel" style="min-height:0;margin-left:48px;width:600px"><div class="sp-note">${icon('keyboard')}<span>Pulsa <b>OK</b> en un campo para abrir el teclado en pantalla.</span></div>
  <div class="sp-note">${icon('lock')}<span>Las credenciales se guardan solo en esta TV y no se muestran en pantalla.</span></div>
  <div class="sp-note" style="margin:0">${icon('shield-check')}<span>Antes de guardar se comprueba la conexión con el servidor.</span></div></aside></div></div>`;
}
function checking() {
  return `${form(false)}<div class="loading"><div class="spinner"></div><div class="loading-text">Comprobando la fuente…</div></div>`;
}
function authError() {
  return `<div class="screen screen-sources" data-view="error"><div class="sec-title k-src"><span class="sec-ic" style="background:linear-gradient(155deg,#8b6cff,#5a3fd0)">${icon('server', 'i-m')}</span><h1 class="title">Fuentes</h1></div>
  <div class="page-center"><div class="empty"><div class="empty-ic err">${icon('lock', 'i-xl')}</div><h2 class="empty-title">Credenciales rechazadas</h2><p class="empty-message">El servidor ha respondido que el usuario o la contraseña no son correctos. Revisa los datos de la fuente.</p>
  <div class="button-row"><button class="btn focusable primary focused">${icon('refresh-cw', 'i-s')}Reintentar</button><button class="btn focusable">Volver al formulario</button></div></div></div></div>`;
}
function modalDelete() {
  return `${sourcesList(false)}<div class="modal-overlay"><div class="modal" role="dialog"><div class="modal-head"><span class="modal-ic">${icon('trash-2', 'i-m')}</span><h2 class="modal-title">¿Borrar «Pruebas M3U»?</h2></div>
  <p class="modal-message">Se eliminará la fuente y sus credenciales de este dispositivo. Esta acción no se puede deshacer.</p>
  <div class="button-row"><button class="btn focusable focused">Cancelar</button><button class="btn focusable danger">${icon('trash-2', 'i-s')}Borrar</button></div></div></div>`;
}
function toastSaved() {
  return `${sourcesList(false)}<div class="toast"><div class="toast-pill"><span class="toast-ic">${icon('check')}</span><span class="toast-msg">Fuente añadida: Pruebas M3U (3 canales · 2 grupos)</span></div></div>`;
}
function toastError() {
  return `${sourcesList(false)}<div class="toast"><div class="toast-pill error"><span class="toast-ic">${icon('circle-alert')}</span><span class="toast-msg">No se pudo cargar la fuente: tiempo de espera agotado</span></div></div>`;
}
writeFileSync(resolve(HERE, 'sources.html'), page('Fuentes', [
  ['list', sourcesList(false)], ['empty', sourcesList(true)], ['detail', sourcesDetail()], ['form', form(false)], ['form-error', form(true)], ['checking', checking()], ['auth-error', authError()],
  ['modal', modalDelete()], ['toast', toastSaved()], ['toast-error', toastError()]
], 'list'));

/* ---------- ESTADOS GENÉRICOS: Series (stub), carga global ---------- */
writeFileSync(resolve(HERE, 'states.html'), page('Estados', [
  ['series', `<div class="screen screen-stub"><div class="sec-title"><span class="sec-ic" style="background:linear-gradient(155deg,var(--ser-a),var(--ser-b))">${icon('tv-minimal-play', 'i-m')}</span><h1 class="title">Series</h1></div>
   <div class="page-center"><div class="empty"><div class="empty-ic">${icon('tv-minimal-play', 'i-xl')}</div><h2 class="empty-title">Series, muy pronto</h2><p class="empty-message">Estamos preparando temporadas y episodios. Mientras tanto puedes ver canales en directo y películas.</p>
   <div class="button-row"><button class="btn focusable primary focused">${icon('arrow-left', 'i-s')}Volver</button></div></div></div></div>`],
  ['loading', `${home({ hero: true, focus: 'hero' })}<div class="loading"><div class="spinner"></div><div class="loading-text">Cargando canales…</div></div>`]
], 'series'));

console.log('v2 build OK:', names.length, 'iconos,', POSTERS.length, 'pósters');
