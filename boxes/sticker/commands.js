// commands/sticker.js — .s normal · .sg animado (≤16 s) · .ss con sonido (≤16 s)
import fs from 'node:fs';
import { config } from '../../config.js';
import { mediaToFile, toSticker, toImage, stickerToVideo, tmpFile, quotedMessage, ensureFfmpegOnPath, probeDuration, unwrapMessage, extractAudio, contextInfoOf, repairAudio } from '../../lib/media.js';
import { fusionLayout, planBySize, pickSide, pickAudio, pickSoundSticker, extForPick } from './engine.js';
import { getOriginal, remember } from '../../lib/msgstore.js';
import { withRetry } from '../../lib/retry.js';
import { setPending, takePending, clearPending } from './pending.js';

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
async function downloadSide(ctx, pick, ext, paths) {
  const out = tmpFile(ext);
  paths.push(out);
  const target = pick.side === 'own'
    ? { message: { [pick.key]: { ...pick.container[pick.key], contextInfo: undefined } } }
    : ctx.msg;
  return withRetry(() => mediaToFile(target, out), { label: 'dl' });
}

async function sendOgg(ctx, ogg, secs) {
  await withRetry(() => ctx.sock.sendMessage(ctx.jid, {
    audio: { url: ogg },
    mimetype: 'audio/ogg; codecs=opus',
    ptt: false,
    ...(secs > 0.05 ? { seconds: Math.max(1, Math.round(secs)) } : {}),
  }, { quoted: ctx.msg }), { label: 'saud' });
}

const HELP = {
  none: `Responde a una imagen o video con *${config.prefix}s* (normal)
🎞️ *${config.prefix}sg* → sticker animado (video/GIF, hasta 16 s)
🔊 *${config.prefix}ss* → sticker CON AUDIO (suena todo; tope = archivo ~950KB)
🧩 *${config.prefix}fus* → fusiona 2 imágenes/stickers (con audio si uno lo trae)
🔊 *${config.prefix}sc* → imagen + audio → sticker que suena
🪞 *${config.prefix}flip* → espejo · 🎧 *${config.prefix}saud* → saca el audio`,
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
async function buildAndSend(ctx, mode) {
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
      try {
        const { sendSoundSticker } = await import('../../vendor/wa-sound-sticker/index.js');
        const baileysMod = await import('baileys'); // nuestra copia: evita doble módulo
        ensureFfmpegOnPath();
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
        console.error('[s:sound]', e?.message || e);
        await ctx.reply(`⚠️ Sound sticker falló (${e?.message || 'sin audio'}); mando un sticker normal.`);
        // fallback: continúa con el sticker normal de abajo
      }
    }

    const animated = mode === 'animated';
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

export const commands = [
  {
    name: 's',
    aliases: ['sticker', 'stickers', 'stiker'],
    category: 'stickers',
    desc: 'Imagen/video → sticker normal (estático)',
    usage: '.s (imagen o video) · .s sound (compat) · .s gif (compat)',
    execute: (ctx) => buildAndSend(ctx, 'static'),
  },
  {
    name: 'sg',
    aliases: ['gif', 'anim', 'animado', 'animated', 'stickergif'],
    category: 'stickers',
    desc: 'Video/GIF → sticker animado (hasta 16 s)',
    usage: '.sg (responde a un video o GIF, hasta 16 s)',
    execute: (ctx) => buildAndSend(ctx, 'animated'),
  },
  {
    name: 'ss',
    aliases: ['sound', 'audio', 'snd', 'sonido', 'stickersound'],
    category: 'stickers',
    desc: 'Video → sticker CON AUDIO (límite por archivo ~950KB ≈ 10 min)',
    usage: '.ss (responde a un video — suena todo; tope ~950KB de archivo)',
    execute: (ctx) => buildAndSend(ctx, 'sound'),
  },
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
  {
    name: 'toimg',
    aliases: ['toimage', 'stickertoimg'],
    category: 'stickers',
    desc: 'Sticker → imagen PNG',
    usage: '.toimg (responde a un sticker)',
    execute: async (ctx) => {
      const q = quotedMessage(ctx.msg);
      const isSticker = ctx.msg.message?.stickerMessage || q?.stickerMessage;
      if (!isSticker) return ctx.reply(`Responde a un sticker con *${config.prefix}toimg*`);
      await ctx.react('⏳');
      const inPath = tmpFile('in.webp');
      const outPath = tmpFile('png');
      try {
        const media = await mediaToFile(ctx.msg, inPath);
        if (!media) return ctx.reply('❌ No pude descargar el sticker.');
        await toImage(media.path, outPath);
        await withRetry(() => ctx.sock.sendMessage(ctx.jid, { image: { url: outPath }, caption: '🖼️' }, { quoted: ctx.msg }), { label: 'img' });
        await ctx.react('✅');
      } finally {
        for (const f of [inPath, outPath]) {
          try { fs.rmSync(f, { force: true }); } catch { /* noop */ }
        }
      }
    },
  },

  // ── EXPERIMENTO v3: fusión de imágenes ──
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
  // ── EXPERIMENTO v3: duración EN BASE AL TAMAÑO del archivo ──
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

  // ── EXPERIMENTO v3: imagen/sticker + audio → sticker CON audio (1 o 2 pasos) ──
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
        let visual = mImg.path;
        if (img.key !== 'imageMessage') { // sticker fijo, GIF o sticker con audio
          if (mImg.meta?.isAnimated) {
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
  // ── EXPERIMENTO v3: extraer audio (video o sticker con sonido) ──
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
  // ── EXPERIMENTO v3: espejo ──
  {
    name: 'flip',
    aliases: ['espejo', 'mirror', 'voltear'],
    category: 'stickers',
    desc: '🪞 Imagen/video/sticker → sticker con espejo horizontal',
    usage: '.flip (adjunta o responde a una imagen/video/sticker)',
    async execute(ctx) {
      const own = unwrapMessage(ctx.msg.message);
      const q = quotedMessage(ctx.msg);
      const src = pickSide(own, q, ['imageMessage', 'videoMessage', 'stickerMessage']);
      if (!src) return ctx.reply('🪞 Adjunta o responde a una *imagen, video o sticker* con *.flip*');
      await ctx.react('⏳');
      const paths = [];
      try {
        const m = await downloadSide(ctx, src, extForPick(src.key), paths); // ext real: ffmpeg la exige
        if (!m) return ctx.reply('No pude descargar el medio.');
        const out = tmpFile('webp');
        paths.push(out);
        // video → animado con espejo; imagen/sticker → primer frame con espejo
        const animated = m.type === 'video';
        await toSticker(m.path, out, { animated, vf: 'hflip' });
        const sentFlip = await withRetry(() => ctx.sock.sendMessage(
          ctx.jid,
          { sticker: { url: out }, ...(animated ? { isAnimated: true } : {}) },
          { quoted: ctx.msg },
        ), { label: 'flip' });
        if (sentFlip) remember(sentFlip);
        await ctx.react('🪞');
      } finally {
        for (const f of paths) fs.promises.rm(f, { force: true }).catch(() => {});
      }
    },
  },
];
