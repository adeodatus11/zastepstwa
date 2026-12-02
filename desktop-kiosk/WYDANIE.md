Aplikacja dla Windows 11 (Intel/AMD, x64) na komputer w pokoju nauczycielskim: serwis nauczyciela do klikania na ekranie komputera i zastępstwa dla uczniów (`tv.html`) na telewizorze HDMI.

**Najprościej — z pendrive:** pobierz **Pulpit-nauczyciela-1.3.0-pendrive.zip**, rozpakuj na pendrive, na komputerze w pokoju nauczycielskim kliknij dwukrotnie **ZAINSTALUJ.bat** (bez uprawnień administratora; instalator tworzy skróty i uruchamia aplikację). Szczegóły w „CZYTAJ MNIE.txt”.

Ręcznie: pobierz **Pulpit-nauczyciela-1.3.0-win.zip**, rozpakuj cały folder i uruchom **Pulpit nauczyciela.exe**. Paczki „Source code” zawierają kod, a nie gotowy program. Przy aktualizacji z 1.2.0 zamknij aplikację (Ctrl+Shift+Q) i zastąp zawartość folderu — ustawienia i kopia offline zostają; usuń ewentualny skrót z `shell:startup` (autostart jest teraz w ustawieniach).

Zmiany względem 1.2.0:
- Aktualizacje warunkowe: co 30 s jedno małe zapytanie zamiast pobierania całego serwisu (wcześniej ok. 8 MB co 30 s, ok. 20 GB na dobę).
- Telewizor: zastępstwa na całym ekranie (bez podwójnego skalowania), margines do ustawienia, ukryty kursor, pasek tylko przy problemie (brak Internetu), nowe zastępstwa bez przeładowania strony.
- Kiosk: czas powrotu do wyboru (15 s – 5 min, domyślnie 1 min) z odliczaniem w pasku; powrót w tym samym oknie.
- Ustawienia (Ctrl+Shift+S): autostart po zalogowaniu, niewygaszanie ekranów, ostrzeżenie o poziomym telewizorze.
- Odtwarzanie zawieszonej strony, Electron 45.

W Windows ustaw **Win+P → Rozszerz** i laptop jako ekran główny. Widok zastępstw jest pionowy — dla pionowego telewizora ustaw w Windows orientację „Pionowa”. **Ctrl+Shift+Q** zamyka aplikację.

Paczka nie jest podpisana certyfikatem wydawcy. Testy automatyczne (Linux, symulowane ekrany, prawdziwa strona) przechodzą; fizyczne ekrany, HDMI i autostart trzeba sprawdzić na docelowym Windows 11 (lista w `Instrukcja-1.3.0.txt`).
