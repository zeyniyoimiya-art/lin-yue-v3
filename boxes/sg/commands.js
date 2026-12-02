// boxes/sg/commands.js — cajita de UN comando (Fase 2: aislamiento total)
import fs from 'node:fs';
import { config } from '../../config.js';
import { mediaToFile, toSticker, toImage, stickerToVideo, tmpFile, quotedMessage, ensureFfmpegOnPath, probeDuration, unwrapMessage, extractAudio, contextInfoOf, repairAudio } from '../../lib/media.js';
import { getOriginal, remember } from '../../lib/msgstore.js';
import { withRetry } from '../../lib/retry.js';
import { fusionLayout, planBySize, pickSide, pickAudio, pickSoundSticker, extForPick } from '../../lib/sticker-engine.js';
import { downloadSide, sendOgg, HELP, buildAndSend } from '../../lib/stickerlib.js';
export const commands = [
{
    name: 'sg',
    aliases: ['gif', 'anim', 'animado', 'animated', 'stickergif'],
    category: 'stickers',
    desc: 'Video/GIF → sticker animado (hasta 16 s)',
    usage: '.sg (responde a un video o GIF, hasta 16 s)',
    execute: (ctx) => buildAndSend(ctx, 'animated'),
  },
];
