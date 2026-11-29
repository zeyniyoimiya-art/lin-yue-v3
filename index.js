// index.js — LA CAJA GRANDE: solo arranca, carga las cajitas y conecta el bot.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { config, BOXES_DIR, DATA_DIR, AUTH_DIR } from './config.js';
import { loadBoxes } from './core/registry.js';
import { startBot } from './core/bot.js';
import pkg from './package.json' with { type: 'json' };

const gitHash = (() => {
  try {
    const head = fs.readFileSync(path.join(DATA_DIR, 'HEAD'), 'utf8');
    return head.match(/[0-9a-f]{7,40}/)?.[0] || '';
  } catch { return ''; }
})();

console.log('══════════════════════════════════════════');
console.log(`  ${config.botName} v${pkg.version}${gitHash ? ` · ${gitHash}` : ''}`);
console.log('  modo: CAJAS — errores etiquetados por cajita');
console.log('══════════════════════════════════════════');

const { boxes, count, errors } = await loadBoxes(BOXES_DIR);
console.log(`\n📦 ${boxes} cajita(s) · ${count} comandos`);
for (const b of [...(await import('./core/registry.js')).boxes.values()]) {
  console.log(`   ▸ ${b.title} (${b.name}) — ${b.count} comandos`);
}
if (errors.length) {
  console.log('\n⚠️ Problemas al cargar cajitas:');
  for (const e of errors) console.log('   •', e);
}

try {
  await startBot({ authDir: AUTH_DIR });
} catch (err) {
  console.error('❌ Error al iniciar el bot:', err.message);
  process.exit(1);
}

if (typeof process.send === 'function') process.send({ type: 'ready' });
