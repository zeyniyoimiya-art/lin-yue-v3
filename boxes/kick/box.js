// boxes/kick/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';

export const box = {
  name: 'kick',
  title: 'Expulsar',
  description: '🚪 Expulsa a un miembro del grupo',
  version: '0.11.3',
  commands,
};
