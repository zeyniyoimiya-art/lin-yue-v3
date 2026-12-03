// test/meenuu.test.js — el menú: se llama MEENUU y lista todo el árbol
import test from 'node:test';
import assert from 'node:assert';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBoxes, find } from '../core/registry.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
await loadBoxes(path.join(ROOT, 'boxes'));

function fakeCtx() {
  const replies = [];
  return {
    replies, args: [], text: '', msg: {}, jid: 'test@g.us', sock: {},
    reply: async (t) => { replies.push(t); return null; },
    react: async () => {},
  };
}

test('.meenuu existe y lista todos los comandos', async () => {
  const m = find('meenuu');
  assert.ok(m, 'find(meenuu)');
  const ctx = fakeCtx();
  await m.execute(ctx);
  const text = ctx.replies.join('\n');
  for (const s of ['𝓛𝓲𝓷 𝓨𝓾𝓮 𝓑𝓸𝓽', '⟦', '══', '├─', '└─', 'STICKERS', 'GRUPO', '.s', '.gris', '.sinfo', '.kick', '.ver', '.meenuu', 'Prefijos', '> ', '_[', '`', '~', '||']) {
    assert.ok(text.includes(s), `el menú debe mencionar "${s}"`);
  }
  assert.ok(!text.includes('undefined'), 'sin "undefined" en el texto');
});

test('NUNCA se registra "menu" (evita disparos accidentales con bare)', () => {
  assert.ok(!find('menu'), 'find("menu") debe ser null — el menú es .meenuu');
  assert.ok(!find('menú'), 'find("menú") debe ser null');
});
