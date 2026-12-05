# 𝓛𝓲𝓷 𝓨𝓾𝓮 𝓑𝓸𝓽 v3 — arquitectura de cajas 📦

Sala de experimentos. El bot es **una caja grande**; cada módulo es una **cajita aislada**.
Si algo falla, el error dice **qué cajita** se rompió:

```
lin-yue-v3/
├── index.js            ← LA CAJA GRANDE (solo arranca y carga cajitas)
├── config.js           ← .env + rutas (BOXES_DIR = boxes/)
├── core/
│   ├── bot.js          ← conexión WhatsApp (QR / emparejar / reconexión)
│   ├── router.js       ← despacha; errores → [caja:nombre][comando]
│   ├── registry.js     ← cargador de cajitas (boxes/*/box.js)
│   └── store.js        ← estado del usuario
├── lib/                ← utilidades compartidas (media, retry)
├── vendor/             ← wa-sound-sticker (codec audio→sticker)
├── boxes/              ← LAS CAJITAS (un experimento = una carpeta)
│   ├── s/ sg/ ss/ …    ← Fase 2: UN comando = UNA cajita (27 cajitas)
│   ├── autokick/       ← guarda el evento onParticipantAdd
│   └── viewonce/       ← extraer una sola vista
│       ├── box.js         manifest: { name, title, commands }
│       ├── commands.js    comandos: s sg ss tov toimg fus dur
│       ├── engine.js      lógica pura: fusión + duración por tamaño
│       └── *.test.js      tests de la cajita (engine, tov, sound)
└── test/               ← tests del andamiaje (registry, router)
```

## ¿24/7 sin tu PC?
Guía completa en **[DEPLOY.md](DEPLOY.md)** — resumen: **Oracle Cloud Always Free**
(VM gratis para siempre, $0) o un **teléfono viejo con Termux** (ni tarjeta). Nada
de Render ni GitHub Actions: duermen o se borran y el bot necesita estar siempre vivo.

## Por qué cajitas

| Pasado (v2) | Ahora (v3) |
|---|---|
| `commands/` plano, todo mezclado | `boxes/<nombre>/` con su propio manifest |
| error genérico `[cmd:ss]` | error **etiquetado**: `[caja:sticker][ss]` y el bot responde *«Falló la caja "sticker"»* |
| tocar un módulo podía romper a otro | cada cajita se carga sola; si su `box.js` falla, se reporta **por nombre** y el resto sigue vivo |

## Menú (.meenuu) 🍽️ (v0.11.0)

`.meenuu` lista **todo** el árbol de cajitas — se genera desde el registro, así que siempre está al día. Diseño épico con **todo el formato de WhatsApp**: marcos `⟦═⟧`, secciones con contador en `código`, cita `>` en título y pie, negritas, cursivas, tachado `~.menu~` y spoiler `||owner||` en el pie.

> ⚠️ Se llama **meenuu** a propósito: con el prefijo sin punto (bare), un comando llamado `menu` se dispararía en cualquier mensaje que contenga esa palabra.

## Auto-recarga (v0.7.1)
`start.bat` corre con `node --watch`: al detectar cambios en el código
(**git pull**, GitHub Desktop, ediciones) el bot **se reinicia solo** — sin
cerrar la ventana. Los logs/QR se conservan entre reinicios. (Los cambios en
`.env` sí requieren reinicio manual.)

## Auto re-login 🧹 (v0.13.0)

Cuando WhatsApp echa la sesión (`401/500/411`), el bot **se re-vincula solo**:
borra únicamente `data/auth/` (conserva `data/` — tus copias view-once incluidas),
reinicia y **imprime el QR** → solo escanea. Sin borrar carpetas a mano.

- `515` (normal tras escanear) → reconecta al instante.
- `440` → aviso de instancia duplicada (una sola ventana).
- Si el logout se repite3 veces en10 min → se frena y da instrucciones.
- **baileys `7.0.2` estable** (el `rc14` tenía bugs de `401` reportados) — regla: última versión.

## Auto-recuperación (v0.12.0)

El bot **no vuelve a quedarse mudo**: un watchdog vigila el socket —

- **💓 Latido** cada2 min (`onWhatsApp`) →2 fallos seguidos → **reconexión forzada** conservando `data/`
- **💓 Silencio** de30 min sin ningún evento → reconexión **preventiva**
- **4 reconexiones forzadas** en15 min → imprime el último recurso (quitar dispositivo + borrar `data/` + QR)
- Los mensajes **recientes (≤90 s)** que lleguen como `append` durante una reconexión **sí se procesan** (antes se perdían)

## View-once total 👁️ (v0.12.1)

WhatsApp (nov2026) ya permite "una sola vista" en **TODO**: texto, imágenes, videos y audios
(beta Android `2.26.45.6` + iOS `26.45.10.73`: mantén presionado Enviar → *View once*).
El bot se adapta:

- **Copia al llegar** 📥: cada view-once que entra se guarda en `data/vo/` (bytes o texto)
  *antes* de que se abra — WhatsApp recorta/bloquea el contenido después, y la copia
  **sobrevive a reinicios** (solo un re-login la borra).
- **`.ver`** ahora extrae texto view-once también, y sirve primero la copia (sin red).
- Sin copia y sin enlace → mensaje claro: pide reenviar el archivo (el router lo pinta
  como "Falló la caja viewonce…" en vez de romper).

## Stickers de texto + TTS 🗨️ (v0.13.1)

`.st <texto>` → sticker meme **blanco y negro** centrado (como los del grupo).
Si el texto es largo (>90 chars) sale **animado** estilo máquina de escribir ✍️ (typewriter, ≤490 KB).

`.tts <texto>` → nota de voz con **voz neural gratis** (es-ES, `msedge-tts@2.1.1` pineado —
Microsoft rompió el protocolo3 veces en oct2026; si un día da403 → buscar versión nueva
en npm antes de tocar código). **Sin api key** — solo economía.

- **Límites reales** (investigado nov2026): el servicio exige ≤4096 B por petición y
  ~10 min de audio → el bot **trocea solo** en fronteras de oración (≤3500 B) y concatena.
  Tope explícito **8000 caracteres ≈9 min** (antes había un corte mudo de600 — bug).
- **Responde a un mensaje con `.tts`** → lee EL CITADO (sin escribir nada).
- Limpia markdown (`*negritas*`, viñetas) para no leer asterisks en voz alta.

## Frases de filósofos 🏛️ (v0.14.0)

`.frasee` (alias `.frase`) → frase aleatoria de filósofo con **regla dura:
si ya salió, NO vuelve a salir** — el historial persiste en `data/pools/`
(sobrevive reinicios). Al agotar las523 se reinicia el ciclo avisando ♻️.

- **523 frases de42 autores** (Wikiquote es + curadas) — crece con
  `scripts/collect-wikiquote.py` (idempotente, solo agrega).
- **Fase B HECHA**: `.factoo` (alias `.facto`/`.verdad`) → **244 verdades incómodas**,
  mismas reglas: sin repetir, persistido en `data/pools/`, ♻️ al agotar.

## Preflejos (v0.7.0)
Todos los comandos aceptan **`.ss` `#ss` `/ss` `ss` `SS`** (también mayúsculas
y sin punto). Ojo: una palabra suelta que coincida con un comando (ej. `ver`)
lo disparará — si molesta en grupos, se vuelve a exigir punto.

## Moderación de grupo 🛡️ (kick · promote · demote · admins · autokick)

- `.kick` (`.expulsar`) — responde o menciona → expulsa (requiere bot + sender admin)
- `.promote` / `.demote` — quita/pone admin
- `.admins` (`.staff`) — dueño + admins con mención
- **`.autokick +51`** — al entrar cualquier número con ese prefijo, **fuera de una** (se guarda por grupo; `quitar +51` · `off` · sin args = lista)

La cajita se suscribe al evento `onParticipantAdd` del bot grande — así el core solo despacha y la cajita decide (errores etiquetados `[caja:admin]`).

## Cajita #3: `viewonce` 👁️ (v0.6.0)

- `.ver` (`.extraer`, `.vo`) — **responde** al mensaje de *una sola vista* → el bot lo descarga y lo reenvía **normal, para todos** (imagen/video/audio, conserva caption y mimetype)
- Funciona en grupos Y chats privados; si WhatsApp recortó el enlace del citado, busca el original en la caché de mensajes (y si no está, pide reenviarlo)
- Extra: `unwrapMessage` ahora desenvuelve `viewOnceMessageExtension` y envolturas anidadas

## Cómo crear una cajita nueva (experimento)

1. `mkdir boxes/mi-experimento`
2. `box.js`:

```js
import { commands } from './commands.js';
export const box = {
  name: 'mi-experimento',
  title: 'Mi Experimento',
  description: 'qué hace',
  commands, // [{ name, aliases, desc, usage, execute(ctx) }]
};
```

3. `npm test` → el registry debe cargarla **sin errores**.
4. Los errores de sus comandos aparecerán como `[caja:mi-experimento]…`.

## Stickers 🧩 (18 cajitas: `s` `sg` `ss` `tov` `toimg` `fus` `dur` `sc` `saud` `flip` `espejov` `girar` `gris` `negativo` `marco` `zoom` `sinfo` `st`)

Nuevos en v0.10.0 — filtros con ffmpeg: `girar` (grados), `gris`, `negativo`, `marco` (px + color), `zoom`, `espejov` + `sinfo` (info del medio).

v0.11.0: `.fus` ahora **conserva el movimiento** (antes `sharp` dejaba solo1 frame → salía quieto) y `.sc` daba audio a stickers animados — ambos con test de integración real (`test/anim-audio.test.js`). v0.11.1: la detección de animado ahora es por **CONTENIDO** (`pages>1` con sharp) — el flag del mensaje no era de confiar y `.sc`/`.fus` caían en la rama estática (sticker quieto con audio). La consola muestra `[sc] … animado=true/false` al ejecutar. v0.11.2: `.ss` con video/GIF SIN audio ya no revienta — pre-vuelo `hasAudioStream`, mensaje corto en chat (el error de ffmpeg solo a consola) y fallback ANIMADO (los testers 👾). v0.11.3: logs de diagnóstico en consola — `📩` = mensaje recibido, `⚡` = comando ejecutado, `📩 tipo "append"` = mensajes perdidos durante un reinicio.

- `.s` / `.sg` / `.ss` — sticker, gif animado, sound sticker (webp+ogg)
- `.tov` / `.toimg` — video↔sticker, sticker→imagen
- **`.fus`** — fusiona 2 imágenes/stickers en uno; **si uno trae audio, la fusión suena** 🔊
- **`.dur`** — duración en base al tamaño: cuántos segundos caben en 950 KB
- **`.sc`** — imagen/sticker + audio → **sticker que suena**; en **1 paso** (adjunta + responde) o **2 pasos** (imagen `.sc` → luego audio `.sc`; el medio viaja DENTRO del pendiente, 15 min). Acepta stickers fijos, GIFs (salen animados) y **cualquier audio**: notas de voz + archivos `.opus`/`.mp3`/`.m4a`/`.wav`
- **`.saud`** (alias `.mp3`) — video o sticker con sonido → **audio suelto** Ogg/Opus (repara fuentes viejas para que suene; cachea los stickers que manda el bot para poder re-extraerlos)
- **`.flip`** (alias `.espejo`) — imagen/video/sticker → **espejo horizontal**

`engine.js` concentra la matemática testeable:
`maxDurationForBudget` · `bitrateForDuration` · `planBySize` · `fusionLayout`.

```bash
npm install
npm test        # node --test test boxes
npm start       # node index.js  (QR o --phone=…)
```
