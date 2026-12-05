// boxes/sinfo/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';

export const box = {
  name: 'sinfo',
  title: 'Info del medio',
  description: '📐 Tamaño, peso y duración de una imagen/video/sticker',
  version: '0.14.0',
  commands,
};
