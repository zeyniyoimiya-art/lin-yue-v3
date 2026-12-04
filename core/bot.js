// core/bot.js — conexión Baileys: QR/pairing, reconexión, mensajes, bienvenidas
import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  makeCacheableSignalKeyStore,
  downloadContentFromMessage,
  proto,
} from 'baileys';
import pino from 'pino';
import { config, AUTH_DIR, DATA_DIR } from '../config.js';
import path from 'node:path';
import fs from 'node:fs';
import { classifyClose, shouldStopFreshAuth } from '../lib/reconnect.js';
import { handleMessage } from './router.js';
import { boxes } from './registry.js';
import { groupSettings } from './store.js';
import { remember, saveVo, setVoDir } from '../lib/msgstore.js';
import { classifyViewOnce } from '../lib/media.js';
import { setLink } from '../lib/link.js';
import { installSoundStickerCodec } from '../vendor/wa-sound-sticker/index.js';
import { resolveWaVersion } from '../lib/waversion.js';
import { createWatchdog } from '../lib/watchdog.js';

// Sin este codec, Baileys descarta el campo 134 y los stickers con audio
// entrantes llegan vacíos (idempotente — sendSoundSticker también lo llama)
installSoundStickerCodec(proto);

// 👁️ copias de view-once en disco (v0.12.1) — sobreviven a reinicios
setVoDir(path.join(DATA_DIR, 'vo'));

let reconnects = 0;
const freshAuthLog = []; // cuándos de los auto-limpiezos (guardia anti-bucle)
let watchdog = null;
let lastWaVersion = null; // última versión que resolvimos (fallback si el fetch falla)

// 👁️ snapshot de view-once AL LLEGAR (v0.12.1): WhatsApp recorta/bloquea el
// contenido una vez abierto y el citado viene SIN url → copiamos ya (bytes o
// texto) a data/vo/ para que .ver funcione aunque el bot se reinicie después.
const snapshotVo = (m) => {
  try {
    const vo = classifyViewOnce(m?.message);
    if (!vo) return;
    const jid = m.key?.remoteJid;
    const id = m.key?.id;
    if (!jid || !id) return;
    if (vo.kind === 'text') {
      saveVo(jid, id, { kind: 'text', text: vo.text });
      console.log('👁️ view-once TEXTO → copia guardada');
      return;
    }
    const { meta, kind, mimetype, caption } = vo;
    if (!meta.url && !meta.directPath) {
      console.log(`👁️ view-once ${kind} llegó SIN url → no hay copia que guardar`);
      return;
    }
    downloadContentFromMessage(meta, kind)
      .then(async (stream) => {
        const chunks = [];
        for await (const ch of stream) chunks.push(ch);
        const buf = Buffer.concat(chunks);
        saveVo(jid, id, { kind, mimetype, caption, buf });
        console.log(`👁️ view-once ${kind} → copia guardada (${buf.length} bytes)`);
      })
      .catch((e) => console.log(`👁️ view-once ${kind}: copia falló — ${e.message}`));
  } catch (e) {
    console.log('👁️ snapshot:', e.message);
  }
};

export async function startBot({ phone = '' } = {}) {
  watchdog?.stop(); // el watchdog viejo pingeaba el socket que murió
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

  // 💓 watchdog (v0.12.0): "conectado pero mudo" → reconexión forzada
  // conservando data/ (re-vincular QR queda solo como último recurso impreso)
  watchdog = createWatchdog({
    ping: () => sock.onWhatsApp(sock.user?.id || ''),
    forceReconnect: () => {
      try {
        Promise.resolve(sock.ws?.close?.()).catch(() => {});
      } catch (e) {
        console.error('watchdog:', e?.message || e);
      }
    },
  });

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
      watchdog?.reset();
      watchdog?.start();
      console.log(`✅ ${config.botName} conectado y listo.\n`);
    }
    if (connection === 'close') {
      setLink(false);
      watchdog?.stop();
      const code = lastDisconnect?.error?.output?.statusCode;
      const plan = classifyClose(code);

      if (plan.action === 'fresh-auth') {
        // v0.13.0: la sesión ya no sirve (401/500/411) → el BOT solo borra
        // data/auth y reinicia → sale QR nuevo. Se conserva data/ (vo incluido).
        // Si pasa3 veces en10 min → frenamos (algo más profundo va mal).
        if (shouldStopFreshAuth(freshAuthLog)) {
          console.log('🚪 Logout repetido tras limpiar — revisa a mano:');
          console.log('   1) WhatsApp > Dispositivos vinculados > quita el bot');
          console.log('   2) Borra la carpeta data/ y reinicia (start.bat) para escanear QR');
          return;
        }
        freshAuthLog.push(Date.now());
        console.log(`🧹 Sesión inválida (${code}) → borro SOLO data/auth y pido QR nuevo (data/ se conserva)`);
        try {
          fs.rmSync(AUTH_DIR, { recursive: true, force: true });
        } catch (e) {
          console.error('auth wipe:', e.message);
        }
        setTimeout(() => startBot({ phone }).catch(e => console.error('reconnect:', e)), 800);
        return;
      }

      if (plan.action === 'instant') {
        // 515 = restartRequired: NORMAL después de escanear el QR → ya mismo
        console.log('⚡ WhatsApp pide reiniciar sesión (515) — reconectando ya…');
        setTimeout(() => startBot({ phone }).catch(e => console.error('reconnect:', e)), plan.wait);
        return;
      }

      if (plan.warn) console.log(`⚠️ ${plan.warn}`);
      reconnects += 1;
      const wait = plan.wait ?? Math.min(3000 * reconnects, 30000);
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
    const deliver = async (m) => {
      remember(m); // guardamos el original: el citado llega SIN enlace (ver lib/msgstore.js)
      snapshotVo(m); // 👁️ view-once: copia al llegar (sobrevive apertura/reinicio)
      const txt = m.message?.conversation
        || m.message?.extendedTextMessage?.text
        || m.message?.imageMessage?.caption
        || m.message?.videoMessage?.caption
        || '';
      const from = String(m.key?.remoteJid || '?').split('@')[0].split(':')[0];
      console.log(`📩 ${from}${m.key?.fromMe ? '·yo' : ''}: ${txt.slice(0, 60) || '(sticker/media)'}`);
      try { await handleMessage(sock, m); }
      catch (e) { console.error('msg:', e.message); }
    };
    if (type !== 'notify') {
      // 'append' = mensajes offline (llegaron durante una reconexión/reinicio).
      // Procesamos los RECIENTES (≤90 s) para que una reconexión forzada del
      // watchdog no se coma mensajes; lo viejo es historia → solo se registra.
      const cutoff = Math.floor(Date.now() / 1000) - 90;
      const recent = (messages || []).filter((m) => Number(m.messageTimestamp || 0) >= cutoff);
      if (messages?.length) console.log(`📩 tipo "${type}": ${messages.length} mensaje(s) — ${recent.length} recientes (≤90 s) procesados`);
      for (const m of recent) await deliver(m);
      return;
    }
    for (const m of messages) await deliver(m);
  });

  // cualquier actividad del socket refresca el silencio que vigila el watchdog
  for (const ev of ['messages.upsert', 'connection.update', 'messages.update', 'chats.upsert',
    'chats.update', 'contacts.update', 'presence.update', 'message-receipt.update', 'groups.update']) {
    sock.ev.on(ev, () => watchdog?.noteEvent());
  }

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
