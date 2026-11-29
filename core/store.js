// core/store.js — almacenamiento JSON atómico (data/store.json)
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../config.js';

const FILE = path.join(DATA_DIR, 'store.json');
let cache = null;

export function load() {
  if (cache) return cache;
  try { cache = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { cache = {}; }
  cache.groups ||= {};
  cache.users ||= {};
  return cache;
}

export function save() {
  if (!cache) return;
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(cache, null, 2));
  fs.renameSync(tmp, FILE);
}

export function groupSettings(jid) {
  const s = load();
  s.groups[jid] ||= { antilink: false, welcome: false };
  return s.groups[jid];
}
