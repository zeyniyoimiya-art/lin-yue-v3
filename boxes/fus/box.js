// boxes/fus/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';

export const box = {
  name: 'fus',
  title: 'Fusión',
  description: 'Fusiona 2 imágenes/stickers en UN sticker',
  version: '0.14.0',
  commands,
};
