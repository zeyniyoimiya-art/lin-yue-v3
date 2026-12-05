// boxes/sg/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';

export const box = {
  name: 'sg',
  title: 'Sticker animado',
  description: 'Video/GIF → sticker animado (hasta 16 s)',
  version: '0.14.0',
  commands,
};
