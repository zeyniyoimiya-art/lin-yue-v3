// lib/msgstore.js — caché LRU de mensajes entrantes.
import fs from 'node:fs';
import path from 'node:path';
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

// ── copias de view-once (v0.12.1) ─────────────────────────────────
// WhatsApp recorta/bloquea el contenido de una sola vista DESPUÉS de abrirlo
// y el citado llega SIN url → guardamos el contenido AL LLEGAR (bytes o
// texto), en memoria + disco (data/vo/). El disco sobrevive a reinicios;
// solo un re-login (borrar data/) lo pierde.
let voDir = null; // null → solo memoria (tests)
const VO_MAX = 80;
const voMap = new Map(); // `${jid}|${id}` -> {kind,mimetype,caption?,text?,buf?}
const safe = (s) => String(s).replace(/[^\w.-]/g, '_').slice(0, 90);

export function setVoDir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    voDir = dir;
  } catch {
    voDir = null;
  }
}

export function saveVo(jid, id, payload) {
  if (!jid || !id || !payload) return;
  const k = `${jid}|${id}`;
  voMap.delete(k);
  voMap.set(k, payload);
  while (voMap.size > VO_MAX) voMap.delete(voMap.keys().next().value);
  if (!voDir) return;
  try {
    const base = path.join(voDir, safe(id));
    const { buf, ...meta } = payload;
    fs.writeFileSync(`${base}.json`, JSON.stringify({ ...meta, jid, id }));
    if (buf) fs.writeFileSync(`${base}.bin`, buf);
    // poda simple: si hay demasiados archivos, fuera los más viejos
    const files = fs.readdirSync(voDir);
    if (files.length > 240) {
      const stat = files.map((f) => ({ f, t: fs.statSync(path.join(voDir, f)).mtimeMs }))
        .sort((a, b) => a.t - b.t);
      for (const { f } of stat.slice(0, 120)) fs.rmSync(path.join(voDir, f), { force: true });
    }
  } catch (e) {
    console.error('vo: no guardé copia en disco:', e.message);
  }
}

export function getVo(jid, id) {
  if (!jid || !id) return null;
  const k = `${jid}|${id}`;
  const hit = voMap.get(k);
  if (hit) {
    voMap.delete(k);
    voMap.set(k, hit);
    return hit;
  }
  if (!voDir) return null;
  try {
    const base = path.join(voDir, safe(id));
    const meta = JSON.parse(fs.readFileSync(`${base}.json`, 'utf8'));
    if (meta.jid !== jid) return null;
    let buf;
    if (fs.existsSync(`${base}.bin`)) buf = fs.readFileSync(`${base}.bin`);
    const payload = { ...meta, ...(buf ? { buf } : {}) };
    delete payload.jid;
    delete payload.id;
    voMap.set(k, payload);
    return payload;
  } catch {
    return null;
  }
}

export function clearVo() {
  voMap.clear();
}
