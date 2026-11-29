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
node index.js %*
echo.
echo [Lin Yue] El bot se detuvo. Presiona cualquier tecla para cerrar.
pause >nul
