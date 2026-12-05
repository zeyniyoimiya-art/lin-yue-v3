// test/factoo.test.js — .factoo: dataset + registro + comando
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBoxes, find } from '../core/registry.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'boxes');
await loadBoxes(DIR);

const FACTOS = JSON.parse(
  fs.readFileSync(path.join(DIR, 'factoo', 'factos.json'), 'utf8'),
);

test('dataset: ≥200 factos, largos, sin repetir', () => {
  assert.ok(FACTOS.length >= 200, `solo ${FACTOS.length}`);
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9áéíóúñü]+/g, '');
  const seen = new Set();
  for (const t of FACTOS) {
    assert.strictEqual(typeof t, 'string');
    assert.ok(t.length >= 25, `corto: ${t}`);
    const n = norm(t);
    assert.ok(!seen.has(n), `duplicado: ${t}`);
    seen.add(n);
  }
});

test('registro: .factoo y alias facto/verdad en su cajita', () => {
  const f = find('factoo');
  assert.ok(f && f.name === 'factoo');
  assert.strictEqual(find('facto'), f);
  assert.strictEqual(find('verdad'), f);
});

test('comando: responde con 🔥 y la verdad en texto', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pool-'));
  const prev = process.env.POOLS_DIR;
  process.env.POOLS_DIR = dir;
  try {
    const f = find('factoo');
    const replies = [];
    const reacts = [];
    const ctx = {
      msg: { key: { remoteJid: 'g@g.us', id: 'C' }, message: { conversation: '.factoo' } },
      text: '', args: [], jid: 'g@g.us',
      sock: { sendMessage: async () => ({ key: {} }) },
      reply: async (t) => { replies.push(t); },
      react: async (e) => { reacts.push(e); },
    };
    await f.execute(ctx);
    assert.strictEqual(replies.length, 1);
    assert.ok(replies[0].startsWith('🔥'), replies[0]);
    assert.ok(replies[0].includes('Factoo'));
    assert.ok(reacts.includes('🔥'));
    // sin repetir también en el comando:2ª llamada ≠1ª
    await f.execute(ctx);
    assert.notStrictEqual(replies[0], replies[1]);
  } finally {
    if (prev === undefined) delete process.env.POOLS_DIR;
    else process.env.POOLS_DIR = prev;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
