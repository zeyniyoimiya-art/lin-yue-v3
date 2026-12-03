// boxes/dur/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';

export const box = {
  name: 'dur',
  title: 'Duración por tamaño',
  description: 'Cuántos segundos caben según el tamaño (950 KB)',
  version: '0.11.3',
  commands,
};
