// boxes/sticker/engine.js — LÓGICA PURA de la cajita sticker (sin I/O):
import { extractSoundStickerInfo } from '../../vendor/wa-sound-sticker/index.js';
// (línea original:)
//   1) FUSIÓN  → cómo acomodar N imágenes en un lienzo 512×512.
//   2) DURACIÓN POR TAMAÑO → los segundos que caben salen del presupuesto de bytes.
// El resto de la caja (ffmpeg, WhatsApp) vive en commands.js; aquí solo matemática
// testeable, que es lo que queremos poder cambiar sin tocar nada más.

/** Límites de WhatsApp en bytes. */
export const LIMITS = {
  image: 98_000,   // sticker estático
  anim: 490_000,   // sticker animado
  sound: 950_000,  // sound sticker (webp + ogg)
};

/**
 * Cuántos segundos caben en `budget` bytes a `bitrate` bps.
 * usableBytes = budget * (1 - overhead); bits = usableBytes * 8; s = bits / bitrate.
 */
export function maxDurationForBudget(budget, { bitrate = 12_000, overhead = 0.08 } = {}) {
  if (!(budget > 0) || !(bitrate > 0)) return 0;
  return (budget * (1 - overhead) * 8) / bitrate;
}

/** Bitrate (bps) para que `seconds` quepan en `budget` (con techo/piso realistas). */
export function bitrateForDuration(seconds, { budget = LIMITS.sound, overhead = 0.08, min = 8_000, max = 48_000 } = {}) {
  if (!(seconds > 0)) return min;
  const bps = Math.ceil((budget * (1 - overhead) * 8) / seconds);
  return Math.max(min, Math.min(max, bps));
}

/**
 * PLAN DE DURACIÓN POR TAMAÑO: dado un origen de N segundos, decide cuánto dura
 * el sticker según lo que quepa en el presupuesto (el límite manda el archivo).
 */
export function planBySize({ sourceSeconds = 0, budget = LIMITS.sound } = {}) {
  const secs = Number(sourceSeconds) || 0;
  const maxSec = maxDurationForBudget(budget, { bitrate: 12_000 });
  const duration = Math.min(secs, maxSec);
  const bitrate = bitrateForDuration(duration, { budget });
  const fits = secs <= maxSec;
  return {
    duration,                                  // ← duración final EN BASE AL TAMAÑO
    bitrate,
    maxDuration: maxSec,
    fitsAtSource: fits,
    action: fits ? 'full' : 'trim',
  };
}

/** Rejilla de fusión: posiciones de cada imagen en el lienzo 512×512. */
export function fusionLayout(count) {
  if (!Number.isInteger(count) || count < 2 || count > 4) {
    throw new Error(`la fusión necesita 2–4 imágenes (llegaron ${count})`);
  }
  if (count === 2) {
    return [
      { left: 0, top: 0, w: 512, h: 256 },
      { left: 0, top: 256, w: 512, h: 256 },
    ];
  }
  return Array.from({ length: count }, (_, i) => ({
    left: (i % 2) * 256,
    top: Math.floor(i / 2) * 256,
    w: 256,
    h: 256,
  }));
}

/**
 * Elige de qué lado (adjunto o citado) viene un tipo de media.
 * keys: p.ej. ['imageMessage','stickerMessage'] — devuelve { side, key, container } o null.
 */
/** Extensión de archivo según el campo de mensaje.
 *  ffmpeg EXIGE ext correcta: guardar un sticker (webp) como ".src" hacía que
 *  abriera el archivo sin paquetes → "Nothing was written into output file". */
export function extForPick(key) {
  if (key === 'videoMessage') return 'mp4';
  if (key === 'stickerMessage') return 'webp';
  if (key === 'imageMessage') return 'jpg';
  if (key === 'audioMessage') return 'ogg';
  return 'bin';
}

/**
 * Localiza el sticker CON SONIDO y de DÓNDE descargarlo.
 * WhatsApp recorta url/directPath de lo citado (contextInfo) → si el citado
 * no trae audio descargable, se intenta el ORIGINAL cacheado (lib/msgstore).
 * Devuelve { info, source } — source=null cuando no hay audio accesible.
 * (extractSoundStickerInfo desenvuelve solo audioStickerMessage y company.)
 */
export function pickSoundSticker(content, original = null) {
  const direct = content ? extractSoundStickerInfo(content) : null;
  if (direct?.hasAudio) return { info: direct, source: content };
  const fromOrig = original ? extractSoundStickerInfo(original) : null;
  if (fromOrig?.hasAudio) {
    return { info: fromOrig, source: { key: original.key, message: original.message } };
  }
  return { info: direct || fromOrig, source: null };
}

export function pickSide(own, quoted, keys) {
  if (own) for (const k of keys) if (own[k]) return { side: 'own', key: k, container: own };
  if (quoted) for (const k of keys) if (quoted[k]) return { side: 'quoted', key: k, container: quoted };
  return null;
}

const AUDIO_FILE = /\.(opus|ogg|oga|mp3|m4a|aac|wav|flac)$/i;

/**
 * Lado de AUDIO en cualquier formato: nota de voz (audioMessage) O documento
 * con mimetype/extensión de audio (.opus, .mp3, .m4a, .wav…). Los documentos
 * que NO son audio (PDF…) devuelven null.
 */
export function pickAudio(own, quoted) {
  const direct = pickSide(own, quoted, ['audioMessage']);
  if (direct) return direct;
  for (const [c, side] of [[own, 'own'], [quoted, 'quoted']]) {
    const d = c?.documentMessage;
    if (!d) continue;
    const mime = String(d.mimetype || '');
    const fname = String(d.fileName || '');
    if (mime.startsWith('audio/') || AUDIO_FILE.test(fname)) {
      return { side, key: 'documentMessage', container: c };
    }
  }
  return null;
}
