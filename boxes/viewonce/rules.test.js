// boxes/viewonce/rules.test.js — detección de view-once y payloads de reenvío
import test from 'node:test';
import assert from 'node:assert';
import { isViewOnce, sendPayloadFor } from './rules.js';

const IMG = { imageMessage: { mediaKey: 'k', url: 'https://mmg/abc', viewOnce: true } };

test('isViewOnce: wrappers de una sola vista', () => {
  assert.strictEqual(isViewOnce({ viewOnceMessage: { message: IMG } }), true);
  assert.strictEqual(isViewOnce({ viewOnceMessageV2: { message: IMG } }), true);
  assert.strictEqual(isViewOnce({ viewOnceMessageV2Extension: { message: IMG } }), true);
  assert.strictEqual(isViewOnce({ viewOnceMessageExtension: { message: IMG } }), true);
});

test('isViewOnce: flag viewOnce directo en el medio', () => {
  assert.strictEqual(isViewOnce({ imageMessage: { viewOnce: true } }), true);
  assert.strictEqual(isViewOnce({ videoMessage: { viewOnce: true } }), true);
});

test('isViewOnce: medios normales y basura → false', () => {
  assert.strictEqual(isViewOnce({ imageMessage: { mediaKey: 'k' } }), false);
  assert.strictEqual(isViewOnce({ extendedTextMessage: { text: 'hola' } }), false);
  assert.strictEqual(isViewOnce(null), false);
  assert.strictEqual(isViewOnce(undefined), false);
});

test('sendPayloadFor: imagen con y sin caption (NUNCA lleva viewOnce)', () => {
  const b = Buffer.from('x');
  const withCap = sendPayloadFor('image', b, { caption: 'hola' });
  assert.strictEqual(withCap.image, b);
  assert.strictEqual(withCap.caption, 'hola');
  assert.strictEqual(withCap.viewOnce, undefined);
  const plain = sendPayloadFor('image', b, {});
  assert.strictEqual(plain.image, b);
  assert.strictEqual(plain.caption, undefined);
});

test('sendPayloadFor: video conserva mimetype/caption', () => {
  const b = Buffer.from('x');
  const p = sendPayloadFor('video', b, { mimetype: 'video/mp4', caption: 'c' });
  assert.strictEqual(p.video, b);
  assert.strictEqual(p.mimetype, 'video/mp4');
  assert.strictEqual(p.caption, 'c');
});

test('sendPayloadFor: audio NORMAL (ptt:false) con mimetype del original', () => {
  const b = Buffer.from('x');
  const p = sendPayloadFor('audio', b, { mimetype: 'audio/ogg; codecs=opus' });
  assert.strictEqual(p.audio, b);
  assert.strictEqual(p.ptt, false);
  assert.strictEqual(p.mimetype, 'audio/ogg; codecs=opus');
  // sin mimetype → default opus de WhatsApp
  const d = sendPayloadFor('audio', b, {});
  assert.strictEqual(d.mimetype, 'audio/ogg; codecs=opus');
});

test('sendPayloadFor: kind desconocido lanza error claro', () => {
  assert.throws(() => sendPayloadFor('sticker', Buffer.from('x'), {}), /kind no soportado/);
});
