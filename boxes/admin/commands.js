// boxes/admin/commands.js — CAJITA #2: administración de grupos
import { config } from '../../config.js';
import { groupSettings, save } from '../../core/store.js';
import { contextInfoOf } from '../../lib/media.js';
import { withRetry } from '../../lib/retry.js';
import {
  normalizeNum,
  participantRole,
  canModerate,
  matchesAutoKick,
  parseAutokick,
} from './rules.js';

/** Metadata del grupo + roles de bot y sender (null si falla). */
async function modContext(ctx) {
  const meta = await ctx.sock.groupMetadata(ctx.jid).catch(() => null);
  if (!meta) {
    await ctx.reply('❌ No pude leer la información del grupo.');
    return null;
  }
  return {
    meta,
    botRole: participantRole(meta, ctx.sock.user?.id),
    senderRole: participantRole(meta, ctx.sender),
  };
}

/** Destino: respuesta al mensaje del usuario o la primera mención. */
function targetOf(ctx) {
  const ec = contextInfoOf(ctx.msg);
  return ec?.participant || ec?.mentionedJid?.[0] || null;
}

const NO_TARGET = (ctx, cmd) =>
  ctx.reply(`👤 *${config.prefix}${cmd}*\nResponde al mensaje del usuario o mándalo mencionando:\n*${config.prefix}${cmd} @alguien*`);

/** Flujo común de moderación: destino → permisos → acción → confirmación. */
async function moderate(ctx, { action, cmd, verb, done }) {
  const target = targetOf(ctx);
  if (!target) return NO_TARGET(ctx, cmd);

  const c = await modContext(ctx);
  if (!c) return;

  const check = canModerate({
    action,
    isOwner: ctx.isOwner,
    senderRole: c.senderRole,
    botRole: c.botRole,
    targetRole: participantRole(c.meta, target),
    targetIsSelf: normalizeNum(target) === normalizeNum(ctx.sock.user?.id),
  });
  if (!check.ok) return ctx.reply(check.reason);

  await ctx.react('⏳');
  await withRetry(() => ctx.sock.groupParticipantsUpdate(ctx.jid, [target], verb), { label: action });
  await ctx.reply(done);
  await ctx.react('✅');
}

export const commands = [
  {
    name: 'kick',
    aliases: ['expulsar', 'ban', 'sacar'],
    category: 'grupos',
    groupOnly: true,
    desc: '🚪 Expulsa a un miembro del grupo',
    usage: '.kick @usuario · o responde a su mensaje con .kick',
    execute: (ctx) => moderate(ctx, {
      action: 'kick', cmd: 'kick', verb: 'remove', done: '🚪 Expulsado ✓',
    }),
  },
  {
    name: 'promote',
    aliases: ['promover', 'haceradmin'],
    category: 'grupos',
    groupOnly: true,
    desc: '🛡️ Vuelve admin a un miembro',
    usage: '.promote @usuario (o responde a su mensaje)',
    execute: (ctx) => moderate(ctx, {
      action: 'promote', cmd: 'promote', verb: 'promote', done: '🛡️ Ahora es admin ✓',
    }),
  },
  {
    name: 'demote',
    aliases: ['quitaradmin', 'degradar'],
    category: 'grupos',
    groupOnly: true,
    desc: '👤 Quita el rol de admin a un miembro',
    usage: '.demote @usuario (o responde a su mensaje)',
    execute: (ctx) => moderate(ctx, {
      action: 'demote', cmd: 'demote', verb: 'demote', done: '👤 Ya no es admin ✓',
    }),
  },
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

// re-export para que el evento del box pueda usarlo sin duplicar lógica
export { matchesAutoKick, normalizeNum, participantRole };
