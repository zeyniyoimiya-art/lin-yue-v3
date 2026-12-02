// test/rules.test.js — reglas de moderación puras
import test from 'node:test';
import assert from 'node:assert';
import {
  normalizeNum,
  participantRole,
  canModerate,
  matchesAutoKick,
  parseAutokick,
} from '../lib/moderation.js';

const META = {
  participants: [
    { id: '59111111111:1@s.whatsapp.net', admin: 'superadmin' },
    { id: '59122222222@s.whatsapp.net', admin: 'admin' },
    { id: '51999888777:12@s.whatsapp.net', admin: null },
    { id: '59133333333@s.whatsapp.net', admin: null },
  ],
};

test('normalizeNum: limpia dominio y sufijo de dispositivo', () => {
  assert.strictEqual(normalizeNum('59111111111:12@s.whatsapp.net'), '59111111111');
  assert.strictEqual(normalizeNum('59122222222@s.whatsapp.net'), '59122222222');
  assert.strictEqual(normalizeNum(null), '');
});

test('participantRole: creator/admin/member/desconocido', () => {
  assert.strictEqual(participantRole(META, '59111111111@s.whatsapp.net'), 'creator');
  assert.strictEqual(participantRole(META, '59122222222@s.whatsapp.net'), 'admin');
  assert.strictEqual(participantRole(META, '51999888777:12@s.whatsapp.net'), 'member');
  assert.strictEqual(participantRole(META, '59199999999@s.whatsapp.net'), 'member');
  assert.strictEqual(participantRole(null, 'x'), 'member');
});

test('kick: sender debe ser admin, bot admin, y el target ni admin ni dueño', () => {
  const base = { action: 'kick', targetRole: 'member' };
  assert.strictEqual(canModerate({ ...base, senderRole: 'member', botRole: 'admin' }).ok, false);
  assert.strictEqual(canModerate({ ...base, senderRole: 'admin', botRole: 'member' }).ok, false);
  assert.strictEqual(canModerate({ ...base, senderRole: 'admin', botRole: 'admin' }).ok, true);
  assert.strictEqual(canModerate({ ...base, senderRole: 'member', botRole: 'admin', isOwner: true }).ok, true);
  assert.strictEqual(canModerate({ ...base, senderRole: 'admin', botRole: 'admin', targetRole: 'admin' }).ok, false);
  assert.strictEqual(canModerate({ ...base, senderRole: 'admin', botRole: 'admin', targetRole: 'creator' }).ok, false);
  assert.strictEqual(canModerate({ ...base, senderRole: 'admin', botRole: 'admin', targetIsSelf: true }).ok, false);
});

test('promote: solo miembros comunes; ya-admins devuelven motivo claro', () => {
  const base = { action: 'promote', senderRole: 'admin', botRole: 'admin' };
  assert.strictEqual(canModerate({ ...base, targetRole: 'member' }).ok, true);
  const already = canModerate({ ...base, targetRole: 'admin' });
  assert.strictEqual(already.ok, false);
  assert.match(already.reason, /Ya es admin/);
});

test('demote: admins comunes sí, al dueño no, a members no', () => {
  const base = { action: 'demote', senderRole: 'admin', botRole: 'admin' };
  assert.strictEqual(canModerate({ ...base, targetRole: 'admin' }).ok, true);
  assert.strictEqual(canModerate({ ...base, targetRole: 'creator' }).ok, false);
  assert.strictEqual(canModerate({ ...base, targetRole: 'member' }).ok, false);
});

test('matchesAutoKick: prefijos +51 / 51 / con y sin símbolo', () => {
  assert.strictEqual(matchesAutoKick('51999888777@s.whatsapp.net', ['51']), true);
  assert.strictEqual(matchesAutoKick('51999888777:12@s.whatsapp.net', ['+51']), true);
  assert.strictEqual(matchesAutoKick('59177102832@s.whatsapp.net', ['51']), false);
  assert.strictEqual(matchesAutoKick('59177102832@s.whatsapp.net', ['591', '51']), true);
  assert.strictEqual(matchesAutoKick('51999888777@s.whatsapp.net', []), false);
  assert.strictEqual(matchesAutoKick('51999888777@s.whatsapp.net', null), false);
});

test('parseAutokick: lista, añadir, quitar, off y ayuda', () => {
  assert.deepStrictEqual(parseAutokick(''), { op: 'list' });
  assert.deepStrictEqual(parseAutokick('off'), { op: 'off' });
  assert.deepStrictEqual(parseAutokick('apagar'), { op: 'off' });
  assert.deepStrictEqual(parseAutokick('+51'), { op: 'add', prefix: '51' });
  assert.deepStrictEqual(parseAutokick('51'), { op: 'add', prefix: '51' });
  assert.deepStrictEqual(parseAutokick('quitar +51'), { op: 'remove', prefix: '51' });
  assert.deepStrictEqual(parseAutokick('-591'), { op: 'remove', prefix: '591' });
  assert.deepStrictEqual(parseAutokick('hola'), { op: 'help' });
});
