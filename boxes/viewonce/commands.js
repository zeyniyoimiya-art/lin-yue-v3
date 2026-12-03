// boxes/viewonce/commands.js — CAJITA #3: extraer "una sola vista"
// v0.12.1: WhatsApp (nov2026) permite view-once en TODO — texto, imágenes,
// videos y audios. Primero servimos la copia guardada AL LLEGAR (data/vo/),
// que sobrevive a: apertura del mensaje, recorte de url y reinicios.
import fs from 'node:fs';
import { config } from '../../config.js';
import {
  contextInfoOf,
  unwrapMessage,
  resolveMediaSource,
  tmpFile,
  mediaToFile,
} from '../../lib/media.js';
import { withRetry } from '../../lib/retry.js';
import { getVo, getOriginal } from '../../lib/msgstore.js';
import { isViewOnce, sendPayloadFor } from './rules.js';

const EXT = { image: 'img', video: 'mp4', audio: 'ogg' };

export const commands = [
  {
    name: 'ver',
    aliases: ['abrir', 'vo', 'viewonce'],
    category: 'tools',
    desc: '👁️ Extrae un view-once (texto/imagen/video/audio) y lo reenvía NORMAL (para todos)',
    usage: 'Responde al mensaje de una sola vista con .ver',
    async execute(ctx) {
      const ci = contextInfoOf(ctx.msg);
      if (!ci?.quotedMessage) {
        return ctx.reply(
          `👁️ *${config.prefix}ver*\nResponde al mensaje de *una sola vista* con este comando.`,
        );
      }
      const jid = ctx.msg.key?.remoteJid;
      const sid = ci.stanzaId;

      // 1) copia guardada al llegar (v0.12.1) — vale aunque ya se haya
      //    abierto, el citado venga sin url o el bot se haya reiniciado
      const vo = sid ? getVo(jid, sid) : null;
      if (vo) {
        await ctx.react('⏳');
        try {
          if (vo.kind === 'text') {
            await ctx.reply(`👁️ *Texto de una sola vista:*\n\n${vo.text}`);
          } else if (vo.buf) {
            const payload = sendPayloadFor(vo.kind, vo.buf, {
              mimetype: vo.mimetype,
              caption: vo.caption,
            });
            await withRetry(
              () => ctx.sock.sendMessage(ctx.jid, payload, { quoted: ctx.msg }),
              { label: 'ver-send' },
            );
          } else {
            return ctx.reply(
              '👁️ Llegó ese view-once SIN enlace de descarga → no pude guardar copia. Reenvía el archivo.',
            );
          }
          await ctx.react('✅');
        } finally {
          /* sin archivo temporal: se sirve de la caché */
        }
        return;
      }

      if (!isViewOnce(ci.quotedMessage)) {
        return ctx.reply('⚠️ El mensaje citado no es de una sola vista.');
      }

      // 2) TEXTO view-once sin copia en disco → intentar el citado/original
      const qInner = unwrapMessage(ci.quotedMessage) || {};
      const orig = sid ? getOriginal(jid, sid) : null;
      const oInner = unwrapMessage(orig?.message) || {};
      const hasMedia = Boolean(
        qInner.imageMessage || qInner.videoMessage || qInner.audioMessage
        || oInner.imageMessage || oInner.videoMessage || oInner.audioMessage,
      );
      if (!hasMedia) {
        const text = qInner.conversation || qInner.extendedTextMessage?.text
          || oInner.conversation || oInner.extendedTextMessage?.text;
        if (text) {
          await ctx.react('✅');
          return ctx.reply(`👁️ *Texto de una sola vista:*\n\n${text}`);
        }
        return ctx.reply(
          '👁️ Ese view-once (texto) ya no tiene contenido: llegó cuando el bot estaba apagado y no guardé copia. Pide que lo reenvíen.',
        );
      }

      // 3) MEDIA legacy: enlace del citado → original en caché → error claro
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
        const media = (src.kind === 'image' ? qInner.imageMessage : src.kind === 'video' ? qInner.videoMessage : qInner.audioMessage) || {};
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
