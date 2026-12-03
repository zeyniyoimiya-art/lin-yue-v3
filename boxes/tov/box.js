// boxes/tov/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';

export const box = {
  name: 'tov',
  title: 'Sticker → video',
  description: 'Sticker → VIDEO (con audio si lo trae)',
  version: '0.12.3',
  commands,
};
