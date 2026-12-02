// boxes/fus/commands.js — cajita de UN comando (Fase 2: aislamiento total)
import fs from 'node:fs';
import { config } from '../../config.js';
import { mediaToFile, toSticker, toImage, stickerToVideo, tmpFile, quotedMessage, ensureFfmpegOnPath, probeDuration, unwrapMessage, extractAudio, contextInfoOf, repairAudio } from '../../lib/media.js';
import { getOriginal, remember } from '../../lib/msgstore.js';
import { withRetry } from '../../lib/retry.js';
import { fusionLayout, planBySize, pickSide, pickAudio, pickSoundSticker, extForPick } from '../../lib/sticker-engine.js';
import { downloadSide, sendOgg, HELP, buildAndSend } from '../../lib/stickerlib.js';
export const commands = [
{
    name: 'fus',
    aliases: ['fusion', 'fusionar', 'fundir'],
    category: 'stickers',
    desc: '🧩 Fusiona 2 imágenes/stickers en UN sticker — con AUDIO si uno lo trae',
    usage: 'Adjunta una imagen/sticker y responde a otra (si una tiene sonido, la fusión suena)',
    async execute(ctx) {
      const own = ctx.msg.message || {};
      const attachKey = own.imageMessage ? 'imageMessage' : own.stickerMessage ? 'stickerMessage' : own.audioStickerMessage ? 'audioStickerMessage' : null;
      const q = quotedMessage(ctx.msg);
      const qOk = Boolean(q && (q.imageMessage || q.stickerMessage || q.audioStickerMessage));
      if (own.audioMessage || q?.audioMessage) {
        return ctx.reply(`Eso es *${config.prefix}sc* — imagen/sticker + audio → sticker que suena 🎧`);
      }
      if (!attachKey || !qOk) {
        return ctx.reply('🧩 *Fusión*\nAdjunta *una imagen o sticker* y *responde* a otra imagen/sticker.\nSi uno de los dos tiene AUDIO, la fusión sale con sonido 🔊');
      }
      const layout = fusionLayout(2);
      const p1 = tmpFile('a'), p2 = tmpFile('b'), canvas = tmpFile('png'), out = tmpFile('webp');
      let oggFus = null;
      try {
        // la adjunta: le quitamos contextInfo para que mediaToFile NO tome la citada
        const attached = { message: { [attachKey]: { ...own[attachKey], contextInfo: undefined } } };
        const m1 = await mediaToFile(attached, p1);
        const m2 = await mediaToFile(ctx.msg, p2); // la citada (quoted)
        if (!m1 || !m2) return ctx.reply('Necesito 2 imágenes/stickers: adjunta uno y responde a otro.');
        const sharp = (await import('sharp')).default;
        const layers = [];
        for (const [i, src] of [m1.path, m2.path].entries()) {
          const pos = layout[i];
          const buf = await sharp(src).resize(pos.w, pos.h, { fit: 'cover' }).png().toBuffer();
          layers.push({ input: buf, left: pos.left, top: pos.top });
        }
        await sharp({ create: { width: 512, height: 512, channels: 4, background: '#000000' } })
          .composite(layers).png().toFile(canvas);

        // ¿algún lado trae audio (sticker con sonido)? → la fusión sale CON sonido
        const baileysMod = await import('baileys');
        const vendor = await import('../../vendor/wa-sound-sticker/index.js');
        const infoOwn = attachKey?.endsWith('stickerMessage') ? vendor.extractSoundStickerInfo(own) : null;
        const infoQ = (q.stickerMessage || q.audioStickerMessage) ? vendor.extractSoundStickerInfo(q) : null;
        const soundSide = infoOwn?.hasAudio ? 'own' : infoQ?.hasAudio ? 'quoted' : null;
        if (soundSide) {
          const dl = await vendor.downloadSoundSticker(
            { key: ctx.msg.key, message: soundSide === 'own' ? own : q },
            { baileys: baileysMod },
          );
          oggFus = tmpFile('ogg');
          await fs.promises.writeFile(oggFus, dl.audioBuffer);
          const resFus = await withRetry(() => vendor.sendSoundSticker(ctx.sock, ctx.jid, {
            filePath: canvas,
            audioPath: oggFus,
            fit: 'cover',
            maxDurationSec: config.maxSoundSec,
            packName: config.botName,
            publisher: config.botName,
            emojis: ['🔊'],
            quoted: ctx.msg,
            baileys: baileysMod,
          }), { label: 'fus:audio' });
          if (resFus?.fullMsg) remember(resFus.fullMsg);
          await ctx.react('🔊');
        } else {
          await toSticker(canvas, out, { animated: false });
          const sentFus = await withRetry(() => ctx.sock.sendMessage(ctx.jid, { sticker: { url: out } }, { quoted: ctx.msg }), { label: 'sticker' });
          if (sentFus) remember(sentFus);
          await ctx.react('🧩');
        }
      } finally {
        for (const f of [p1, p2, canvas, out, oggFus]) fs.promises.rm(f, { force: true }).catch(() => {});
      }
    },
  },
];
