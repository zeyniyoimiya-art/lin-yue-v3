// boxes/ss/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';

export const box = {
  name: 'ss',
  title: 'Sound sticker',
  description: 'Video → sticker CON AUDIO (límite ~950KB)',
  version: '0.13.1',
  commands,
};
