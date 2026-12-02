// boxes/sc/pending.test.js — lados pendientes de .sc (imagen/audio en mensajes separados)
// El pendiente guarda el CONTENIDO del medio DENTRO (los mensajes propios no
// siempre están en la caché de mensajes — por eso viaja el contenedor entero).
import test from 'node:test';
import assert from 'node:assert';
import { setPending, takePending, clearPending } from './pending.js';
import { pickSide, pickAudio } from '../../lib/sticker-engine.js';

const IMG = { imageMessage: { url: 'https://mmg.whatsapp.net/x', mediaKey: 'K' } };
const VOZ = { audioMessage: { url: 'https://mmg.whatsapp.net/y', mediaKey: 'J', mimetype: 'audio/ogg; codecs=opus' } };

test('pending: entrega el lado una sola vez (consume) con su contenido', () => {
  clearPending('j1');
  setPending('j1', 'image', { id: 'M1', container: IMG });
  const got = takePending('j1', 'image');
  assert.strictEqual(got.id, 'M1');
  assert.strictEqual(got.container.imageMessage.url, 'https://mmg.whatsapp.net/x');
  assert.strictEqual(takePending('j1', 'image'), null); // ya consumido
  assert.strictEqual(takePending('j1', 'audio'), null); // el otro kind no existe
});

test('pending: expira a los 15 minutos', () => {
  clearPending('j2');
  setPending('j2', 'audio', { id: 'A1', container: VOZ }, Date.now() - 16 * 60 * 1000);
  assert.strictEqual(takePending('j2', 'audio'), null);
});

test('pending: dentro del TTL todavía se entrega', () => {
  clearPending('j3');
  setPending('j3', 'image', { id: 'X', container: IMG }, Date.now() - 14 * 60 * 1000);
  assert.ok(takePending('j3', 'image'));
});

test('pending + engine: el contenedor guardado resuelve el pick sin caché extra', () => {
  clearPending('j4');
  setPending('j4', 'audio', { id: 'A9', container: VOZ });
  const p = takePending('j4', 'audio');
  const pick = pickAudio(p.container, null);
  assert.strictEqual(pick.key, 'audioMessage');
  assert.ok(pick.container.audioMessage.url);
  // e imagen guardada → pick de imagen
  setPending('j4', 'image', { id: 'I9', container: IMG });
  const p2 = takePending('j4', 'image');
  assert.strictEqual(pickSide(p2.container, null, ['imageMessage']).key, 'imageMessage');
});

test('pickAudio: acepta documentos de audio (.opus/.mp3…) y rechaza PDFs', () => {
  assert.strictEqual(pickAudio(null, null), null);
  assert.strictEqual(pickAudio({ audioMessage: {} }, null).key, 'audioMessage');
  const opus = { documentMessage: { mimetype: 'audio/ogg', fileName: 'notas.opus' } };
  assert.strictEqual(pickAudio(null, opus).side, 'quoted');
  const mp3 = { documentMessage: { mimetype: 'application/octet-stream', fileName: 'cancion.mp3' } };
  assert.strictEqual(pickAudio(mp3, null).key, 'documentMessage');
  const pdf = { documentMessage: { mimetype: 'application/pdf', fileName: 'tarea.pdf' } };
  assert.strictEqual(pickAudio(pdf, null), null);
});
