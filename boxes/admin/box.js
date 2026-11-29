// boxes/admin/box.js — CAJITA #2: ADMINISTRACIÓN DE GRUPOS
// Además de comandos, se suscribe al evento onParticipantAdd del bot grande
// (arquitectura de cajas: el core solo despacha, la cajita decide).
import { commands } from './commands.js';
import { groupSettings } from '../../core/store.js';
import { matchesAutoKick, normalizeNum, participantRole } from './rules.js';

async function onParticipantAdd({ sock, jid, participants }) {
  const gs = groupSettings(jid);
  const prefixes = gs.autokick;
  if (!Array.isArray(prefixes) || !prefixes.length) return;

  const meta = await sock.groupMetadata(jid).catch(() => null);
  if (!meta) return;
  const botRole = participantRole(meta, sock.user?.id);
  if (botRole !== 'admin' && botRole !== 'creator') return; // sin permisos, no actúa

  const botNum = normalizeNum(sock.user?.id);
  for (const p of participants) {
    const num = normalizeNum(p);
    if (num === botNum) continue; // nunca al bot
    if (!matchesAutoKick(num, prefixes)) continue;
    try {
      await sock.groupParticipantsUpdate(jid, [p], 'remove');
      console.log(`[caja:admin][autokick] +${num} expulsado (prefijos: ${prefixes.join(', ')})`);
    } catch (e) {
      console.error('[caja:admin][autokick]', e?.message || e);
    }
  }
}

export const box = {
  name: 'admin',
  title: 'Administración',
  description: 'Expulsar, promover/degradar, staff y auto-expulsión de prefijos (+51)',
  version: '0.5.0',
  commands,
  events: { onParticipantAdd },
};
