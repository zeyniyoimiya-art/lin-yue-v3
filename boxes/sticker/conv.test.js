// boxes/sticker/conv.test.js — conversiones nuevas: pickSide, extractAudio,
// sc (imagen+audio → sound sticker) y flip (espejo)
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import ffmpegPath from 'ffmpeg-static';
import { tmpFile, run, extractAudio, toSticker, probeDuration } from '../../lib/media.js';
import { createSoundSticker } from '../../vendor/wa-sound-sticker/index.js';
import { pickSide } from './engine.js';

test('pickSide: elige adjunto (own) o citado (quoted)', () => {
  const own = { imageMessage: { url: 'x' } };
  const q = { audioMessage: { url: 'y' } };
  assert.strictEqual(pickSide(own, q, ['imageMessage']).side, 'own');
  assert.strictEqual(pickSide(own, q, ['audioMessage']).side, 'quoted');
  assert.strictEqual(pickSide(own, q, ['videoMessage']), null);
  assert.strictEqual(pickSide(null, null, ['imageMessage']), null);
  assert.strictEqual(pickSide(own, q, ['imageMessage', 'stickerMessage']).key, 'imageMessage');
});

async function makeVideoWithAudio() {
  const v = tmpFile('mp4');
  await run(ffmpegPath, [
    '-y', '-f', 'lavfi', '-i', 'testsrc2=duration=2:size=256x256:rate=15',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', v,
  ]);
  return v;
}

test('extractAudio: video+audio → Ogg/Opus con duración', async () => {
  const v = await makeVideoWithAudio();
  const ogg = tmpFile('ogg');
  try {
    await extractAudio(v, ogg);
    assert.ok(fs.statSync(ogg).size > 500, 'ogg muy pequeño');
    const d = await probeDuration(ogg);
    assert.ok(d > 1.5 && d < 2.6, `duración rara: ${d}`);
  } finally {
    fs.rmSync(v, { force: true });
    fs.rmSync(ogg, { force: true });
  }
});

test('extractAudio: archivo SIN pista de audio → lanza', async () => {
  const img = tmpFile('png');
  const ogg = tmpFile('ogg');
  try {
    await run(ffmpegPath, ['-y', '-f', 'lavfi', '-i', 'color=c=red:s=64x64:d=1', '-frames:v', '1', img]);
    await assert.rejects(() => extractAudio(img, ogg));
  } finally {
    fs.rmSync(img, { force: true });
    fs.rmSync(ogg, { force: true });
  }
});

test('sc core: createSoundSticker(imagen + audio) → WebP + Ogg', async () => {
  const img = tmpFile('png');
  const ogg = tmpFile('ogg');
  try {
    await run(ffmpegPath, ['-y', '-f', 'lavfi', '-i', 'testsrc2=size=256x256:duration=1', '-frames:v', '1', img]);
    await run(ffmpegPath, ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:a', 'libopus', ogg]);
    const r = await createSoundSticker({ filePath: img, audioPath: ogg });
    assert.ok(r.webpBuffer.length > 100, 'webp vacío');
    assert.ok(r.audioBuffer.length > 100, 'ogg vacío');
    assert.ok(r.audioSeconds > 0.5, `audioSeconds=${r.audioSeconds}`);
  } finally {
    fs.rmSync(img, { force: true });
    fs.rmSync(ogg, { force: true });
  }
});

test('flip: espejo con toSticker(vf hflip) → WebP ≤98 KB', async () => {
  const img = tmpFile('png');
  const out = tmpFile('webp');
  try {
    await run(ffmpegPath, ['-y', '-f', 'lavfi', '-i', 'testsrc2=size=128x128:duration=1', '-frames:v', '1', img]);
    await toSticker(img, out, { animated: false, vf: 'hflip' });
    const st = fs.statSync(out);
    assert.ok(st.size > 100 && st.size <= 98_000, `tamaño raro: ${st.size}`);
  } finally {
    fs.rmSync(img, { force: true });
    fs.rmSync(out, { force: true });
  }
});
