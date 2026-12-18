@echo off
setlocal
cd /d "%~dp0"
node scripts\publier.cjs %*
set "code=%errorlevel%"
if not "%code%"=="0" echo Publication interrompue. Verifiez les messages ci-dessus.
if "%~1"=="" pause
exit /b %code%
