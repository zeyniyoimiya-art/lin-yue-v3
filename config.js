// config.js — carga .env + rutas. v3: las cajitas viven en boxes/
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = __dirname;
export const DATA_DIR = path.join(ROOT, 'data');
export const AUTH_DIR = path.join(DATA_DIR, 'auth');
export const BOXES_DIR = path.join(ROOT, 'boxes'); // ← cajitas

function loadEnv() {
  const p = path.join(ROOT, '.env');
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
loadEnv();

export const config = {
  botName: process.env.BOT_NAME || 'Lin Yue',
  prefix: process.env.PREFIX || '.',
  ownerNumber: process.env.OWNER_NUMBER || '',
  channelUrl: process.env.CHANNEL_URL || 'https://whatsapp.com/channel/0029Vb8t9yY0m5i1O3tN6S1h',
  nvidiaKey: process.env.NVIDIA_API_KEY || '',
  nvidiaModel: process.env.NVIDIA_MODEL || 'meta/llama-3.3-70b-instruct',
  maxSoundSec: Math.min(600, Math.max(10, parseInt(process.env.SOUND_MAX_SEC || '600', 10) || 600)),
};
