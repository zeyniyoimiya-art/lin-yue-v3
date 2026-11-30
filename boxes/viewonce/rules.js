// boxes/viewonce/rules.js — lógica pura de "una sola vista" (testeable)
import { unwrapMessage } from '../../lib/media.js';

const VO_WRAPPERS = [
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'viewOnceMessageExtension',
];

/** ¿El mensaje citado es de una sola vista? (wrapper o flag viewOnce) */
export function isViewOnce(quoted) {
  if (!quoted || typeof quoted !== 'object') return false;
  if (VO_WRAPPERS.some((k) => quoted[k])) return true;
  const inner = unwrapMessage(quoted) || {};
  const m = inner.imageMessage || inner.videoMessage || inner.audioMessage;
  return Boolean(m?.viewOnce);
}

/**
 * Payload para REENVIAR el medio como normal (sin viewOnce → lo ve todo el mundo).
 * Nunca incluye la flag viewOnce: la idea es que quede como archivo común.
 */
export function sendPayloadFor(kind, buf, { mimetype, caption } = {}) {
  if (kind === 'image') {
    return caption ? { image: buf, caption } : { image: buf };
  }
  if (kind === 'video') {
    return {
      video: buf,
      ...(caption ? { caption } : {}),
      ...(mimetype ? { mimetype } : {}),
    };
  }
  if (kind === 'audio') {
    // ptt:false → audio normal (no nota de voz), reproducible por todos
    return { audio: buf, mimetype: mimetype || 'audio/ogg; codecs=opus', ptt: false };
  }
  throw new Error(`kind no soportado: ${kind}`);
}
