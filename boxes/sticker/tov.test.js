// test/tov.test.js — .tov: sticker → VIDEO (con audio si el sticker lo tiene)
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadBoxes, find } from '../../core/registry.js';
import { ensureFfmpegOnPath, tmpFile, run, toSticker, stickerToVideo, probeDuration } from '../../lib/media.js';
import ffmpegPath from 'ffmpeg-static';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
await loadBoxes(DIR);

const tov = find('tov');

function fakeCtx(msg) {
  const replies = [];
  return {
    msg,
    args: [],
    text: '',
    replies,
    jid: 'test@g.us',
    sock: {},
    reply: async (t) => { replies.push(t); return null; },
    react: async () => {},
  };
}

function streamsOf(file) {
  ensureFfmpegOnPath();
  const out = execFileSync('ffprobe', [
    '-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', file,
  ], { encoding: 'utf8' });
  return out.split('\n').map((x) => x.trim()).filter(Boolean);
}

test('tov: metadata y alias', () => {
  assert.ok(tov, '.tov existe');
  assert.strictEqual(tov.category, 'stickers');
  assert.match(tov.usage, /sticker/i);
  assert.strictEqual(find('tovid'), tov);
  assert.strictEqual(find('tovideo'), tov);
  assert.strictEqual(find('sv'), tov);
});

test('tov sin sticker → ayuda menciona .tov y audio', async () => {
  const ctx = fakeCtx({ message: { conversation: 'hola' } });
  await tov.execute(ctx);
  const msg = ctx.replies.join('\n');
  assert.match(msg, /\.tov/);
  assert.match(msg, /audio/i);
});

test('sticker SONORO → MP4 con pistas de video Y audio (integración real)', async () => {
  ensureFfmpegOnPath();
  const mp4in = tmpFile('mp4');
  const webp = tmpFile('webp');
  const ogg = tmpFile('ogg');
  const out = tmpFile('mp4');
  try {
    // video de 1 s con audio
    await run(ffmpegPath, [
      '-y',
      '-f', 'lavfi', '-i', 'testsrc=duration=1:size=128x128:rate=10',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1',
      '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
      mp4in,
    ]);
    const { createSoundSticker } = await import('../../vendor/wa-sound-sticker/media.js');
    const stk = await createSoundSticker({
      filePath: mp4in, useVideoAudio: true, fit: 'cover',
      maxDurationSec: 16, packName: 'x', publisher: 'y',
    });
    fs.writeFileSync(webp, stk.webpBuffer);
    fs.writeFileSync(ogg, stk.audioBuffer);

    const r = await stickerToVideo(webp, out, { audioPath: ogg });
    assert.ok(fs.existsSync(out), 'mp4 creado');
    const st = streamsOf(out);
    assert.ok(st.includes('video'), 'pista de video presente');
    assert.ok(st.includes('audio'), 'pista de audio presente');
    // dura lo mismo que el audio (~1 s)
    const dur = await probeDuration(out);
    assert.ok(dur > 0.6 && dur < 1.8, `duración ~1 s (dio ${dur})`);
    assert.ok(r.durationSec > 0.6 && r.durationSec < 1.8);

    // WA Web NO tolera edit lists (elst): el video salía 0:00 y ni sonaba
    const raw = fs.readFileSync(out);
    assert.ok(!raw.includes(Buffer.from('elst')), 'el output NO debe contener cajas elst');

    // timestamps desde 0 en ambas pistas (WA muestra 0:00 con offsets raros)
    const starts = JSON.parse(execFileSync('ffprobe', [
      '-v', 'error', '-show_entries', 'stream=start_time', '-of', 'json', out,
    ], { encoding: 'utf8' }));
    for (const s of starts.streams) {
      assert.ok(Math.abs(parseFloat(s.start_time)) < 0.05,
        `start_time≈0 (dio ${s.start_time})`);
    }
  } finally {
    for (const f of [mp4in, webp, ogg, out]) fs.rmSync(f, { force: true });
  }
});

test('sticker ANIMADO normal → MP4 sin audio', async () => {
  ensureFfmpegOnPath();
  const mp4in = tmpFile('mp4');
  const webp = tmpFile('webp');
  const out = tmpFile('mp4');
  try {
    await run(ffmpegPath, [
      '-y', '-f', 'lavfi', '-i', 'testsrc=duration=1:size=128x128:rate=10',
      '-pix_fmt', 'yuv420p', mp4in,
    ]);
    await toSticker(mp4in, webp, { animated: true });
    await stickerToVideo(webp, out, {});
    const st = streamsOf(out);
    assert.ok(st.includes('video'), 'video presente');
    assert.ok(!st.includes('audio'), 'sin audio');
    const dur = await probeDuration(out);
    assert.ok(dur > 0.3 && dur < 2.5, `duración razonable (dio ${dur})`);
  } finally {
    for (const f of [mp4in, webp, out]) fs.rmSync(f, { force: true });
  }
});

test('sticker ESTÁTICO → MP4 reproducible de 3 s', async () => {
  ensureFfmpegOnPath();
  const mp4in = tmpFile('mp4');
  const webp = tmpFile('webp');
  const out = tmpFile('mp4');
  try {
    await run(ffmpegPath, [
      '-y', '-f', 'lavfi', '-i', 'testsrc=duration=1:size=128x128:rate=10',
      '-pix_fmt', 'yuv420p', mp4in,
    ]);
    await toSticker(mp4in, webp, { animated: false });
    await stickerToVideo(webp, out, {});
    assert.ok(streamsOf(out).includes('video'));
    const dur = await probeDuration(out);
    assert.ok(Math.abs(dur - 3) < 0.4, `3 s exactos (dio ${dur})`);
  } finally {
    for (const f of [mp4in, webp, out]) fs.rmSync(f, { force: true });
  }
});

test('seconds ARRIBA del content → videoMessage.seconds en el proto de Baileys', async () => {
  // Regresión: seconds DENTRO de { video: {...} } se anida en uploadData.media
  // y prepareWAMessageMedia lo BORRA con media:undefined → seconds=null → WA 0:00
  const { generateWAMessageContent } = await import('baileys');
  const { execFileSync: execFf } = await import('node:child_process');
  const { ensureFfmpegOnPath: eff } = await import('../../lib/media.js');
  const ffp = (await import('ffmpeg-static')).default;
  eff();
  const mp4x = tmpFile('mp4');
  execFf(ffp, ['-y', '-f', 'lavfi', '-i', 'testsrc=duration=2:size=128x128:rate=15',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', mp4x], { stdio: 'ignore' });
  const up = async () => ({
    mediaUrl: Buffer.alloc(32), directPath: '/x',
    fileEncSha256: Buffer.alloc(32), fileSha256: Buffer.alloc(32),
    fileLength: 100n, mediaKey: Buffer.alloc(32),
  });
  // ✔ forma correcta (seconds arriba)
  const ok = await generateWAMessageContent(
    { video: { url: mp4x, mimetype: 'video/mp4' }, seconds: 10, caption: 'x' },
    { upload: up },
  );
  assert.equal(Number(ok.videoMessage.seconds), 10, 'seconds debe llegar al proto');
  assert.equal(ok.videoMessage.caption, 'x');
  // ✖ forma rota (seconds dentro) — documentado para no volver a "arreglarlo" mal
  const bad = await generateWAMessageContent(
    { video: { url: mp4x, seconds: 10, mimetype: 'video/mp4' }, caption: 'x' },
    { upload: up },
  );
  assert.ok(!bad.videoMessage.seconds,
    'seconds dentro de video NO llega (no usar esta forma)');
});
