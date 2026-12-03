// lib/stickerlib.js — helpers I/O COMPARTIDOS de las cajitas de sticker (Fase 2).
// Las cajitas NO se importan entre sí: lo que comparten vive en lib/.
import fs from 'node:fs';
import { config } from '../config.js';
import { mediaToFile, toSticker, tmpFile, quotedMessage, ensureFfmpegOnPath, hasAudioStream } from './media.js';
import { remember } from './msgstore.js';
import { withRetry } from './retry.js';

const SOUND_ARGS = /^(sound|audio|snd|sonido)$/i;
const GIF_ARGS = /^(gif|anim|animado|animated)$/i;

// Extensión IMPORTA: la lib decide video-vs-imagen por ext del archivo
// (guardar como .in/.bin hacía que tratara el MP4 como imagen → "unsupported image format")
export const inputExt = (isVideo) => (isVideo ? 'mp4' : 'jpg');

// tope de sonido: config.maxSoundSec (default 60 s; .env SOUND_MAX_SEC para retar a WhatsApp)

function mediaParts(ctx) {
  const q = quotedMessage(ctx.msg);
  const m = ctx.msg.message || {};
  return {
    isVideo: Boolean(m.videoMessage || q?.videoMessage),
    hasMedia: Boolean(m.imageMessage || m.videoMessage || q?.imageMessage || q?.videoMessage),
    soundArg: (ctx.args || []).some((a) => SOUND_ARGS.test(a)),
    gifArg: (ctx.args || []).some((a) => GIF_ARGS.test(a)),
  };
}

/** Descarga UN lado específico (adjunto o citado) sin que el otro lado intercepte. */
/** ¿Este archivo tiene MÁS de1 frame? Detección por CONTENIDO con sharp:
 *  el flag isAnimated del mensaje NO siempre llegaba (o llegaba falso) y .sc/.fus
 *  caían en la rama estática → "sticker común con audio". El contenido no miente. */
export async function isAnimatedFile(file) {
  try {
    const { default: sharp } = await import('sharp');
    const md = await sharp(file, { animated: true }).metadata();
    return (Number(md.pages) || 1) > 1;
  } catch {
    return false;
  }
}

export async function downloadSide(ctx, pick, ext, paths) {
  const out = tmpFile(ext);
  paths.push(out);
  const target = pick.side === 'own'
    ? { message: { [pick.key]: { ...pick.container[pick.key], contextInfo: undefined } } }
    : ctx.msg;
  return withRetry(() => mediaToFile(target, out), { label: 'dl' });
}

export async function sendOgg(ctx, ogg, secs) {
  await withRetry(() => ctx.sock.sendMessage(ctx.jid, {
    audio: { url: ogg },
    mimetype: 'audio/ogg; codecs=opus',
    ptt: false,
    ...(secs > 0.05 ? { seconds: Math.max(1, Math.round(secs)) } : {}),
  }, { quoted: ctx.msg }), { label: 'saud' });
}

export const HELP = {
  none: `Responde a una imagen o video con *${config.prefix}s* (normal)
🎞️ *${config.prefix}sg* → sticker animado (video/GIF, hasta 16 s)
🔊 *${config.prefix}ss* → sticker CON AUDIO (suena todo; tope = archivo ~950KB)
🧩 *${config.prefix}fus* → fusiona 2 (se MUEVE si alguno se mueve; suena si uno trae audio)
🔊 *${config.prefix}sc* → imagen + audio → sticker que suena
🪞 *${config.prefix}flip* → espejo · 🎧 *${config.prefix}saud* → saca el audio
🎨 Filtros: *${config.prefix}gris* · *${config.prefix}negativo* · *${config.prefix}girar* · *${config.prefix}marco* · *${config.prefix}zoom* · *${config.prefix}espejov* · 📐 *${config.prefix}sinfo*`,
  sc: `🔊 *Sticker con audio* — dos formas:
1️⃣ *Todo junto*: adjunta la imagen/sticker y *responde* a un audio con ${config.prefix}sc
2️⃣ *Por partes*: manda la imagen/sticker con ${config.prefix}sc → luego el audio con ${config.prefix}sc
✅ Acepta imágenes, stickers fijos y GIFs (salen animados con sonido).
🎙️ Audio: notas de voz Y archivos — .opus, .mp3, .m4a, .wav, .aac…
🎬 ¿Video completo? Usa ${config.prefix}ss`,
  sound: `🔊 *Sound sticker*
Responde a un VIDEO con *${config.prefix}ss* (o ${config.prefix}s sound).
Suena TODO el video — el límite es el **archivo (~950 KB ≈ 10 min)**, no el reloj 🎵
(SOUND_MAX_SEC en .env sube el techo de seguridad)`,
  anim: `🎞️ *Sticker animado*
Responde a un VIDEO o GIF con *${config.prefix}sg* (hasta 16 s).
Para imágenes usa *${config.prefix}s* (normal).`,
};

/** mode: 'static' | 'animated' | 'sound' */
export async function buildAndSend(ctx, mode) {
  const { isVideo, hasMedia, soundArg, gifArg } = mediaParts(ctx);
  // compat: .s sound → sonido · .s gif → animado
  if (mode === 'static' && soundArg) mode = 'sound';
  if (mode === 'static' && gifArg) mode = 'animated';

  // ayuda rápida según la forma del mensaje
  if (!hasMedia) return ctx.reply(HELP.none);
  if (mode === 'sound' && !isVideo) return ctx.reply(HELP.sound);
  if (mode === 'animated' && !isVideo) return ctx.reply(HELP.anim);

  await ctx.react('⏳');
  const rawPath = tmpFile('dl');
  const outPath = tmpFile('webp');
  let inPath = null;
  try {
    const media = await mediaToFile(ctx.msg, rawPath);
    if (!media) return ctx.reply('❌ No pude descargar el medio.');

    // extensión SIEMPRE según el TIPO REAL descargado (mata la clase entera
    // de bugs ext-vs-contenido: el tipo viene del campo protobuf de WhatsApp)
    inPath = tmpFile(inputExt(media.type === 'video'));
    fs.renameSync(media.path, inPath);

    // validación por contenido (manda lo descargado, no la forma del mensaje)
    if (mode === 'sound' && media.type !== 'video') return ctx.reply(HELP.sound);
    if (mode === 'animated' && media.type !== 'video') return ctx.reply(HELP.anim);

    // 🔊 sound sticker: video con su audio nativo (vendor wa-sound-sticker, MIT)
    if (mode === 'sound') {
      // 🎯 pre-vuelo: ¿el video TRAE audio? GIFs y videos mudos hacían reventar al
      // vendor ("Stream map '0:a:0' matches no streams") y el error SE IBA AL CHAT.
      ensureFfmpegOnPath();
      if (!(await hasAudioStream(inPath))) {
        console.log('[s:sound] sin pista de audio → sticker ANIMADO sin sonido');
        await toSticker(inPath, outPath, { animated: true });
        const sentMute = await withRetry(() => ctx.sock.sendMessage(
          ctx.jid,
          { sticker: { url: outPath }, isAnimated: true },
          { quoted: ctx.msg },
        ), { label: 'sticker' });
        if (sentMute) remember(sentMute);
        await ctx.react('🎬');
        return ctx.reply(`🎬 Ese video/GIF *no tiene pista de audio* — te lo dejo como sticker ANIMADO igual.\nPara darle sonido: respóndelo con *${config.prefix}sc* y mándale un audio 🔊`);
      }
      try {
        const { sendSoundSticker } = await import('../vendor/wa-sound-sticker/index.js');
        const baileysMod = await import('baileys'); // nuestra copia: evita doble módulo
        const resSs = await withRetry(() => sendSoundSticker(ctx.sock, ctx.jid, {
          filePath: inPath,
          useVideoAudio: true,
          fit: 'cover',
          maxDurationSec: config.maxSoundSec, // hasta 60 s por defecto (configurable)
          packName: config.botName,
          publisher: config.botName,
          emojis: ['🔊'],
          quoted: ctx.msg,
          baileys: baileysMod,
        }), { label: 's:sound' });
        if (resSs?.fullMsg) remember(resSs.fullMsg); // caché: .saud podrá re-extraer su audio
        await ctx.react('✅');
        return;
      } catch (e) {
        // el error COMPLETO solo en consola — al chat, mensaje corto
        console.error('[s:sound] falló:', e);
        await ctx.reply('⚠️ No pude armar el sticker con audio (detalles en la consola). Te lo dejo animado igual.');
        // fallback: continúa con el sticker ANIMADO de abajo
      }
    }

    // fallback ANIMADO cuando el modo era sound (el input es video: conservar movimiento)
    const animated = mode === 'animated' || mode === 'sound';
    await toSticker(inPath, outPath, { animated });
    const sentStk = await withRetry(() => ctx.sock.sendMessage(
      ctx.jid,
      { sticker: { url: outPath }, ...(animated ? { isAnimated: true } : {}) },
      { quoted: ctx.msg },
    ), { label: 'sticker' });
    if (sentStk) remember(sentStk); // caché: .toimg/.flip sobre MIS stickers
    await ctx.react('✅');
  } finally {
    for (const f of [rawPath, inPath, outPath]) {
      if (!f) continue;
      try { fs.rmSync(f, { force: true }); } catch { /* noop */ }
    }
  }
}
