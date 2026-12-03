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
  assert.ok(r.boxes >= 24, `esperaba ≥24 cajitas, llegó ${r.boxes}`);
  assert.ok(r.count >= 24, `esperaba ≥24 comandos, llegó ${r.count}`);
});

test('FASE 2: cada comando vive en SU propia cajita (24 cajitas)', () => {
  const names = ['s', 'sg', 'ss', 'tov', 'toimg', 'fus', 'dur', 'sc', 'saud', 'flip',
    'kick', 'promote', 'demote', 'admins', 'autokick', 'viewonce', 'meenuu',
    'espejov', 'girar', 'gris', 'negativo', 'marco', 'zoom', 'sinfo'];
  for (const n of names) {
    const b = boxes.get(n);
    assert.ok(b, `existe boxes.get("${n}")`);
    assert.strictEqual(b.count, 1, `${n} debe tener exactamente1 comando`);
  }
});

test('la cajita viewonce está registrada', () => {
  const b = boxes.get('viewonce');
  assert.ok(b, 'existe boxes.get("viewonce")');
  assert.strictEqual(b.count, 1, 'viewonce tiene 1 comando');
});

test('la cajita autokick guarda el evento de joins', () => {
  const b = boxes.get('autokick');
  assert.ok(b, 'existe boxes.get("autokick")');
  assert.strictEqual(typeof b.events?.onParticipantAdd, 'function', 'evento onParticipantAdd');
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
  assert.ok(find('kick'), 'kick de la caja admin');
  assert.strictEqual(find('expulsar'), find('kick'));
  assert.ok(find('promote'));
  assert.ok(find('demote'));
  assert.ok(find('admins'));
  assert.ok(find('autokick'));
  assert.ok(find('ver'), 'ver de la caja viewonce');
  assert.strictEqual(find('abrir'), find('ver'));
  assert.strictEqual(find('vo'), find('ver'));
  // 'extraer' lo tiene .saud (sacar audio) desde v0.4.0 — sin choques
  assert.strictEqual(find('extraer'), find('saud'));
});

test('CADA comando lleva su etiqueta de cajita', () => {
  assert.ok(commands.size > 0);
  for (const cmd of commands.values()) {
    assert.ok(boxes.has(cmd.box), `${cmd.name} → caja desconocida "${cmd.box}"`);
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
