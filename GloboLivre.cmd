@echo off
rem Abre o GloboLivre com dois cliques. Na primeira vez, instala o que falta.
setlocal
chcp 65001 >nul
title GloboLivre
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo O Node.js nao foi encontrado. Instale em https://nodejs.org e tente de novo.
  goto erro
)
node ferramentas\abrir.mjs %*
if errorlevel 1 goto erro
exit 0

:erro
echo.
echo Nao foi possivel abrir o GloboLivre.
pause
exit 1
