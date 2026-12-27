@echo off
rem Abre o GloboLivre com dois cliques. Na primeira vez, instala o que falta.
setlocal
title GloboLivre
cd /d "%~dp0"
set "ELECTRON_RUN_AS_NODE="

where node >nul 2>nul
if errorlevel 1 (
  echo O Node.js nao foi encontrado. Instale em https://nodejs.org e tente de novo.
  goto erro
)

if not exist "node_modules\electron\dist\electron.exe" (
  echo Instalando as dependencias. Isso so acontece na primeira vez...
  call npm install
  if errorlevel 1 goto erro
)

echo Preparando o GloboLivre...
call npm run build --silent >"%TEMP%\globolivre-build.log" 2>&1
if errorlevel 1 (
  type "%TEMP%\globolivre-build.log"
  goto erro
)

start "" "node_modules\electron\dist\electron.exe" .
exit /b 0

:erro
echo.
echo Nao foi possivel abrir o GloboLivre.
pause
exit /b 1
