// boxes/saud/commands.js — cajita de UN comando (Fase 2: aislamiento total)
import fs from 'node:fs';
import { config } from '../../config.js';
import { mediaToFile, toSticker, toImage, stickerToVideo, tmpFile, quotedMessage, ensureFfmpegOnPath, probeDuration, unwrapMessage, extractAudio, contextInfoOf, repairAudio } from '../../lib/media.js';
import { getOriginal, remember } from '../../lib/msgstore.js';
import { withRetry } from '../../lib/retry.js';
import { fusionLayout, planBySize, pickSide, pickAudio, pickSoundSticker, extForPick } from '../../lib/sticker-engine.js';
import { downloadSide, sendOgg, HELP, buildAndSend } from '../../lib/stickerlib.js';
export const commands = [
{
    name: 'saud',
    aliases: ['mp3', 'extraer', 'sacaraudio'],
    category: 'stickers',
    desc: '🎧 Video o sticker con sonido → audio suelto (Ogg/Opus)',
    usage: '.saud (responde a un video o a un sticker CON audio)',
    async execute(ctx) {
      const own = unwrapMessage(ctx.msg.message);
      const q = quotedMessage(ctx.msg);
      const content = q || own;
      const vid = pickSide(own, q, ['videoMessage']);
      const aud = pickAudio(own, q);
      // el citado de un sound sticker viene como audioStickerMessage (y sin urls)
      // → pickSoundSticker desenvuelve y, si falta el enlace, usa el original cacheado
      const ci = contextInfoOf(ctx.msg);
      const original = ci?.stanzaId ? getOriginal(ctx.jid, ci.stanzaId) : null;
      const { info, source } = pickSoundSticker(content, original);

      if (source) {
        await ctx.react('⏳');
        const paths = [];
        try {
          const baileysMod = await import('baileys');
          const { downloadSoundSticker } = await import('../../vendor/wa-sound-sticker/index.js');
          const target = source.key ? source : { key: ctx.msg.key, message: source };
          const dl = await downloadSoundSticker(target, { baileys: baileysMod });
          if (!dl.audioBuffer) return ctx.reply('😕 Ese sticker no traía audio descargable.');
          const raw = tmpFile('ogg');
          paths.push(raw);
          fs.writeFileSync(raw, dl.audioBuffer);
          // repara fuentes viejas/corruptas (normalizador v0.4.3) para que SUENE
          let sendPath = raw;
          const fixed = tmpFile('ogg');
          paths.push(fixed);
          try {
            await repairAudio(raw, fixed);
            sendPath = fixed;
          } catch { /* sin reparación posible: manda el original */ }
          await sendOgg(ctx, sendPath, dl.audioSeconds || 0);
          await ctx.react('🎧');
        } finally {
          for (const f of paths) fs.promises.rm(f, { force: true }).catch(() => {});
        }
        return;
      }
      if (!vid && !aud && !info && pickSide(own, q, ['imageMessage'])) {
        return ctx.reply(`Una imagen no tiene audio 🙃 — si quieres un sticker que SUENA: *${config.prefix}sc* (imagen/sticker + audio).`);
      }
      if (!vid && !aud && info) {
        if (info.audioMessage) {
          return ctx.reply('😕 El audio de ese sticker llegó recortado en la respuesta y no tengo el original guardado — responde a él apenas llegue, o mándalo de nuevo.');
        }
        return ctx.reply(`🤫 Ese sticker es *silencioso* (no trae audio). Los que suenan son los *.ss* — créalos con *${config.prefix}sc* o *${config.prefix}ss*.`);
      }
      if (!vid && aud) return ctx.reply('Ese ya es audio ✅');
      if (!vid && !aud && !info) {
        return ctx.reply('🎧 *Extraer audio*\nResponde a un *video* (saca su audio) o a un *sticker con sonido*.\nSale un audio suelto para reproducir o guardar.');
      }
      await ctx.react('⏳');
      const paths = [];
      try {
        const m = await downloadSide(ctx, vid, 'mp4', paths);
        if (!m) return ctx.reply('No pude descargar el video.');
        const ogg = tmpFile('ogg');
        paths.push(ogg);
        try {
          await extractAudio(m.path, ogg);
        } catch {
          return ctx.reply('😕 Ese video no tiene pista de audio.');
        }
        await sendOgg(ctx, ogg, await probeDuration(ogg));
        await ctx.react('🎧');
      } finally {
        for (const f of paths) fs.promises.rm(f, { force: true }).catch(() => {});
      }
    },
  },
];
