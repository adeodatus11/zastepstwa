@echo off
setlocal
title Pulpit nauczyciela - odinstalowanie
set "DEST=%LOCALAPPDATA%\Programs\Pulpit nauczyciela"
echo Zamykam aplikacje, jesli dziala...
taskkill /IM "Pulpit nauczyciela.exe" /F >nul 2>&1
timeout /t 2 /nobreak >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0narzedzia\skroty.ps1" -Usun
if exist "%DEST%" rmdir /S /Q "%DEST%"
echo.
echo Aplikacja usunieta. Ustawienia i kopia offline zostaly w:
echo %APPDATA%\Pulpit nauczyciela
echo (mozna usunac ten folder recznie).
pause
