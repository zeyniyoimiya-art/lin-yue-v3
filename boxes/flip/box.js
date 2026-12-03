// boxes/flip/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';

export const box = {
  name: 'flip',
  title: 'Espejo',
  description: 'Imagen/video/sticker → sticker con espejo horizontal',
  version: '0.10.0',
  commands,
};
