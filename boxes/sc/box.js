// boxes/sc/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';

export const box = {
  name: 'sc',
  title: 'Sticker con audio',
  description: 'Imagen/sticker + audio → sticker que suena',
  version: '0.11.2',
  commands,
};
