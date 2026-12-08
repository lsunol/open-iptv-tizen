#!/usr/bin/env node
// Genera medios de prueba con ffmpeg en tests/fixtures/media/ (ignorado por git):
//   hls/index.m3u8 + seg*.ts  (~20 s, "live")   y   vod.mp4 (~60 s)
// Uso: node tools/gen-media.mjs [--force]      (FFMPEG=ruta para un ffmpeg fuera del PATH)
import { spawnSync } from 'node:child_process';
import { mkdirSync, existsSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures', 'media');
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const force = process.argv.includes('--force');

function run(args) {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y'].concat(args), { stdio: 'inherit' });
  if (r.error) { console.error('No se pudo ejecutar ' + FFMPEG + ': ' + r.error.message); process.exit(1); }
  if (r.status !== 0) process.exit(r.status || 1);
}
const src = (secs) => ['-f', 'lavfi', '-i', 'testsrc=size=1280x720:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-t', String(secs)];
const enc = ['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-g', '50', '-c:a', 'aac', '-b:a', '96k'];

mkdirSync(join(OUT, 'hls'), { recursive: true });
if (force || !existsSync(join(OUT, 'hls', 'index.m3u8'))) {
  run(src(20).concat(enc, ['-f', 'hls', '-hls_time', '4', '-hls_list_size', '0', '-hls_segment_filename', join(OUT, 'hls', 'seg%d.ts'), join(OUT, 'hls', 'index.m3u8')]));
}
if (force || !existsSync(join(OUT, 'vod.mp4'))) {
  run(src(60).concat(enc, ['-movflags', '+faststart', join(OUT, 'vod.mp4')]));
}
console.log('media lista en ' + OUT);
