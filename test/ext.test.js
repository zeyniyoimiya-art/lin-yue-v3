// test/ext.test.js — extensión real por tipo (fix de .flip "Conversion failed")
import test from 'node:test';
import assert from 'node:assert';
import { extForPick } from '../lib/sticker-engine.js';

test('extForPick: ffmpeg recibe la extensión REAL del contenido', () => {
  assert.strictEqual(extForPick('videoMessage'), 'mp4');
  assert.strictEqual(extForPick('stickerMessage'), 'webp');
  assert.strictEqual(extForPick('imageMessage'), 'jpg');
  assert.strictEqual(extForPick('audioMessage'), 'ogg');
  assert.strictEqual(extForPick('algoRaro'), 'bin');
});
