// boxes/textos/commands.js — CAJITA NUEVA: texto → sticker + TTS neural
// .st <texto>  → sticker meme blanco/negro (si es largo → animado typewriter ✍️)
// .tts <texto> → nota de voz con la voz neural de Edge (gratis, sin api key 🔊)
import fs from 'node:fs';
import { config } from '../../config.js';
import { run, tmpFile, quotedMessage, textOfContent } from '../../lib/media.js';
import { withRetry } from '../../lib/retry.js';
import { remember } from '../../lib/msgstore.js';
import { ttsToMp3, mp3ToOgg } from '../../lib/tts.js';
import { planSticker, renderStaticSticker, renderAnimatedSticker } from './render.js';
import ffmpegPath from 'ffmpeg-static';

export const commands = [
  {
    name: 'st',
    aliases: ['texto'],
    category: 'stickers',
    desc: '🗨️ Pega texto → sticker meme (blanco y negro; si es largo, animado tipo máquina de escribir)',
    usage: '.st <texto> — ej: .st ella jura',
    async execute(ctx) {
      const text = (ctx.text || '').trim();
      if (!text) {
        return ctx.reply(
          `🗨️ *${config.prefix}st* <texto>\nEj: *${config.prefix}st ella jura*\n\nSi el texto es largo sale *animado* ✍️ (máx.300 caracteres).`,
        );
      }
      await ctx.react('⏳');
      const plan = planSticker(text);
      const out = tmpFile('webp');
      try {
        if (plan.animate) {
          await renderAnimatedSticker(plan, out);
        } else {
          await renderStaticSticker(plan, out);
        }
        const sent = await withRetry(
          () => ctx.sock.sendMessage(
            ctx.jid,
            { sticker: { url: out }, ...(plan.animate ? { isAnimated: true } : {}) },
            { quoted: ctx.msg },
          ),
          { label: 'st' },
        );
        if (sent) remember(sent);
        await ctx.react(plan.animate ? '✍️' : '🗨️');
      } finally {
        fs.promises.rm(out, { force: true }).catch(() => {});
      }
    },
  },
  {
    name: 'tts',
    aliases: ['voz'],
    category: 'tools',
    desc: '🔊 Lee tu texto en voz neural (español, gratis — msedge-tts sin api key)',
    usage: '.tts <texto> — ej: .tts hola profe',
    async execute(ctx) {
      // texto escrito… o si no, el MENSAJE CITADO (responder con .tts)
      const typed = (ctx.text || '').trim();
      const quoted = quotedMessage(ctx.msg);
      const text = typed || (quoted ? textOfContent(quoted) : '').trim();
      if (!text) {
        return ctx.reply(
          `🔊 *${config.prefix}tts* <texto>\nLee en voz neural (es-ES, gratis). También puedes\n*responder a un mensaje* con ${config.prefix}tts para leer ese.\nEj: *${config.prefix}tts hola profe*`,
        );
      }
      await ctx.react('🎙️');
      const mp3 = tmpFile('mp3');
      const ogg = tmpFile('ogg');
      try {
        const buf = await ttsToMp3(text);
        fs.writeFileSync(mp3, buf);
        // MP3 → OGG/opus con duración mínima1 s (los ptt diminutos WA los tira)
        const { secs } = await mp3ToOgg(mp3, ogg);
        console.log(`🔊 tts ok: ${text.length} chars → ${buf.length} B mp3 → ${secs.toFixed(1)} s ogg`);
        const sent = await withRetry(
          () => ctx.sock.sendMessage(
            ctx.jid,
            {
              audio: { url: ogg },
              mimetype: 'audio/ogg; codecs=opus',
              ptt: true,
              seconds: Math.max(1, Math.round(secs)),
            },
            { quoted: ctx.msg },
          ),
          { label: 'tts' },
        );
        if (sent) remember(sent);
        await ctx.react('🔊');
      } catch (e) {
        const m = String(e.message || e);
        console.error('tts:', m);
        if (/403|401|handshake|Unexpected server/i.test(m)) {
          return ctx.reply(
            '🎙️ *TTS*: Microsoft cambió el protocolo de las voces (msedge-tts@2.1.1 dejó de responder).\nAvisale al Owner — regla de la casa: investigar versión nueva antes de parchar.',
          );
        }
        return ctx.reply(`🎙️ TTS no pudo: ${m.slice(0, 160)}`);
      } finally {
        fs.promises.rm(mp3, { force: true }).catch(() => {});
        fs.promises.rm(ogg, { force: true }).catch(() => {});
      }
    },
  },
];
