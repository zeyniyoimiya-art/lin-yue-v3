// boxes/tov/commands.js — cajita de UN comando (Fase 2: aislamiento total)
import fs from 'node:fs';
import { config } from '../../config.js';
import { mediaToFile, toSticker, toImage, stickerToVideo, tmpFile, quotedMessage, ensureFfmpegOnPath, probeDuration, unwrapMessage, extractAudio, contextInfoOf, repairAudio } from '../../lib/media.js';
import { getOriginal, remember } from '../../lib/msgstore.js';
import { withRetry } from '../../lib/retry.js';
import { fusionLayout, planBySize, pickSide, pickAudio, pickSoundSticker, extForPick } from '../../lib/sticker-engine.js';
import { downloadSide, sendOgg, HELP, buildAndSend } from '../../lib/stickerlib.js';
export const commands = [
{
    name: 'tov',
    aliases: ['tovideo', 'tovid', 'stov', 'sv'],
    category: 'stickers',
    desc: 'Sticker → VIDEO (si tiene sonido, sale con audio)',
    usage: '.tov (responde a un sticker)',
    execute: async (ctx) => {
      const q = quotedMessage(ctx.msg);
      const content = q || ctx.msg.message || {};
      const isSticker = Boolean(
        content.stickerMessage || content.audioStickerMessage
        || ctx.msg.message?.stickerMessage || ctx.msg.message?.audioStickerMessage,
      );
      if (!isSticker) {
        return ctx.reply(
          `Responde a un sticker con *${config.prefix}tov*\n`
          + '🎬 Sale un VIDEO — si el sticker tiene sonido, el video sale con audio (perfecto para alarmas 😎)',
        );
      }
      await ctx.react('⏳');
      const webp = tmpFile('webp');
      const media = tmpFile('mp4');
      let audio = null;
      try {
        const baileysMod = await import('baileys');
        const { extractSoundStickerInfo, downloadSoundSticker } = await import('../../vendor/wa-sound-sticker/index.js');
        const info = extractSoundStickerInfo(content);
        let result;
        if (info?.hasAudio) {
          // sticker con audio → bajamos webp + ogg y los unimos
          const dl = await downloadSoundSticker({ key: ctx.msg.key, message: content }, { baileys: baileysMod });
          fs.writeFileSync(webp, dl.stickerBuffer);
          audio = tmpFile('ogg');
          fs.writeFileSync(audio, dl.audioBuffer);
          result = await stickerToVideo(webp, media, { audioPath: audio });
        } else {
          const dl = await mediaToFile(ctx.msg, webp);
          if (!dl) return ctx.reply('❌ No pude descargar el sticker.');
          result = await stickerToVideo(webp, media, {});
        }
        const secs = Math.max(1, Math.round(result.durationSec));
        await withRetry(() => ctx.sock.sendMessage(
          ctx.jid,
          { video: { url: result.outPath, mimetype: 'video/mp4' }, seconds: secs, caption: `🎬 Video listo — ${secs} s${info?.emojis ? `\n${info.emojis}` : ''}` },
          { quoted: ctx.msg },
        ), { label: 'tov' });
        await ctx.react('✅');
      } catch (e) {
        console.error('[tov]', e?.message || e);
        let diag = '';
        try {
          const { statSync } = await import('node:fs');
          const a = sticker.audioPath ? statSync(sticker.audioPath).size : 0;
          const w = statSync(webp).size;
          diag = `\n(audio ${a} B · webp ${w} B)`;
        } catch { /* noop */ }
        await ctx.reply(`⚠️ No pude convertir el sticker: ${e.message}${diag}`);
      } finally {
        for (const f of [webp, media, audio]) {
          if (!f) continue;
          try { fs.rmSync(f, { force: true }); } catch { /* noop */ }
        }
      }
    },
  },
];
