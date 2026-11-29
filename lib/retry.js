// lib/retry.js — reintentos de envío cuando WhatsApp cierra la conexión (408/428)
// Cada comando es una "caja": si un envío falla por conexión, se reintenta solo
// ese envío sin afectar a los demás comandos.

const RETRYABLE =
  /Connection Closed|Precondition Required|\b408\b|\b428\b|timed out|ECONN|websocket|socket is not open|Connection Failure/i;

/**
 * Ejecuta fn(); si falla por un error de CONEXIÓN reintenta con espera creciente.
 * Errores que NO son de conexión se lanzan de inmediato (una caja no reintentable
 * no debe reintentarse — es otro tipo de bug).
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
      const wait = baseDelay * (i + 1);
      console.warn(`[${label}] falló (${msg.slice(0, 70)}) — reintento ${i + 1}/${tries - 1} en ${wait}ms`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
  throw lastErr;
}
