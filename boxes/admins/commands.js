// boxes/admins/commands.js — cajita de UN comando (Fase 2: aislamiento total)
import { config } from '../../config.js';
import { groupSettings, save } from '../../core/store.js';
import { normalizeNum, participantRole, modContext, targetOf, moderate, matchesAutoKick, parseAutokick, canModerate } from '../../lib/moderation.js';

export const commands = [
{
    name: 'admins',
    aliases: ['staff', 'listaadmins'],
    category: 'grupos',
    groupOnly: true,
    desc: '🛡️ Lista el dueño y los admins del grupo',
    usage: '.admins',
    async execute(ctx) {
      const meta = await ctx.sock.groupMetadata(ctx.jid).catch(() => null);
      if (!meta) return ctx.reply('❌ No pude leer la información del grupo.');
      const parts = meta.participants || [];
      const creator = parts.find((p) => p.admin === 'superadmin');
      const admins = parts.filter((p) => p.admin === 'admin');
      const line = (p) => `• @${normalizeNum(p.id)}`;
      const mentions = [creator, ...admins].filter(Boolean).map((p) => p.id);
      await ctx.reply({
        text: `🛡️ *Staff de «${meta.subject || 'grupo'}»*\n`
          + `👑 Dueño: ${creator ? line(creator) : '—'}\n`
          + (admins.length ? `*Admins (${admins.length}):*\n${admins.map(line).join('\n')}` : 'Sin admins extra'),
        mentions,
      });
    },
  },
];
