import test from 'node:test';
import assert from 'node:assert';
import { parseCommand, extractText } from '../core/router.js';

test('parseCommand: formato correcto', () => {
  assert.deepStrictEqual(
    parseCommand('.yt https://youtu.be/x'),
    { name: 'yt', args: ['https://youtu.be/x'], text: 'https://youtu.be/x', bare: false }
  );
  const p = parseCommand('.play one two');
  assert.strictEqual(p.name, 'play');
  assert.deepStrictEqual(p.args, ['one', 'two']);
  assert.strictEqual(p.text, 'one two');
  assert.strictEqual(p.bare, false);
});

test('parseCommand: vacíos → null; texto normal queda como bare (el router lo ignora si no hay comando)', () => {
  const p = parseCommand('hola bro');
  assert.strictEqual(p.name, 'hola'); // existe como palabra; find('hola') → null → ignorado
  assert.strictEqual(p.bare, true);
  assert.strictEqual(parseCommand('.'), null);
  assert.strictEqual(parseCommand('#'), null);
  assert.strictEqual(parseCommand(''), null);
  assert.strictEqual(parseCommand(null), null);
  assert.strictEqual(parseCommand(undefined), null);
});

test('parseCommand: normaliza mayúsculas', () => {
  assert.strictEqual(parseCommand('.MENU').name, 'menu');
  assert.strictEqual(parseCommand('.YaTa url').name, 'yata');
});

test('extractText: todos los tipos de mensaje', () => {
  assert.strictEqual(extractText({ message: { conversation: 'hola' } }), 'hola');
  assert.strictEqual(extractText({ message: { extendedTextMessage: { text: 'x' } } }), 'x');
  assert.strictEqual(extractText({ message: { imageMessage: { caption: 'cap' } } }), 'cap');
  assert.strictEqual(extractText({ message: { videoMessage: { caption: 'vid' } } }), 'vid');
  assert.strictEqual(extractText(null), '');
  assert.strictEqual(extractText({}), '');
});
