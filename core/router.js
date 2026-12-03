// core/router.js — parsea mensajes, aplica cooldown/antilink y ejecuta comandos
import { config } from '../config.js';
import { find } from './registry.js';
import { groupSettings } from './store.js';
import { withRetry } from '../lib/retry.js';
import { remember } from '../lib/msgstore.js';

const cooldown = new Map(); // jid|sender -> timestamp
const CD_MS = 700;

export function extractText(msg) {
  const m = msg?.message || {};
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || '';
}

// Preflejos aceptados: el configurado (.) + # y / — y TAMBIÉN sin preflejo
// ("ss", "SS", "autokick +51") siempre que el mensaje empiece con el comando.
export const PREFIXES = ['.', '#', '/'];

export function parseCommand(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  for (const p of [...new Set([config.prefix, ...PREFIXES])]) {
    if (t.startsWith(p) && t.length > p.length) {
      const body = t.slice(p.length).trim();
      if (!body) return null;
      const [name, ...args] = body.split(/\s+/);
      return { name: name.toLowerCase(), args, text: args.join(' '), bare: false };
    }
  }
  // sin preflejo: la primera palabra debe ser el comando (el router valida que
  // exista en el registro). Una letra sola ("s") NUNCA dispara — es texto común.
  const [name, ...args] = t.split(/\s+/);
  if (name.length < 2) return null;
  return { name: name.toLowerCase(), args, text: args.join(' '), bare: true };
}

function senderInfo(msg, jid) {
  const raw = msg.key.participant || jid || '';
  const num = String(raw).split('@')[0].split(':')[0];
  return { raw, num, isOwner: !!msg.key.fromMe || num === config.ownerNumber };
}

async function checkAntilink(sock, msg, jid, info) {
  if (!jid?.endsWith('@g.us')) return false;
  const gs = groupSettings(jid);
  if (!gs.antilink) return false;
  const text = extractText(msg);
  if (!/https?:\/\//i.test(text)) return false;
  try {
    const meta = await sock.groupMetadata(jid);
    const sender = meta.participants?.find(p =>
      String(p.id).split('@')[0].split(':')[0] === info.num);
    const botNum = String(sock.user?.id || '').split('@')[0].split(':')[0];
    const bot = meta.participants?.find(p =>
      String(p.id).split('@')[0].split(':')[0] === botNum);
    const privileged = info.isOwner || sender?.admin || false;
    if (privileged) return false;
    if (!bot?.admin) return false; // el bot necesita ser admin para borrar
    await sock.sendMessage(jid, { delete: msg.key });
    await sock.sendMessage(jid, { text: '🔗 Los links no están permitidos aquí.' }, { quoted: msg });
    return true;
  } catch { return false; }
}

export async function handleMessage(sock, msg) {
  if (!msg?.message || msg.key?.remoteJid === 'status@broadcast') return;
  remember(msg); // también los PROPIOS: el citado puede venir sin enlace (lib/msgstore.js)
  const jid = msg.key.remoteJid;
  if (!jid || jid.endsWith('@newsletter')) return;

  const info = senderInfo(msg, jid);
  if (await checkAntilink(sock, msg, jid, info)) return;

  const text = extractText(msg).trim();
  const parsed = parseCommand(text);
  if (!parsed) return;

  const cmd = find(parsed.name);
  if (!cmd) return; // mensaje normal (o comando inexistente) → se ignora

  const key = `${jid}|${info.raw}`;
  if (!info.isOwner) {
    const last = cooldown.get(key) || 0;
    if (Date.now() - last < CD_MS) return;
    cooldown.set(key, Date.now());
  }

  const ctx = {
    sock, msg, jid,
    text: parsed.text,
    args: parsed.args,
    command: cmd,
    isOwner: info.isOwner,
    sender: info.raw,
    prefix: config.prefix,
    reply: (content, opts = {}) =>
      withRetry(
        () => sock.sendMessage(jid, typeof content === 'string' ? { text: content } : content,
          { quoted: msg, ...opts }),
        { label: 'reply' },
      ).catch(e => console.error('reply:', e.message)),
    react: (emoji) =>
      sock.sendMessage(jid, { react: { text: emoji, key: msg.key } }).catch(() => {}),
  };

  if (cmd.ownerOnly && !ctx.isOwner) return ctx.reply('🔒 Solo el owner puede usar este comando.');
  if (cmd.groupOnly && !jid.endsWith('@g.us')) return ctx.reply('👥 Este comando es solo para grupos.');

  try {
    console.log(`⚡ ${cmd.name} · caja ${cmd.box || '?'}${parsed.bare ? ' · bare' : ''}`);
    await cmd.execute(ctx);
  } catch (e) {
    const caja = cmd.box || 'desconocida'; // ← etiqueta de la cajita (arquitectura v3)
    console.error(`[caja:${caja}][${cmd.name}]`, e);
    // el aviso también espera reconexión: si la caja cayó por conexión, el
    // usuario AÚN ASÍ recibe el mensaje cuando el socket vuelva
    await withRetry(
      () => ctx.reply(`⚠️ *Falló la caja «${caja}»* en \`${config.prefix}${cmd.name}\`\n${e.message}`),
      { label: 'aviso', tries: 3 },
    ).catch(() => {});
  }
}
