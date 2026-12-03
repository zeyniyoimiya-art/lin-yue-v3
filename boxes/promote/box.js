// boxes/promote/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';

export const box = {
  name: 'promote',
  title: 'Promover',
  description: '🛡️ Vuelve admin a un miembro',
  version: '0.12.0',
  commands,
};
