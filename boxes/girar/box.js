// boxes/girar/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';

export const box = {
  name: 'girar',
  title: 'Girar',
  description: '🔄 Gira imagen/video/sticker los grados que digas (defecto 90°)',
  version: '0.11.2',
  commands,
};
