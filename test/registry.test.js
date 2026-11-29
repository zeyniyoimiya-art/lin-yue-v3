// test/registry.test.js — el cargador de CAJITAS: carga limpia, etiquetas y alias
import test from 'node:test';
import assert from 'node:assert';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBoxes, find, boxes, commands } from '../core/registry.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BOXES = path.join(ROOT, 'boxes');

const r = await loadBoxes(BOXES);

test('las cajitas cargan sin errores', () => {
  assert.deepStrictEqual(r.errors, [], `errores: ${r.errors.join(' | ')}`);
  assert.ok(r.boxes >= 1, `esperaba ≥1 cajita, llegó ${r.boxes}`);
  assert.ok(r.count >= 7, `esperaba ≥7 comandos, llegó ${r.count}`);
});

test('la cajita sticker está registrada con su conteo', () => {
  const b = boxes.get('sticker');
  assert.ok(b, 'existe boxes.get("sticker")');
  assert.strictEqual(b.name, 'sticker');
  assert.ok(b.count >= 7, `sticker debería tener ≥7 comandos, tiene ${b.count}`);
});

test('comandos y alias resuelven', () => {
  assert.ok(find('s'), 'find(s)');
  assert.strictEqual(find('sticker'), find('s'));
  assert.ok(find('sg'));
  assert.ok(find('ss'));
  assert.ok(find('tov'));
  assert.strictEqual(find('sv'), find('tov'));
  assert.strictEqual(find('tovid'), find('tov'));
  assert.ok(find('fus'), 'comando de fusión');
  assert.ok(find('fusionar'), 'alias de fusión');
  assert.ok(find('dur'), 'comando de duración por tamaño');
});

test('CADA comando lleva su etiqueta de cajita', () => {
  assert.ok(commands.size > 0);
  for (const cmd of commands.values()) {
    assert.strictEqual(cmd.box, 'sticker', `${cmd.name} debe estar etiquetado como sticker`);
    assert.strictEqual(typeof cmd.execute, 'function');
    assert.ok(cmd.desc || cmd.usage, `${cmd.name} debería tener desc o usage`);
  }
});

test('directorio inexistente → error legible sin crashear', async () => {
  const bad = await loadBoxes(path.join(ROOT, 'no-existe'));
  assert.ok(bad.errors.length > 0, 'debe reportar errores');
  assert.strictEqual(bad.boxes, 0);
  // restaurar el estado para cualquier test posterior
  await loadBoxes(BOXES);
});
