// test/waversion.test.js — cadena de resolución de versión (anti-405)
import test from 'node:test';
import assert from 'node:assert';
import { resolveWaVersion } from '../lib/waversion.js';

test('la primera fuente buena gana y no toca las demás', async () => {
  let secondCalled = false;
  const v = await resolveWaVersion([
    async () => ({ version: [2, 3000, 999999999] }),
    async () => { secondCalled = true; return { version: [2, 3000, 1] }; },
  ]);
  assert.deepStrictEqual(v, [2, 3000, 999999999]);
  assert.strictEqual(secondCalled, false);
});

test('si la primera falla o da basura, pasa a la siguiente', async () => {
  const v = await resolveWaVersion([
    async () => { throw new Error('503'); },
    async () => ({ version: 'no-es-array' }),
    async () => ({ version: [2, 3000, 1043857760] }),
  ]);
  assert.deepStrictEqual(v, [2, 3000, 1043857760]);
});

test('timeout de la primera fuente → sigue con la siguiente', async () => {
  const v = await resolveWaVersion([
    () => new Promise(() => {}), // se cuelga para siempre
    async () => ({ version: [2, 3000, 42] }),
  ], { timeoutMs: 30 });
  assert.deepStrictEqual(v, [2, 3000, 42]);
});

test('si todo falla → lastKnown; sin lastKnown → null', async () => {
  const last = [2, 3000, 1043857760];
  const v1 = await resolveWaVersion([async () => { throw new Error('x'); }], { lastKnown: last });
  assert.deepStrictEqual(v1, last);
  const v2 = await resolveWaVersion([async () => { throw new Error('x'); }]);
  assert.strictEqual(v2, null);
  const v3 = await resolveWaVersion([]);
  assert.strictEqual(v3, null);
});

test('resolvers no-función o resultados inválidos se ignoran', async () => {
  const v = await resolveWaVersion([
    null,
    undefined,
    'no-fn',
    async () => ({ version: [2] }), // muy corta
    async () => ({ version: [2, 3000, NaN] }),
    async () => ({ version: [2, 3000, 77] }),
  ]);
  assert.deepStrictEqual(v, [2, 3000, 77]);
});

test('acepta también que el resolver devuelva el array directo', async () => {
  const v = await resolveWaVersion([async () => [2, 3000, 5]]);
  assert.deepStrictEqual(v, [2, 3000, 5]);
});
