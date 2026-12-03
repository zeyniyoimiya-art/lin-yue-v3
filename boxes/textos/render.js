// boxes/textos/render.js — texto → sticker meme (blanco/negro) + typewriter animado
// Lógica pura + render con sharp (SVG→PNG) y encode con ffmpeg (libwebp).
// Estilo igual a los stickers del grupo: fondo blanco, texto negro, centrado.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ffmpegPath from 'ffmpeg-static';
import { run, toSticker } from '../../lib/media.js';

const W = 512;
const CAP_ANIM = 490_000; // WA animados ≈ 500 KB

const escXml = (s) => String(s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;');

/** Envuelve texto en líneas de a lo sumo maxChars (corte duro de palabras gigantes). */
export function wrapText(text, maxChars) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (let w of words) {
    while (w.length > maxChars) {
      if (cur) {
        lines.push(cur);
        cur = '';
      }
      lines.push(w.slice(0, maxChars));
      w = w.slice(maxChars);
    }
    const next = cur ? `${cur} ${w}` : w;
    if (next.length <= maxChars) cur = next;
    else {
      if (cur) lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

/**
 * Plan determinístico del sticker: elige tamaño de fuente para que el bloque
 * QUEPA en512×512. `animate` = texto largo (la regla del usuario: si es largo,
 * sticker GIF → typewriter).
 */
export function planSticker(raw) {
  const text = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  for (const fontSize of [104, 88, 72, 60, 50, 42, 36]) {
    const maxChars = Math.max(8, Math.floor(452 / (fontSize * 0.54)));
    const lines = wrapText(text, maxChars);
    const blockH = lines.length * fontSize * 1.16;
    if (blockH <= 464 && lines.length <= 14) {
      return { text, lines, fontSize, animate: text.length > 90 || lines.length > 5 };
    }
  }
  return { text, lines: wrapText(text, 34), fontSize: 36, animate: true };
}

/**
 * SVG del sticker. `visibleChars` (opcional) recorta cuántos caracteres se
 * muestran → efecto máquina de escribir SIN re-envolver (layout fijo).
 */
export function svgFromLines(lines, fontSize, visibleChars = Infinity) {
  const lineH = fontSize * 1.16;
  const blockH = lines.length * lineH;
  const y0 = (W - blockH) / 2 + fontSize * 0.82;
  let remain = visibleChars;
  const spans = [];
  for (let i = 0; i < lines.length; i++) {
    const full = lines[i];
    const show = remain <= 0 ? '' : full.slice(0, remain);
    remain -= full.length;
    if (show) {
      spans.push(
        `<text x="256" y="${(y0 + i * lineH).toFixed(1)}" font-family="Arial, Helvetica, 'DejaVu Sans', sans-serif" font-weight="bold" font-size="${fontSize}" text-anchor="middle" fill="#000000">${escXml(show)}</text>`,
      );
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}"><rect width="${W}" height="${W}" fill="#ffffff"/>${spans.join('')}</svg>`;
}

async function sharpMod() {
  const { default: sharp } = await import('sharp');
  return sharp;
}

/** PNG512×512 del sticker estático. */
export async function renderStickerPng(plan, outPath) {
  const sharp = await sharpMod();
  const svg = Buffer.from(svgFromLines(plan.lines, plan.fontSize));
  await sharp(svg).png().toFile(outPath);
  return outPath;
}

/** Escribe N frames del typewriter en dir (f000.png…). N = longitud del texto. */
export async function renderFrames(plan, dir) {
  const sharp = await sharpMod();
  fs.mkdirSync(dir, { recursive: true });
  const total = plan.lines.reduce((n, l) => n + l.length, 0);
  const N = Math.min(64, Math.max(16, Math.ceil(total / 3)));
  for (let i = 0; i < N; i++) {
    const visible = Math.ceil((total * (i + 1)) / N);
    const svg = Buffer.from(svgFromLines(plan.lines, plan.fontSize, visible));
    await sharp(svg)
      .png()
      .toFile(path.join(dir, `f${String(i).padStart(3, '0')}.png`));
  }
  return N;
}

/** Secuencia PNG → WebP animado ≤490 KB (escalera de fps/calidad). */
export async function encodeAnimated(dir, outPath) {
  const tries = [
    { fps: 8, q: 48 },
    { fps: 6, q: 38 },
    { fps: 5, q: 30 },
    { fps: 4, q: 22 },
  ];
  for (const t of tries) {
    await run(ffmpegPath, [
      '-y', '-framerate', String(t.fps), '-i', path.join(dir, 'f%03d.png'),
      '-c:v', 'libwebp', '-lossless', '0', '-compression_level', '6',
      '-q:v', String(t.q), '-loop', '0', '-preset', 'picture', '-an', outPath,
    ]);
    if (fs.statSync(outPath).size <= CAP_ANIM) return outPath;
  }
  return outPath; // última escalera (la más pequeña)
}

/** Ruta completa: plan → PNG → webp estático (reusa toSticker ≤98 KB). */
export async function renderStaticSticker(plan, outPath) {
  const png = `${outPath}.src.png`;
  try {
    await renderStickerPng(plan, png);
    await toSticker(png, outPath, { animated: false });
    return outPath;
  } finally {
    fs.rmSync(png, { force: true });
  }
}

/** Ruta completa animada: plan → frames → webp animado (limpia el dir solo). */
export async function renderAnimatedSticker(plan, outPath) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stfr-'));
  try {
    await renderFrames(plan, dir);
    await encodeAnimated(dir, outPath);
    return outPath;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
