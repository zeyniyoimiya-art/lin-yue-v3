// boxes/factoo/commands.js — CAJITA: .factoo → verdad incómoda sin repetir
// Fase B del plan de frases: mismo motor (lib/pool.js) que .frasee.
import fs from 'node:fs';
import { pickUnseen } from '../../lib/pool.js';

const RAW = JSON.parse(fs.readFileSync(new URL('./factos.json', import.meta.url), 'utf8'));

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9áéíóúñü]+/g, '');
const POOL = (() => {
  const seen = new Set();
  const out = [];
  for (const t of RAW) {
    const n = norm(t);
    if (!n || seen.has(n) || String(t).length < 25) continue;
    seen.add(n);
    out.push(String(t));
  }
  return out;
})();

export const commands = [
  {
    name: 'factoo',
    aliases: ['facto', 'verdad'],
    category: 'frases',
    desc: `🔥 Verdad que la gente no acepta — ${POOL.length} y creciendo, sin repetir`,
    usage: '.factoo',
    async execute(ctx) {
      const r = pickUnseen('factoo', POOL);
      if (!r) return ctx.reply('No hay factos cargados.');
      await ctx.react('🔥');
      let txt = `🔥 *Factoo*\n\n${r.item}`;
      if (r.reset) txt += `\n\n♻️ Se acabaron las nuevas — reinicié el ciclo (${POOL.length} factos).`;
      await ctx.reply(txt);
    },
  },
];
