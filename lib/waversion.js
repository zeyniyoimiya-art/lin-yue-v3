// lib/waversion.js — resuelve la versión de WhatsApp Web para el handshake.
// REGLA (instrucción del owner): SIEMPRE la ÚLTIMA versión conocida.
// 405 (client_too_old) = WhatsApp RECHAZA la conexión si la versión anunciada
// está vieja. Política:
//   1) Fuente PRIMARIA (fetchLatestWaWebVersion → lo que web.whatsapp.com
//      sirve AHORA) → si responde, esa manda (es la aceptada por definición).
//   2) Si falla: entre los respaldos (lista Baileys de GitHub + la última que
//      funcionó en este proceso) gana la MÁS NUEVA — nunca regresar a una
//      versión más vieja de la que ya conocemos (anti-"volverse a julio").
//   3) Si no hay nada → null (versión empaquetada de Baileys, último recurso).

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

/** Comparación lexicográfica de arrays de versión: [2,3000,9] < [2,3000,10]. */
function cmpVersion(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

async function getOne(fn, timeoutMs) {
  try {
    const out = await withTimeout(fn(), timeoutMs);
    const v = Array.isArray(out) ? out : out?.version;
    return isVersionArray(v) ? v : null;
  } catch { return null; }
}

/**
 * @param {Array<() => Promise<any>>} resolvers — [primaria, …respaldos]
 * @param {{ timeoutMs?: number, lastKnown?: number[]|null }} opts
 * @returns {Promise<number[]|null>}
 */
export async function resolveWaVersion(resolvers, { timeoutMs = 5000, lastKnown = null } = {}) {
  const fns = resolvers.filter((f) => typeof f === 'function');
  const [primary, ...rest] = fns;

  // 1) la fuente viva manda si responde
  if (primary) {
    const v = await getOne(primary, timeoutMs);
    if (v) return v;
  }

  // 2) entre respaldos → la MÁS NUEVA conocida
  const candidates = [];
  if (isVersionArray(lastKnown)) candidates.push(lastKnown);
  for (const v of await Promise.all(rest.map((fn) => getOne(fn, timeoutMs)))) {
    if (v) candidates.push(v);
  }
  if (!candidates.length) return null;
  return candidates.reduce((best, v) => (cmpVersion(v, best) > 0 ? v : best));
}
