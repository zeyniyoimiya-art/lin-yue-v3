// boxes/fus/commands.js — cajita de UN comando (Fase 2: aislamiento total)
import fs from 'node:fs';
import ffmpegPath from 'ffmpeg-static';
import { config } from '../../config.js';
import { mediaToFile, toSticker, toImage, stickerToVideo, tmpFile, quotedMessage, ensureFfmpegOnPath, probeDuration, unwrapMessage, extractAudio, contextInfoOf, repairAudio, run } from '../../lib/media.js';
import { getOriginal, remember } from '../../lib/msgstore.js';
import { withRetry } from '../../lib/retry.js';
import { fusionLayout, planBySize, pickSide, pickAudio, pickSoundSticker, extForPick } from '../../lib/sticker-engine.js';
import { downloadSide, sendOgg, HELP, buildAndSend, isAnimatedFile } from '../../lib/stickerlib.js';

/** Lados → mp4 y apilado vertical 512×512 (mismo layout que la rama estática).
 *  El movimiento NO se pierde: cada lado va en loop para igualar duraciones. */
export async function composeAnimated(pathA, pathB, outPath) {
  const [pa, pb] = fusionLayout(2);
  const v1 = tmpFile('mp4');
  const v2 = tmpFile('mp4');
  try {
    await stickerToVideo(pathA, v1); // animado → frames → mp4 · estático → 3 s en loop
    await stickerToVideo(pathB, v2);
    const d1 = (await probeDuration(v1)) || 3;
    const d2 = (await probeDuration(v2)) || 3;
    const dur = Math.min(16, Math.max(d1, d2)); // tope WA animado ≈ 16 s
    await run(ffmpegPath, [
      '-y',
      '-stream_loop', '-1', '-i', v1,
      '-stream_loop', '-1', '-i', v2,
      '-filter_complex',
      `[0:v]fps=15,scale=${pa.w}:${pa.h}:force_original_aspect_ratio=increase,crop=${pa.w}:${pa.h},setsar=1[a];`
      + `[1:v]fps=15,scale=${pb.w}:${pb.h}:force_original_aspect_ratio=increase,crop=${pb.w}:${pb.h},setsar=1[b];`
      + '[a][b]vstack[out]',
      '-map', '[out]', '-t', dur.toFixed(3),
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-bf', '0', '-movflags', '+faststart',
      outPath,
    ]);
    return { outPath, durationSec: dur };
  } finally {
    for (const f of [v1, v2]) fs.rmSync(f, { force: true });
  }
}

export const commands = [
  {
    name: 'fus',
    aliases: ['fusion', 'fusionar', 'fundir'],
    category: 'stickers',
    desc: '🧩 Fusiona 2 imágenes/stickers en UN sticker — conserva el MOVIMIENTO y el AUDIO si lo trae',
    usage: 'Adjunta una imagen/sticker y responde a otra (si se mueve, se mantiene; si una tiene sonido, la fusión suena)',
    async execute(ctx) {
      const own = ctx.msg.message || {};
      const attachKey = own.imageMessage ? 'imageMessage' : own.stickerMessage ? 'stickerMessage' : own.audioStickerMessage ? 'audioStickerMessage' : null;
      const q = quotedMessage(ctx.msg);
      const qOk = Boolean(q && (q.imageMessage || q.stickerMessage || q.audioStickerMessage));
      if (own.audioMessage || q?.audioMessage) {
        return ctx.reply(`Eso es *${config.prefix}sc* — imagen/sticker + audio → sticker que suena 🎧`);
      }
      if (!attachKey || !qOk) {
        return ctx.reply('🧩 *Fusión*\nAdjunta *una imagen o sticker* y *responde* a otra imagen/sticker.\nSi uno de los dos tiene AUDIO, la fusión sale con sonido 🔊\nSi alguno se MUEVE, la fusión se mueve también 🎬');
      }
      const p1 = tmpFile('a'), p2 = tmpFile('b'), canvas = tmpFile('png'), out = tmpFile('webp');
      let oggFus = null;
      let comb = null;
      try {
        // la adjunta: le quitamos contextInfo para que mediaToFile NO tome la citada
        const attached = { message: { [attachKey]: { ...own[attachKey], contextInfo: undefined } } };
        const m1 = await mediaToFile(attached, p1);
        const m2 = await mediaToFile(ctx.msg, p2); // la citada (quoted)
        if (!m1 || !m2) return ctx.reply('Necesito 2 imágenes/stickers: adjunta uno y responde a otro.');
        const anim1 = Boolean(m1.meta?.isAnimated) || await isAnimatedFile(m1.path);
        const anim2 = Boolean(m2.meta?.isAnimated) || await isAnimatedFile(m2.path);
        const animated = anim1 || anim2;
        console.log(`[fus] lado1=${anim1} lado2=${anim2} → rama ${animated ? 'ANIMADA' : 'estática'}`);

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
        }

        if (animated) {
          // ── rama ANIMADA: cada lado → mp4 y apilado con ffmpeg ──
          // (sharp solo lee el primer frame: aquí es donde ANTES se perdía el movimiento)
          comb = tmpFile('mp4');
          await composeAnimated(m1.path, m2.path, comb);
          if (soundSide) {
            const resFus = await withRetry(() => vendor.sendSoundSticker(ctx.sock, ctx.jid, {
              filePath: comb,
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
            await toSticker(comb, out, { animated: true });
            const sentFus = await withRetry(() => ctx.sock.sendMessage(
              ctx.jid,
              { sticker: { url: out }, isAnimated: true },
              { quoted: ctx.msg },
            ), { label: 'sticker' });
            if (sentFus) remember(sentFus);
            await ctx.react('🧩');
          }
        } else {
          // ── rama ESTÁTICA: collage con sharp (como siempre) ──
          const sharp = (await import('sharp')).default;
          const layout = fusionLayout(2);
          const layers = [];
          for (const [i, src] of [m1.path, m2.path].entries()) {
            const pos = layout[i];
            const buf = await sharp(src).resize(pos.w, pos.h, { fit: 'cover' }).png().toBuffer();
            layers.push({ input: buf, left: pos.left, top: pos.top });
          }
          await sharp({ create: { width: 512, height: 512, channels: 4, background: '#000000' } })
            .composite(layers).png().toFile(canvas);
          if (soundSide) {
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
            const sentFus = await withRetry(() => ctx.sock.sendMessage(
              ctx.jid,
              { sticker: { url: out } },
              { quoted: ctx.msg },
            ), { label: 'sticker' });
            if (sentFus) remember(sentFus);
            await ctx.react('🧩');
          }
        }
      } finally {
        for (const f of [p1, p2, canvas, out, oggFus, comb]) fs.promises.rm(f, { force: true }).catch(() => {});
      }
    },
  },
];
