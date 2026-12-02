// test/engine.test.js — matemática pura: duración por tamaño + rejilla de fusión
import test from 'node:test';
import assert from 'node:assert';
import {
  LIMITS,
  maxDurationForBudget,
  bitrateForDuration,
  planBySize,
  fusionLayout,
} from '../lib/sticker-engine.js';

test('duración máxima que cabe en 950 KB a 12 kbps ≈ 9.7 min', () => {
  const s = maxDurationForBudget(LIMITS.sound, { bitrate: 12_000 });
  assert.ok(s > 570 && s < 600, `salió ${s}`);
});

test('presupuesto o bitrate inválidos → 0', () => {
  assert.strictEqual(maxDurationForBudget(0), 0);
  assert.strictEqual(maxDurationForBudget(-5), 0);
  assert.strictEqual(maxDurationForBudget(950_000, { bitrate: 0 }), 0);
});

test('bitrate para 600 s ≈ 11.7 kbps (cae dentro del rango 8–48)', () => {
  const bps = bitrateForDuration(600, { budget: LIMITS.sound });
  assert.ok(bps >= 11_000 && bps <= 12_500, `bps=${bps}`);
});

test('bitrate con techo: clips cortos piden demasiado y se capa a 48 kbps', () => {
  assert.strictEqual(bitrateForDuration(10), 48_000);
  assert.strictEqual(bitrateForDuration(0), 8_000);
});

test('plan: archivo de 1000 s se recorta al tope (trim)', () => {
  const p = planBySize({ sourceSeconds: 1000 });
  assert.strictEqual(p.action, 'trim');
  assert.ok(p.duration > 570 && p.duration < 600);
  assert.ok(p.bitrate >= 8_000);
});

test('plan: archivo de 100 s cabe entero (full)', () => {
  const p = planBySize({ sourceSeconds: 100 });
  assert.strictEqual(p.action, 'full');
  assert.strictEqual(p.duration, 100);
});

test('fusión de 2 → dos franjas 512×256 apiladas', () => {
  const l = fusionLayout(2);
  assert.strictEqual(l.length, 2);
  assert.deepStrictEqual(l[0], { left: 0, top: 0, w: 512, h: 256 });
  assert.deepStrictEqual(l[1], { left: 0, top: 256, w: 512, h: 256 });
});

test('fusión de 4 → rejilla 2×2 de 256²', () => {
  const l = fusionLayout(4);
  assert.strictEqual(l.length, 4);
  assert.deepStrictEqual(l[3], { left: 256, top: 256, w: 256, h: 256 });
});

test('fusión fuera de rango lanza error claro', () => {
  assert.throws(() => fusionLayout(1), /2–4/);
  assert.throws(() => fusionLayout(5), /2–4/);
  assert.throws(() => fusionLayout(2.5), /2–4/);
});
