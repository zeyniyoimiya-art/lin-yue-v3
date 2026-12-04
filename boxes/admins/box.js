// boxes/admins/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';

export const box = {
  name: 'admins',
  title: 'Staff del grupo',
  description: '🛡️ Lista el dueño y los admins del grupo',
  version: '0.13.0',
  commands,
};
