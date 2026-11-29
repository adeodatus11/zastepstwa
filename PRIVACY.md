# Import plików XLSX

Przed dodaniem eksportu do Git usuń nazwy dzienników zajęć innych:

```
python3 scripts/privacy_xlsx.py --sanitize InformacjeOZastepstwach.xlsx
git config core.hooksPath .githooks
```

Strona `aktualizuj.html` robi to samo w przeglądarce, zanim cokolwiek wyśle: surowe pliki są czytane lokalnie, a do GitHuba trafiają wyłącznie oczyszczone kopie. Po oczyszczeniu strona czyta plik ponownie i przerywa, jeśli nazwa dziennika nadal w nim jest. Zbiorcze zestawienie zmian (powody nieobecności nauczycieli, nazwy dzienników uczniów) jest używane tylko do kontroli: zaraz po odczycie zostają z niego daty, lekcje, oddziały, przedmioty, zastępcy i skutek nieobecności — powody nieobecności i arkusz „Dane nieobecności” są odrzucane. Ten plik nigdy nie jest wysyłany ani dodawany do Git. Token GitHub użytkownika zostaje w jego przeglądarce (pamięć sesji albo, na życzenie, pamięć lokalna) i jest wysyłany tylko do api.github.com.

Kontrola przed push sprawdza wszystkie nowe commity. Budowanie i CI również odrzucają nazwy dzienników. Kontrola dotyczy tej konkretnej kolumny, nie zastępuje przeglądu innych pól pod kątem danych uczniów. Nie dodawaj do Git oryginalnych eksportów ani kopii przed oczyszczeniem.

Po oczyszczeniu historii 14 września 2026 stare klony nie mogą być wypychane ani scalane z serwerem. Przenieś potrzebne lokalne zmiany do świeżego klonu, bez kopiowania starej historii Git i nieoczyszczonych eksportów.

## Raporty `/raport`

Ukryta sekcja `/raport` (poza menu, wyszukiwarkami i linkami serwisu) publikuje wyłącznie pliki zaszyfrowane przez generator raportów: AES-GCM, klucz z hasła przez PBKDF2-SHA256 (co najmniej 600 000 iteracji), odszyfrowanie tylko w przeglądarce użytkownika. Jawnych raportów, broszur ani analiz nie dodawać — także tymczasowo i także do `public/`. Hasło nigdy nie trafia do repozytorium, commitów, issue, logów ani rozmów z agentami; nauczyciele dostają je osobną wiadomością.

Kontrola działa przy budowaniu strony (`src/lib/raporty.mjs`) i w `tests/privacy.test.mjs`:

- każdy plik w `public/raport/` musi być wpisany w `src/content/raporty.json` i być plikiem `.html`; inny plik w tym katalogu to błąd, tak samo wpis bez pliku;
- plik musi mieć `<html data-szyfr="v1">` i jeden blok `<script type="application/json" id="szyfr">` z polami `v`, `iter` (≥ 600 000), `salt`, `iv`, `data`;
- plik nie może zawierać jawnych danych raportu: odrzucane są `id="dane"`, `"rows"`, `"oc":` i `"u":"`.

Jawna wersja raportu (z blokiem `id="dane"`) nie może się znaleźć w Git: usunięcie pliku z bieżącej gałęzi nie usuwa go z historii.
