// test/filters.test.js — lote v0.10.0: girar · gris · negativo · marco · zoom · espejov · sinfo
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBoxes, find } from '../core/registry.js';
import { ensureFfmpegOnPath, tmpFile, run, toSticker } from '../lib/media.js';
import { vfFor as vfGirar } from '../boxes/girar/commands.js';
import { vfFor as vfMarco } from '../boxes/marco/commands.js';
import { vfFor as vfZoom } from '../boxes/zoom/commands.js';
import { probeInfo } from '../boxes/sinfo/commands.js';
import ffmpegPath from 'ffmpeg-static';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
await loadBoxes(path.join(ROOT, 'boxes'));

const NAMES = ['girar', 'gris', 'negativo', 'marco', 'zoom', 'espejov', 'sinfo'];

function fakeCtx(msg, args = []) {
  const replies = [];
  return {
    msg, args, text: args.join(' '), replies,
    jid: 'test@g.us', sock: {},
    reply: async (t) => { replies.push(t); return null; },
    react: async () => {},
  };
}

test('las7 cajitas nuevas existen con category stickers y alias', () => {
  for (const n of NAMES) {
    const c = find(n);
    assert.ok(c, `${n} existe`);
    assert.strictEqual(c.category, 'stickers', `${n} category`);
  }
  assert.strictEqual(find('rotate'), find('girar'));
  assert.strictEqual(find('bn'), find('gris'));
  assert.strictEqual(find('gray'), find('gris'));
  assert.strictEqual(find('invert'), find('negativo'));
  assert.strictEqual(find('border'), find('marco'));
  assert.strictEqual(find('zoomin'), find('zoom'));
  assert.strictEqual(find('vflip'), find('espejov'));
  assert.strictEqual(find('stinfo'), find('sinfo'));
});

test('sin medio → ayuda con su propio nombre', async () => {
  for (const n of NAMES) {
    const ctx = fakeCtx({ message: { conversation: 'hola' } });
    await find(n).execute(ctx);
    const msg = ctx.replies.join('\n');
    assert.match(msg, new RegExp(`\\.${n}`), `${n} ayuda menciona .${n}`);
  }
});

test('argumentos malos → uso, sin descargar nada', async () => {
  const cases = [['girar', ['abc']], ['marco', ['0']], ['marco', ['999']], ['zoom', ['0.5']], ['zoom', ['99']]];
  for (const [n, args] of cases) {
    const ctx = fakeCtx({ message: { conversation: 'x' } }, args);
    await find(n).execute(ctx);
    const msg = ctx.replies.join('\n');
    assert.match(msg, new RegExp(`\\.${n}`), `${n} con ${args} → uso`);
    assert.ok(msg.length > 10 && msg.length < 300, `${n} respuesta corta de uso`);
  }
});

test('vfFor: grados, píxeles y zoom válidos/inválidos', () => {
  // girar
  assert.strictEqual(vfGirar(['0']), 'null');
  assert.strictEqual(vfGirar(['360']), 'null');
  assert.ok(vfGirar(['90']).startsWith('rotate='));
  assert.ok(vfGirar(['-45']).startsWith('rotate='));
  assert.ok(vfGirar(['12,5']).startsWith('rotate='), 'coma decimal');
  assert.strictEqual(vfGirar(['abc']), null);
  assert.ok(vfGirar([]).startsWith('rotate='), 'defecto 90');
  // marco
  assert.ok(vfMarco(['30']).includes('pad=iw+60'));
  assert.ok(vfMarco(['30', 'negro']).includes('color=black'), 'color en español');
  assert.ok(vfMarco(['20', '#ff0000']).includes('color=0xff0000'), 'hex');
  assert.ok(vfMarco(['20', 'rojo']).includes('color=red'));
  assert.strictEqual(vfMarco(['0']), null);
  assert.strictEqual(vfMarco(['999']), null);
  // zoom
  assert.ok(vfZoom(['2']).startsWith('crop='));
  assert.ok(vfZoom([]).startsWith('crop='), 'defecto 1.5');
  assert.strictEqual(vfZoom(['0.5']), null);
  assert.strictEqual(vfZoom(['99']), null);
  assert.strictEqual(vfZoom(['x']), null);
});

test('toSticker aplica TODOS los vf (integración ffmpeg real)', async () => {
  ensureFfmpegOnPath();
  const { default: sharp } = await import('sharp');
  const png = tmpFile('png');
  const out = tmpFile('webp');
  await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 200, g: 50, b: 50 } } })
    .png().toFile(png);
  const vfs = [
    'hue=s=0', 'negate', 'vflip', 'null',
    vfGirar(['45']), vfMarco(['20', 'azul']), vfZoom(['2']),
  ];
  try {
    for (const vf of vfs) {
      await toSticker(png, out, { vf });
      const buf = fs.readFileSync(out);
      assert.strictEqual(buf.slice(0, 4).toString(), 'RIFF', `vf ${vf} → webp RIFF`);
      assert.strictEqual(buf.slice(8, 12).toString(), 'WEBP', `vf ${vf} → webp`);
      assert.ok(buf.length > 0, `vf ${vf} → no vacío`);
    }
  } finally {
    for (const f of [png, out]) fs.rmSync(f, { force: true });
  }
});

test('probeInfo: dimensiones, peso y duración reales', async () => {
  ensureFfmpegOnPath();
  const mp4 = tmpFile('mp4');
  try {
    await run(ffmpegPath, [
      '-y', '-f', 'lavfi', '-i', 'testsrc=duration=1:size=128x96:rate=10',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', mp4,
    ]);
    const info = await probeInfo(mp4);
    assert.strictEqual(info.width, 128, 'ancho');
    assert.strictEqual(info.height, 96, 'alto');
    assert.ok(info.duration > 0.5 && info.duration < 2, `duración≈1s, fue ${info.duration}`);
    assert.ok(info.bytes > 0, 'peso >0');
    assert.ok(info.codec, 'códec');
  } finally {
    fs.rmSync(mp4, { force: true });
  }
});
