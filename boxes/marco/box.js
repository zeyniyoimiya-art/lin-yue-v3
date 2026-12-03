// boxes/marco/box.js — cajita de UN comando (Fase 2: árbol raíz → rama → hoja)
import { commands } from './commands.js';

export const box = {
  name: 'marco',
  title: 'Marco',
  description: '🖼️ Imagen/video/sticker → sticker con marco (px y color)',
  version: '0.11.1',
  commands,
};
