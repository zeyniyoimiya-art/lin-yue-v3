// boxes/dur/commands.js — cajita de UN comando (Fase 2: aislamiento total)
import fs from 'node:fs';
import { config } from '../../config.js';
import { mediaToFile, toSticker, toImage, stickerToVideo, tmpFile, quotedMessage, ensureFfmpegOnPath, probeDuration, unwrapMessage, extractAudio, contextInfoOf, repairAudio } from '../../lib/media.js';
import { getOriginal, remember } from '../../lib/msgstore.js';
import { withRetry } from '../../lib/retry.js';
import { fusionLayout, planBySize, pickSide, pickAudio, pickSoundSticker, extForPick } from '../../lib/sticker-engine.js';
import { downloadSide, sendOgg, HELP, buildAndSend } from '../../lib/stickerlib.js';
export const commands = [
{
    name: 'dur',
    aliases: ['tamaño', 'size', 'presu', 'cuantocabe'],
    category: 'stickers',
    desc: '📊 Cuántos segundos caben según el tamaño (presupuesto 950 KB)',
    usage: 'Responde a un video o audio',
    async execute(ctx) {
      if (!quotedMessage(ctx.msg)) {
        return ctx.reply('📊 Responde a un *video* o *audio* y te digo cuántos segundos caben en 950 KB.');
      }
      const p = tmpFile('dl');
      try {
        const m = await mediaToFile(ctx.msg, p);
        if (!m) return ctx.reply('No pude descargar el medio.');
        const secs = await probeDuration(m.path);
        const bytes = fs.statSync(m.path).size;
        const plan = planBySize({ sourceSeconds: secs });
        await ctx.reply(
          `📊 *Duración por tamaño*\n` +
          `Archivo: ${(bytes / 1024).toFixed(0)} KB · duración ${secs.toFixed(1)} s\n` +
          `Presupuesto sound sticker: *950 KB* → a 12 kbps caben *${plan.maxDuration.toFixed(1)} s*\n\n` +
          (plan.fitsAtSource
            ? `✅ *Cabe entero:* ${plan.duration.toFixed(1)} s a ${plan.bitrate} bps`
            : `✂️ *Para que quepa:* recorta a *${plan.duration.toFixed(1)} s* (${plan.bitrate} bps) — el tope lo manda el tamaño`),
        );
      } finally {
        fs.promises.rm(p, { force: true }).catch(() => {});
      }
    },
  },
];
