// boxes/marco/commands.js — cajita de UN comando (Fase 2: aislamiento total)
import fs from 'node:fs';
import { config } from '../../config.js';
import { mediaToFile, toSticker, toImage, stickerToVideo, tmpFile, quotedMessage, ensureFfmpegOnPath, probeDuration, unwrapMessage, extractAudio, contextInfoOf, repairAudio } from '../../lib/media.js';
import { getOriginal, remember } from '../../lib/msgstore.js';
import { withRetry } from '../../lib/retry.js';
import { fusionLayout, planBySize, pickSide, pickAudio, pickSoundSticker, extForPick } from '../../lib/sticker-engine.js';
import { downloadSide, sendOgg, HELP, buildAndSend } from '../../lib/stickerlib.js';
const ES_COLORS = {
  negro: 'black', blanco: 'white', rojo: 'red', azul: 'blue', verde: 'green',
  amarillo: 'yellow', gris: 'gray', naranja: 'orange', morado: 'purple', rosa: 'pink',
  transparente: 'none',
};
function resolveColor(raw) {
  const k = String(raw || '').toLowerCase();
  if (ES_COLORS[k]) return ES_COLORS[k];
  if (/^#[0-9a-f]{3,8}$/i.test(k)) return `0x${k.slice(1)}`;
  if (/^0x[0-9a-f]+$/i.test(k)) return k;
  if (/^[a-z]{3,20}$/i.test(k)) return k; // nombre en inglés válido (white, black…)
  return 'white';
}
export function vfFor(args = []) {
  const px = Number.parseInt(String(args[0] ?? '28'), 10);
  if (!Number.isFinite(px) || px < 2 || px > 100) return null;
  const color = resolveColor(args[1]);
  return `pad=iw+${px * 2}:ih+${px * 2}:(ow-iw)/2:(oh-ih)/2:color=${color},scale=512:512:force_original_aspect_ratio=decrease`;
}


export const commands = [
  {
    name: 'marco',
    aliases: ['border'],
    category: 'stickers',
    desc: '🖼️ Imagen/video/sticker → sticker con marco (defecto 28px blanco)',
    usage: '.marco [px] [color] (adjunta o responde a una imagen/video/sticker)',
    async execute(ctx) {
      const vf = vfFor(ctx.args);
      if (vf === null) return ctx.reply('🖼️ *.marco* — píxeles 2–100 (defecto 28) + color opcional. Ej: *.marco 40* · *.marco 30 negro*');
      const own = unwrapMessage(ctx.msg.message);
      const q = quotedMessage(ctx.msg);
      const src = pickSide(own, q, ['imageMessage', 'videoMessage', 'stickerMessage']);
      if (!src) return ctx.reply('🖼️ Adjunta o responde a una *imagen, video o sticker* con *.marco* — ej: *.marco 40* · *.marco 30 negro* · *.marco 20 #ff0000*');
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
        ), { label: 'marco' });
        if (sent) remember(sent);
        await ctx.react('🖼️');
      } finally {
        for (const f of paths) fs.promises.rm(f, { force: true }).catch(() => {});
      }
    },
  },
];
