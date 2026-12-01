# 🖥️ Lin Yue Bot 24/7 — sin tu PC (100% gratis)

El bot mantiene una **conexión viva (WebSocket)** a WhatsApp y guarda su sesión
en `data/auth` → necesita un servidor **siempre encendido con disco persistente**.
Eso descarta de entrada todo lo que "duerme" o es efímero.

## Opciones reales (investigado noviembre 2026)

| Opción | ¿24/7 de verdad? | Tarjeta | $0 siempre | Veredicto |
|---|---|---|---|---|
| 🥇 **Oracle Cloud Always Free (VM)** | ✅ VM real + disco | Sólo verificación (**$0** dentro de límites) | ✅ | **La recomendada** |
| 🥈 **Teléfono viejo + Termux** | ✅ mientras cargue | ❌ No necesita | ✅ | **Si no quieres tarjeta** |
| Northflank / Koyeb (contenedor) | ✅ sin sueño (fuentes 2026) | A veces | ✅ | Opción rápida; **disco efímero = re-escanea QR en cada deploy** |
| Render free | ❌ duerme a los 15 min | No | ✅ | ❌ el bot quedaría muerto |
| Google e2-micro free | ✅ | Sí | ❌ IPv4 ≈ $3.65/mes + egress 1 GB | ❌ costos ocultos |
| Railway / Fly / etc. | ✅ | Sí | ❌ crédito que se agota | ❌ |
| GitHub Actions | ❌ máx. 6 h y se borra | No | ✅ | ❌ re-escanea QR cada vez |
| Vercel / Netlify / Cloudflare / Supabase | ❌ serverless (segundos) | — | — | ❌ no pueden con un socket vivo |

## 🥇 Opción A — Oracle Cloud Always Free (recomendada)

1. **Cuenta**: cloud.oracle.com → Sign up (tarjeta solo para verificar; **no se cobra**
   si te mantienes en Always Free). Elige bien tu **home region** (no se cambia).
2. **Instancia**: menú *Compute → Instances → Create* → shape **VM.Standard.A1.Flex**
   (2 OCPU / 12 GB) o si no hay capacidad, **VM.Standard.E2.1.Micro** (2×, 1 GB cada uno).
   Imagen: **Ubuntu 24.04** (o 22.04). Boot volume ≤ 50 GB (gratis hasta 200 GB en total).
3. **Firewall**: en la instancia → *Subnet → Security List* → añadir inbound **TCP 22**.
4. **Instalar el bot** (desde tu PC, con la IP de la instancia):
   ```bash
   ssh ubuntu@IP_DEL_SERVIDOR
   curl -sL https://raw.githubusercontent.com/zeyniyoimiya-art/lin-yue-v3/main/deploy/setup-ubuntu.sh | bash
   ```
   El script instala Node, clona el repo, instala dependencias (ffmpeg incluido) y
   levanta el servicio **systemd** (`lin-yue`) con reinicio automático.
5. **`.env`**: `sudo nano /opt/lin-yue-v3/.env` → `OWNER_NUMBER`, `NVIDIA_API_KEY`, etc.
   → `sudo systemctl restart lin-yue`.
6. **QR**: `journalctl -u lin-yue -f` → escanea desde *WhatsApp > Dispositivos vinculados*.
   (La sesión queda guardada en `data/auth` → ya no vuelve a pedir QR.)

### Notas importantes (Oracle)
- **Idle reclamation**: Oracle puede retirar instancias *ociosas* (CPU y red <20% p95
  durante 7 días). Un bot esperando mensajes es "ocioso" → **solución oficial:
  subir la cuenta a Pay As You Go** (con tarjeta; los recursos Always Free siguen
  costando **$0** y desaparece el riesgo de retiro). Si NO quieres PAYG, deja un
  pequeño `cron` que queme CPU unos minutos cada hora (ver más abajo).
- **Capacidad**: "out of host capacity" es común en regiones populares → si falla,
  prueba otra availability domain o la shape AMD micro.
- **Backup**: copia periódica de `data/auth` y `data/store.json` (si pierdes
  `data/auth`, toca re-escanear el QR).

### Cron anti-ociedad (solo si NO activas PAYG)
```bash
crontab -e
# 4 minutos de CPU cada hora (~7% del tiempo → p95 > 20%):
* * * * * for i in 1 2 3 4; do timeout 60 bash -c 'while :; do :; done' & sleep 61; done >/dev/null 2>&1
```

## 🥈 Opción B — Teléfono viejo + Termux (cero tarjeta)

Si tienes un celular de respaldo cargando en un cajón:

1. Instala **Termux** (F-Droid, no Play Store).
2. `pkg install nodejs git` → clona el repo → `npm install`.
3. Corre `node index.js` con **wake lock**: `termux-wake-lock`.
4. En Android: batería → *Sin restricciones* para Termux (si no, Android lo mata).
5. Escanea el QR igual. Sesión persistente en `data/auth`.

## Actualizar el bot en el servidor

```bash
ssh ubuntu@IP
sudo git -C /opt/lin-yue-v3 pull
sudo npm -C /opt/lin-yue-v3 install --no-audit --no-fund
sudo systemctl restart lin-yue
```

## Servicios útiles

| Acción | Comando |
|---|---|
| Estado | `sudo systemctl status lin-yue` |
| Logs en vivo | `journalctl -u lin-yue -f` |
| Reiniciar | `sudo systemctl restart lin-yue` |
| Arranque automático | ya activado (`systemctl enable`) |
