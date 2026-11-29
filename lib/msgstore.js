// lib/msgstore.js — caché LRU de mensajes entrantes.
// WhatsApp RECORTA url/directPath de los medios citados (contextInfo), pero el
// ORIGINAL llegó completo cuando se recibió → aquí lo guardamos para poder
// descargar cuando el citado venga sin enlace ("No valid media URL...").
const MAX = 600;
const map = new Map(); // `${jid}|${id}` -> WAMessage

export function remember(msg) {
  const id = msg?.key?.id;
  const jid = msg?.key?.remoteJid;
  if (!id || !jid) return;
  const k = `${jid}|${id}`;
  map.delete(k);
  map.set(k, msg);
  while (map.size > MAX) map.delete(map.keys().next().value);
}

export function getOriginal(jid, id) {
  if (!jid || !id) return null;
  return map.get(`${jid}|${id}`) || null;
}

export function clearStore() {
  map.clear();
}
