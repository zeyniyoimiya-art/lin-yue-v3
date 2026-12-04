// test/reconnect.test.js — tabla de decisión de cierre (auto re-login v0.13.0)
import test from 'node:test';
import assert from 'node:assert';
import { classifyClose, shouldStopFreshAuth, FRESH_AUTH_CODES } from '../lib/reconnect.js';

test('401/500/411 → fresh-auth (borrar auth + QR automático)', () => {
  for (const code of FRESH_AUTH_CODES) {
    const r = classifyClose(code);
    assert.strictEqual(r.action, 'fresh-auth', `código ${code}`);
  }
});

test('515 restartRequired → instant (reconectar ya, es normal tras escanear)', () => {
  const r = classifyClose(515);
  assert.strictEqual(r.action, 'instant');
  assert.ok(r.wait <= 1000, `espera ${r.wait}`);
});

test('440 connectionReplaced → backoff con aviso de instancia duplicada', () => {
  const r = classifyClose(440);
  assert.strictEqual(r.action, 'backoff');
  assert.ok(/instancia/i.test(r.warn || ''));
  assert.ok(r.wait >= 5000);
});

test('408/428/desconocido/null → backoff normal', () => {
  for (const code of [408, 428, 999, null, undefined]) {
    const r = classifyClose(code);
    assert.strictEqual(r.action, 'backoff', `código ${code}`);
  }
});

test('fresh-auth:3 limpiezas en10 min → frenar;2 → sigue', () => {
  let t = 1_000_000;
  const now = () => t;
  const history = [t - 60_000, t - 120_000]; //2 recientes
  assert.strictEqual(shouldStopFreshAuth(history, { now }), false);
  history.push(t - 180_000); //3ª
  assert.strictEqual(shouldStopFreshAuth(history, { now }), true);
});

test('fresh-auth: limpiezas VIEJAS (>10 min) no cuentan', () => {
  let t = 10_000_000;
  const now = () => t;
  const history = [t - 700_000, t - 800_000, t - 900_000]; // todas fuera de ventana
  assert.strictEqual(shouldStopFreshAuth(history, { now }), false);
});
