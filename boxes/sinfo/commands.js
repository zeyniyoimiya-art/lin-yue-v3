// boxes/sinfo/commands.js — cajita de UN comando (Fase 2: aislamiento total)
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { config } from '../../config.js';
import { mediaToFile, toSticker, toImage, stickerToVideo, tmpFile, quotedMessage, ensureFfmpegOnPath, probeDuration, unwrapMessage, extractAudio, contextInfoOf, repairAudio } from '../../lib/media.js';
import { getOriginal, remember } from '../../lib/msgstore.js';
import { withRetry } from '../../lib/retry.js';
import { fusionLayout, planBySize, pickSide, pickAudio, pickSoundSticker, extForPick } from '../../lib/sticker-engine.js';
import { downloadSide, sendOgg, HELP, buildAndSend } from '../../lib/stickerlib.js';

const execFileAsync = promisify(execFile);

/** Datos reales del archivo vía ffprobe (0 si falla). */
export async function probeInfo(file) {
  ensureFfmpegOnPath();
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'error',
      '-show_entries', 'stream=codec_name,width,height:format=duration,size',
      '-of', 'json', file,
    ], { timeout: 15000, windowsHide: true, maxBuffer: 1 << 20 });
    const j = JSON.parse(stdout);
    const v = (j.streams || []).find((s) => s.width) || (j.streams || [])[0] || {};
    const f = j.format || {};
    const dur = Number.parseFloat(String(f.duration));
    const bytes = Number.parseInt(String(f.size), 10);
    return {
      codec: v.codec_name || '',
      width: Number.isFinite(v.width) ? v.width : 0,
      height: Number.isFinite(v.height) ? v.height : 0,
      duration: Number.isFinite(dur) && dur > 0 ? dur : 0,
      bytes: Number.isFinite(bytes) && bytes > 0 ? bytes : 0,
    };
  } catch {
    return { codec: '', width: 0, height: 0, duration: 0, bytes: 0 };
  }
}

export const commands = [
  {
    name: 'sinfo',
    aliases: ['stinfo'],
    category: 'stickers',
    desc: '📐 Info del medio: tamaño, peso y duración',
    usage: '.sinfo (adjunta o responde a una imagen/video/sticker)',
    async execute(ctx) {
      const own = unwrapMessage(ctx.msg.message);
      const q = quotedMessage(ctx.msg);
      const src = pickSide(own, q, ['imageMessage', 'videoMessage', 'stickerMessage']);
      if (!src) return ctx.reply('📐 Adjunta o responde a una *imagen, video o sticker* con *.sinfo*');
      await ctx.react('⏳');
      const paths = [];
      try {
        const ext = extForPick(src.key);
        const m = await downloadSide(ctx, src, ext, paths);
        if (!m) return ctx.reply('No pude descargar el medio.');
        const info = await probeInfo(m.path);
        const kind = ext === 'mp4' ? 'video' : ext === 'webp' ? 'sticker' : 'imagen';
        const kb = info.bytes > 0 ? `${(info.bytes / 1024).toFixed(1)} KB` : '—';
        const lines = ['> *📐 Info del medio*', `> _Tipo:_ \`${kind}\``];
        if (info.width > 0 && info.height > 0) lines.push(`> _Tamaño:_ \`${info.width}×${info.height}\``);
        lines.push(`> _Peso:_ \`${kb}\``);
        if (info.duration > 0) lines.push(`> _Duración:_ \`${info.duration.toFixed(1)} s\``);
        if (info.codec) lines.push(`> _Códec:_ \`${info.codec}\``);
        await ctx.reply(lines.join('\n'));
        await ctx.react('✅');
      } finally {
        for (const f of paths) fs.promises.rm(f, { force: true }).catch(() => {});
      }
    },
  },
];
