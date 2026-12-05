// lib/media.js — ffmpeg + descarga de media de WhatsApp
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execFileAsync = promisify(execFile);
import ffmpegPath from 'ffmpeg-static';
import { downloadContentFromMessage } from 'baileys';
import { getOriginal } from './msgstore.js';

// ffprobe-static es OPCIONAL: si no está instalado (npm install desactualizado),
// los sound stickers hacen fallback a sticker normal en vez de romper todo sticker.js
let ffprobeDir = '';
try {
  const fp = await import('ffprobe-static');
  const p = fp.default?.path || fp.path;
  if (p) ffprobeDir = path.dirname(p);
} catch { /* sin ffprobe: solo se inyecta ffmpeg en el PATH */ }

// wa-sound-sticker invoca "ffmpeg"/"ffprobe" por nombre → los ponemos en el PATH
export function ensureFfmpegOnPath() {
  const dirs = [path.dirname(ffmpegPath), ffprobeDir]
    .filter((d) => d && fs.existsSync(d));
  const parts = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  process.env.PATH = [...new Set([...dirs, ...parts])].join(path.delimiter);
  if (ffmpegPath && !fs.existsSync(ffmpegPath)) {
    console.error('⚠️ ffmpeg-static SIN binario (npm bloqueó su install script). Arreglo: npm install-scripts approve ffmpeg-static && npm install');
  }
}

export function tmpFile(ext) {
  const dir = path.join(os.tmpdir(), 'lyb');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`);
}

export function run(bin, args, { timeout = 120000 } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { windowsHide: true });
    let out = '', err = '';
    const timer = setTimeout(() => { try { p.kill(); } catch {} reject(new Error('ffmpeg timeout')); }, timeout);
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { err += d; });
    p.on('error', e => { clearTimeout(timer); reject(e); });
    p.on('close', code => {
      clearTimeout(timer);
      code === 0 ? resolve(out) : reject(new Error(err.split('\n').filter(Boolean).slice(-3).join(' | ') || `exit ${code}`));
    });
  });
}

/** Desenvuelve mensajes envueltos (viewOnce, ephemeral, documentWithCaption...).
 *  Recursivo: soporta envolturas anidadas (p.ej. ephemeral → viewOnce → imagen). */
export function unwrapMessage(m) {
  if (!m || typeof m !== 'object') return m;
  const inner = m.viewOnceMessage?.message
    || m.viewOnceMessageV2?.message
    || m.viewOnceMessageV2Extension?.message
    || m.viewOnceMessageExtension?.message
    || m.ephemeralMessage?.message
    || m.documentWithCaptionMessage?.message;
  return inner ? unwrapMessage(inner) : m;
}

const VO_KEYS = [
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'viewOnceMessageExtension',
];

/**
 * Clasifica un mensaje de una sola vista — WhatsApp (nov2026) permite VO en
 * TODO: texto, imágenes, videos y audios. Devuelve (sin I/O, testeable):
 *   null                        → no es view-once
 *   { kind: 'text', text }      → texto de una sola vista
 *   { kind, meta, mimetype, caption } → media con enlace de descarga
 * Cadena de wrappers: ephemeral → viewOnce… (recorremos hasta6 niveles).
 */
export function classifyViewOnce(content) {
  if (!content || typeof content !== 'object') return null;
  let c = content;
  let sawVO = false;
  for (let i = 0; i < 6; i++) {
    const vo = c.viewOnceMessage?.message
      || c.viewOnceMessageV2?.message
      || c.viewOnceMessageV2Extension?.message
      || c.viewOnceMessageExtension?.message;
    if (vo) {
      sawVO = true;
      c = vo;
      continue;
    }
    const inner = c.ephemeralMessage?.message || c.documentWithCaptionMessage?.message;
    if (inner) {
      c = inner;
      continue;
    }
    break;
  }
  for (const [key, kind] of [
    ['imageMessage', 'image'],
    ['videoMessage', 'video'],
    ['audioMessage', 'audio'],
  ]) {
    const meta = c[key];
    if (meta && (sawVO || meta.viewOnce)) {
      return { kind, meta, mimetype: meta.mimetype, caption: meta.caption };
    }
  }
  if (sawVO) {
    const text = c.conversation || c.extendedTextMessage?.text || '';
    if (text) return { kind: 'text', text };
  }
  return null;
}

export function contextInfoOf(msg) {
  const m = msg?.message || {};
  return m.extendedTextMessage?.contextInfo
    || m.imageMessage?.contextInfo
    || m.videoMessage?.contextInfo
    || m.stickerMessage?.contextInfo
    || m.audioMessage?.contextInfo
    || null;
}

export function quotedMessage(msg) {
  return unwrapMessage(contextInfoOf(msg)?.quotedMessage) || null;
}

/** Texto plano de un contenido (mensaje o citado): conversación/caption. */
export function textOfContent(c) {
  if (!c || typeof c !== 'object') return '';
  return c.conversation
    || c.extendedTextMessage?.text
    || c.imageMessage?.caption
    || c.videoMessage?.caption
    || c.documentMessage?.caption
    || '';
}

const MEDIA_KINDS = [
  ['imageMessage', 'image'],
  ['videoMessage', 'video'],
  ['stickerMessage', 'sticker'],
  ['audioStickerMessage', 'sticker'], // variantes de sticker con sonido
  ['audioMessage', 'audio'],
  ['documentMessage', 'document'],
];

function pickMedia(container) {
  if (!container) return null;
  for (const [key, kind] of MEDIA_KINDS) {
    const meta = container[key];
    if (!meta) continue;
    return { meta, kind, hasUrl: Boolean(meta.url || meta.directPath) };
  }
  return null;
}

/**
 * Resuelve QUÉ medio descargar y DE DÓNDE (sin I/O — testeable).
 * WhatsApp recorta url/directPath de los medios CITADOS (contextInfo) → error
 * "No valid media URL or directPath present in message". El ORIGINAL sí llegó
 * completo al recibirse, así que si el citado viene recortado lo busco en la
 * caché de mensajes (lib/msgstore.js).
 */
export function resolveMediaSource(msg) {
  const ctx = contextInfoOf(msg);
  const quoted = unwrapMessage(ctx?.quotedMessage);
  const own = unwrapMessage(msg?.message);

  const fromQuoted = pickMedia(quoted);
  if (fromQuoted?.hasUrl) return { ...fromQuoted, origin: 'quoted' };

  if (quoted && ctx?.stanzaId) {
    const orig = getOriginal(msg?.key?.remoteJid, ctx.stanzaId);
    const fromStore = pickMedia(unwrapMessage(orig?.message));
    if (fromStore?.hasUrl) return { ...fromStore, origin: 'store' };
  }

  const fromOwn = pickMedia(own);
  if (fromOwn?.hasUrl) return { ...fromOwn, origin: 'own' };

  const stripped = fromQuoted || fromOwn;
  if (stripped) {
    throw new Error(
      'WhatsApp entregó el medio citado SIN enlace de descarga y no tengo el original guardado ' +
      '(sucede si el bot se reinició entre el envío y el comando). Reenvía el archivo y responde de nuevo.',
    );
  }
  return null;
}

/** Descarga la media del mensaje (o del citado) a un archivo. Devuelve { type, path } o null. */
export async function mediaToFile(msg, outPath) {
  const src = resolveMediaSource(msg); // lanza error claro si el citado viene recortado
  if (!src) return null;
  const stream = await downloadContentFromMessage(src.meta, src.kind);
  const ws = fs.createWriteStream(outPath);
  for await (const chunk of stream) ws.write(chunk);
  await new Promise(r => ws.end(r));
  return { type: src.kind, path: outPath, meta: src.meta, origin: src.origin };
}

/** Imagen/video → sticker WebP 512x512.
 *  Animado: hasta 16 s con escalera de calidad hasta caber en ~490 KB (límite WA).
 *  Estático: escalera hasta ≤98 KB. `vf` = filtro extra (p.ej. 'hflip' para espejo). */
export async function toSticker(inPath, outPath, { animated = false, maxSeconds = 16, vf: extraVf = '' } = {}) {
  const extra = extraVf ? `,${extraVf}` : '';
  if (animated) {
    const tries = [
      { seconds: maxSeconds, fps: 15, quality: 72 },
      { seconds: Math.min(12, maxSeconds), fps: 12, quality: 55 },
      { seconds: Math.min(8, maxSeconds), fps: 10, quality: 45 },
      { seconds: Math.min(5, maxSeconds), fps: 8, quality: 35 },
    ];
    const CAP = 490_000; // WA animados ≈ 500 KB
    for (const t of tries) {
      const vf = `scale=512:512:force_original_aspect_ratio=decrease,fps=${t.fps}${extra}`;
      await run(ffmpegPath, [
        '-y', '-i', inPath, '-vf', vf, '-t', String(t.seconds),
        '-c:v', 'libwebp', '-lossless', '0', '-compression_level', '6',
        '-q:v', String(t.quality), '-loop', '0', '-preset', 'picture', '-an', outPath,
      ]);
      if (fs.statSync(outPath).size <= CAP) return outPath;
    }
    return outPath; // última escalera (la más pequeña)
  }
  const vf = `scale=512:512:force_original_aspect_ratio=decrease,format=rgba${extra}`;
  for (const q of [80, 65, 50, 35]) {
    await run(ffmpegPath, ['-y', '-i', inPath, '-vf', vf, '-frames:v', '1',
      '-c:v', 'libwebp', '-q:v', String(q), '-preset', 'picture', outPath]);
    if (fs.statSync(outPath).size <= 98_000) return outPath;
  }
  return outPath;
}

/** Sticker WebP → PNG (sharp extrae el primer frame; ffmpeg-static no decodifica webp animados) */
export async function toImage(inPath, outPath) {
  try {
    const { default: sharp } = await import('sharp');
    await sharp(inPath).png().toFile(outPath);
    return outPath;
  } catch {
    await run(ffmpegPath, ['-y', '-i', inPath, '-frames:v', '1', outPath]);
    return outPath;
  }
}

/** Duración en segundos vía ffprobe (0 si falla). ASÍNCRONO: no bloquea el
 *  event loop (un execFileSync colgado = pings sin responder = conexión 408). */
export async function probeDuration(file) {
  ensureFfmpegOnPath();
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'error', '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1', file,
    ], { timeout: 15000, windowsHide: true, maxBuffer: 1 << 20 });
    const d = parseFloat(String(stdout).trim());
    return Number.isFinite(d) && d > 0 ? d : 0;
  } catch { return 0; }
}

/** ¿El archivo TIENE pista de audio? (ffprobe -select_streams a).
 *  Pre-vuelo de .ss: los GIFs y videos mudos reventaban al vendor con
 *  "Stream map '0:a:0' matches no streams". */
export async function hasAudioStream(file) {
  ensureFfmpegOnPath();
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'error', '-select_streams', 'a',
      '-show_entries', 'stream=index', '-of', 'csv=p=0', file,
    ], { timeout: 15000, windowsHide: true, maxBuffer: 1 << 20 });
    return String(stdout).trim().length > 0;
  } catch { return false; }
}

/** Extrae la pista de audio de un video/archivo → Ogg/Opus. Lanza si no hay audio. */
export async function extractAudio(inPath, outPath) {
  ensureFfmpegOnPath();
  await run(ffmpegPath, ['-y', '-i', inPath, '-vn', '-c:a', 'libopus', '-b:a', '32k', outPath]);
  return outPath;
}

/** Repara/normaliza un OGG/Opus para que SUENE en WhatsApp (mismo anti-bug de
 *  los sound stickers v0.4.3): PTS limpios, mono 24 kHz voip, sin metadatos.
 *  Útil para audios extraídos de fuentes viejas/corruptas. Lanza si no decodifica. */
export async function repairAudio(inPath, outPath) {
  ensureFfmpegOnPath();
  await run(ffmpegPath, ['-y', '-i', inPath, '-vn', '-map', '0:a:0',
    '-af', 'aresample=async=1:first_pts=0,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.008',
    '-ar', '24000', '-ac', '1', '-c:a', 'libopus', '-application', 'voip',
    '-vbr', 'on', '-b:a', '48k', '-map_metadata', '-1', outPath]);
  return outPath;
}

/** Sticker WebP (+audio Ogg opcional) → MP4. Devuelve { durationSec, fps, frames }.
 *  Los frames se extraen con sharp porque ffmpeg-static NO decodifica webp animados. */
export async function stickerToVideo(webpPath, outPath, { audioPath = null } = {}) {
  const { default: sharp } = await import('sharp');
  const meta = await sharp(webpPath, { animated: true }).metadata();
  const pages = Math.max(1, Number(meta.pages) || 1);
  const delay0 = Array.isArray(meta.delay) && meta.delay[0] > 0 ? meta.delay[0] : 0;
  const fps = delay0 ? Math.max(1, Math.min(60, Math.round(1000 / delay0))) : 15;

  const dir = path.dirname(webpPath);
  const tag = path.basename(webpPath).replace(/\W/g, '') || 'stk';
  const pattern = path.join(dir, `fr_${tag}_%06d.png`);
  const frameAt = (i) => pattern.replace('%06d', String(i).padStart(6, '0'));
  const cleanup = [];
  // Paso con etiqueta: si ffmpeg falla, el error dice QUÉ ruta era
  const runStep = async (label, args) => {
    console.error('[tov→]', label, args.slice(-1)[0]?.slice?.(-30) || '');
    try { await run(ffmpegPath, args); }
    catch (e) { throw new Error(`[${label}] ${e.message}`); }
  };
  // entradas ilegibles → falla RUIDOSA y CLARA antes de ffmpeg
  const assertFile = (f, label) => {
    if (!f) return;
    const st = fs.statSync(f); // lanza si no existe
    if (st.size < 10) throw new Error(`${label} ilegible: solo ${st.size} bytes (${f})`);
    return st.size;
  };
  if (audioPath) {
    assertFile(audioPath, 'audio');
    const d = await probeDuration(audioPath);
    if (!(d >= 0.05)) {
      throw new Error(`audio del sticker ilegible: duración ${d}s — rehazlo con .ss`);
    }
  }
  try {
    for (let i = 0; i < pages; i++) {
      const f = frameAt(i);
      await sharp(webpPath, { page: i }).png().toFile(f);
      cleanup.push(f);
    }

    // sticker estático + audio → frame congelado durante TODO el audio
    if (pages === 1) {
      const frame = frameAt(0);
      if (audioPath) {
        const dur = Math.max(0.01, (await probeDuration(audioPath)) || 3);
        assertFile(frame, 'frame');
        console.error('[tov→] estatica+audio dur=', dur, 'frame=', fs.statSync(frame).size, 'B');
        await runStep('estatica+audio', ['-y', '-loop', '1', '-framerate', '15', '-i', frame,
          '-i', audioPath, '-map', '0:v', '-map', '1:a',
          '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-bf', '0', '-r', '15', '-b:v', '400k',
          '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart',
          '-use_editlist', '0', '-avoid_negative_ts', 'make_zero',
          '-t', dur.toFixed(3), outPath]);
        return { outPath, durationSec: dur, fps: 15, frames: 1 };
      }
      assertFile(frame, 'frame');
      await runStep('estatica', ['-y', '-loop', '1', '-framerate', '15', '-i', frame,
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-bf', '0', '-t', '3', '-movflags', '+faststart',
        '-use_editlist', '0', '-avoid_negative_ts', 'make_zero', outPath]);
      return { outPath, durationSec: 3, fps: 15, frames: 1 };
    }

    // animado → secuencia de frames a mp4
    const temp = audioPath ? path.join(dir, `anim_${tag}.mp4`) : outPath;
    if (temp !== outPath) cleanup.push(temp);
    await runStep('animado', ['-y', '-framerate', String(fps), '-start_number', '0', '-i', pattern,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-bf', '0', '-movflags', '+faststart',
      '-use_editlist', '0', '-avoid_negative_ts', 'make_zero', temp]);

    if (!audioPath) return { outPath, durationSec: pages / fps, fps, frames: pages };

    // con audio: LOOP del video hasta cubrir TODO el audio (el sonido manda).
    // Se re-codifica (no copy) para que los timestamps arranquen en 0 limpio
    const dur = Math.max(0.01, (await probeDuration(audioPath)) || pages / fps);
    assertFile(temp, 'video intermedio');
    console.error('[tov→] loop dur=', dur, 'temp=', fs.statSync(temp).size, 'B audio=', fs.statSync(audioPath).size, 'B');
    await runStep('loop', ['-y', '-stream_loop', '-1', '-i', temp, '-i', audioPath,
      '-map', '0:v', '-map', '1:a',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-bf', '0', '-preset', 'veryfast',
      '-c:a', 'aac', '-b:a', '96k',
      '-movflags', '+faststart', '-use_editlist', '0', '-avoid_negative_ts', 'make_zero',
      '-t', dur.toFixed(3), outPath]);
    return { outPath, durationSec: dur, fps, frames: pages };
  } finally {
    for (const f of cleanup) {
      try { fs.rmSync(f, { force: true }); } catch { /* noop */ }
    }
  }
}
