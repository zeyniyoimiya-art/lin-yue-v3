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

/**
 * Sintetiza texto → Buffer MP3 con REINTENTOS PROPIOS (v0.12.3).
 * El primer intento a veces se cuelga/falla de forma transitoria (conexión fría
 * al servicio de Edge) — en el bot se percibía como "los cortos no funcionan".
 * Cualquier error se reintenta (no solo los de red):3 intentos con espera.
 */
export async function ttsToMp3(text, { voice = TTS_VOICE, maxChars = 600, tries = 3 } = {}) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, maxChars);
  if (!clean) throw new Error('texto vacío');
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      return await synthOnce(clean, voice);
    } catch (e) {
      lastErr = e;
      console.warn(`🔊 tts intento ${i + 1}/${tries} falló: ${String(e.message || e).slice(0, 90)}`);
      if (i < tries - 1) await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw lastErr;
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
