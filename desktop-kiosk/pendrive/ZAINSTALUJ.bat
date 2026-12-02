@echo off
setlocal
title Pulpit nauczyciela - instalacja
rem Instalacja bez uprawnien administratora: do profilu biezacego uzytkownika.
set "SRC=%~dp0Pulpit nauczyciela"
set "DEST=%LOCALAPPDATA%\Programs\Pulpit nauczyciela"
set "EXE=%DEST%\Pulpit nauczyciela.exe"
if not exist "%SRC%\Pulpit nauczyciela.exe" (
  echo Nie znaleziono folderu "Pulpit nauczyciela" obok tego pliku.
  echo Skopiuj na pendrive cala zawartosc paczki, nie tylko ten plik.
  pause
  exit /b 1
)
echo Zamykam aplikacje, jesli dziala...
taskkill /IM "Pulpit nauczyciela.exe" /F >nul 2>&1
timeout /t 2 /nobreak >nul
echo Kopiuje pliki do: %DEST%
echo To moze potrwac minute.
robocopy "%SRC%" "%DEST%" /MIR /R:2 /W:2 /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 (
  echo Blad kopiowania plikow. Sprawdz miejsce na dysku i sprobuj ponownie.
  pause
  exit /b 1
)
echo Tworze skroty na pulpicie i w menu Start...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0narzedzia\skroty.ps1" -Exe "%EXE%"
echo Uruchamiam Pulpit nauczyciela...
start "" "%EXE%"
echo.
echo Gotowe. Aplikacja uruchamia sie sama po zalogowaniu do Windows.
echo Ustawienia: Ctrl+Shift+S. Zamkniecie aplikacji: Ctrl+Shift+Q.
echo Pendrive mozna juz wyjac.
pause
