# Serwis nauczyciela ZSZ5 — przebudowa

Aktualizacja paczki Excel: [instrukcja dla Claude i innych agentów](INSTRUKCJA_AKTUALIZACJI_ZASTEPSTW.md). Punkt wejścia dla Claude: [CLAUDE.md](CLAUDE.md).

Nowy serwis powstaje na branchu `przebudowa`. Źródła interfejsu są w `src/`, a gotowa strona w `dist/`. Pliki HTML w głównym katalogu pozostają wersją referencyjną sprzed przebudowy i źródłem mapowania dawnych linków. Nie są częścią nowego artefaktu publikacji.

## Uruchomienie

Wymagane: Node.js 24, Python 3.12+ i openpyxl.

```sh
npm ci
python3 -m pip install -r requirements-build.txt
npm run dev
```

Podgląd roboczy: adres wypisany przez Astro, zwykle `http://127.0.0.1:4321`. Dane generują się przed startem. Po zmianie arkuszy wykonaj ponownie `npm run data` albo uruchom serwer ponownie. Zmiany komponentów Astro i stylów są widoczne automatycznie.

Gotowe wydanie:

```sh
npm run build
npm run preview -- --port 4321
```

Nie otwieraj plików przez `file://` ani nie serwuj głównego katalogu jako nowego serwisu. Podgląd wydania serwuje wyłącznie `dist/`.

## Aktualizacja danych

Zastępstwa i przeniesienia aktualizuje się przez stronę `/aktualizuj.html`: czyści eksporty w przeglądarce, sprawdza je (m.in. sale i płatność przy złączeniu grup, zajęcia biblioteczne) i publikuje na obu stronach — szczegóły w `INSTRUKCJA_AKTUALIZACJI_ZASTEPSTW.md`, sekcja 0.

`publication.json` jest rejestrem źródeł oraz okresów obowiązywania. Dotychczasowe pliki Excel/XML pozostają wejściem; nie przepisujemy ich ręcznie do JSON.

| Co aktualizujesz | Co zmienić |
|---|---|
| Zastępstwa i dyżury zastępcze | Arkusz wskazany przez `sources.substitutions`, standardowe arkusze „Oddziały” i „Dyżury” |
| Przeniesienia | Arkusz `sources.transfers`, zakładka „Oddziały” |
| Plan bazowy, wykazy, sale, dyżury nauczycieli | XML `sources.xml`; daty `validFrom` / `validTo`. Wykazy i sale wyliczają się z niego automatycznie |
| Dawne linki do planu | HTML `sources.legacyPlan` służy tylko do mapowania kotwic na osoby, klasy i sale; nowy interfejs nie kopiuje jego tabel |
| Nadzór | XLSX `sources.supervision`: każdy tydzień to osobny arkusz `grafik RRRR-MM-DD` (data poniedziałku), nazwiska w komórkach dni. Zmianę podzieloną między osoby wpisz w jednej komórce: `Osoba A (8:00-9:00); Osoba B (9:00-13:30)` — godziny w nawiasie zastępują godziny wiersza. Zmiana popołudniowa nie kończy się o stałej porze: tam, gdzie dni mają różne zakończenia, zapisz osobne wiersze (`13:30 - 17:20`, `13:30 - 16:30`…), a kończ ją o godzinie ostatniej lekcji oddziałów poza 1B i 3B (te dwa mają zajęcia wieczorne). W planie z 07.09 jest to: pn 17:20, wt 17:20, śr 16:30, czw 18:10, pt 17:20. Po zmianie planu bazowego sprawdź te godziny ponownie. Uwagi do konkretnych dni w `supervisionNotes` (klucz `RRRR-MM-DD`) |
| Specjaliści | `src/content/specialists.json` — jedyne źródło ich grafiku |
| Kalendarz | XLSX `sources.calendar`; zakres roku w `calendarFrom`, `calendarTo`, `schoolYear` |
| Komunikaty | Nowy lub zmieniony plik Markdown w `src/content/aktualnosci/` |
| Raporty i generatory `/raport` | Zaszyfrowany raport lub generator w `public/raport/` i wpis w `src/content/raporty.json` albo `src/content/generatory.json` — procedury „Nowy raport” i „Generator” niżej |

Pulpit pokazuje pięć najnowszych komunikatów jako zajawki: datę, tytuł i pierwszy akapit skrócony do 180 znaków. Zajawka powstaje automatycznie — pomija powitanie, nagłówki i listy, więc pierwszy pełny akapit wpisu powinien streszczać sprawę. Kliknięcie prowadzi do archiwum `/aktualnosci.html#<nazwa-pliku>`, gdzie wskazany wpis od razu się rozwija. Archiwum trzyma wszystkie komunikaty jako kafelki z zajawką (dwie kolumny od 1200 px); pełną treść rozwija odnośnik „Czytaj całość” i sam adres z kotwicą, bez JavaScriptu — strona archiwum celowo nie ładuje żadnego skryptu. Obrazy (np. kody QR) umieszczaj w `public/` i odwołuj się do nich adresem od `/`.

Komunikat z `pinned: true` trafia przed wszystkie pozostałe, niezależnie od daty — dzięki temu ważny wpis zostaje na pulpicie, gdy dochodzą nowsze. Przypięć używaj pojedynczo i usuwaj pole, gdy sprawa jest nieaktualna; wpisy bez tego pola porządkuje sama data.

Przykład komunikatu:

```md
---
title: "Tytuł komunikatu"
date: "2026-09-07"
pinned: true # opcjonalne, trzyma wpis na górze
---
Treść komunikatu. Można dodawać zwykłe linki Markdown.
```

Generator zachowuje parser zastępstw z `schedule-changes.js`. Nowe osoby występujące tylko w arkuszu dostają stabilny identyfikator. Brak wymaganego źródła, niepoprawne kolumny lub dane przerywają budowanie. Poprawny arkusz zawierający tylko nagłówki oznacza brak zmian i jest dozwolony.

Dyżury nadzoru po ostatnim tygodniu z arkusza nie są przedstawiane jako aktualne. Na nowy tydzień dodaj kolejny arkusz `grafik RRRR-MM-DD`; poprzednie zostają i można je przeglądać wyborem tygodnia. Strony dyżurów i pomocy psychologiczno-pedagogicznej od 768 px otwierają się na całym bieżącym tygodniu (w weekend — na nadchodzącym). Kalendarz szkolny wykorzystuje istniejący generator dla roku 2026/2027; przy przejściu na nowy rok należy również zaktualizować jego reguły szkolne i przetestować nowy arkusz.

## Architektura i utrzymanie

- Astro: wspólny szablon stron i statyczny HTML. Lokalny Source Sans 3 oraz logo optymalizowane do WebP.
- `src/lib/model.mjs`: wspólny model planu i zmian, używany także przez TV.
- `src/lib/tv.ts`: ekran TV (`tv.html`, pion 1080×1920). Pokazuje wyłącznie zastępstwa danego dnia, pogrupowane według nieobecnych nauczycieli, wszystkie naraz — bez slajdów i bez przewijania: sam dobiera 1–3 kolumny i wielkość czcionki. Kolejne lekcje z tą samą klasą, zastępcą i salą łączą się w jeden wiersz, zakończone znikają, a po ostatnim zastępstwie dnia (i w weekend) widać najbliższy dzień z zastępstwami. Uwag z dziennika ani form płatności TV nie pokazuje. Jasny wygląd bez stopki: w nagłówku godzina z datą, logo (`logo-tv-jasne-tlo.png`), adres pełnego planu, sale wychowania fizycznego i kod QR — cała reszta ekranu to zastępstwa.
- `desktop-kiosk/`: aplikacja Windows „Pulpit nauczyciela” na komputer w pokoju nauczycielskim — kiosk z serwisem na ekranie komputera i `tv.html` na telewizorze HDMI, z kopią offline. Instrukcja: [desktop-kiosk/README.md](desktop-kiosk/README.md). Paczkę buduje workflow `kiosk.yml` (uruchamiany ręcznie).
- `scripts/build/data.mjs`: import, kontrola wejścia, wersjonowane JSON i manifest. Python odpowiada za istniejącą logikę kalendarza.
- `src/lib/data.ts`: odświeżenie co dwie minuty i po powrocie na kartę, kontrola schematu, ostatnia działająca wersja przy awarii.
- Wspólny CSS: progi 768 i 1200 px. Na telefonie podstawowy plan jest dzienny; tydzień przewija się wyłącznie we własnym obszarze.
- Krótkie adresy (np. `/dyzur` → `/dyzury-nadzoru.html`) definiuje `shortLinks` w `astro.config.mjs`; build tworzy dla każdego `nazwa.html` i `nazwa/index.html` z przekierowaniem zachowującym parametry i kotwicę.
- Stare adresy `.html` pozostają wejściami do nowych widoków. Parametry planu: `type=teacher|class|room|duty`, `id`, `date=YYYY-MM-DD`, `mode=base|changes`, `view=day|week`, opcjonalnie `list=changes`.
- Nauczyciele, oddziały, sale i miejsca dyżurów w tabeli planu i listach zmian są odnośnikami do ich planów (ta sama data, wersja i widok); „Wstecz” wraca do poprzedniego planu. „Drukuj plan” drukuje bieżący widok na A4 w poziomie z nagłówkiem: czyj to plan, tydzień lub dzień, wersja i data wydruku.
- Preferowany nauczyciel jest lokalny dla urządzenia. Kontekst planu jest zapamiętywany w sesji. Brak kont użytkowników, service workera i trybu offline.
- Formatowanie: `npm run format`. Regresja: polecenia poniżej.

## Kontrola jakości

```sh
npm run check
npm run verify
npx playwright install chromium firefox webkit
npm run test:browser
npm run test:performance
```

Raporty i zrzuty są w `reports/`. Testy przeglądarek uruchamiają własny serwer. Pomiary Lighthouse też uruchamiają własny serwer i Chrome, bez zależności od otwartego podglądu. Serwer pomiarowy kompresuje HTML, CSS, JS i JSON przez gzip, jak docelowy hosting; zwykły nieskompresowany serwer plików nie odzwierciedla kosztu transferu wydania. W CI instalacja przeglądarek obejmuje `--with-deps`.

Testy obejmują import całego planu, zgodność dopasowania z poprzednim silnikiem, zastępstwa/płatności/przeniesienia, brak i uszkodzenie plików, pusty poprawny arkusz, granice dat, eksport ICS, wszystkie strony przy sześciu szerokościach, trzy silniki przeglądarek, powrót po awarii i TV. Budżet całego JavaScript wszystkich modułów razem wynosi mniej niż 50 KB gzip; moduł planu mieści się również w swoim limicie 150 KB.

## Publikacja i powrót do wcześniejszej wersji

Workflow `.github/workflows/site.yml` po pushu na `przebudowa` buduje i sprawdza stronę oraz przygotowuje artefakt `podglad-serwisu`. Publikowane mogą być wyłącznie pliki z `dist/`; surowe XLSX/XML i skrypty nie trafiają do artefaktu.

**Produkcja nie jest przełączana w ramach lokalnej przebudowy.** Po odbiorze kompletnej wersji:

1. W ustawieniach GitHub Pages wybrać źródło „GitHub Actions”, zachować domenę `nauczyciel.szkolamistrzow.info`.
2. Uruchomić workflow dla `przebudowa` z `publish=true`. Workflow musi przejść wszystkie kontrole.
3. Aby kolejne podmiany danych publikowały się automatycznie, ustawić zmienną repozytorium `PUBLISH_PRZEBUDOWA=true`. Domyślnie zmienna jest nieustawiona i push przygotowuje wyłącznie podgląd.

W razie regresji wyłączyć tę zmienną i przywrócić źródło Pages do dotychczasowego `wakacyjny` albo opublikować wcześniejszy zaakceptowany commit nowego serwisu. Nie usuwać blokad Git i nie wykonywać wymuszonego pushu. Błąd budowania lub testów nie uruchamia zadania deploy, więc poprzednie wydanie pozostaje dostępne.

## Nowy raport i generator (`/raport`)

Ukryta strona `/raport` (bez linków w menu, na pulpicie, w przewodniku; `noindex`) wystawia generatory z `src/content/generatory.json` oraz raporty z `src/content/raporty.json` (od najnowszego). Pliki leżą w `public/raport/` i są serwowane bez zmian pod adresem `/raport/<plik>`; adres `/raport` działa z ukośnikiem i bez niego. Zasady prywatności: `PRIVACY.md`, sekcja „Raporty i generatory /raport”.

### Nowy raport
1. Wygeneruj raport generatorem — plik musi być **zaszyfrowany** (`<html data-szyfr="v1">`, blok `#szyfr`). Nigdy nie dodawaj jawnej wersji i nie zmieniaj zawartości pliku: każda zmiana psuje szyfrogram.
2. Wrzuć plik do `public/raport/` (np. `rytmika-oceniania-2026-11-29.html`).
3. Dodaj wpis do `src/content/raporty.json`: `{ "plik": "rytmika-oceniania-2026-11-29.html", "tytul": "Rytmika oceniania i frekwencja", "stan": "2026-11-29", "opis": "…" }`. `stan` to data `RRRR-MM-DD`. Starsze raporty usuń z listy razem z plikiem.
4. `npm run verify` (build odrzuci plik spoza rejestrów, wpis bez pliku i raport, który nie jest szyfrogramem), a przy zmianie strony także `npm run test:browser`.
5. Opublikuj jak zwykle (push na `przebudowa`). Hasło przekaż nauczycielom osobną wiadomością — nie umieszczaj go w repozytorium.

### Nowy lub zaktualizowany generator
Generator to jeden plik HTML zbudowany poza tym repozytorium (źródła i testy: osobny projekt autora). Do serwisu trafia gotowy plik, bez zmian.

1. Wrzuć zbudowany plik do `public/raport/` (np. `generator-raportu.html`; ten sam plik przy aktualizacji nadpisz).
2. Dodaj wpis do `src/content/generatory.json`: `{ "plik": "…", "tytul": "…", "opis": "…", "bloki": ["plan-domyslny", "szablon", …] }`. `bloki` to identyfikatory bloków `<script type="application/json" id="…">` zawartych w pliku (szablony, plan lekcji) — każdy inny blok JSON build uzna za błąd.
3. Generator musi mieć CSP blokujące sieć (dokładna wartość w `PRIVACY.md`) i nie może zawierać danych uczniów; kontrola sprawdza to przy buildzie.
4. `npm run verify`, publikacja jak zwykle.

### Kontrola zastępstw (`generator-zastepstw.html`)
Źródła: `src/lib/kontrola/`, składa ją `npm run generator` (`scripts/build/generator-zastepstw.mjs`, te same plany i kalendarz, co generator godzin). Za wybrany okres sprawdza powody nieobecności (jeden nauczyciel, jeden dzień, jeden powód; tylko lekcje, bez dyżurów) i formy płatności. Reguły płatności są wspólne ze stroną aktualizacji (`schoolRules` w `src/lib/update/checks.mjs`), a dodatkowo na listę „do sprawdzenia” trafia „Bezpłatne” u zastępcy bez własnej lekcji. Jedyne źródło to `ZbiorczeZestawienieZmian`; nauczyciela z arkusza „Dane przeniesienia” (arkusz go nie podaje) wskazuje plan lekcji.

### Generator raportu godzin (`generator-godzin.html`)
Wyjątek od reguły „gotowy plik spoza repozytorium”: źródła są tutaj (`src/lib/godziny/`), a plik składa `npm run generator` (`scripts/build/generator-godzin.mjs`) — także przy każdym `npm run build` i `npm run dev`, więc po zmianie planu (`publication.json` → `sources.xml`, `validFrom`, `validTo`) albo kalendarza generator aktualizuje się sam. Po zmianie źródeł albo planu uruchom `npm run generator` i dodaj zbudowany plik do commita (test `tests/godziny.test.mjs` sprawdza, że jest aktualny).

Matryca: wiersze — nauczyciele, kolumny — dni robocze okresu z sumami tygodni. Widoki: **Plan** (godziny z planu), **Do zliczenia** (odbyte + płatne mimo nieodbycia + godziny do zliczenia), **Doraźne** („Dodatkowo płatne”), **Razem**. Zasady (`src/lib/godziny/silnik.mjs`):
- przeniesienia zmieniają plan dnia, gdy lekcja źródłowa jest w planie nauczyciela;
- **zastępstwo z przeniesieniem** (w miejsce lekcji nieobecnego nauczyciela wchodzi lekcja innego nauczyciela przeniesiona z innej godziny; dziennik wpisuje przy nieobecnym „Przeniesiona”): nieobecny ma tę lekcję jako nieobecność z powodem z dziennika (np. zwolnienie lekarskie — nie liczy się, wycieczka — liczy się), a przeniesiona lekcja liczy się temu, kto ją prowadzi, w nowym terminie (z pliku przeniesień);
- nieobecność nauczyciela: wycieczka (opiekun), delegacja, inne obowiązki w szkole — liczy się (art. 35 ust. 3e KN); konferencja, szkolenie — osobno jako doskonalenie; pozostałe powody — nie liczy się;
- oddział nieobecny (wycieczka) — lekcja liczy się; zastępstwo w tym czasie to „Godzina do zliczenia” (godzina liczy się raz); „Godzin do zliczenia” może być tyle, ile lekcji odwołanych tego dnia, nadmiar to uwaga;
- praktyki zawodowe (decyzja z 02.12.2026: 3TFA, 3TFB 16.11–11.12.2026) — lekcje z tymi klasami nie liczą się, zastępstwo w tym czasie to „Dodatkowo płatne”; okresy i klasy są w jednym miejscu, `PRACTICE` w `src/lib/update/checks.mjs` (korzysta z nich też kontrola strony aktualizacji) — kolejne praktyki dopisz tam z listą klas;
- zastępca z własną odbywającą się lekcją — złączenie grup, „Bezpłatne”;
- forma płatności różna od tej, która wynika z zasad, jest liczona według zasad i trafia do uwag.

Dni wolne dla części oddziałów (np. tylko technikum) generator tylko sygnalizuje. Zajęcia indywidualne (IND) nie są liczone ani w matrycy, ani w rozliczeniu (także zastępstwa za IND) — rozlicza je kadra osobno.

**Rozliczenie miesiąca — widok „Do wypłaty”** (`src/lib/godziny/rozliczenie.mjs`, `pule.mjs`, `konfiguracja.mjs`). Działa, gdy okres raportu to pełny miesiąc. Liczy według art. 35 ust. 2, 2a, 3d–3f i 3h KN (Dz.U. 2026 poz. 515, po ustawie z 21.11.2025, Dz.U. 2025 poz. 1849) i wyjaśnień MEN z 29.12.2025 — te same zasady co przewodnik `src/content/rozliczanie-godzin.html`; silnik tygodnia i miesiąca pochodzi z aplikacji `rozliczanie-godzin` i jest sprawdzany na przykładach z załączników MEN (`tests/godziny-rozliczenie.test.mjs`):
- **godziny ponadwymiarowe** liczy się tydzień po tygodniu: godziny „Do zliczenia” (bez doraźnych) ponad pensum, najwyżej przydział; pensum maleje o 1/5 (przy czterodniowym tygodniu pracy o 1/4) za każdy dzień odliczany:
  - nieobecność na wszystkich lekcjach dnia z powodem innym niż zadanie szkoły (L4, urlop, siła wyższa, opieka) — odliczenie z dziennika,
  - doskonalenie zawodowe na cały dzień (konferencja, szkolenie) — odliczenie; wynagrodzenie jak za urlop liczy księgowość, karta pokazuje liczbę dni,
  - dzień wolny z kalendarza, dzień tygodnia w innym miesiącu, dzień przed zatrudnieniem albo po jego ustaniu;
  - wycieczka (opiekun), delegacja, inne obowiązki w szkole nie odliczają dnia — godziny się liczą (art. 35 ust. 3e);
  - częściowa nieobecność nie odlicza dnia (godziny się odpracowuje); trafia do „dni do decyzji” razem z dniami bez lekcji między dniami L4 i dniami wolnymi tylko dla części oddziałów;
- suma tygodni miesiąca jest zaokrąglana: do 0,5 w dół, powyżej 0,5 w górę (art. 35 ust. 3h);
- **doraźne zastępstwa** („Dodatkowo płatne” po regułach szkoły) — płatne, gdy się odbyły, poza limitem przydziału, z dni nieodliczonych;
- **pule**: Technikum (80115, oddziały `…T…`), BS I (80117), BS II – ogólne (80118) i BS II – zawodowe (KKZ) (oddziały `…B` według przedmiotu, jak w arkuszu PLANOWE). Godziny ponadwymiarowe dzielą się proporcjonalnie do godzin liczonych w miesiącu w każdej puli (metoda największych reszt; bez godzin — podział z PLANOWE, potem z planu), doraźne według oddziału zastępstwa;
- **lista nauczycieli** (sekcja 4): dla każdej osoby dni pracy w tygodniu (5 dni → 1/5, czterodniowy tydzień → 1/4, 3 dni → 1/3; przyciski „5 dni” i „jak w planie”), pensum, przydział i rodzaj rozliczenia (normalne, pensum uśrednione, stały plan dla specjalistów, „inne — pomiń w wypłacie”). Lista i decyzje dni są **zapamiętywane w przeglądarce** (`localStorage`, klucz `generator-godzin:konfiguracja`), więc generator pyta tylko o osoby niesprawdzone (żółte wiersze, w „Do wypłaty” znacznik „D”); „Wyczyść zapamiętaną listę” je usuwa. Listę wypełnia też arkusz PLANOWE (zakładki „godziny planowe”, „planowe rozl. wg rozdziałów”, „plan psycholog-pedagog”) upuszczony razem z eksportami, a plik `rozliczenie-konfiguracja-*.json` przenosi ją na inny komputer. Dla niesprawdzonych: pensum 18, przydział = godziny w planie − 18, czterodniowy tydzień, gdy plan ma lekcje w 4 dni;
- **zmiana planu lekcji w miesiącu** (np. plan od 14.12): każdy tydzień rozlicza się z dniami pracy i przydziałem planu obowiązującego w większości jego dni roboczych (zmiana w środku tygodnia jest pokazywana do sprawdzenia). Lista nauczycieli ma wtedy przełącznik planów i zapisuje dni pracy i przydział osobno dla każdego planu (`wgPlanu`, klucz = data początku planu); pensum i rodzaj rozliczenia są wspólne. Dla nowego planu bez wpisu generator przenosi ustawienia z poprzedniego — przydział przesunięty o różnicę godzin w planie — i oznacza je do sprawdzenia („!”). Arkusz PLANOWE daje „MAKS. PONADWYM.” i dni pracy osobno z tygodni każdego planu. W XLSX: przydział i dni pracy wg planów, w arkuszu „Tygodnie” plan każdego tygodnia.
- **okresy nieobecności** (karta nauczyciela w „Do wypłaty”): od–do i rodzaj — usprawiedliwiona nieobecność (L4, urlop, opieka), doskonalenie z polecenia dyrektora, dzień bez zajęć albo nieobecność prywatna. Każdy dzień roboczy okresu działa jak decyzja dnia: dzień odliczany (pensum −1/5 lub −1/4, godziny 0), a przy nieobecności prywatnej godziny 0 bez obniżenia pensum. Decyzja pojedynczego dnia ma pierwszeństwo, dni ustawowo wolne zostają „wolne”, doraźne z odliczonych dni się nie liczą; jeśli w okresie dziennik pokazuje doraźne zastępstwa tej osoby, karta prosi o sprawdzenie dat. Okresy (same daty i rodzaj, bez powodu) są w pamięci przeglądarki, w pliku konfiguracji i w arkuszu „Konfiguracja” XLSX.
- karta nauczyciela (kliknięcie nazwiska): rachunek każdego tygodnia z podstawą prawną, podział na pule, lista doraźnych, dni odliczane i do decyzji (wybór odliczenia), poprawki pensum; wydruk karty albo kart wszystkich osób z filtra. XLSX ma dodatkowo arkusze „Do wypłaty”, „Pule”, „Tygodnie”, „Doraźne — lista”, „Konfiguracja”. Generator liczy godziny, nie kwoty — kwoty wylicza księgowość według stawki osobistego zaszeregowania.
