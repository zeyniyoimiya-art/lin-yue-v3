// test/parse.test.js — preflejos: .ss #ss /ss ss SS (y la letra sola NO dispara)
import test from 'node:test';
import assert from 'node:assert';
import { parseCommand } from '../core/router.js';

test('preflejos: punto, almohadilla, barra y mayúsculas', () => {
  assert.strictEqual(parseCommand('.ss')?.name, 'ss');
  assert.strictEqual(parseCommand('#ss')?.name, 'ss');
  assert.strictEqual(parseCommand('/ss')?.name, 'ss');
  assert.strictEqual(parseCommand('SS')?.name, 'ss');
  assert.strictEqual(parseCommand('ss')?.name, 'ss');
  assert.strictEqual(parseCommand('.SS')?.name, 'ss');
  assert.strictEqual(parseCommand('  .Ss  ')?.name, 'ss');
  assert.strictEqual(parseCommand('.s')?.name, 's'); // con preflejo la letra sola SÍ vale
});

test('sin preflejo: arguments y comandos largos', () => {
  const p = parseCommand('autokick +51');
  assert.strictEqual(p.name, 'autokick');
  assert.deepStrictEqual(p.args, ['+51']);
  assert.strictEqual(p.bare, true);
});

test('letra sola sin preflejo NUNCA es comando (texto común)', () => {
  assert.strictEqual(parseCommand('s'), null);
  assert.strictEqual(parseCommand('S'), null);
  assert.strictEqual(parseCommand(' q '), null);
});

test('con preflejo: args completos', () => {
  const p = parseCommand('.autokick quitar +51');
  assert.strictEqual(p.name, 'autokick');
  assert.deepStrictEqual(p.args, ['quitar', '+51']);
  assert.strictEqual(p.bare, false);
});

test('texto normal parsea pero el router lo ignora si no existe el comando', () => {
  const p = parseCommand('hola mundo');
  assert.strictEqual(p.name, 'hola'); // existe como palabra; find('hola') → null → ignorado
  assert.strictEqual(parseCommand('') , null);
  assert.strictEqual(parseCommand('.'), null);
  assert.strictEqual(parseCommand('#'), null);
});
