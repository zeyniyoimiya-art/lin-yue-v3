// boxes/sticker/pending.js — "lados pendientes" para .sc:
// el usuario manda la IMAGEN/sticker con .sc y LUEGO el audio con .sc (o al
// revés) — aunque vayan en mensajes separados, el bot los une. Caduca en 15 min.
const TTL_MS = 15 * 60 * 1000;
const slots = new Map(); // jid -> { image?: {jid,id,at}, audio?: {...} }

export function setPending(jid, kind, key, at = Date.now()) {
  if (!jid || !kind || !key?.id) return;
  if (!slots.has(jid)) slots.set(jid, {});
  slots.get(jid)[kind] = { jid: key.jid || jid, id: key.id, at };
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
  return { jid: p.jid, id: p.id };
}

export function clearPending(jid) {
  slots.delete(jid);
}
