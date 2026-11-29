// test/sound.test.js — stickers: .s normal · .sg animado · .ss con sonido
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadBoxes, find } from '../../core/registry.js';
import { ensureFfmpegOnPath, tmpFile, run, toSticker } from '../../lib/media.js';
import ffmpegPath from 'ffmpeg-static';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
await loadBoxes(DIR);

const s = find('s');
const sg = find('sg');
const ss = find('ss');

function fakeCtx(msg, args = []) {
  const replies = [];
  return {
    msg,
    args,
    text: '',
    replies,
    jid: 'test@g.us',
    sock: {},
    reply: async (t) => { replies.push(t); return null; },
    react: async () => {},
  };
}

test('stickers: .s, .sg y .ss existen con su metadata', () => {
  assert.ok(s, '.s existe');
  assert.ok(sg, '.sg existe');
  assert.ok(ss, '.ss existe');
  assert.strictEqual(s.category, 'stickers');
  assert.strictEqual(sg.category, 'stickers');
  assert.strictEqual(ss.category, 'stickers');
  assert.match(sg.usage, /video|gif/i);
  assert.match(ss.usage, /950/);
  assert.match(ss.desc, /audio/i);
  // alias: .gif → sg, .sonido → ss
  assert.strictEqual(find('gif'), sg);
  assert.strictEqual(find('sonido'), ss);
});

test('s sin media → ayuda menciona .sg y .ss', async () => {
  const ctx = fakeCtx({ message: { conversation: 'hola' } }, []);
  await s.execute(ctx);
  const msg = ctx.replies.join('\n');
  assert.match(msg, /\.sg/);
  assert.match(msg, /\.ss/);
});

test('ss con imagen (no video) → pide video (tope por archivo)', async () => {
  const ctx = fakeCtx({ message: { imageMessage: {} } }, []);
  await ss.execute(ctx);
  const msg = ctx.replies.join('\n');
  assert.match(msg, /video/i);
  assert.match(msg, /950/);
  assert.match(msg, /🔊/);
});

test('compat: .s sound con imagen → ayuda de sound sticker', async () => {
  const ctx = fakeCtx({ message: { imageMessage: {} } }, ['sound']);
  await s.execute(ctx);
  const msg = ctx.replies.join('\n');
  assert.match(msg, /sound/i);
  assert.match(msg, /video/i);
  assert.match(msg, /950/);
});

test('sg con imagen → ayuda: animado es para video/GIF', async () => {
  const ctx = fakeCtx({ message: { imageMessage: {} } }, []);
  await sg.execute(ctx);
  const msg = ctx.replies.join('\n');
  assert.match(msg, /video/i);
  assert.match(msg, /imágenes/i);
  assert.match(msg, /\.s/);
});

test('inputExt: videos van con .mp4 (regresión del bug "unsupported image format")', async () => {
  const { inputExt } = await import('./commands.js');
  // la librería usa la ext para decidir video-vs-imagen; .in/.bin rompía .ss
  assert.strictEqual(inputExt(true), 'mp4');
  assert.strictEqual(inputExt(false), 'jpg');
  assert.notStrictEqual(inputExt(true), 'in');
});

test('config: maxSoundSec default 600 (techo de seguridad; el tope real es el archivo)', async () => {
  const { config } = await import('../../config.js');
  assert.strictEqual(config.maxSoundSec, 600);
  assert.ok(config.maxSoundSec >= 5 && config.maxSoundSec <= 900);
  // vendor: cap por bytes ≈ 10 min
  const { DEFAULT_MAX_DURATION_SEC } = await import('../../vendor/wa-sound-sticker/media.js');
  assert.ok(DEFAULT_MAX_DURATION_SEC >= 600, 'cap del vendor cubre ~10 min');
});

test('ensureFfmpegOnPath: ffmpeg y ffprobe resuelven por nombre', () => {
  ensureFfmpegOnPath();
  const a = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' });
  const b = spawnSync('ffprobe', ['-version'], { encoding: 'utf8' });
  assert.strictEqual(a.status, 0, 'ffmpeg debe resolver por nombre tras ensureFfmpegOnPath');
  assert.strictEqual(b.status, 0, 'ffprobe debe resolver por nombre tras ensureFfmpegOnPath');
});

test('createSoundSticker: video+audio → WebP 512 + Ogg/Opus (integración real)', async () => {
  ensureFfmpegOnPath();
  const mp4 = tmpFile('mp4');
  try {
    // video de 1 s con audio sine 440 Hz
    await run(ffmpegPath, [
      '-y',
      '-f', 'lavfi', '-i', 'testsrc=duration=1:size=128x128:rate=10',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1',
      '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
      mp4,
    ]);

    const { createSoundSticker } = await import('../../vendor/wa-sound-sticker/media.js');
    const res = await createSoundSticker({
      filePath: mp4,
      useVideoAudio: true,
      fit: 'cover',
      maxDurationSec: 5,
      packName: 'Lin Yue Bot',
      publisher: 'Lin Yue Bot',
      emojis: ['🔊'],
    });

    // sticker visual
    assert.ok(res.webpBuffer?.length > 100, 'webpBuffer presente');
    assert.ok(res.webpBuffer.length <= 950_000, `webp ≤950KB (dio ${res.webpBuffer.length})`);
    assert.strictEqual(res.width, 512);
    assert.strictEqual(res.height, 512);

    // audio Ogg/Opus con magic OggS
    assert.ok(res.audioBuffer?.length > 100, 'audioBuffer presente');
    assert.ok(res.audioBuffer.length <= 950_000, 'audio ≤950KB');
    assert.strictEqual(res.audioBuffer.subarray(0, 4).toString('ascii'), 'OggS', 'audio debe ser Ogg');

    // metadata de enlace sticker↔audio
    assert.ok(res.soundSha256, 'sound-sha256 calculado (vincula sticker y audio)');
    assert.ok(res.audioSeconds > 0.2 && res.audioSeconds <= 600, `audioSeconds razonable (dio ${res.audioSeconds})`);
  } finally {
    fs.rmSync(mp4, { force: true });
  }
});

test('duración larga: video de 20 s completo en .ss (sin tope de 16) y .sg ≤490 KB', async () => {
  ensureFfmpegOnPath();
  const mp4 = tmpFile('mp4');
  try {
    // video de 20 s (más largo que el tope, como los memes reales)
    await run(ffmpegPath, [
      '-y',
      '-f', 'lavfi', '-i', 'testsrc=duration=20:size=640x360:rate=15',
      '-f', 'lavfi', '-i', 'sine=frequency=330:duration=20',
      '-shortest', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
      mp4,
    ]);

    // 1) sound sticker: audio topado en 16 s (antes el cap era 10)
    const { createSoundSticker } = await import('../../vendor/wa-sound-sticker/media.js');
    const res = await createSoundSticker({
      filePath: mp4,
      useVideoAudio: true,
      fit: 'cover',
      maxDurationSec: 60,
      packName: 'Lin Yue Bot',
      publisher: 'Lin Yue Bot',
    });
    assert.ok(res.audioSeconds > 18 && res.audioSeconds <= 600,
      `audio debe ser el video COMPLETO ~20 s (dio ${res.audioSeconds})`);
    assert.ok(res.webpBuffer.length <= 950_000, 'webp sound ≤950KB');
    assert.strictEqual(res.audioBuffer.subarray(0, 4).toString('ascii'), 'OggS');

    // 2) sticker animado .sg: escalera de calidad hasta caber en ~490 KB
    const out = tmpFile('webp');
    try {
      await toSticker(mp4, out, { animated: true, maxSeconds: 16 });
      const size = fs.statSync(out).size;
      assert.ok(size > 1000, 'webp animado creado');
      assert.ok(size <= 490_000, `webp animado ≤490KB (dio ${size})`);
    } finally {
      fs.rmSync(out, { force: true });
    }
  } finally {
    fs.rmSync(mp4, { force: true });
  }
}, { timeout: 120000 });

test('tope por ARCHIVO: video de 10 min → audio completo ~600 s en ≤950KB', async () => {
  ensureFfmpegOnPath();
  const mp4 = tmpFile('mp4');
  try {
    await run(ffmpegPath, [
      '-y',
      '-f', 'lavfi', '-i', 'testsrc=duration=600:size=320x180:rate=10',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=600',
      '-shortest', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
      mp4,
    ], { timeout: 300000 });

    const { createSoundSticker } = await import('../../vendor/wa-sound-sticker/media.js');
    const res = await createSoundSticker({
      filePath: mp4,
      useVideoAudio: true,
      fit: 'cover',
      maxDurationSec: 600,
      packName: 'Lin Yue Bot',
      publisher: 'Lin Yue Bot',
    });

    // el video de 10 min debe sonar COMPLETO y caber en el archivo
    assert.ok(res.audioSeconds >= 590 && res.audioSeconds <= 600,
      `audio debe ser ~600 s (dio ${res.audioSeconds}s)`);
    assert.ok(res.audioBuffer.length <= 950_000,
      `audio ≤950KB (dio ${res.audioBuffer.length})`);
    assert.strictEqual(res.audioBuffer.subarray(0, 4).toString('ascii'), 'OggS');
    assert.ok(res.webpBuffer.length <= 950_000, 'webp ≤950KB');
    assert.strictEqual(res.width, 512);
    assert.ok(res.soundSha256, 'vinculo sticker↔audio presente');
  } finally {
    fs.rmSync(mp4, { force: true });
  }
}, { timeout: 300000 });
