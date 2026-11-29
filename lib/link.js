// lib/link.js — puerta de reconexión: withRetry ESPERA a que el socket vuelva
// a estar 'open' antes de reintentar (evita el "Connection Closed" en cadena
// mientras WhatsApp tarda en reconectar).
let open = false;
const waiters = new Set();

export function setLink(v) {
  open = !!v;
  if (open) {
    for (const w of [...waiters]) w();
    waiters.clear();
  }
}

export function isLinkOpen() {
  return open;
}

/** Resuelve true cuando hay conexión, false si pasa el timeout. */
export function waitLinkOpen(timeoutMs = 20000) {
  if (open) return Promise.resolve(true);
  return new Promise((resolve) => {
    const t = setTimeout(() => {
      waiters.delete(fn);
      resolve(false);
    }, timeoutMs);
    const fn = () => {
      clearTimeout(t);
      resolve(true);
    };
    waiters.add(fn);
  });
}
