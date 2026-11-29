// test/msgstore.test.js — caché de originales + resolución de fuente de media
// (el citado de WhatsApp viene SIN url/directPath; el original vive en el store)
import test from 'node:test';
import assert from 'node:assert';
import { remember, getOriginal, clearStore } from '../lib/msgstore.js';
import { resolveMediaSource, quotedMessage } from '../lib/media.js';

const JID = '12345@s.whatsapp.net';

function origVideo(id, { withUrl = true } = {}) {
  return {
    key: { remoteJid: JID, id },
    message: {
      videoMessage: {
        mimetype: 'video/mp4',
        mediaKey: 'AAA',
        ...(withUrl ? { url: 'https://mmg.whatsapp.net/abc', directPath: '/v/abc' } : {}),
      },
    },
  };
}

function replyTo(id, { stripped = false } = {}) {
  return {
    key: { remoteJid: JID, id: 'REPLY1' },
    message: {
      extendedTextMessage: {
        text: '.ss',
        contextInfo: {
          stanzaId: id,
          quotedMessage: {
            videoMessage: {
              mimetype: 'video/mp4',
              mediaKey: 'AAA',
              ...(stripped ? {} : { url: 'https://mmg.whatsapp.net/abc', directPath: '/v/abc' }),
            },
          },
        },
      },
    },
  };
}

test('store: roundtrip remember/getOriginal', () => {
  clearStore();
  const m = origVideo('M1');
  remember(m);
  assert.strictEqual(getOriginal(JID, 'M1'), m);
  assert.strictEqual(getOriginal(JID, 'NOPE'), null);
  assert.strictEqual(getOriginal('otro@x', 'M1'), null);
});

test('store: LRU con tope (no crece sin límite)', () => {
  clearStore();
  for (let i = 0; i < 700; i++) remember(origVideo(`ID${i}`));
  assert.strictEqual(getOriginal(JID, 'ID0'), null); // el más viejo salió
  assert.ok(getOriginal(JID, 'ID699')); // el nuevo sigue
  clearStore();
});

test('resolve: citado CON enlace → se usa el citado', () => {
  clearStore();
  const r = resolveMediaSource(replyTo('X'));
  assert.strictEqual(r.origin, 'quoted');
  assert.strictEqual(r.kind, 'video');
  assert.ok(r.hasUrl);
});

test('resolve: citado SIN enlace + original en store → fallback al store', () => {
  clearStore();
  remember(origVideo('ORIG1'));
  const r = resolveMediaSource(replyTo('ORIG1', { stripped: true }));
  assert.strictEqual(r.origin, 'store');
  assert.strictEqual(r.kind, 'video');
  assert.ok(r.hasUrl);
});

test('resolve: citado SIN enlace y SIN store → error claro en español', () => {
  clearStore();
  assert.throws(
    () => resolveMediaSource(replyTo('PERDIDO', { stripped: true })),
    /SIN enlace/,
  );
});

test('resolve: mensaje propio con media → own', () => {
  clearStore();
  const msg = origVideo('PROP1');
  msg.message.imageMessage = undefined;
  const r = resolveMediaSource({
    key: { remoteJid: JID, id: 'C1' },
    message: { imageMessage: { url: 'https://mmg.whatsapp.net/i', mediaKey: 'K' } },
  });
  assert.strictEqual(r.origin, 'own');
  assert.strictEqual(r.kind, 'image');
});

test('resolve: sin media en ninguna parte → null (el comando pide ayuda)', () => {
  clearStore();
  const r = resolveMediaSource({
    key: { remoteJid: JID, id: 'T1' },
    message: { extendedTextMessage: { text: '.ss' } },
  });
  assert.strictEqual(r, null);
});

test('quotedMessage sigue funcionando igual (compat comandos)', () => {
  clearStore();
  const q = quotedMessage(replyTo('X'));
  assert.ok(q?.videoMessage);
  assert.strictEqual(quotedMessage({ message: { conversation: 'hola' } }), null);
});
