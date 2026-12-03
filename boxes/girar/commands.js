// boxes/girar/commands.js — cajita de UN comando (Fase 2: aislamiento total)
import fs from 'node:fs';
import { config } from '../../config.js';
import { mediaToFile, toSticker, toImage, stickerToVideo, tmpFile, quotedMessage, ensureFfmpegOnPath, probeDuration, unwrapMessage, extractAudio, contextInfoOf, repairAudio } from '../../lib/media.js';
import { getOriginal, remember } from '../../lib/msgstore.js';
import { withRetry } from '../../lib/retry.js';
import { fusionLayout, planBySize, pickSide, pickAudio, pickSoundSticker, extForPick } from '../../lib/sticker-engine.js';
import { downloadSide, sendOgg, HELP, buildAndSend } from '../../lib/stickerlib.js';
export function vfFor(args = []) {
  const deg = Number.parseFloat(String(args[0] ?? '90').replace(',', '.'));
  if (!Number.isFinite(deg)) return null;
  const norm = ((deg % 360) + 360) % 360;
  if (norm === 0) return 'null';
  const rad = (norm * Math.PI) / 180;
  return `rotate=${rad}:ow=rotw(${rad}):oh=roth(${rad}),scale=512:512:force_original_aspect_ratio=decrease`;
}


export const commands = [
  {
    name: 'girar',
    aliases: ['rotate'],
    category: 'stickers',
    desc: '🔄 Imagen/video/sticker → sticker girado (grados, defecto 90°)',
    usage: '.girar [grados] (adjunta o responde a una imagen/video/sticker)',
    async execute(ctx) {
      const vf = vfFor(ctx.args);
      if (vf === null) return ctx.reply('🔄 *.girar* — grados (defecto 90). Ej: *.girar 90* · *.girar -45* · *.girar 12,5*');
      const own = unwrapMessage(ctx.msg.message);
      const q = quotedMessage(ctx.msg);
      const src = pickSide(own, q, ['imageMessage', 'videoMessage', 'stickerMessage']);
      if (!src) return ctx.reply('🔄 Adjunta o responde a una *imagen, video o sticker* con *.girar* — ej: *.girar 90* · *.girar -45*');
      await ctx.react('⏳');
      const paths = [];
      try {
        const m = await downloadSide(ctx, src, extForPick(src.key), paths); // ext real: ffmpeg la exige
        if (!m) return ctx.reply('No pude descargar el medio.');
        const out = tmpFile('webp');
        paths.push(out);
        // video → animado con el filtro; imagen/sticker → primer frame con el filtro
        const animated = m.type === 'video';
        await toSticker(m.path, out, { animated, vf: vfFor(ctx.args) });
        const sent = await withRetry(() => ctx.sock.sendMessage(
          ctx.jid,
          { sticker: { url: out }, ...(animated ? { isAnimated: true } : {}) },
          { quoted: ctx.msg },
        ), { label: 'girar' });
        if (sent) remember(sent);
        await ctx.react('🔄');
      } finally {
        for (const f of paths) fs.promises.rm(f, { force: true }).catch(() => {});
      }
    },
  },
];
