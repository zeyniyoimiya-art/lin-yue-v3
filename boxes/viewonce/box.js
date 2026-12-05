// boxes/viewonce/box.js — CAJITA #3: "una sola vista"
import { commands } from './commands.js';

export const box = {
  name: 'viewonce',
  title: 'Vista única',
  description: 'Extrae view-once (texto, imagen, video, audio) y lo reenvía NORMAL, para todos — copia al llegar, sobrevive reinicios',
  version: '0.13.1',
  commands,
};
