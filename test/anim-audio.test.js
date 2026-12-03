// test/anim-audio.test.js — stickers ANIMADOS con audio: el movimiento NO se pierde
// · .sc  → gif + audio = webp animado con sonido (pipeline real del vendor)
// · .fus → gif + otro = collage ANIMADO (antes sharp dejaba solo1 frame)
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBoxes } from '../core/registry.js';
import { isAnimatedFile } from '../lib/stickerlib.js';
import { ensureFfmpegOnPath, tmpFile, run, toSticker, stickerToVideo, hasAudioStream } from '../lib/media.js';
import { probeInfo } from '../boxes/sinfo/commands.js';
import { composeAnimated } from '../boxes/fus/commands.js';
import ffmpegPath from 'ffmpeg-static';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
await loadBoxes(path.join(ROOT, 'boxes'));

async function makeAnimatedWebp() {
  const vid = tmpFile('mp4');
  const webp = tmpFile('webp');
  await run(ffmpegPath, [
    '-y', '-f', 'lavfi', '-i', 'testsrc=duration=1:size=128x128:rate=12',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', vid,
  ]);
  await toSticker(vid, webp, { animated: true });
  return { vid, webp };
}

test('.sc con sticker ANIMADO + audio → webp ANIMADO con sonido (pipeline real)', async () => {
  ensureFfmpegOnPath();
  const { vid, webp } = await makeAnimatedWebp();
  const anim = tmpFile('mp4');
  const wav = tmpFile('wav');
  try {
    const { default: sharp } = await import('sharp');
    const md = await sharp(webp, { animated: true }).metadata();
    assert.ok((md.pages || 1) > 1, `el webp de prueba tiene >1 frame (pages=${md.pages})`);

    // exactamente lo que hace .sc con un gif: sticker → mp4, luego el vendor
    await stickerToVideo(webp, anim);
    await run(ffmpegPath, ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:a', 'pcm_s16le', wav]);

    const { createSoundSticker } = await import('../vendor/wa-sound-sticker/index.js');
    const res = await createSoundSticker({
      filePath: anim, audioPath: wav, fit: 'cover',
      maxDurationSec: 60, packName: 'x', publisher: 'y',
    });
    assert.strictEqual(res.isAnimated, true, 'el sticker de salida SÍ está animado');
    assert.ok(res.audioBuffer && res.audioBuffer.length > 100, 'trae audio ogg/opus');
    assert.strictEqual(res.webpBuffer.slice(0, 4).toString(), 'RIFF', 'salida webp');
    assert.strictEqual(res.webpBuffer.slice(8, 12).toString(), 'WEBP');
  } finally {
    for (const f of [vid, webp, anim, wav]) fs.rmSync(f, { force: true });
  }
});

test('.fus ANIMADA: conserva el movimiento (frames distintos en el tiempo)', async () => {
  ensureFfmpegOnPath();
  const { vid, webp } = await makeAnimatedWebp();
  const png = tmpFile('png');
  const comb = tmpFile('mp4');
  const f1 = tmpFile('png');
  const f2 = tmpFile('png');
  try {
    const { default: sharp } = await import('sharp');
    await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 0, g: 0, b: 255 } } })
      .png().toFile(png);

    const { durationSec } = await composeAnimated(webp, png, comb);
    const info = await probeInfo(comb);
    assert.strictEqual(info.width, 512, 'lienzo 512 de ancho');
    assert.strictEqual(info.height, 512, 'lienzo 512 de alto');
    assert.ok(durationSec >= 2.5, `duración ≈3 s (lado estático), fue ${durationSec}`);

    // LA PRUEBA DEL MOVIMIENTO: dos frames lejanos deben ser DISTINTOS
    await run(ffmpegPath, ['-y', '-ss', '0.2', '-i', comb, '-frames:v', '1', f1]);
    await run(ffmpegPath, ['-y', '-ss', '2.5', '-i', comb, '-frames:v', '1', f2]);
    const b1 = fs.readFileSync(f1);
    const b2 = fs.readFileSync(f2);
    assert.ok(!b1.equals(b2), 'frames a t=0.2 y t=2.5 DISTINTOS → el movimiento se conservó');
  } finally {
    for (const f of [vid, webp, png, comb, f1, f2]) fs.rmSync(f, { force: true });
  }
});

test('detección por CONTENIDO: isAnimatedFile distingue gif de fijo', async () => {
  const { vid, webp } = await makeAnimatedWebp();
  const png = tmpFile('png');
  try {
    assert.strictEqual(await isAnimatedFile(webp), true, 'webp ANIMADO → true (pages>1)');
    const { default: sharp } = await import('sharp');
    await sharp({ create: { width: 8, height: 8, channels: 3, background: '#ffffff' } }).png().toFile(png);
    assert.strictEqual(await isAnimatedFile(png), false, 'png fijo → false');
    assert.strictEqual(await isAnimatedFile(vid), false, 'mp4 → false (no es webp animado)');
  } finally {
    for (const f of [vid, webp, png]) fs.rmSync(f, { force: true });
  }
});

test('hasAudioStream: detecta pista de audio (el pre-vuelo que evita el crash de .ss)', async () => {
  ensureFfmpegOnPath();
  const conAudio = tmpFile('mp4');
  const mudo = tmpFile('mp4');
  const png = tmpFile('png');
  try {
    await run(ffmpegPath, [
      '-y', '-f', 'lavfi', '-i', 'testsrc=duration=0.5:size=64x64:rate=10',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.5',
      '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', conAudio,
    ]);
    await run(ffmpegPath, [
      '-y', '-f', 'lavfi', '-i', 'testsrc=duration=0.5:size=64x64:rate=10',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', mudo,
    ]);
    const { default: sharp } = await import('sharp');
    await sharp({ create: { width: 8, height: 8, channels: 3, background: '#ffffff' } }).png().toFile(png);

    assert.strictEqual(await hasAudioStream(conAudio), true, 'video CON audio → true');
    assert.strictEqual(await hasAudioStream(mudo), false, 'video MUDO → false (el caso del tester)');
    assert.strictEqual(await hasAudioStream(png), false, 'imagen → false');
  } finally {
    for (const f of [conAudio, mudo, png]) fs.rmSync(f, { force: true });
  }
});
