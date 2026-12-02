// test/saud.test.js — .saud debe encontrar el audio del sticker
// aunque el citado venga envuelto (audioStickerMessage) o recortado (sin urls).
import test from 'node:test';
import assert from 'node:assert';
import { pickSoundSticker } from '../lib/sticker-engine.js';

const FULL_AUDIO = {
  mediaKey: 'a', url: 'https://mmg.example/audio', mimetype: 'audio/ogg; codecs=opus', seconds: 3,
};

/** Forma REAL en que llega/cita WhatsApp un sound sticker (decode del campo 134). */
const WRAPPED = {
  audioStickerMessage: {
    message: {
      stickerMessage: { mediaKey: 's', url: 'https://mmg.example/stk', audioMessage: FULL_AUDIO },
    },
  },
};

const SILENT = { stickerMessage: { mediaKey: 's', url: 'https://mmg.example/stk' } };

test('sticker con sonido CITADO (audioStickerMessage) → fuente directa', () => {
  const { info, source } = pickSoundSticker(WRAPPED, null);
  assert.ok(info?.hasAudio, 'debe detectar el audio');
  assert.strictEqual(info.audioSeconds ?? info.audioMessage?.seconds, 3);
  assert.strictEqual(source, WRAPPED);
});

test('sticker con sonido como stickerMessage directo con audio anidado', () => {
  const direct = { stickerMessage: { mediaKey: 's', url: 'u', audioMessage: FULL_AUDIO } };
  const { info, source } = pickSoundSticker(direct, null);
  assert.ok(info?.hasAudio);
  assert.strictEqual(source, direct);
});

test('citado RECORTADO (audio sin url) → cae al original cacheado', () => {
  const stripped = {
    stickerMessage: { mediaKey: 's', url: 'https://mmg.example/stk', audioMessage: { mediaKey: 'a', mimetype: 'audio/ogg', seconds: 2 } },
  };
  const original = { key: { id: 'ABC123', remoteJid: 'g@g.us' }, message: WRAPPED };
  const { info, source } = pickSoundSticker(stripped, original);
  assert.ok(info?.hasAudio, 'el original sí trae url');
  assert.strictEqual(source.key.id, 'ABC123');
  assert.strictEqual(source.message, WRAPPED);
});

test('sticker SIN sonido → info sin audio y source null', () => {
  const { info, source } = pickSoundSticker(SILENT, null);
  assert.ok(info, 'sí es un sticker');
  assert.strictEqual(info.hasAudio, false);
  assert.strictEqual(source, null);
});

test('imagen u otros → sin sticker, source null', () => {
  const r1 = pickSoundSticker({ imageMessage: { mediaKey: 'i' } }, null);
  assert.strictEqual(r1.info, null);
  assert.strictEqual(r1.source, null);
  const r2 = pickSoundSticker(null, null);
  assert.strictEqual(r2.info, null);
  assert.strictEqual(r2.source, null);
});

test('citado recortado Y original ausente → source null con info del citado', () => {
  const stripped = { stickerMessage: { mediaKey: 's', url: 'u', audioMessage: { mediaKey: 'a' } } };
  const { info, source } = pickSoundSticker(stripped, null);
  assert.ok(info?.audioMessage, 'sabe que traía audio…');
  assert.strictEqual(info.hasAudio, false, '…pero no hay enlace descargable');
  assert.strictEqual(source, null);
});
