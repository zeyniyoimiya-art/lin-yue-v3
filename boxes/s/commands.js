// boxes/s/commands.js — cajita de UN comando (Fase 2: aislamiento total)
import fs from 'node:fs';
import { config } from '../../config.js';
import { mediaToFile, toSticker, toImage, stickerToVideo, tmpFile, quotedMessage, ensureFfmpegOnPath, probeDuration, unwrapMessage, extractAudio, contextInfoOf, repairAudio } from '../../lib/media.js';
import { getOriginal, remember } from '../../lib/msgstore.js';
import { withRetry } from '../../lib/retry.js';
import { fusionLayout, planBySize, pickSide, pickAudio, pickSoundSticker, extForPick } from '../../lib/sticker-engine.js';
import { downloadSide, sendOgg, HELP, buildAndSend } from '../../lib/stickerlib.js';
export const commands = [
{
    name: 's',
    aliases: ['sticker', 'stickers', 'stiker'],
    category: 'stickers',
    desc: 'Imagen/video → sticker normal (estático)',
    usage: '.s (imagen o video) · .s sound (compat) · .s gif (compat)',
    execute: (ctx) => buildAndSend(ctx, 'static'),
  },
];
