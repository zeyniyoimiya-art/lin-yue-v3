// boxes/sc/commands.js — cajita de UN comando (Fase 2: aislamiento total)
import fs from 'node:fs';
import { config } from '../../config.js';
import { mediaToFile, toSticker, toImage, stickerToVideo, tmpFile, quotedMessage, ensureFfmpegOnPath, probeDuration, unwrapMessage, extractAudio, contextInfoOf, repairAudio } from '../../lib/media.js';
import { getOriginal, remember } from '../../lib/msgstore.js';
import { withRetry } from '../../lib/retry.js';
import { fusionLayout, planBySize, pickSide, pickAudio, pickSoundSticker, extForPick } from '../../lib/sticker-engine.js';
import { downloadSide, sendOgg, HELP, buildAndSend, isAnimatedFile } from '../../lib/stickerlib.js';
import { setPending, takePending, clearPending } from './pending.js';
export const commands = [
{
    name: 'sc',
    aliases: ['scon', 'conaudio', 'stickerconaudio'],
    category: 'stickers',
    desc: '🔊 Imagen/sticker + audio → sticker que suena (en 1 o 2 pasos)',
    usage: '.sc con todo junto · o: imagen .sc → luego audio .sc',
    async execute(ctx) {
      const own = unwrapMessage(ctx.msg.message);
      const q = quotedMessage(ctx.msg);
      let img = pickSide(own, q, ['imageMessage', 'stickerMessage', 'audioStickerMessage']);
      let aud = pickAudio(own, q);

      // video con audio de una vez → ese es .ss
      if (!img && !aud && pickSide(own, q, ['videoMessage'])) {
        return ctx.reply(`🎬 Eso es un video — para sticker CON audio desde video usa *${config.prefix}ss*.`);
      }

      // ¿falta un lado? lo busco en un pendiente guardado (el medio VIAJA DENTRO
      // del pendiente — no depende de la caché de mensajes)
      if (img && !aud) {
        const p = takePending(ctx.jid, 'audio');
        if (p) aud = pickAudio(p.container, null);
      } else if (!img && aud) {
        const p = takePending(ctx.jid, 'image');
        if (p) img = pickSide(p.container, null, ['imageMessage', 'stickerMessage', 'audioStickerMessage']);
      }

      // sigue faltando un lado → guárdalo y pide el otro (modo 2 pasos)
      if (!img || !aud) {
        const one = img || aud;
        if (one) {
          const kind = img ? 'image' : 'audio';
          const id = one.side === 'own'
            ? ctx.msg.key.id
            : (contextInfoOf(ctx.msg)?.stanzaId || null);
          setPending(ctx.jid, kind, { id, container: one.container });
          return ctx.reply(kind === 'image'
            ? `📸 *Imagen/sticker guardado* (15 min)\nAhora mándame el *audio* con ${config.prefix}sc — o respóndeme con él — y los uno 🔊\n(También vale todo junto: adjunta la imagen y *responde* al audio con ${config.prefix}sc)`
            : `🎧 *Audio guardado* (15 min)\nAhora mándame la *imagen o sticker* con ${config.prefix}sc y los uno 🔊`);
        }
        return ctx.reply(HELP.sc);
      }

      await ctx.react('⏳');
      const paths = [];
      try {
        const mImg = await downloadSide(ctx, img, 'img', paths);
        const mAud = await downloadSide(ctx, aud, 'ogg', paths);
        if (!mImg || !mAud) return ctx.reply('No pude descargar la imagen/sticker o el audio.');

        // visual: imagen tal cual · sticker fijo → png · sticker GIF → mp4 (el audio va aparte)
        // Detección por CONTENIDO (pages>1): el flag del mensaje no era de confiar.
        let visual = mImg.path;
        if (img.key !== 'imageMessage') { // sticker fijo, GIF o sticker con audio
          const anim = Boolean(mImg.meta?.isAnimated) || await isAnimatedFile(mImg.path);
          console.log(`[sc] ${img.key} → animado=${anim} (flag=${Boolean(mImg.meta?.isAnimated)})`);
          if (anim) {
            const mp4 = tmpFile('mp4');
            paths.push(mp4);
            await stickerToVideo(mImg.path, mp4);
            visual = mp4;
          } else {
            const png = tmpFile('png');
            paths.push(png);
            await toImage(mImg.path, png);
            visual = png;
          }
        }

        const baileysMod = await import('baileys');
        const { sendSoundSticker } = await import('../../vendor/wa-sound-sticker/index.js');
        ensureFfmpegOnPath();
        const resSc = await withRetry(() => sendSoundSticker(ctx.sock, ctx.jid, {
          filePath: visual,
          audioPath: mAud.path,
          fit: 'cover',
          maxDurationSec: config.maxSoundSec,
          packName: config.botName,
          publisher: config.botName,
          emojis: ['🔊'],
          quoted: ctx.msg,
          baileys: baileysMod,
        }), { label: 'sc' });
        if (resSc?.fullMsg) remember(resSc.fullMsg); // caché para .saud
        clearPending(ctx.jid);
        await ctx.react('🔊');
      } finally {
        for (const f of paths) fs.promises.rm(f, { force: true }).catch(() => {});
      }
    },
  },
];
