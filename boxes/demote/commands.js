// boxes/demote/commands.js — cajita de UN comando (Fase 2: aislamiento total)
import { config } from '../../config.js';
import { groupSettings, save } from '../../core/store.js';
import { normalizeNum, participantRole, modContext, targetOf, moderate, matchesAutoKick, parseAutokick, canModerate } from '../../lib/moderation.js';

export const commands = [
{
    name: 'demote',
    aliases: ['quitaradmin', 'degradar'],
    category: 'grupos',
    groupOnly: true,
    desc: '👤 Quita el rol de admin a un miembro',
    usage: '.demote @usuario (o responde a su mensaje)',
    execute: (ctx) => moderate(ctx, {
      action: 'demote', cmd: 'demote', verb: 'demote', done: '👤 Ya no es admin ✓',
    }),
  },
];
