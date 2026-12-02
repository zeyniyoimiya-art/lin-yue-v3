// boxes/kick/commands.js — cajita de UN comando (Fase 2: aislamiento total)
import { config } from '../../config.js';
import { groupSettings, save } from '../../core/store.js';
import { normalizeNum, participantRole, modContext, targetOf, moderate, matchesAutoKick, parseAutokick, canModerate } from '../../lib/moderation.js';

export const commands = [
{
    name: 'kick',
    aliases: ['expulsar', 'ban', 'sacar'],
    category: 'grupos',
    groupOnly: true,
    desc: '🚪 Expulsa a un miembro del grupo',
    usage: '.kick @usuario · o responde a su mensaje con .kick',
    execute: (ctx) => moderate(ctx, {
      action: 'kick', cmd: 'kick', verb: 'remove', done: '🚪 Expulsado ✓',
    }),
  },
];
