import test from 'node:test';
import assert from 'node:assert';
import { parseCommand, extractText } from '../core/router.js';

test('parseCommand: formato correcto', () => {
  assert.deepStrictEqual(
    parseCommand('.yt https://youtu.be/x'),
    { name: 'yt', args: ['https://youtu.be/x'], text: 'https://youtu.be/x' }
  );
  const p = parseCommand('.play one two');
  assert.strictEqual(p.name, 'play');
  assert.deepStrictEqual(p.args, ['one', 'two']);
  assert.strictEqual(p.text, 'one two');
});

test('parseCommand: ignora texto normal y vacíos', () => {
  assert.strictEqual(parseCommand('hola bro'), null);
  assert.strictEqual(parseCommand('.'), null);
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
