// lib/retry.js — reintentos de envío cuando WhatsApp cierra la conexión (408/428)
// Cada comando es una "caja": si un envío falla por conexión, se reintenta solo
// ese envío sin afectar a los demás comandos. ANTES de reintentar se espera a
// que la conexión vuelva (lib/link.js) — sin conexión, reintentar es inútil.
import { waitLinkOpen } from './link.js';

const RETRYABLE =
  /Connection Closed|Precondition Required|\b408\b|\b428\b|timed out|ECONN|websocket|socket is not open|Connection Failure|fetch failed|ENOTFOUND|ECONNRESET|EAI_AGAIN|ETIMEDOUT|network/i;

/**
 * Ejecuta fn(); si falla por un error de CONEXIÓN espera a que el socket vuelva
 * a estar open y reintenta con espera creciente. Errores que NO son de conexión
 * se lanzan de inmediato (una caja no reintentable no debe reintentarse).
 */
export async function withRetry(fn, { tries = 3, baseDelay = 3500, label = 'envío' } = {}) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      const msg = String(e?.message || e);
      if (!RETRYABLE.test(msg) || i === tries - 1) throw e;
      console.warn(`[${label}] falló (${msg.slice(0, 70)}) — esperando reconexión p/ reintento ${i + 1}/${tries - 1}...`);
      // 45 s: la reconexión de WA (backoff + fetch de versión + handshake)
      // puede superar los 20 s — con poco tiempo se le acaban los intentos
      const linked = await waitLinkOpen(45000);
      if (!linked) throw e; // sin conexión no hay nada que reintentar
      await new Promise((r) => setTimeout(r, Math.min(baseDelay * (i + 1), 8000)));
    }
  }
  throw lastErr;
}
