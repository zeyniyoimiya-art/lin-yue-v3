// lib/tts.js — TTS gratis con la voz neural de Edge (SIN api key · economía q)
//
// Regla de la casa: INVESTIGAR AL CONSTRUIR. Hallazgo nov2026: Microsoft cambió
// el token Sec-MS-GEC en octubre2026 y rompió todo de golpe (403):
//   · msedge-tts ≤2.0.x  → muerto (endpoint viejo)
//   · msedge-tts 2.1.0   → muerto desde el27/oct/2026
//   · msedge-tts 2.1.1   → VIVO (token v2,25/oct/2026) ← pineado EXACTO en package.json
// Si algún día responde 403/handshake: buscar versión nueva en npm, NO reescribir.
// Plan B documentado: NVIDIA Magpie TTS (endpoint free con la key nvapi, pero gRPC).
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import ffmpegPath from 'ffmpeg-static';
import { run, probeDuration } from './media.js';

export const TTS_VOICE = process.env.TTS_VOICE || 'es-ES-ElviraNeural';

/** Escapa el texto para el SSML interno (msedge-tts lo inyecta sin validar). */
export function escapeSsml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Límites REALES (investigado nov2026): el servicio de Edge exige ≤4096 BYTES
// por petición y tiene techo de ~10 min de audio. La comunidad (edge-tts Python,
// plugins Obsidian) lo resuelve troceando en fronteras naturales → nosotros
// troceamos a ≤3500 bytes por oración y pedimos tope de8000 chars (≈9 min).
export const TTS_MAX_CHARS = 8000;
export const TTS_CHUNK_BYTES = 3500;

/** Quita markdown/ruido para que NO lea asteriscos ni viñetas en voz alta. */
export function cleanForSpeech(s) {
  return String(s || '')
    .replace(/^\s*[-*•]\s+/gm, '')      // viñetas
    .replace(/[*_`#>~]/g, '')             // negritas/código/citas
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Trocea en fragmentos ≤chunkBytes cortando por FRONTERAS de oración
 * (los límites de4096 bytes son por petición al servicio).
 */
export function splitForSpeech(text, chunkBytes = TTS_CHUNK_BYTES) {
  // match (no split): conserva el espacio FINAL de cada oración → al concatenar no se pegan
  const sentences = String(text).match(/[^.!?…]+[.!?…]*\s*|.+/g) || [String(text)];
  const out = [];
  let cur = '';
  const flush = () => {
    if (cur.trim()) out.push(cur.trim());
    cur = '';
  };
  for (let s of sentences) {
    while (Buffer.byteLength(s, 'utf8') > chunkBytes) {
      let cut = Math.min(s.length, Math.floor(chunkBytes / 2));
      while (Buffer.byteLength(s.slice(0, cut), 'utf8') > chunkBytes) {
        cut = Math.floor(cut * 0.8);
      }
      const sp = s.lastIndexOf(' ', cut);
      if (sp > cut * 0.5) cut = sp;
      out.push(s.slice(0, cut).trim());
      s = s.slice(cut).trimStart();
    }
    if (Buffer.byteLength(cur + s, 'utf8') > chunkBytes) flush();
    cur += s;
  }
  flush();
  return out.length ? out : [String(text)];
}

/**
 * Sintetiza texto → Buffer MP3 (v0.13.1): limpieza + tope explícito +
 * troceado por límites del servicio + reintentos PROPIOS por trozo.
 */
export async function ttsToMp3(text, {
  voice = TTS_VOICE, maxChars = TTS_MAX_CHARS, chunkBytes = TTS_CHUNK_BYTES, tries = 3,
} = {}) {
  const clean = cleanForSpeech(text);
  if (!clean) throw new Error('texto vacío');
  if (clean.length > maxChars) {
    throw new Error(`texto muy largo: ${clean.length} caracteres (máx ${maxChars} ≈9 min de audio)`);
  }
  const pieces = splitForSpeech(clean, chunkBytes);
  const parts = [];
  for (const piece of pieces) {
    let lastErr;
    let ok = null;
    for (let i = 0; i < tries; i++) {
      try {
        ok = await synthOnce(piece, voice);
        break;
      } catch (e) {
        lastErr = e;
        console.warn(`🔊 tts trozo ${pieces.indexOf(piece) + 1}/${pieces.length} intento ${i + 1}/${tries}: ${String(e.message || e).slice(0, 80)}`);
        if (i < tries - 1) await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
      }
    }
    if (!ok) throw lastErr;
    parts.push(ok);
  }
  if (pieces.length > 1) console.log(`🔊 tts: ${pieces.length} trozos (límite servicio4096 B)`);
  return Buffer.concat(parts);
}

async function synthOnce(clean, voice) {
  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 10000,
    synthesisTimeoutMs: 25000,
  });
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const { audioStream } = tts.toStream(escapeSsml(clean));
  const chunks = [];
  await new Promise((resolve, reject) => {
    let done = false;
    const ok = () => {
      if (done) return;
      done = true;
      resolve();
    };
    const fail = (e) => {
      if (done) return;
      done = true;
      reject(e);
    };
    audioStream.on('data', (c) => chunks.push(c));
    audioStream.on('end', ok);
    audioStream.on('close', ok);
    audioStream.on('error', fail);
    const t = setTimeout(() => fail(new Error('TTS timeout (30 s)')), 30000);
    if (typeof t.unref === 'function') t.unref();
  });
  const buf = Buffer.concat(chunks);
  if (!buf.length) throw new Error('TTS devolvió audio vacío');
  return buf;
}

/**
 * MP3 → OGG/opus listo para nota de voz, garantizando duración mínima (1 s).
 * WhatsApp puede desechar ptt demasiado cortos → si hace falta, se rellena
 * con silencio (apad). Devuelve { secs }.
 */
export async function mp3ToOgg(mp3Path, oggPath, { minSecs = 1.0 } = {}) {
  const base = ['-y', '-i', mp3Path, '-c:a', 'libopus', '-b:a', '48k'];
  await run(ffmpegPath, [...base, oggPath]);
  let secs = await probeDuration(oggPath);
  if (!(secs >= minSecs)) {
    await run(ffmpegPath, [...base, '-af', `apad=pad_dur=${minSecs + 0.5}`, oggPath]);
    secs = await probeDuration(oggPath);
  }
  return { secs: Number.isFinite(secs) ? secs : 0 };
}
