# Import plików XLSX

Przed dodaniem eksportu do Git usuń nazwy dzienników zajęć innych:

```
python3 scripts/privacy_xlsx.py --sanitize InformacjeOZastepstwach.xlsx
git config core.hooksPath .githooks
```

Strona `aktualizuj.html` robi to samo w przeglądarce, zanim cokolwiek wyśle: surowe pliki są czytane lokalnie, a do GitHuba trafiają wyłącznie oczyszczone kopie. Po oczyszczeniu strona czyta plik ponownie i przerywa, jeśli nazwa dziennika nadal w nim jest. Zbiorcze zestawienie zmian (powody nieobecności nauczycieli, nazwy dzienników uczniów) jest używane tylko do kontroli: zaraz po odczycie zostają z niego daty, lekcje, oddziały, przedmioty, zastępcy i skutek nieobecności — powody nieobecności i arkusz „Dane nieobecności” są odrzucane. Ten plik nigdy nie jest wysyłany ani dodawany do Git. Token GitHub użytkownika zostaje w jego przeglądarce (pamięć sesji albo, na życzenie, pamięć lokalna) i jest wysyłany tylko do api.github.com.

Kontrola przed push sprawdza wszystkie nowe commity. Budowanie i CI również odrzucają nazwy dzienników. Kontrola dotyczy tej konkretnej kolumny, nie zastępuje przeglądu innych pól pod kątem danych uczniów. Nie dodawaj do Git oryginalnych eksportów ani kopii przed oczyszczeniem.

Po oczyszczeniu historii 14 września 2026 stare klony nie mogą być wypychane ani scalane z serwerem. Przenieś potrzebne lokalne zmiany do świeżego klonu, bez kopiowania starej historii Git i nieoczyszczonych eksportów.

## Raporty i generatory `/raport`

Ukryta sekcja `/raport` (poza menu, wyszukiwarkami i linkami serwisu) publikuje dwa rodzaje plików w `public/raport/`:

1. **Raporty zaszyfrowane** (rejestr `src/content/raporty.json`) — plik z generatora: AES-GCM, klucz z hasła przez PBKDF2-SHA256 (co najmniej 600 000 iteracji), odszyfrowanie tylko w przeglądarce użytkownika. Jawnych raportów, broszur ani analiz nie dodawać — także tymczasowo i także do `public/`. Jawna wersja raportu w Git zostaje w historii nawet po usunięciu pliku.
2. **Generatory** (rejestr `src/content/generatory.json`) — pojedynczy plik HTML z programem, który liczy raport lokalnie w przeglądarce z plików wgranych przez użytkownika. Generator nie zawiera żadnych danych uczniów (tylko kod, szablony, ewentualnie plan lekcji) i ma CSP blokujące sieć, więc wgrane pliki nigdzie nie wychodzą.

Hasło do raportu nigdy nie trafia do repozytorium, commitów, issue, logów ani rozmów z agentami; nauczyciele dostają je osobną wiadomością.

Kontrola działa przy budowaniu strony (`src/lib/raporty.mjs`) i w `tests/privacy.test.mjs`:

- każdy plik w `public/raport/` musi być wpisany w jeden z rejestrów i być plikiem `.html`; inny plik w tym katalogu to błąd, tak samo wpis bez pliku;
- **raport** musi mieć `<html data-szyfr="v1">` i jeden blok `<script type="application/json" id="szyfr">` z polami `v`, `iter` (≥ 600 000), `salt`, `iv`, `data`;
- **generator** musi mieć dokładnie CSP `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:`, nie może przekraczać 2 MB i może zawierać tylko bloki JSON wymienione w polu `bloki` jego wpisu;
- żaden z plików nie może zawierać jawnych danych raportu: odrzucane są `id="dane"`, `"rows"`, `"oc":` i `"u":"`.

**Generator raportu godzin** (`generator-godzin.html`) zawiera plan lekcji nauczycieli (nauczyciel, dzień, lekcja, skrót oddziału z grupą, przedmiot) i dni wolne z kalendarza — bez danych uczniów; zajęcia indywidualne mają w planie sam znacznik `IND`. Wgrane zbiorcze zestawienie zmian zawiera powody nieobecności nauczycieli (także zwolnienia lekarskie): generator czyta je tylko w pamięci karty, nazw dzienników zajęć innych nie czyta wcale, a pobrany XLSX z powodami nieobecności jest dokumentem kadrowym — nie publikować go, nie wysyłać do repozytoriów ani agentów. Tego raportu nie szyfruje się na stronę. To samo dotyczy rozliczenia miesiąca („Do wypłaty”, karty nauczycieli, XLSX), arkusza PLANOWE i pliku `rozliczenie-konfiguracja-*.json` (pensum, przydział, decyzje o dniach nieobecności): zostają na komputerze kadry, generator ich nie wysyła, a na stronie nie ma żadnych danych o pensum ani wynagrodzeniach. Lista nauczycieli (pensum, przydział, dni pracy), decyzje dni i wpisane ręcznie okresy nieobecności są zapamiętywane tylko w pamięci przeglądarki na tym komputerze (`localStorage`) — okres to same daty i rodzaj (np. „usprawiedliwiona nieobecność”), bez powodu takiego jak zwolnienie lekarskie, i bez danych z dziennika; przycisk „Wyczyść zapamiętaną listę” je usuwa. Generator otwieraj na komputerze kadry, nie na wspólnym.
