// boxes/ss/commands.js — cajita de UN comando (Fase 2: aislamiento total)
import fs from 'node:fs';
import { config } from '../../config.js';
import { mediaToFile, toSticker, toImage, stickerToVideo, tmpFile, quotedMessage, ensureFfmpegOnPath, probeDuration, unwrapMessage, extractAudio, contextInfoOf, repairAudio } from '../../lib/media.js';
import { getOriginal, remember } from '../../lib/msgstore.js';
import { withRetry } from '../../lib/retry.js';
import { fusionLayout, planBySize, pickSide, pickAudio, pickSoundSticker, extForPick } from '../../lib/sticker-engine.js';
import { downloadSide, sendOgg, HELP, buildAndSend } from '../../lib/stickerlib.js';
export const commands = [
{
    name: 'ss',
    aliases: ['sound', 'audio', 'snd', 'sonido', 'stickersound'],
    category: 'stickers',
    desc: 'Video → sticker CON AUDIO (límite por archivo ~950KB ≈ 10 min)',
    usage: '.ss (responde a un video — suena todo; tope ~950KB de archivo)',
    execute: (ctx) => buildAndSend(ctx, 'sound'),
  },
];
