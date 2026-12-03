// lib/watchdog.js — vigilante de vida del socket (v0.12.0).
// Caso real: "conectado pero MUDO" — la sesión queda trabada, el socket dice
// open pero no llegan mensajes. Antes la única cura era BORRAR data/ y
// re-vincular el QR a mano. Ahora:
//   A) latido (ping a WhatsApp) cada2 min →2 fallos seguidos → reconexión forzada
//   B) sin NINGÚN evento30 min → reconexión preventiva
// La reconexión es en el MISMO proceso: cerrar el socket dispara el camino de
// 'close' de core/bot.js que llama a startBot() de nuevo con la MISMA auth
// (sin tocar data/). OJO: node --watch NO reinicia al morir el proceso
// (espera cambios de archivo) — por eso NUNCA usamos process.exit() aquí.

export function createWatchdog({
  ping, // async liveness probe — lanza o responde
  forceReconnect, // () => void — cerrar el socket para reconectar
  intervalMs = 120_000, // latido cada2 min
  pingTimeoutMs = 15_000,
  silentMs = 30 * 60_000, // sin eventos30 min → preventiva
  maxForced = 4, //4 forzadas en windowMs → aviso de último recurso
  windowMs = 15 * 60_000,
  now = () => Date.now(),
  log = console.log,
} = {}) {
  let timer = null;
  let halted = false; // true tras stop() — beat() manual funciona desde el inicio
  let inFlight = false;
  let pingFails = 0;
  let lastEventAt = now();
  let forcedAt = [];
  let gaveUp = false;

  function noteEvent() {
    lastEventAt = now();
  }

  function reset() {
    pingFails = 0;
    lastEventAt = now();
  }

  function forced(reason) {
    const t = now();
    forcedAt = forcedAt.filter((x) => t - x <= windowMs);
    if (forcedAt.length === 0) gaveUp = false;
    forcedAt.push(t);
    log(`💓 ${reason} → reconexión forzada (se conserva data/ — sin re-vincular)`);
    try {
      forceReconnect();
    } catch (e) {
      log(`💓 forceReconnect falló: ${e?.message || e}`);
    }
    if (forcedAt.length >= maxForced && !gaveUp) {
      gaveUp = true;
      log([
        '⚠️ WATCHDOG: la sesión parece TRABADA (varias reconexiones forzadas fallidas).',
        '   Último recurso:',
        '   1) Cierra TODAS las ventanas de CMD del bot y abre UNA con start.bat',
        '   2) WhatsApp > Dispositivos vinculados > quita este bot',
        '   3) Borra la carpeta data/ y vuelve a escanear el QR',
      ].join('\n'));
    }
  }

  async function beat() {
    if (halted || inFlight) return;
    inFlight = true;
    try {
      // ── A) latido de red ──
      let alive = true;
      let tid = null;
      try {
        await Promise.race([
          Promise.resolve().then(() => ping()),
          new Promise((_, rej) => { tid = setTimeout(() => rej(new Error('timeout')), pingTimeoutMs); }),
        ]);
      } catch {
        alive = false;
      } finally {
        if (tid) clearTimeout(tid);
      }
      if (alive) {
        pingFails = 0;
      } else {
        pingFails += 1;
        log(`💓 latido sin respuesta (${pingFails}/2)`);
        if (pingFails >= 2) {
          pingFails = 0;
          forced('latido sin respuesta');
        }
      }

      // ── B) silencio de eventos (el socket "vive" pero ya no empuja nada) ──
      const silent = now() - lastEventAt;
      if (silent >= silentMs) {
        forced(`sin eventos hace ${Math.round(silent / 60000)} min`);
        lastEventAt = now(); // no repetir en cada beat
      }
    } finally {
      inFlight = false;
    }
  }

  return {
    start(interval = intervalMs) {
      if (timer) return;
      halted = false;
      lastEventAt = now();
      timer = setInterval(() => { beat().catch(() => {}); }, interval);
    },
    stop() {
      halted = true;
      if (timer) clearInterval(timer);
      timer = null;
    },
    beat,
    noteEvent,
    reset,
    state: () => ({ pingFails, forced: forcedAt.length, silentFor: now() - lastEventAt, halted }),
  };
}
