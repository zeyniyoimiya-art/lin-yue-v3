// core/bot.js — conexión Baileys: QR/pairing, reconexión, mensajes, bienvenidas
import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  makeCacheableSignalKeyStore,
  proto,
} from 'baileys';
import pino from 'pino';
import { config, AUTH_DIR } from '../config.js';
import { handleMessage } from './router.js';
import { boxes } from './registry.js';
import { groupSettings } from './store.js';
import { remember } from '../lib/msgstore.js';
import { setLink } from '../lib/link.js';
import { installSoundStickerCodec } from '../vendor/wa-sound-sticker/index.js';
import { resolveWaVersion } from '../lib/waversion.js';

// Sin este codec, Baileys descarta el campo 134 y los stickers con audio
// entrantes llegan vacíos (idempotente — sendSoundSticker también lo llama)
installSoundStickerCodec(proto);

let reconnects = 0;
let lastWaVersion = null; // última versión que resolvimos (fallback si el fetch falla)

export async function startBot({ phone = '' } = {}) {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  // 405 (client_too_old): WhatsApp rechaza versiones viejas → primero la VIVA
  // de web.whatsapp.com, luego la lista de Baileys, luego la última que funcionó
  const baileysMod = await import('baileys');
  const version = await resolveWaVersion([
    baileysMod.fetchLatestWaWebVersion,
    baileysMod.fetchLatestBaileysVersion,
  ], { lastKnown: lastWaVersion });
  if (version) lastWaVersion = version;
  console.log(`🧭 Versión WA: ${version ? version.join('.') : 'empaquetada (Baileys)'}`);
  const logger = pino({ level: 'silent' });

  const sock = makeWASocket({
    version,
    auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
    logger,
    printQRInTerminal: false,
    browser: [config.botName, 'Chrome', '1.0.0'],
    markOnlineOnConnect: false,
    syncFullHistory: false,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (u) => {
    const { connection, lastDisconnect, qr } = u;
    if (qr && !state.creds.registered) {
      try {
        const QRCode = (await import('qrcode')).default;
        console.log('\n📱 Escanea este QR con WhatsApp > Dispositivos vinculados:\n');
        console.log(await QRCode.toString(qr, { type: 'terminal', small: true }));
      } catch { console.log('QR (escanea desde WhatsApp Web):', qr.slice(0, 60) + '...'); }
    }
    if (connection === 'open') {
      reconnects = 0;
      setLink(true);
      console.log(`✅ ${config.botName} conectado y listo.\n`);
    }
    if (connection === 'close') {
      setLink(false);
      const code = lastDisconnect?.error?.output?.statusCode;
      const loggedOut = code === DisconnectReason.loggedOut;
      if (loggedOut) {
        console.log('🚪 Sesión cerrada (logout). Borra data/auth/ y vuelve a vincular.');
        return;
      }
      reconnects += 1;
      const wait = Math.min(3000 * reconnects, 30000);
      console.log(`🔌 Conexión cerrada (${code ?? '?'}) — reconectando en ${wait / 1000}s...`);
      setTimeout(() => startBot({ phone }).catch(e => console.error('reconnect:', e)), wait);
    }
  });

  // Pairing por código solo la primera vez (sin sesión)
  if (phone && !state.creds.registered) {
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(phone);
        console.log(`\n🔑 Código de vinculación para +${phone}: ${code}`);
        console.log('   WhatsApp > Dispositivos vinculados > Vincular con número\n');
      } catch (e) { console.error('pairing:', e.message); }
    }, 2500);
  }

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') {
      // 'append' = mensajes sincronizados al reconectar (llegaron mientras el bot
      // estaba reiniciando) — se ignoran, pero DEJAMOS CONSTANCIA en consola.
      if (messages?.length) console.log(`📩 tipo "${type}" (offline/histórico): ${messages.length} mensaje(s) ignorados`);
      return;
    }
    for (const m of messages) {
      remember(m); // guardamos el original: el citado llega SIN enlace (ver lib/msgstore.js)
      const txt = m.message?.conversation
        || m.message?.extendedTextMessage?.text
        || m.message?.imageMessage?.caption
        || m.message?.videoMessage?.caption
        || '';
      const from = String(m.key?.remoteJid || '?').split('@')[0].split(':')[0];
      console.log(`📩 ${from}${m.key?.fromMe ? '·yo' : ''}: ${txt.slice(0, 60) || '(sticker/media)'}`);
      try { await handleMessage(sock, m); }
      catch (e) { console.error('msg:', e.message); }
    }
  });

  sock.ev.on('group-participants.update', async (ev) => {
    if (ev.action !== 'add') return;
    // cajitas suscritas a eventos (p.ej. caja admin → auto-expulsión al entrar)
    for (const b of boxes.values()) {
      const handler = b.events?.onParticipantAdd;
      if (!handler) continue;
      try {
        await handler({ sock, jid: ev.id, participants: ev.participants, action: ev.action });
      } catch (e) {
        console.error(`[caja:${b.name}][onParticipantAdd]`, e);
      }
    }
    try {
      const gs = groupSettings(ev.id);
      if (!gs.welcome) return;
      const meta = await sock.groupMetadata(ev.id).catch(() => null);
      for (const jid of ev.participants) {
        const num = String(jid).split('@')[0].split(':')[0];
        await sock.sendMessage(ev.id, {
          text: `👋 Bienvenido(a) @${num} a *${config.botName}*${meta?.subject ? `\nGrupo: ${meta.subject}` : ''}`,
          mentions: [jid],
        });
      }
    } catch (e) { console.error('welcome:', e.message); }
  });

  return sock;
}

export default startBot;
