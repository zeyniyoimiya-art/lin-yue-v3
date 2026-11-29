// boxes/sticker/pending.test.js — lados pendientes de .sc (imagen/audio en mensajes separados)
import test from 'node:test';
import assert from 'node:assert';
import { setPending, takePending, clearPending } from './pending.js';
import { remember, getOriginal, clearStore } from '../../lib/msgstore.js';
import { unwrapMessage } from '../../lib/media.js';
import { pickSide } from './engine.js';

test('pending: entrega el lado una sola vez (consume)', () => {
  clearPending('j1');
  setPending('j1', 'image', { jid: 'j1', id: 'M1' });
  const got = takePending('j1', 'image');
  assert.deepStrictEqual(got, { jid: 'j1', id: 'M1' });
  assert.strictEqual(takePending('j1', 'image'), null); // ya consumido
  assert.strictEqual(takePending('j1', 'audio'), null); // el otro kind no existe
});

test('pending: expira a los 15 minutos', () => {
  clearPending('j2');
  setPending('j2', 'audio', { jid: 'j2', id: 'A1' }, Date.now() - 16 * 60 * 1000);
  assert.strictEqual(takePending('j2', 'audio'), null);
});

test('pending: caducado ya no se entrega', () => {
  clearPending('j3');
  setPending('j3', 'image', { jid: 'j3', id: 'X' }, Date.now() - 14 * 60 * 1000);
  assert.ok(takePending('j3', 'image')); // dentro del TTL aún
});

test('lado guardado + msgstore: se recupera el mensaje original', () => {
  clearStore();
  clearPending('j4');
  const msg = {
    key: { remoteJid: 'j4@s.whatsapp.net', id: 'ORIG' },
    message: { audioMessage: { url: 'https://mmg.whatsapp.net/x', mediaKey: 'K' } },
  };
  remember(msg);
  setPending('j4', 'audio', { jid: msg.key.remoteJid, id: 'ORIG' });
  const p = takePending('j4', 'audio');
  const stored = getOriginal(p.jid, p.id);
  assert.ok(stored, 'el original está en la caché');
  const pick = pickSide(unwrapMessage(stored.message), null, ['audioMessage']);
  assert.strictEqual(pick.key, 'audioMessage');
  assert.ok(pick.container.audioMessage.url, 'trae url para descargar');
});
