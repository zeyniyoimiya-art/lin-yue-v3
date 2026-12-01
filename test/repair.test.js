// test/repair.test.js — repairAudio: el OGG extraído sale NORMALIZADO y audible
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import ffmpegPath from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';
import { run, tmpFile, ensureFfmpegOnPath, repairAudio } from '../lib/media.js';

function ffprobeInfo(file) {
  const bin = ffprobeStatic?.default?.path || ffprobeStatic?.path;
  return JSON.parse(execFileSync(bin, ['-v', 'error', '-show_streams', '-of', 'json', file], { encoding: 'utf8' })).streams;
}

function opusHeadRate(buf) {
  const i = buf.indexOf(Buffer.from('OpusHead'));
  return i >= 0 && i + 16 <= buf.length ? buf.readUInt32LE(i + 12) : null;
}

test('repairAudio: ogg crudo stereo 48k con metadatos → opus mono 24k normalizado', async () => {
  ensureFfmpegOnPath();
  const inOgg = tmpFile('ogg');
  const out = tmpFile('ogg');
  try {
    // fuente "sucia": stereo 48 kHz + metadatos (estilo audio viejo de red social)
    await run(ffmpegPath, ['-y',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
      '-metadata', 'title=raw', '-ac', '2', '-ar', '48000',
      '-c:a', 'libopus', inOgg]);
    await repairAudio(inOgg, out);
    const streams = ffprobeInfo(out);
    assert.strictEqual(streams.length, 1, '1 sola pista');
    assert.strictEqual(streams[0].codec_name, 'opus');
    assert.strictEqual(Number(streams[0].channels), 1, 'mono');
    assert.strictEqual(opusHeadRate(fs.readFileSync(out)), 24000, 'OpusHead 24 kHz');
    // duración conservada (~2 s)
    const info = ffprobeInfo(out)[0];
    const dur = Number(info.duration || 0);
    assert.ok(dur > 1.5 && dur < 2.6, `duración ${dur}`);
  } finally {
    fs.rmSync(inOgg, { force: true });
    fs.rmSync(out, { force: true });
  }
});

test('repairAudio: archivo corrupto → lanza (no devuelve basura silenciosa)', async () => {
  ensureFfmpegOnPath();
  const bad = tmpFile('ogg');
  const out = tmpFile('ogg');
  try {
    fs.writeFileSync(bad, Buffer.from('esto no es audio ni de cerca'));
    await assert.rejects(() => repairAudio(bad, out));
  } finally {
    fs.rmSync(bad, { force: true });
    fs.rmSync(out, { force: true });
  }
});
