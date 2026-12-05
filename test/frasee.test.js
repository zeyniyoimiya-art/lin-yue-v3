// test/frasee.test.js — .frasee: dataset + pool sin repetir + comando
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pickUnseen } from '../lib/pool.js';
import { loadBoxes, find } from '../core/registry.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'boxes');
await loadBoxes(DIR);

const FRASES = JSON.parse(
  fs.readFileSync(path.join(DIR, 'frasee', 'frases.json'), 'utf8'),
);

test('dataset: ≥500 frases, con autor, sin repetir', () => {
  assert.ok(FRASES.length >= 500, `solo ${FRASES.length}`);
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9áéíóúñü]+/g, '');
  const seen = new Set();
  for (const q of FRASES) {
    assert.ok(q.a && q.a.length > 2, 'autor');
    assert.ok(q.t.length >= 15, `corta: ${q.t}`);
    const n = norm(q.t);
    assert.ok(!seen.has(n), `duplicada: ${q.t}`);
    seen.add(n);
  }
});

test('pool:5 picks → todos distintos;6º → reinicio con aviso', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pool-'));
  const prev = process.env.POOLS_DIR;
  process.env.POOLS_DIR = dir;
  try {
    const items = ['a', 'b', 'c', 'd', 'e'].map((x) => ({ t: x }));
    const got = [];
    for (let i = 0; i < 5; i++) {
      const r = pickUnseen('t1', items);
      assert.strictEqual(r.reset, false, `pick ${i}`);
      got.push(r.item.t);
    }
    assert.strictEqual(new Set(got).size, 5, `repes: ${got}`);
    const last = pickUnseen('t1', items);
    assert.strictEqual(last.reset, true, '6º debe reiniciar');
    assert.ok(items.some((x) => x.t === last.item.t));
  } finally {
    if (prev === undefined) delete process.env.POOLS_DIR;
    else process.env.POOLS_DIR = prev;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('pool: el historial SOBREVIVE "reinicios" (disco)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pool-'));
  const prev = process.env.POOLS_DIR;
  process.env.POOLS_DIR = dir;
  try {
    const items = [{ t: 'x' }, { t: 'y' }];
    pickUnseen('t2', items); //1ª → alguna
    // "reinicio": nueva llamada, MISMO disco → la otra es la única fresca
    const r = pickUnseen('t2', items);
    assert.strictEqual(r.reset, false, 'quedaba1 fresca');
    const r2 = pickUnseen('t2', items);
    assert.strictEqual(r2.reset, true, 'agotado → reset');
  } finally {
    if (prev === undefined) delete process.env.POOLS_DIR;
    else process.env.POOLS_DIR = prev;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('registro: .frasee y alias frase/filosofo en su cajita', () => {
  const f = find('frasee');
  assert.ok(f && f.name === 'frasee');
  assert.strictEqual(find('frase'), f);
  assert.strictEqual(find('filosofo'), f);
});

test('comando: responde con autor + cita en formato WA', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pool-'));
  const prev = process.env.POOLS_DIR;
  process.env.POOLS_DIR = dir;
  try {
    const f = find('frasee');
    const replies = [];
    const reacts = [];
    const ctx = {
      msg: { key: { remoteJid: 'g@g.us', id: 'C' }, message: { conversation: '.frasee' } },
      text: '', args: [], jid: 'g@g.us',
      sock: { sendMessage: async () => ({ key: {} }) },
      reply: async (t) => { replies.push(t); },
      react: async (e) => { reacts.push(e); },
    };
    await f.execute(ctx);
    assert.strictEqual(replies.length, 1);
    assert.ok(replies[0].includes('🏛️'), replies[0]);
    assert.ok(/\*[^*]+\*/.test(replies[0]), 'autor en negrita');
    assert.ok(/«[^»]+»/.test(replies[0]), 'cita entrecomillada');
    assert.ok(reacts.includes('🏛️'));
  } finally {
    if (prev === undefined) delete process.env.POOLS_DIR;
    else process.env.POOLS_DIR = prev;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
