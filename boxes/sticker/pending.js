// boxes/sticker/pending.js — "lados pendientes" para .sc:
// el usuario manda la IMAGEN/sticker con .sc y LUEGO el audio con .sc (o al
// revés) — aunque vayan en mensajes separados, el bot los une.
// IMPORTANTE: el pendiente guarda el CONTENIDO del medio DENTRO (no una
// referencia) — los mensajes propios no siempre están en la caché de mensajes
// (lib/msgstore.js), así que no dependemos de ella. Caduca en 15 min.
const TTL_MS = 15 * 60 * 1000;
const slots = new Map(); // jid -> { image?: {id, container, at}, audio?: {...} }

export function setPending(jid, kind, entry, at = Date.now()) {
  if (!jid || !kind || !entry?.container) return;
  if (!slots.has(jid)) slots.set(jid, {});
  slots.get(jid)[kind] = { id: entry.id || null, container: entry.container, at };
}

/** Entrega el lado guardado UNA sola vez (consume). null si no hay o expiró. */
export function takePending(jid, kind, now = Date.now()) {
  const s = slots.get(jid);
  const p = s?.[kind];
  if (!p) return null;
  if (now - p.at > TTL_MS) {
    delete s[kind];
    return null;
  }
  delete s[kind];
  return { id: p.id, container: p.container };
}

export function clearPending(jid) {
  slots.delete(jid);
}
