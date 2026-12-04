// lib/reconnect.js — tabla de decisión para connection.close (v0.13.0)
//
// Investigado (regla de la casa) en nov2026 — fuentes: Baileys wiki
// (troubleshooting/session-management) + tabla de códigos de desconexión:
//   401 loggedOut            → la sesión ya NO sirve: borrar auth y pedir QR
//   500 badSession           → sesión corrupta: borrar auth y pedir QR
//   411 multideviceMismatch  → enlace incompatible: borrar auth y pedir QR
//   515 restartRequired      → NORMAL tras escanear el QR: reconectar YA
//   440 connectionReplaced   → OTRA instancia con la misma sesión: backoff largo
//   408/428/… ( resto )      → backoff normal (red caída, timeout, etc.)
//
// Así el bot se auto-cura: cuando WhatsApp echa la sesión, él mismo borra
// SOLO data/auth (conserva data/vo y el resto), reinicia y sale el QR —
// el usuario ya no tiene que borrar carpetas a mano.

export const FRESH_AUTH_CODES = [401, 500, 411];

/** Clasifica el código de cierre → qué hacer. Puro, testeable. */
export function classifyClose(code) {
  if (FRESH_AUTH_CODES.includes(code)) {
    return { action: 'fresh-auth', wait: 0 };
  }
  if (code === 515) return { action: 'instant', wait: 400 };
  if (code === 440) {
    return { action: 'backoff', wait: 8000, warn: 'Otra instancia está usando esta sesión (ventana duplicada?)' };
  }
  return { action: 'backoff', wait: null };
}

/**
 * ¿Frenamos el auto-limpieza? Si WhatsApp echa la sesión3 veces en10 min
 * aunque la limpiemos, algo más profundo va mal → mejor parar y dar
 * instrucciones manuales que emitir QRs en bucle.
 */
export function shouldStopFreshAuth(history, { max = 3, windowMs = 600000, now = Date.now } = {}) {
  const t = now();
  return history.filter((x) => t - x < windowMs).length >= max;
}
