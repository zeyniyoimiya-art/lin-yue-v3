// test/viewonce.test.js — .ver v0.12.1: snapshot al llegar + texto view-once
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyViewOnce } from '../lib/media.js';
import { saveVo, getVo, clearVo, setVoDir, clearStore, remember } from '../lib/msgstore.js';
import { loadBoxes, find } from '../core/registry.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'boxes');
await loadBoxes(DIR);

const ver = find('ver');

// ── classifyViewOnce ──
test('classify: wrapper viewOnceMessage con imagen → {kind:image, meta}', () => {
  const meta = { url: 'https://x/1', directPath: '/p/1', mimetype: 'image/jpeg' };
  const r = classifyViewOnce({ viewOnceMessage: { message: { imageMessage: meta } } });
  assert.strictEqual(r?.kind, 'image');
  assert.strictEqual(r.meta, meta);
});

test('classify: flag viewOnce sin wrapper → imagen', () => {
  const r = classifyViewOnce({ videoMessage: { url: 'u', viewOnce: true } });
  assert.strictEqual(r?.kind, 'video');
});

test('classify: ephemeral → viewOnce (cadena) → detectada', () => {
  const r = classifyViewOnce({
    ephemeralMessage: { message: { viewOnceMessageV2: { message: { audioMessage: { url: 'u', viewOnce: true } } } } },
  });
  assert.strictEqual(r?.kind, 'audio');
});

test('classify: TEXTO view-once (WA nov2026) → {kind:text, text}', () => {
  const r = classifyViewOnce({ viewOnceMessage: { message: { conversation: 'clave123' } } });
  assert.deepStrictEqual(r, { kind: 'text', text: 'clave123' });
});

test('classify: mensajes normales → null', () => {
  assert.strictEqual(classifyViewOnce({ conversation: 'hola' }), null);
  assert.strictEqual(classifyViewOnce({ imageMessage: { url: 'u' } }), null); // sin flag/wrapper
  assert.strictEqual(classifyViewOnce(null), null);
});

// ── isViewOnce (rules) para texto ──
test('isViewOnce: wrapper de texto → true; texto normal → false', async () => {
  const { isViewOnce } = await import('../boxes/viewonce/rules.js');
  assert.strictEqual(isViewOnce({ viewOnceMessage: { message: { conversation: 'x' } } }), true);
  assert.strictEqual(isViewOnce({ conversation: 'x' }), false);
});

// ── msgstore: copias memoria + disco (sobrevive "reinicio") ──
test('saveVo/getVo roundtrip en memoria; jid distinto → null', () => {
  clearVo();
  saveVo('g@g.us', 'ID1', { kind: 'image', buf: Buffer.from('PNG'), mimetype: 'image/png' });
  const hit = getVo('g@g.us', 'ID1');
  assert.strictEqual(hit.kind, 'image');
  assert.ok(Buffer.compare(hit.buf, Buffer.from('PNG')) === 0);
  assert.strictEqual(getVo('otro@g.us', 'ID1'), null);
});

test('saveVo en disco → clearVo (reinicio) → getVo lo recarga', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vo-'));
  try {
    setVoDir(dir);
    clearVo();
    saveVo('g@g.us', 'ID2', { kind: 'text', text: 'secreto' });
    clearVo(); // simulamos reinicio del proceso (memoria vacía, disco intacto)
    const hit = getVo('g@g.us', 'ID2');
    assert.strictEqual(hit?.text, 'secreto');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ── execute: sirve la copia sin tocar la red ──
function fakeCtx(msg) {
  const replies = [];
  const sent = [];
  return {
    msg,
    args: [],
    text: '',
    replies,
    sent,
    jid: 'g@g.us',
    sock: { sendMessage: async (jid, payload) => { sent.push({ jid, payload }); return { key: {} }; } },
    reply: async (t) => { replies.push(t); return null; },
    react: async () => {},
  };
}

const mkMsg = (quoted, sid = 'VO1') => ({
  key: { remoteJid: 'g@g.us', id: 'CMD1' },
  message: {
    extendedTextMessage: {
      text: '.ver',
      contextInfo: { quotedMessage: quoted, stanzaId: sid },
    },
  },
});

test('.ver TEXTO: copia en data/vo → la responde sin red', async () => {
  clearVo();
  saveVo('g@g.us', 'VO1', { kind: 'text', text: 'mi clave es42' });
  const ctx = fakeCtx(mkMsg({ viewOnceMessage: { message: { conversation: '' } } }));
  await ver.execute(ctx);
  assert.ok(ctx.replies.some((r) => r.includes('mi clave es42')), `replies: ${JSON.stringify(ctx.replies)}`);
  assert.strictEqual(ctx.sent.length, 0); // jamás toca la red
});

test('.ver MEDIA: copia con bytes → reenvía NORMAL (sin viewOnce)', async () => {
  clearVo();
  saveVo('g@g.us', 'VO2', { kind: 'image', buf: Buffer.from('PNGDATA'), mimetype: 'image/png', caption: 'hola' });
  const ctx = fakeCtx(
    mkMsg({ viewOnceMessage: { message: { imageMessage: { viewOnce: true } } } }, 'VO2'),
  );
  await ver.execute(ctx);
  assert.strictEqual(ctx.sent.length, 1);
  const payload = ctx.sent[0].payload;
  assert.ok(payload.image, 'payload debe llevar image');
  assert.strictEqual(payload.caption, 'hola');
  assert.strictEqual(payload.viewOnce, undefined); // se reenvía NORMAL para todos
});

test('.ver sin copia ni enlace → error CLARO (lo pinta el router)', async () => {
  clearVo();
  const ctx = fakeCtx(
    mkMsg({ viewOnceMessage: { message: { imageMessage: { viewOnce: true } } } }, 'VO-NADA'),
  );
  // sin url en el citado, store vacío y sin copia → rechaza con el mensaje
  // instructivo que el router muestra como "Falló la caja viewonce…"
  await assert.rejects(() => ver.execute(ctx), /SIN enlace de descarga/);
});
