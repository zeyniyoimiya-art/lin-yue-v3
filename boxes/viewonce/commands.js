// boxes/viewonce/commands.js — CAJITA #3: extraer "una sola vista"
import fs from 'node:fs';
import { config } from '../../config.js';
import {
  contextInfoOf,
  unwrapMessage,
  resolveMediaSource,
  mediaToFile,
  tmpFile,
} from '../../lib/media.js';
import { withRetry } from '../../lib/retry.js';
import { isViewOnce, sendPayloadFor } from './rules.js';

const EXT = { image: 'img', video: 'mp4', audio: 'ogg' };

export const commands = [
  {
    name: 'ver',
    aliases: ['abrir', 'vo', 'viewonce'],
    category: 'tools',
    desc: '👁️ Extrae un medio de una sola vista y lo reenvía NORMAL (para todos)',
    usage: 'Responde al mensaje de una sola vista con .ver',
    async execute(ctx) {
      const ci = contextInfoOf(ctx.msg);
      if (!ci?.quotedMessage) {
        return ctx.reply(
          `👁️ *${config.prefix}ver*\nResponde al mensaje de *una sola vista* con este comando.`,
        );
      }
      if (!isViewOnce(ci.quotedMessage)) {
        return ctx.reply('⚠️ El mensaje citado no es de una sola vista.');
      }

      // resolveMediaSource: usa el citado si trae enlace; si WhatsApp lo recortó,
      // busca el original en la caché de mensajes (y si no está, lanza error claro)
      const src = resolveMediaSource(ctx.msg);
      if (!src) return ctx.reply('No encontré el medio citado.');
      if (!['image', 'video', 'audio'].includes(src.kind)) {
        return ctx.reply('Solo extraigo imágenes, videos y audios de una sola vista.');
      }

      const out = tmpFile(EXT[src.kind]);
      await ctx.react('⏳');
      try {
        await withRetry(() => mediaToFile(ctx.msg, out), { label: 'ver' });
        const buf = fs.readFileSync(out);
        const inner = unwrapMessage(ci.quotedMessage) || {};
        const media = inner[`${src.kind}Message`] || {};
        const payload = sendPayloadFor(src.kind, buf, {
          mimetype: media.mimetype,
          caption: media.caption,
        });
        await withRetry(
          () => ctx.sock.sendMessage(ctx.jid, payload, { quoted: ctx.msg }),
          { label: 'ver-send' },
        );
        await ctx.react('✅');
      } finally {
        fs.rmSync(out, { force: true });
      }
    },
  },
];
