// boxes/zoom/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';

export const box = {
  name: 'zoom',
  title: 'Zoom',
  description: '🔍 Imagen/video/sticker → zoom al centro',
  version: '0.12.0',
  commands,
};
