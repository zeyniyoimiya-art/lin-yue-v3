// boxes/toimg/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';

export const box = {
  name: 'toimg',
  title: 'Sticker → imagen',
  description: 'Sticker → imagen PNG',
  version: '0.12.2',
  commands,
};
