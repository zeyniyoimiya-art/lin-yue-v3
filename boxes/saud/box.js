// boxes/saud/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';

export const box = {
  name: 'saud',
  title: 'Extraer audio',
  description: 'Video o sticker con sonido → audio suelto (Ogg/Opus)',
  version: '0.12.3',
  commands,
};
