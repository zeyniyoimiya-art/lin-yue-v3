@echo off
setlocal
cd /d "%~dp0"
title Lin Yue Bot
where node >nul 2>nul
if errorlevel 1 (
  echo [Lin Yue] Node.js no encontrado.
  echo Instala Node.js 26 LTS desde https://nodejs.org y vuelve a abrir este archivo.
  pause
  exit /b 1
)
rem Dependencias SIEMPRE: git pull puede traer paquetes nuevos (evita
rem "Cannot find package" cuando node_modules ya existía de antes)
echo [Lin Yue] Revisando dependencias...
call npm install --no-audit --no-fund
rem npm 12 bloquea install scripts sin allowScripts → ffmpeg quedaría SIN binario
if not exist "node_modules\ffmpeg-static\ffmpeg.exe" (
  echo [Lin Yue] ffmpeg sin binario — aprobando script de npm e reinstalando...
  call npm install-scripts approve ffmpeg-static 2>nul
  call npm install --no-audit --no-fund
)
rem --watch: al detectar cambios en el código (git pull, edición) el bot se
rem reinicia SOLO — sin cerrar esta ventana. --watch-preserve-output conserva
rem los logs/QR entre reinicios (requiere Node >= 21; usa Node 26 LTS).
node --watch --watch-preserve-output index.js %*
echo.
echo [Lin Yue] El bot se detuvo. Presiona cualquier tecla para cerrar.
pause >nul
