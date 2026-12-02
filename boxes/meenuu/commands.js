// boxes/meenuu/commands.js — cajita de UN comando (Fase 2)
// OJO: el nombre es MEENUU a propósito. Con el prefijo sin punto (bare de la
// Fase 1), un comando llamado "menu" se dispararía en CUALQUIER mensaje que
// contenga esa palabra. "meenuu" no aparece en ningún texto normal.
import { boxes, byCategory, commands as allCommands } from '../../core/registry.js';
import { config } from '../../config.js';

// Secciones fijas en el orden en que se muestran; lo no listado cae en "Otros".
const SECTIONS = [
  { icon: '🧩', label: 'Stickers', order: ['s', 'sg', 'ss', 'tov', 'toimg', 'fus', 'dur', 'sc', 'saud', 'flip'] },
  { icon: '🛡️', label: 'Grupo', order: ['kick', 'promote', 'demote', 'admins', 'autokick'] },
  { icon: '👁️', label: 'Vista única', order: ['viewonce'] },
  { icon: '🤖', label: 'Utilidad', order: ['meenuu'] },
];

function line(cmd) {
  const alias = (cmd.aliases || []).length ? ` [${cmd.aliases.join(', ')}]` : '';
  return `.${cmd.name}${alias} — ${cmd.desc || ''}`.trimEnd();
}

export const commands = [
  {
    name: 'meenuu',
    aliases: [],
    desc: 'Este menú: lista todos los comandos del bot',
    usage: 'meenuu',
    execute: async (ctx) => {
      const groups = byCategory(); // boxName → [{ name, cmd }]
      const used = new Set();
      const out = [];
      out.push('✨𝓛𝓲𝓷 𝓨𝓾𝓮 𝓑𝓸𝓽✨');
      const v = boxes.get('meenuu')?.version || '';
      out.push(`Menú v${v} · ${boxes.size} cajitas · ${allCommands.size} comandos`);

      for (const sec of SECTIONS) {
        const names = sec.order.filter((n) => groups.has(n));
        names.forEach((n) => used.add(n));
        if (!names.length) continue;
        out.push('');
        out.push(`*${sec.icon} ${sec.label}* (${names.length})`);
        for (const n of names) for (const { cmd } of groups.get(n)) out.push(line(cmd));
      }

      // Cualquier cajita futura que no esté en SECTIONS aparece aquí
      const rest = [...groups.keys()].filter((n) => !used.has(n)).sort();
      if (rest.length) {
        out.push('');
        out.push(`*🔧 Otros* (${rest.length})`);
        for (const n of rest) for (const { cmd } of groups.get(n)) out.push(line(cmd));
      }

      out.push('');
      out.push('📌 Prefijos: . # / — o directo: meenuu');
      if (config.ownerNumber) out.push(`👑 Owner: ${config.ownerNumber}`);
      return ctx.reply(out.join('\n'));
    },
  },
];
