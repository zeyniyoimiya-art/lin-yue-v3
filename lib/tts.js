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

/** Sintetiza texto → Buffer MP3 (24 kHz/48 kbps mono). Lanza Error claro. */
export async function ttsToMp3(text, { voice = TTS_VOICE, maxChars = 600 } = {}) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, maxChars);
  if (!clean) throw new Error('texto vacío');
  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 15000,
    synthesisTimeoutMs: 60000,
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
    const t = setTimeout(() => fail(new Error('TTS timeout (65 s)')), 65000);
    if (typeof t.unref === 'function') t.unref();
  });
  const buf = Buffer.concat(chunks);
  if (!buf.length) throw new Error('TTS devolvió audio vacío');
  return buf;
}
