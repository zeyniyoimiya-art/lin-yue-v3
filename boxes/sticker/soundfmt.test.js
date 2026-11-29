// boxes/sticker/soundfmt.test.js — el OGG del sound sticker debe salir
// NORMALIZADO: opus mono 24 kHz, UNA sola pista, sin metadatos.
// Si no sale así, WhatsApp muestra "No se pudo reproducir el sonido del sticker"
// (bug documentado: audios de redes sociales/Telegram con PTS raros o cover art).
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import ffmpegPath from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';
import { tmpFile, run, ensureFfmpegOnPath, probeDuration } from '../../lib/media.js';
import { transcodeToWhatsAppOpus, createSoundSticker } from '../../vendor/wa-sound-sticker/index.js';

function ffprobeInfo(file) {
  const bin = ffprobeStatic?.default?.path || ffprobeStatic?.path;
  const out = execFileSync(bin, ['-v', 'error', '-show_streams', '-of', 'json', file], { encoding: 'utf8' });
  return JSON.parse(out).streams;
}

/** Tasa ORIGINAL que declara el header OpusHead (ffprobe siempre muestra 48k:
 *  es la tasa interna del decoder, no la con la que se codificó). */
function opusHeadInputRate(buf) {
  const i = buf.indexOf(Buffer.from('OpusHead'));
  if (i < 0 || i + 16 > buf.length) return null;
  return buf.readUInt32LE(i + 12);
}

function assertNormalizedOpus(oggPath, label) {
  const streams = ffprobeInfo(oggPath);
  const audio = streams.filter(s => s.codec_type === 'audio');
  assert.strictEqual(streams.length, 1, `${label}: pistas extra → ${streams.map(s => s.codec_name).join(',')}`);
  assert.strictEqual(audio[0].codec_name, 'opus', label);
  assert.strictEqual(Number(audio[0].channels), 1, `${label}: channels=${audio[0].channels}`);
  const rate = opusHeadInputRate(fs.readFileSync(oggPath));
  assert.strictEqual(rate, 24000, `${label}: OpusHead inputRate=${rate}`);
}

test('transcodeToWhatsAppOpus: de video social (aac stereo+metadatos) a OGG normalizado', () => {
  ensureFfmpegOnPath();
  const mp4 = tmpFile('mp4');
  const ogg = tmpFile('ogg');
  try {
    // entrada "de red social": aac stereo 48 kHz, metadatos, pista de video
    execFileSync(ffmpegPath, ['-y',
      '-f', 'lavfi', '-i', 'testsrc2=duration=2:size=128x128:rate=15',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
      '-metadata', 'title=clip de prueba',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-ac', '2', '-ar', '48000', '-shortest', mp4], { stdio: 'pipe' });
    const r = transcodeToWhatsAppOpus(mp4, { maxDurationSec: 10 });
    assert.ok(r.oggBuffer.length > 500, 'ogg muy pequeño');
    fs.writeFileSync(ogg, r.oggBuffer);
    assertNormalizedOpus(ogg, 'transcode');
    assert.ok(r.durationSec > 1.5 && r.durationSec < 2.6, `duración ${r.durationSec}`);
    assert.ok(r.soundSha256, 'falta soundSha256');
  } finally {
    fs.rmSync(mp4, { force: true });
    fs.rmSync(ogg, { force: true });
  }
});

test('createSoundSticker(useVideoAudio): el ogg EMBEBIDO también sale normalizado', async () => {
  ensureFfmpegOnPath();
  const mp4 = tmpFile('mp4');
  const ogg = tmpFile('ogg');
  try {
    await run(ffmpegPath, ['-y',
      '-f', 'lavfi', '-i', 'testsrc2=duration=2:size=128x128:rate=15',
      '-f', 'lavfi', '-i', 'sine=frequency=330:duration=2',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-ac', '2', '-ar', '44100', '-shortest', mp4]);
    const r = await createSoundSticker({ filePath: mp4, useVideoAudio: true, maxDurationSec: 10 });
    assert.ok(r.audioBuffer.length > 500, 'audioBuffer vacío');
    fs.writeFileSync(ogg, r.audioBuffer);
    assertNormalizedOpus(ogg, 'embebido');
    const d = await probeDuration(ogg);
    assert.ok(d > 1.5 && d < 2.6, `duración ${d}`);
  } finally {
    fs.rmSync(mp4, { force: true });
    fs.rmSync(ogg, { force: true });
  }
});
