// boxes/autokick/commands.js — cajita de UN comando (Fase 2: aislamiento total)
import { config } from '../../config.js';
import { groupSettings, save } from '../../core/store.js';
import { normalizeNum, participantRole, modContext, targetOf, moderate, matchesAutoKick, parseAutokick, canModerate } from '../../lib/moderation.js';

export const commands = [
{
    name: 'autokick',
    aliases: ['expulsarauto', 'antinumeros', 'kickprefs'],
    category: 'grupos',
    groupOnly: true,
    desc: '🤖 Auto-expulsa al entrar ciertos prefijos (ej. +51)',
    usage: '.autokick +51 · quitar +51 · off · (sin nada = lista)',
    async execute(ctx) {
      const c = await modContext(ctx);
      if (!c) return;
      const senderOk = ctx.isOwner || c.senderRole === 'admin' || c.senderRole === 'creator';
      if (!senderOk) return ctx.reply('🔒 Solo los admins pueden configurar esto.');

      const gs = groupSettings(ctx.jid);
      gs.autokick ||= [];
      const botOk = c.botRole === 'admin' || c.botRole === 'creator';
      const warn = botOk ? '' : '\n⚠️ Yo NO soy admin: actívenme para que pueda expulsar.';
      const op = parseAutokick((ctx.args || []).join(' '));

      if (op.op === 'list') {
        const list = gs.autokick.length ? gs.autokick.map((p) => `+${p}`).join(', ') : '(ninguno)';
        return ctx.reply(
          `🤖 *Auto-expulsión*\nPrefijos: ${list}\n\nUso:\n`
          + `• *${config.prefix}autokick +51* — añadir prefijo\n`
          + `• *${config.prefix}autokick quitar +51* — quitar\n`
          + `• *${config.prefix}autokick off* — desactivar${warn}`,
        );
      }
      if (op.op === 'off') {
        gs.autokick = [];
        save();
        return ctx.reply(`🤖 Auto-expulsión *desactivada*.${warn}`);
      }
      if (op.op === 'help') {
        return ctx.reply(`Formato: *${config.prefix}autokick +51* · *quitar +51* · *off* · sin nada = lista`);
      }
      if (op.op === 'add') {
        if (gs.autokick.includes(op.prefix)) return ctx.reply(`Ya estaba: +${op.prefix} ✓`);
        gs.autokick.push(op.prefix);
        save();
        return ctx.reply(`🤖 Auto-expulsión activa: quien entre con *+${op.prefix}*, fuera de una 🔥${warn}`);
      }
      if (op.op === 'remove') {
        const before = gs.autokick.length;
        gs.autokick = gs.autokick.filter((p) => p !== op.prefix);
        save();
        if (gs.autokick.length === before) return ctx.reply(`No estaba +${op.prefix}`);
        const rest = gs.autokick.map((p) => `+${p}`).join(', ') || '(ninguno)';
        return ctx.reply(`✓ fuera +${op.prefix}. Quedan: ${rest}`);
      }
    },
  },
];
