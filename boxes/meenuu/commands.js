// boxes/meenuu/commands.js — cajita de UN comando (Fase 2)
// OJO: el nombre es MEENUU a propósito. Con el prefijo sin punto (bare de la
// Fase 1), un comando llamado "menu" se dispararía en CUALQUIER mensaje que
// contenga esa palabra. "meenuu" no aparece en ningún texto normal.
import { boxes, byCategory, commands as allCommands } from '../../core/registry.js';
import { config } from '../../config.js';

// Secciones fijas en el orden en que se muestran; lo no listado cae en "Otros".
const SECTIONS = [
  { icon: '🧩', label: 'STICKERS', order: ['s', 'sg', 'ss', 'tov', 'toimg', 'fus', 'dur', 'sc', 'saud', 'flip'] },
  { icon: '🛡️', label: 'GRUPO', order: ['kick', 'promote', 'demote', 'admins', 'autokick'] },
  { icon: '👁️', label: 'VISTA ÚNICA', order: ['viewonce'] },
  { icon: '🤖', label: 'UTILIDAD', order: ['meenuu'] },
];

const RULE_HEAVY = `⟦${'═'.repeat(34)}⟧`;
const RULE_SOFT = `⟦${'─'.repeat(32)}⟧`;

function renderSection(out, icon, label, cmds) {
  out.push('');
  out.push(`⟦ *${icon} ${label}* · ${cmds.length} ⟧ ${'━'.repeat(14)}`);
  cmds.forEach((cmd, i) => {
    const tree = i === cmds.length - 1 ? '└─' : '├─';
    const alias = (cmd.aliases || []).length ? ` [${cmd.aliases.join(', ')}]` : '';
    out.push(`${tree} *.${cmd.name}*${alias} — ${cmd.desc || ''}`.trimEnd());
  });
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

      out.push(RULE_HEAVY);
      out.push('  ✨ 𝓛𝓲𝓷 𝓨𝓾𝓮 𝓑𝓸𝓽 ✨');
      const v = boxes.get('meenuu')?.version || '';
      out.push(`  📦 Menú v${v} · ${boxes.size} cajitas · ${allCommands.size} comandos`);
      out.push(RULE_HEAVY);

      for (const sec of SECTIONS) {
        const names = sec.order.filter((n) => groups.has(n));
        names.forEach((n) => used.add(n));
        if (!names.length) continue;
        renderSection(out, sec.icon, sec.label, names.flatMap((n) => groups.get(n).map((x) => x.cmd)));
      }

      // Cualquier cajita futura que no esté en SECTIONS aparece aquí
      const rest = [...groups.keys()].filter((n) => !used.has(n)).sort();
      if (rest.length) {
        renderSection(out, '🔧', 'OTROS', rest.flatMap((n) => groups.get(n).map((x) => x.cmd)));
      }

      out.push('');
      out.push(RULE_SOFT);
      out.push('📌 Prefijos: . # / — o directo: meenuu');
      if (config.ownerNumber) out.push(`👑 Owner: ${config.ownerNumber}`);
      out.push(RULE_SOFT);
      return ctx.reply(out.join('\n'));
    },
  },
];
