// boxes/promote/commands.js — cajita de UN comando (Fase 2: aislamiento total)
import { config } from '../../config.js';
import { groupSettings, save } from '../../core/store.js';
import { normalizeNum, participantRole, modContext, targetOf, moderate, matchesAutoKick, parseAutokick, canModerate } from '../../lib/moderation.js';

export const commands = [
{
    name: 'promote',
    aliases: ['promover', 'haceradmin'],
    category: 'grupos',
    groupOnly: true,
    desc: '🛡️ Vuelve admin a un miembro',
    usage: '.promote @usuario (o responde a su mensaje)',
    execute: (ctx) => moderate(ctx, {
      action: 'promote', cmd: 'promote', verb: 'promote', done: '🛡️ Ahora es admin ✓',
    }),
  },
];
