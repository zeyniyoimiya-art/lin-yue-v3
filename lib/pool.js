// lib/pool.js — sorteos SIN repetir, persistidos en disco (v0.14.0)
// Regla del usuario: "si ya salió que no vuelva a salir" → el historial vive en
// data/pools/<id>.json y SOBREVIVE reinicios. Al agotarse el pool se reinicia
// el ciclo avisando (un pool muerto no sirve de nada).
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../config.js';

const poolsDir = () => process.env.POOLS_DIR || path.join(DATA_DIR, 'pools');
const seenPath = (id) => path.join(poolsDir(), `${id}.json`);

function loadSeen(id) {
  try {
    return new Set(JSON.parse(fs.readFileSync(seenPath(id), 'utf8')));
  } catch {
    return new Set();
  }
}

function saveSeen(id, set) {
  try {
    fs.mkdirSync(poolsDir(), { recursive: true });
    fs.writeFileSync(seenPath(id), JSON.stringify([...set]));
  } catch (e) {
    console.error('pool: no guardé historial:', e.message);
  }
}

/**
 * Siguiente ítem del pool `id` sin repetir. Devuelve
 *   { item, reset, remaining }
 * reset=true → se agotó y el ciclo volvió a empezar (ya queda marcado el actual).
 */
export function pickUnseen(id, items) {
  if (!Array.isArray(items) || !items.length) return null;
  const seen = loadSeen(id);
  const fresh = [];
  for (let i = 0; i < items.length; i++) if (!seen.has(i)) fresh.push(i);
  if (!fresh.length) {
    const idx = Math.floor(Math.random() * items.length);
    saveSeen(id, new Set([idx]));
    return { item: items[idx], reset: true, remaining: items.length - 1 };
  }
  const idx = fresh[Math.floor(Math.random() * fresh.length)];
  seen.add(idx);
  saveSeen(id, seen);
  return { item: items[idx], reset: false, remaining: fresh.length - 1 };
}
