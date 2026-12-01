// lib/waversion.js — resuelve la versión de WhatsApp Web para el handshake.
// 405 (client_too_old) = WhatsApp RECHAZA la conexión si la versión anunciada
// está vieja. Fuentes, en orden:
//   1) fetchLatestWaWebVersion → lee lo que web.whatsapp.com sirve AHORA
//   2) fetchLatestBaileysVersion → lista en GitHub (puede venir vieja o dar 503)
//   3) lastKnown → la última versión que funcionó en este proceso
//   4) null → versión empaquetada de Baileys (último recurso)

function withTimeout(p, ms) {
  let t;
  const timeout = new Promise((_, rej) => {
    t = setTimeout(() => rej(new Error('timeout')), ms);
  });
  return Promise.race([
    Promise.resolve(p).finally(() => clearTimeout(t)),
    timeout,
  ]);
}

const isVersionArray = (v) =>
  Array.isArray(v) && v.length >= 2 && v.every((n) => Number.isFinite(n));

/**
 * Prueba cada resolver hasta obtener una versión válida.
 * @param {Array<() => Promise<any>>} resolvers — en orden de preferencia
 * @param {{ timeoutMs?: number, lastKnown?: number[]|null }} opts
 * @returns {Promise<number[]|null>}
 */
export async function resolveWaVersion(resolvers, { timeoutMs = 5000, lastKnown = null } = {}) {
  for (const fn of resolvers) {
    if (typeof fn !== 'function') continue;
    try {
      const out = await withTimeout(fn(), timeoutMs);
      const v = Array.isArray(out) ? out : out?.version;
      if (isVersionArray(v)) return v;
    } catch { /* siguiente fuente */ }
  }
  return lastKnown;
}
