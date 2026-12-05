// boxes/meenuu/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';

export const box = {
  name: 'meenuu',
  title: 'Menú',
  description: 'Lista todos los comandos del bot — SOLO con .meenuu (nunca con "menu")',
  version: '0.13.1',
  commands,
};
