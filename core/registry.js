// core/registry.js — CARGADOR DE CAJITAS.
// Cada subdirectorio de boxes/ es una cajita aislada con su box.js.
// El bot solo ve: "N cajitas · M comandos". Si algo falla, el error nombra la cajita.
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const commands = new Map();
export const aliases = new Map();
export const boxes = new Map();

/** Carga todas las cajitas de boxesDir. Nunca lanza: los fallos vuelven en `errors`. */
export async function loadBoxes(boxesDir) {
  commands.clear();
  aliases.clear();
  boxes.clear();
  const errors = [];
  let entries = [];
  try {
    entries = await readdir(boxesDir, { withFileTypes: true });
  } catch {
    return { boxes: 0, count: 0, errors: [`no existe el directorio de cajitas: ${boxesDir}`] };
  }
  for (const e of entries.filter(e => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const file = path.join(boxesDir, e.name, 'box.js');
    let mod;
    try {
      mod = await import(pathToFileURL(file).href);
    } catch (err) {
      errors.push(`caja "${e.name}": no pude cargar box.js — ${err.message}`);
      continue;
    }
    const box = mod.box;
    if (!box || typeof box.name !== 'string' || !Array.isArray(box.commands)) {
      errors.push(`caja "${e.name}": box.js debe exportar box = { name, title, commands: [...] }`);
      continue;
    }
    const meta = {
      name: box.name,
      title: box.title || box.name,
      description: box.description || '',
      file: path.join(e.name, 'box.js'),
      version: box.version || '0.0.0',
      // eventos a los que la cajita se suscribe (p.ej. onParticipantAdd)
      events: box.events && typeof box.events === 'object' ? box.events : null,
      count: 0,
    };
    for (const c of box.commands) {
      if (!c || typeof c.name !== 'string' || typeof c.execute !== 'function') {
        errors.push(`[${box.name}] comando inválido (necesita { name, execute })`);
        continue;
      }
      const key = c.name.toLowerCase();
      if (commands.has(key)) {
        errors.push(`[${box.name}] nombre duplicado "${key}" (ya lo registra la caja "${commands.get(key).box}")`);
        continue;
      }
      c.box = box.name; // ← etiqueta de cajita en CADA comando
      if (!c.category) c.category = box.name;
      if (Array.isArray(c.aliases)) c.aliases = c.aliases.map(a => String(a).toLowerCase());
      commands.set(key, c);
      for (const a of c.aliases || []) if (!commands.has(a) && !aliases.has(a)) aliases.set(a, c);
      meta.count++;
    }
    boxes.set(box.name, meta);
  }
  return { boxes: boxes.size, count: commands.size, errors };
}

export function find(name) {
  const key = String(name || '').toLowerCase().trim();
  return commands.get(key) || aliases.get(key) || null;
}

/** Agrupa comandos por CAJITA (para el menú futuro). */
export function byCategory() {
  const map = new Map();
  for (const [name, cmd] of commands) {
    const key = cmd.box || 'sin-caja';
    if (!map.has(key)) map.set(key, []);
    map.get(key).push({ name, cmd });
  }
  return map;
}
