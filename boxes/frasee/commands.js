// boxes/frasee/commands.js — CAJITA: .frasee → frase de filósofo sin repetir
import fs from 'node:fs';
import { pickUnseen } from '../../lib/pool.js';

const RAW = JSON.parse(fs.readFileSync(new URL('./frases.json', import.meta.url), 'utf8'));

// dedupe defensivo al cargar (por si un merge futuro trae repes)
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9áéíóúñü]+/g, '');
const POOL = (() => {
  const seen = new Set();
  const out = [];
  for (const q of RAW) {
    const n = norm(q.t);
    if (!n || seen.has(n) || !q.a || String(q.t).length < 15) continue;
    seen.add(n);
    out.push(q);
  }
  return out;
})();

export const commands = [
  {
    name: 'frasee',
    aliases: ['frase', 'filosofo'],
    category: 'frases',
    desc: `🏛️ Frase de un filósofo — ${POOL.length} y creciendo, sin repetir nunca`,
    usage: '.frasee',
    async execute(ctx) {
      const r = pickUnseen('frasee', POOL);
      if (!r) return ctx.reply('No hay frases cargadas.');
      await ctx.react('🏛️');
      const { a, t } = r.item;
      let txt = `🏛️ *${a}*\n\n_«${t}»_`;
      if (r.reset) txt += `\n\n♻️ Se acabaron las nuevas — reinicié el ciclo (${POOL.length} frases).`;
      await ctx.reply(txt);
    },
  },
];
