#!/usr/bin/env bash
# Lin Yue Bot — instalador para VPS Ubuntu/Debian limpio (Oracle Always Free, etc.)
# Uso:  curl -sL https://raw.githubusercontent.com/zeyniyoimiya-art/lin-yue-v3/main/deploy/setup-ubuntu.sh | bash
set -euo pipefail

DIR="/opt/lin-yue-v3"
REPO="https://github.com/zeyniyoimiya-art/lin-yue-v3.git"

echo "[Lin Yue] 1/5 Paquetes base..."
sudo apt-get update -y
sudo apt-get install -y git curl ca-certificates

echo "[Lin Yue] 2/5 Node.js..."
if ! command -v node >/dev/null 2>&1 || [ "$(node -e 'console.log(process.versions.node.split(".")[0])')" -lt 20 ]; then
  # LTS actual (26); si NodeSource aún no lo publica, cae a 24 (>=20 sirve)
  (curl -fsSL https://deb.nodesource.com/setup_26.x | sudo -E bash -) \
    || (curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -)
  sudo apt-get install -y nodejs
fi
echo "[Lin Yue] Node: $(node -v)"

echo "[Lin Yue] 3/5 Código..."
sudo mkdir -p /opt
if [ -d "$DIR/.git" ]; then
  sudo git -C "$DIR" pull --ff-only || true
else
  sudo git clone "$REPO" "$DIR"
fi
cd "$DIR"

echo "[Lin Yue] 4/5 Dependencias (baileys, sharp, ffmpeg)..."
sudo npm install --no-audit --no-fund
# npm 12 bloquea install-scripts sin allowScripts → ffmpeg quedaría SIN binario
if [ ! -f node_modules/ffmpeg-static/ffmpeg ] && [ ! -f node_modules/ffmpeg-static/ffmpeg.exe ]; then
  echo "[Lin Yue] ffmpeg sin binario — aprobando script e reinstalando..."
  sudo npm install-scripts approve ffmpeg-static || true
  sudo npm install --no-audit --no-fund
fi

echo "[Lin Yue] 5/5 Servicio..."
if [ ! -f .env ]; then
  sudo tee .env >/dev/null <<'EOF'
# Rellena y guarda (sin las # en las claves):
# OWNER_NUMBER=59177102832
# NVIDIA_API_KEY=...
# NVIDIA_MODEL=...
# SOUND_MAX_SEC=600
EOF
fi
sudo cp deploy/lin-yue.service /etc/systemd/system/lin-yue.service
sudo systemctl daemon-reload
sudo systemctl enable --now lin-yue || true

echo ""
echo "✅ Instalado. Útiles:"
echo "   Estado : sudo systemctl status lin-yue"
echo "   Logs   : journalctl -u lin-yue -f"
echo "   Reinic.: sudo systemctl restart lin-yue"
echo "   .env   : sudo nano $DIR/.env   ( OWNER_NUMBER, NVIDIA_API_KEY… )"
echo ""
echo "📌 Si es la primera vez: en los logs verás el QR → WhatsApp > Dispositivos vinculados > Vincular dispositivo."
