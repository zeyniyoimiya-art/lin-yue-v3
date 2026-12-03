// test/watchdog.test.js — recuperación automática: "conectado pero mudo"
import test from 'node:test';
import assert from 'node:assert';
import { createWatchdog } from '../lib/watchdog.js';

function makeEnv(overrides = {}) {
  const logs = [];
  const forces = [];
  let t = 1_000_000_000;
  let pings = 0;
  const w = createWatchdog({
    ping: async () => { pings += 1; },
    forceReconnect: () => forces.push(t),
    now: () => t,
    log: (s) => logs.push(String(s)),
    pingTimeoutMs: 30,
    ...overrides,
  });
  return {
    w, forces, logs,
    advance: (ms) => { t += ms; },
    pings: () => pings,
  };
}

test('latido muerto ×2 → UNA reconexión forzada', async () => {
  const env = makeEnv({ ping: async () => { throw new Error('dead'); } });
  await env.w.beat();
  assert.strictEqual(env.forces.length, 0, '1er fallo aún no fuerza');
  await env.w.beat();
  assert.strictEqual(env.forces.length, 1, '2º fallo fuerza');
  await env.w.beat();
  await env.w.beat();
  assert.strictEqual(env.forces.length, 2, 'ciclo se repite');
  assert.ok(env.logs.some((l) => l.includes('latido sin respuesta')));
});

test('latido vivo → nunca fuerza', async () => {
  const env = makeEnv();
  for (let i = 0; i < 5; i++) { env.advance(120_000); await env.w.beat(); }
  assert.strictEqual(env.forces.length, 0);
  assert.strictEqual(env.w.state().pingFails, 0);
});

test('ping colgado respeta el timeout y cuenta como fallo', async () => {
  const env = makeEnv({ ping: () => new Promise(() => {}), pingTimeoutMs: 25 });
  await env.w.beat(); // debe volver por timeout, no colgarse
  assert.strictEqual(env.w.state().pingFails, 1);
  assert.strictEqual(env.forces.length, 0);
});

test('silencio de30 min → reconexión preventiva (una vez)', async () => {
  const env = makeEnv({ silentMs: 30 * 60_000 });
  env.advance(31 * 60_000);
  await env.w.beat();
  assert.strictEqual(env.forces.length, 1, 'silencio fuerza');
  await env.w.beat(); // sin avanzar más → ya reseteó lastEventAt
  assert.strictEqual(env.forces.length, 1, 'no se repite en el beat siguiente');
  assert.ok(env.logs.some((l) => l.includes('sin eventos')));
});

test('un evento refresca el silencio', async () => {
  const env = makeEnv({ silentMs: 30 * 60_000 });
  env.advance(25 * 60_000);
  env.w.noteEvent();
  env.advance(6 * 60_000); //6 min desde el evento... total31 pero25 antes del note
  await env.w.beat();
  // lastEventAt se movió en noteEvent →6 min de silencio → NO fuerza
  assert.strictEqual(env.forces.length, 0, 'el evento reinició el conteo');
});

test('4 forzadas en la ventana → aviso de último recurso (una vez)', async () => {
  const env = makeEnv({ ping: async () => { throw new Error('dead'); }, maxForced: 4, windowMs: 15 * 60_000 });
  for (let i = 0; i < 8; i++) { await env.w.beat(); env.advance(60_000); }
  assert.strictEqual(env.forces.length, 4, 'cuatro reconexiones');
  const aviso = env.logs.filter((l) => l.includes('Último recurso'));
  assert.strictEqual(aviso.length, 1, 'el aviso se imprime UNA sola vez');
  assert.ok(env.logs.join('\n').includes('Borra la carpeta data/'));
});

test('stop() detiene el latido', async () => {
  const env = makeEnv({ ping: async () => { throw new Error('dead'); } });
  env.w.stop();
  const before = env.pings();
  await env.w.beat();
  assert.strictEqual(env.pings(), before, 'sin ping tras stop');
});
