// boxes/s/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';

export const box = {
  name: 's',
  title: 'Sticker',
  description: 'Imagen/video → sticker normal (estático)',
  version: '0.12.2',
  commands,
};
