# Pulpit nauczyciela — Windows 11

Aplikacja na komputer w pokoju nauczycielskim. Na ekranie komputera pokazuje serwis https://nauczyciel.szkolamistrzow.info/ do klikania (kiosk), a na telewizorze podłączonym przez HDMI — zastępstwa dla uczniów (`tv.html`). Działa w pełnym ekranie, bez paska adresu i menu. Internet jest potrzebny do pierwszego pobrania danych i aktualizacji; potem aplikacja działa także offline. Wyświetla aktualnie opublikowaną stronę.

## Uruchomienie na komputerze szkolnym

**Z pendrive (najprościej):** rozpakuj `Pulpit-nauczyciela-<wersja>-pendrive.zip` na pendrive i na komputerze szkolnym kliknij dwukrotnie `ZAINSTALUJ.bat`. Instalator (bez uprawnień administratora) kopiuje aplikację do `%LOCALAPPDATA%\Programs\Pulpit nauczyciela`, tworzy skróty na pulpicie i w menu Start, usuwa stary skrót autostartu z wersji 1.2.0 i uruchamia aplikację. Aktualizacja: `ZAINSTALUJ.bat` z nowej paczki (ustawienia zostają). Usunięcie: `ODINSTALUJ.bat`. Skrypty są w `pendrive/`.

**Ręcznie:**

1. Pobierz `Pulpit-nauczyciela-<wersja>-win.zip` (wydanie na GitHubie albo artefakt workflow „Pulpit nauczyciela — paczka Windows”) na Windows 11 (Intel/AMD, x64).
2. Rozpakuj **cały** ZIP np. do `C:\KioskNauczyciela`. Nie przenoś samego pliku EXE bez pozostałych plików. Przy aktualizacji zamknij aplikację (Ctrl+Shift+Q) i zastąp zawartość folderu — ustawienia i kopia offline zostają.
3. Podłącz telewizor przez HDMI. Naciśnij Win+P i wybierz **Rozszerz** (nie Duplikuj). Laptop ustaw jako ekran główny.
4. Widok zastępstw jest pionowy (1080×1920). Jeśli telewizor wisi pionowo, w Windows ustaw dla niego: Ustawienia → System → Ekran → Orientacja ekranu → **Pionowa**. Na poziomym ekranie zastępstwa zajmą tylko środek (ustawienia aplikacji o tym ostrzegają).
5. Uruchom `Pulpit nauczyciela.exe`. Przy pierwszym uruchomieniu z dwoma ekranami pojawią się ustawienia. **Pokaż numery ekranów** ułatwia rozpoznanie monitorów. Kliknij **Zapisz i uruchom**.
6. Autostart włącza się sam (opcja „Uruchamiaj po zalogowaniu do Windows”). Jeśli wcześniej był skrót w folderze `shell:startup`, usuń go.

Skróty: **Ctrl+Shift+S** — ustawienia, **Ctrl+Shift+Q** — zamknięcie aplikacji (skrót obsługowy, nie zabezpieczenie hasłem). Alt+F4 i Escape nie zamykają widoku. Ponowne uruchomienie EXE, gdy aplikacja działa, otwiera ustawienia.

Paczka nie jest podpisana certyfikatem wydawcy. Windows może wymagać zatwierdzenia uruchomienia przez administratora szkoły.

## Ustawienia (Ctrl+Shift+S)

- **Ekrany** — który ekran jest kioskiem, a który telewizorem; TV można wyłączyć.
- **Margines telewizora** — 0, 20, 40 lub 60 px. Domyślnie 0 (obraz do krawędzi). Zwiększ, jeśli telewizor ucina brzegi (napisy lub kod QR przy krawędzi). Wartość trafia do `tv.html` jako `?top=…&bottom=…&left=…&right=…`; telewizor na korytarzu (bez aplikacji) korzysta z własnej, zmierzonej ramki strony.
- **Powrót na stronę główną po bezczynności** — 15 s, 30 s, 1 min (domyślnie), 2 min, 5 min. Przez ostatnie 10 sekund niebieski pasek na dole odlicza czas; ruch myszą, klawisz lub dotyk przedłuża sesję.
- **Uruchamiaj po zalogowaniu do Windows** — domyślnie włączone.
- **Nie wygaszaj ekranów, gdy aplikacja działa** — domyślnie włączone, żeby telewizor nie gasł w trakcie dnia. Wyłącz, jeśli stanowisko ma się usypiać po godzinach (albo ustaw harmonogram w Windows).

Ustawienia z wersji 1.2.0 są przejmowane; nowe opcje dostają wartości domyślne.

## Dwa ekrany

- Kiosk: serwis do klikania. Po czasie bezczynności wraca na stronę główną w tym samym oknie i czyści wybór nauczyciela, filtry, cookies, pamięć i historię (kopia serwisu zostaje).
- Telewizor: `tv.html` — same zastępstwa dnia. Strona sama dopasowuje się do ekranu. Kursor myszy na telewizorze jest ukryty. Pasek stanu pojawia się na TV tylko przy problemie (brak Internetu, brak danych), żeby uczniowie widzieli same zastępstwa.
- Widoki mają osobne sesje: wybór nauczyciela na komputerze nie wpływa na TV.
- Nowa publikacja trafia na TV od razu, bez przeładowania strony (strona dostaje sygnał i sama pobiera nowe dane z kopii). Kiosk w trakcie sesji czeka z nową wersją do jej końca — pasek o tym informuje.
- Zapisane przypisanie pozostaje po restarcie. Odłączenie HDMI wyłącza okno TV bez zasłaniania kiosku; ponowne podłączenie przywraca TV. Jeżeli Windows nada monitorowi nowe ID po wymianie sprzętu/sterownika, wybierz go ponownie w ustawieniach.
- Zawieszona lub zamknięta przez system strona jest po 30 s tworzona od nowa.

## Aktualizacje i tryb offline

- Co 30 sekund aplikacja sprawdza `data/manifest.json` jednym zapytaniem warunkowym (ETag). Każda publikacja serwisu zmienia manifest; dopiero wtedy pobierane są pozostałe pliki — i to tylko te, które się zmieniły (reszta: odpowiedź 304). Dodatkowo co 6 godzin pełne sprawdzenie wszystkich plików. W wersji 1.2.0 co 30 s pobierany był cały serwis (ok. 8 MB, ok. 20 GB na dobę).
- Kopia jest zapisywana na dysk tylko przy zmianie, w katalogu danych aplikacji użytkownika Windows (podfolder `offline`). Zachowuje ją restart, wybudzenie i wymiana plików programu.
- Pasek na dole kiosku: data publikacji danych i godzina ostatniego sprawdzenia. Bez połączenia pasek jest żółty: „Brak Internetu — wyświetlamy kopię pobraną …”.
- Błąd pobrania, niepełne dane, zmiana publikacji w trakcie pobierania lub dane niezgodne ze schematem nie nadpisują poprzedniej poprawnej kopii ani jej daty.
- Przed pierwszym udanym pobraniem nie ma danych offline: aplikacja wyświetla taką informację i ponawia pobieranie.
- Linki do tej samej domeny otwierają się w jednym oknie. Inne domeny, pobieranie plików, nowe okna, drukowanie i uprawnienia kamery/mikrofonu są blokowane. Kopia obejmuje strony, kod, style, obrazy i dane serwisu (bez plików PDF i zewnętrznych serwisów).

## Komputer ogólnodostępny

Pełny ekran tej aplikacji **nie jest blokadą Windows**: systemowe skróty (np. Ctrl+Alt+Delete, przełączanie aplikacji) zależą od konfiguracji systemu. Na stanowisku publicznym użyj osobnego konta bez uprawnień administratora. Jeżeli użytkownik ma nie mieć dostępu do pulpitu i innych programów, administrator musi skonfigurować ograniczenia Windows odpowiednie do posiadanej edycji. Autostart działa po zalogowaniu, nie konfiguruje automatycznego logowania.

## Budowanie i testy

W tym folderze, z Node.js 24 i npm:

```powershell
npm ci
npm test
npm run dist:win
```

ZIP dla Windows x64 powstaje w `release/`. Instalator: `npm run installer:win`. Paczkę buduje też workflow `.github/workflows/kiosk.yml` (uruchamiany ręcznie w zakładce Actions); gotowy ZIP jest w artefaktach przebiegu.

### Nowe wydanie (link do pobrania)

1. Podnieś `version` w `package.json` (np. `1.3.1`) i uruchom `npm install`, żeby zaktualizować `package-lock.json`.
2. Wpisz opis wydania do `WYDANIE.md` (pojawi się na stronie wydania).
3. Zatwierdź zmiany i utwórz tag `kiosk-v<wersja>` na tym commicie, np. `git tag kiosk-v1.3.1 && git push origin kiosk-v1.3.1`.

Workflow sprawdza, czy tag zgadza się z wersją, uruchamia testy, buduje paczkę na Windows i publikuje wydanie z plikami `Pulpit-nauczyciela-<wersja>-win.zip`, `Pulpit-nauczyciela-<wersja>-pendrive.zip`, `Instrukcja-<wersja>.txt` i `SHA256-<wersja>.txt`. Link do pobrania: `https://github.com/adeodatus11/zastepstwa/releases/download/kiosk-v<wersja>/Pulpit-nauczyciela-<wersja>-win.zip`.

Testy integracyjne na zbudowanej stronie Astro (najpierw `npm run build` w głównym katalogu; wymagają zależności Playwright głównego projektu), z głównego katalogu repozytorium:

```sh
node desktop-kiosk/smoke.mjs          # kiosk: offline, odliczanie, powrót, nowa publikacja
node desktop-kiosk/screens-smoke.mjs  # laptop + TV w pionie, HDMI, margines, restart
```

Na Linuksie bez ekranu: `xvfb-run -a -s "-screen 0 2560x1920x24" node …`. Zrzuty ekranu trafiają do katalogu z `KIOSK_SCREENSHOTS` (domyślnie katalog tymczasowy).

`schema.mjs` jest kopią `src/lib/schema.mjs` serwisu — test pilnuje, żeby były identyczne. Przy zmianie schematu danych skopiuj plik i wydaj nową paczkę (aplikacja nie aktualizuje się sama).

## Odbiór na docelowym Windows 11

1. Otwórz plan, wybierz nauczyciela i przewiń. Po ustawionym czasie bezczynności (domyślnie 1 min) pasek odlicza 10 s, potem pojawia się czysta strona główna.
2. Podczas odliczania porusz myszą — sesja ma trwać dalej. Powtórz dla klawiatury i dotyku, jeżeli jest ekran dotykowy.
3. Spróbuj linku do zewnętrznej witryny — nie powinien się otworzyć.
4. Odłącz sieć i przejdź na plan oraz kalendarz: dane mają nadal działać, z żółtym paskiem. Na TV też pojawia się żółty pasek. Zamknij i uruchom program bez Internetu — kopia ma być dostępna. Przywróć sieć: pasek wraca do normy w ciągu ok. 30 s.
5. TV pokazuje zastępstwa na całym ekranie, bez paska i kursora; po resecie kiosku TV się nie zmienia.
6. Jeśli telewizor ucina brzegi, zwiększ margines w ustawieniach.
7. Odłącz HDMI: kiosk ma pozostać dostępny. Podłącz ponownie: TV ma wrócić.
8. Wyloguj się i zaloguj: aplikacja ma wystartować sama (bez okna ustawień). Ekrany nie gasną w trakcie dnia. Zakończenie: Ctrl+Shift+Q.

Dokumentacja użytych mechanizmów: https://www.electronjs.org/docs/latest/api/browser-window/, https://www.electronjs.org/docs/latest/api/web-contents/, https://www.electronjs.org/docs/latest/api/power-save-blocker/, https://www.electronjs.org/docs/latest/api/app#appsetloginitemsettingssettings-macos-windows.
