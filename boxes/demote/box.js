// boxes/demote/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';

export const box = {
  name: 'demote',
  title: 'Degradar',
  description: '👤 Quita el rol de admin a un miembro',
  version: '0.11.2',
  commands,
};
