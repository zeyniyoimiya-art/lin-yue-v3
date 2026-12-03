// test/textos.test.js — cajita textos: wrap/plan/render/animado + comandos st/tts
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { wrapText, planSticker, renderStickerPng, renderFrames, encodeAnimated } from '../boxes/textos/render.js';
import { loadBoxes, find } from '../core/registry.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'boxes');
await loadBoxes(DIR);

// ── wrapText ──
test('wrapText: respeta maxChars y une palabras', () => {
  const lines = wrapText('ella jura que vio todo', 10);
  for (const l of lines) assert.ok(l.length <= 10, `línea larga: "${l}"`);
  assert.strictEqual(lines.join(' '), 'ella jura que vio todo');
});

test('wrapText: palabra gigante se corta en duro', () => {
  const lines = wrapText('superhipermegapalabra', 8);
  assert.ok(lines.every((l) => l.length <= 8));
  assert.strictEqual(lines.join(''), 'superhipermegapalabra');
});

// ── planSticker ──
test('plan: corto → estático; largo (>90) → animado', () => {
  assert.strictEqual(planSticker('ella jura').animate, false);
  const long = 'lo di todo '.repeat(15).trim(); // >90 chars
  assert.strictEqual(planSticker(long).animate, true);
});

test('plan: un texto de300 chars cabe en512² (bloque ≤464px)', () => {
  const p = planSticker(('palabra ejemplo de envoltura larga ').repeat(9).slice(0, 300));
  assert.ok(p.lines.length * p.fontSize * 1.16 <= 464, `no cabe: ${p.lines.length}×${p.fontSize}`);
});

// ── render real (sharp + ffmpeg locales) ──
test('render estático: PNG→webp ≤512² y <500KB', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'st-'));
  try {
    const out = path.join(dir, 's.webp');
    const plan = planSticker('ella jura');
    const { renderStaticSticker } = await import('../boxes/textos/render.js');
    await renderStaticSticker(plan, out);
    const size = fs.statSync(out).size;
    assert.ok(size > 0 && size < 500_000, `tamaño raro: ${size}`);
    const { default: sharp } = await import('sharp');
    const meta = await sharp(out, { animated: true }).metadata();
    assert.ok(meta.width <= 512 && meta.height <= 512, `${meta.width}x${meta.height}`);
    assert.ok(!meta.pages || meta.pages === 1, 'el estático no debe tener frames');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('render animado: typewriter → webp con frames y ≤490KB', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sta-'));
  try {
    const out = path.join(dir, 'a.webp');
    const plan = planSticker('lo di todo lo di todo y que yo no sepa nada de esto porque si, y que conste que esto sigue sonando bastante largo como para animarse');
    assert.strictEqual(plan.animate, true);
    await renderFrames(plan, path.join(dir, 'fr'));
    const n = fs.readdirSync(path.join(dir, 'fr')).length;
    assert.ok(n >= 16 && n <= 64, `frames: ${n}`);
    await encodeAnimated(path.join(dir, 'fr'), out);
    const size = fs.statSync(out).size;
    assert.ok(size > 0 && size <= 490_000, `animado pesado: ${size}`);
    const { default: sharp } = await import('sharp');
    const meta = await sharp(out, { animated: true }).metadata();
    assert.ok((meta.pages || 1) > 1, 'debe ser animado (frames>1)');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ── registro ──
test('registro: .st y .tts (y alias texto/voz) libres y en su cajita', () => {
  const st = find('st');
  const tts = find('tts');
  assert.ok(st && st.name === 'st');
  assert.ok(find('texto') === st, 'alias texto');
  assert.ok(tts && tts.name === 'tts');
  assert.ok(find('voz') === tts, 'alias voz');
  assert.strictEqual(st.box || find('st').box, st.box); // metadatos ok
});

// ── comandos ──
function fakeCtx(msg, text) {
  const replies = [];
  const sent = [];
  const reacts = [];
  return {
    msg,
    text,
    args: text ? text.split(/\s+/) : [],
    replies,
    sent,
    reacts,
    jid: 'g@g.us',
    sock: { sendMessage: async (jid, payload) => { sent.push(payload); return { key: { id: 'X' } }; } },
    reply: async (t) => { replies.push(t); return null; },
    react: async (e) => { reacts.push(e); },
  };
}

const mkMsg = () => ({
  key: { remoteJid: 'g@g.us', id: 'C1' },
  message: { conversation: '.st' },
});

test('.st sin texto → usage', async () => {
  const st = find('st');
  const ctx = fakeCtx(mkMsg(), '');
  await st.execute(ctx);
  assert.ok(ctx.replies[0].includes('.st'));
  assert.strictEqual(ctx.sent.length, 0);
});

test('.st corto → envía sticker ESTÁTICO', async () => {
  const st = find('st');
  const ctx = fakeCtx(mkMsg(), 'ella jura');
  await st.execute(ctx);
  assert.strictEqual(ctx.sent.length, 1, JSON.stringify(ctx.replies));
  assert.ok(ctx.sent[0].sticker, 'payload.sticker');
  assert.ok(!ctx.sent[0].isAnimated);
  assert.ok(ctx.react !== undefined && ctx.reacts.includes('🗨️'));
});

test('.st largo → envía sticker ANIMADO', async () => {
  const st = find('st');
  const ctx = fakeCtx(mkMsg(), 'lo di todo lo di todo y que yo no sepa nada de esto porque si sigue');
  await st.execute(ctx);
  assert.strictEqual(ctx.sent.length, 1, JSON.stringify(ctx.replies));
  assert.ok(ctx.sent[0].sticker);
  assert.strictEqual(ctx.sent[0].isAnimated, true);
});

test('.tts sin texto → usage (sin red)', async () => {
  const tts = find('tts');
  const ctx = fakeCtx(mkMsg(), '');
  await tts.execute(ctx);
  assert.ok(ctx.replies[0].includes('.tts'));
  assert.strictEqual(ctx.sent.length, 0);
});

// ── tts helpers (sin red) ──
test('escapeSsml: escapa caracteres XML', async () => {
  const { escapeSsml } = await import('../lib/tts.js');
  assert.strictEqual(escapeSsml('a & b < c > d " e \' f'), 'a &amp; b &lt; c &gt; d &quot; e &apos; f');
});

test('mp3ToOgg: audio de0.3 s se RELLENA a ≥1 s (ptt mínimo)', async () => {
  const { mp3ToOgg } = await import('../lib/tts.js');
  const { run } = await import('../lib/media.js');
  const ffmpeg = (await import('ffmpeg-static')).default;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tts-'));
  try {
    const short = path.join(dir, 'short.mp3');
    await run(ffmpeg, ['-y', '-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono', '-t', '0.3', short]);
    const ogg = path.join(dir, 'out.ogg');
    const { secs } = await mp3ToOgg(short, ogg);
    assert.ok(secs >= 1.0, `duración ${secs} < 1 s`);
    assert.ok(fs.statSync(ogg).size > 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
