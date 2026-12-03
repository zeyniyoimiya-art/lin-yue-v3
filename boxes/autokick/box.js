// boxes/autokick/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';
import { groupSettings } from '../../core/store.js';
import { matchesAutoKick, normalizeNum, participantRole } from '../../lib/moderation.js';

async function onParticipantAdd({ sock, jid, participants }) {
  const gs = groupSettings(jid);
  const prefixes = gs.autokick;
  if (!Array.isArray(prefixes) || !prefixes.length) return;
  const meta = await sock.groupMetadata(jid).catch(() => null);
  if (!meta) return;
  const botRole = participantRole(meta, sock.user?.id);
  if (botRole !== 'admin' && botRole !== 'creator') return;
  const botNum = normalizeNum(sock.user?.id);
  for (const p of participants) {
    const num = normalizeNum(p);
    if (num === botNum) continue;
    if (!matchesAutoKick(num, prefixes)) continue;
    try {
      await sock.groupParticipantsUpdate(jid, [p], 'remove');
      console.log(`[caja:autokick][onParticipantAdd] +${num} expulsado (prefijos: ${prefixes.join(', ')})`);
    } catch (e) {
      console.error('[caja:autokick][onParticipantAdd]', e?.message || e);
    }
  }
}

export const box = {
  name: 'autokick',
  title: 'Auto-expulsión',
  description: '🤖 Auto-expulsa al entrar ciertos prefijos (ej. +51)',
  version: '0.12.1',
  commands,
  events: { onParticipantAdd },
};
