// boxes/espejov/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';

export const box = {
  name: 'espejov',
  title: 'Espejo vertical',
  description: '🙃 Imagen/video/sticker → espejo vertical',
  version: '0.11.3',
  commands,
};
