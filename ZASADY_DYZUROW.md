# Zasady układania planu dyżurów nauczycieli

Ustalone z użytkownikiem 09.12.2026 przy planie od 14.12.2026. Obowiązują przy
każdym kolejnym układaniu lub korekcie dyżurów (najbliższa zmiana planu: luty 2027).
Skrypty: `scripts/dyzury/` (opis na końcu).

## Dane

- Źródło: eksport XML z aSc (`Dyżury-DD.MM.RRRR-GG_MM.xml`): pełny plan lekcji
  (`card`, `lesson`) i dyżury (`classroomsupervision`). Plan lekcji w eksporcie
  musi być ten sam co w DobryPlan — sprawdzić przed analizą.
- `break="k"` to przerwa **przed** lekcją k: 1 = 7:50–8:00, 4 = 10:25–10:35
  (10 min), 6 = 12:10–12:25 (15 min), 14 = po 13. lekcji (19:00). Tak samo
  liczy `scripts/build/data.mjs`.
- Stanowiska: parter, 1 piętro, 2 piętro, 3 piętro, boisko szkolne, boisko
  szkolne wsparcie, bramka wejściowa.

## Piętra sal

Z mapy szkoły (repozytorium `adeodatus11/nawigacja.szkolamistrzow.info`, `map-data.js`):

| Strefa | Sale |
| --- | --- |
| parter | 2, 3, 4, 5, 6, 05, kin; 09 — założenie, brak na mapie |
| 1 piętro | 17, 18, 19, 22, 23 (pokój nauczycielski: 16) |
| 2 piętro | 26–34 |
| 3 piętro | 37, 38, 40–44 |
| sale WF | sg1–sg8 — położenie niepotwierdzone; traktowane jak parter/boisko |
| budynek pracowni | prF2, prF3, prS — osobny budynek, blisko boiska i bramki |

## Reguły twarde

1. **Blok WF.** Nauczyciel prowadzący 3 (lub więcej) kolejne lekcje WF nie ma
   dyżuru na przerwach wewnątrz bloku. Może mieć dyżur tylko przed blokiem lub po nim.
2. **Długie przerwy (10 i 15 min — przed 4. i 6. lekcją).** Na boisko, boisko
   wsparcie i bramkę może iść nauczyciel z całej szkoły, nie tylko ze strefy obok.
3. **Strefa bliska = 2 piętra.** Poza przypadkiem z reguły 2 dyżur jest na piętrze
   lekcji nauczyciela (przed lub po przerwie) albo na piętrze sąsiednim. Nigdy dalej.
   Bez „zamian”: nauczyciel z 3. piętra nie idzie na 2., gdy nauczyciel z 2. idzie na 3.
   (sprawdzane parami na każdej przerwie).
4. Nauczyciel ma lekcję bezpośrednio przed przerwą lub po niej. Nikt nie przychodzi
   do szkoły tylko na dyżur. Okienko (lekcje wcześniej i później tego dnia) tylko
   w ostateczności.
5. Jedna osoba — jedno stanowisko na przerwie.
6. Kadra kierownicza bez dyżurów: FL, MK, MN, Mr.
7. **Boisko: zawsze mężczyzna** (główny dyżur „boisko szkolne”, na długich przerwach
   bezwzględnie; wsparcie może pełnić każdy). **Bramka: pierwszeństwo dla mężczyzn**
   (decyzja użytkownika 09.12.2026). Lista nauczycieli-mężczyzn potwierdzona przez
   użytkownika jest poza repozytorium (repozytorium publiczne) — plik ze skrótami
   wskazuje zmienna `DYZURY_MEZCZYZNI` (`optymalizuj.py`, `sprawdz_html.py`).
   Bez tej listy reguła nie działa — zapytać użytkownika, nie zgadywać z imion.
8. **Osoby bez dyżurów na zewnątrz** (boisko, wsparcie, bramka) — wskazane przez
   użytkownika (pierwsza: 09.12.2026). Lista poza repozytorium, zmienna `DYZURY_BEZ_ZEWN`
   (plik ze skrótami). Dyżury piętrowe bez ograniczeń.
9. **Dwór i szkoła mniej więcej po połowie** (decyzja użytkownika 10.12.2026). Nauczyciel
   spoza WF nie dyżuruje wyłącznie na zewnątrz (boisko, wsparcie, bramka). Minuty na
   zewnątrz najwyżej ok. połowy jego normy minut. Limit liczony od normy, nie od bieżącej
   liczby dyżurów, żeby nie „poprawiać” proporcji dokładaniem dyżurów w szkole. WF-iści
   (co najmniej połowa lekcji to WF) bez limitu: biorą boisko, gdy się da. Bez limitu
   także osoby wskazane przez użytkownika (10.12.2026: cztery osoby), oznaczone w pliku
   próśb (reguła 10) kluczem `dwor_bez_limitu`.
   Ograniczenie: na zewnątrz jest tylko ok. 27% wszystkich dyżurów, a boisko (49 dyżurów
   w tygodniu) wymaga mężczyzny. Mężczyźni spoza WF mają więc ok. połowy dyżurów na dworze,
   a bramka przechodzi głównie na kobiety. Reguła 9 ma pierwszeństwo przed
   „pierwszeństwem mężczyzn na bramce” z reguły 7.
10. **Prośby nauczycieli** (np. brak dyżuru po ostatniej lekcji, dojazd w danym dniu).
    Plik JSON poza repozytorium, zmienna `DYZURY_PROSBY` (format w `optymalizuj.py`).
    Uzgodnione dyżury blokuje się w tym pliku (`zablokuj`, `_zablokowane`), żeby kolejna
    optymalizacja ich nie zmieniła. Bez tego pliku zapytać użytkownika o aktualne prośby.

## Zapotrzebowanie

- Piętro wymaga dyżuru na przerwie, po której jest na nim lekcja.
- Przerwa po ostatniej lekcji na piętrze: dyżur wskazany, ale gdy brakuje osób,
  można go skasować. Dyżur na piętrze bez lekcji przed i po przerwie jest zbędny.
- Boisko, bramka i boisko wsparcie — w tych przerwach co w planie użytkownika
  (boisko przed 2.–11. lekcją, bramka przed 4.–8., wsparcie przed 4. i 6.).

## Cele (optymalizacja)

- Liczba zmian względem poprzedniego planu nie jest ograniczeniem (decyzja z 09.12.2026).
- Sprawiedliwie **w minutach**: minuty dyżuru proporcjonalne do liczby lekcji w tygodniu
  (przerwy 1 i 4 = 10 min, 6 = 15 min, pozostałe 5 min). Norma w planie od 14.12.2026:
  1,85 min dyżuru na 1 lekcję tygodniowo; odchylenie każdej osoby do ±5 min/tydzień
  (wyjątek: osoby z bardzo małą liczbą lekcji, gdzie jeden dyżur przekracza normę).
  Samo wyrównanie liczby dyżurów nie wystarcza — długie przerwy rozjeżdżają minuty.
- Równomiernie w tygodniu: dyżury rozłożone na dni pracy nauczyciela, maks. 3 dziennie,
  bez dyżurów na dwóch kolejnych przerwach.
- Jak najwięcej dyżurów na własnym piętrze.

## Skrypty

```bash
python3 scripts/dyzury/optymalizuj.py EKSPORT.xml wynik.json 4000000 1
python3 scripts/dyzury/weryfikuj.py EKSPORT.xml wynik.json
python3 scripts/dyzury/eksport.py EKSPORT.xml wynik.json plan.xlsx plan.xml
```

Uruchomić kilka ziaren (np. 1–6) i wybrać najmniejszy koszt. `eksport.py` tworzy
arkusz (plan, nauczyciele, zmiany z powodami) i XML aSc z tymi samymi lekcjami,
tylko z nowymi dyżurami. Surowych eksportów nie dodawać do repozytorium.

## Kontrola po nowym eksporcie planu lekcji

Każdy nowy eksport DobryPlan (zmiany sal, przesunięcia lekcji) sprawdzić względem
opublikowanych dyżurów:

```bash
python3 scripts/dyzury/sprawdz_html.py PLAN.html DYZURY.xml   # reguły, braki, zamiany pięter
python3 scripts/dyzury/minuty.py PLAN.html DYZURY.xml         # norma min/lekcję i odchylenia
python3 scripts/dyzury/optymalizuj_html.py PLAN.html DYZURY.xml wynik.json 4000000 1
```

Pojedynczą kolizję naprawiać zamianą dyżurów między dwiema osobami (bez zmiany ich
obciążenia); przy większych zmianach przeliczyć całość (kilka ziaren, najmniejszy koszt).

Poprawki **opublikowanego** projektu (nauczyciele już go widzieli) robić lokalnie: start
od obecnego grafiku, kara za każde przestawienie dyżuru (np. 6). Porównać kilka kar i
ziaren: liczba zmian a spełnienie reguł.

```bash
python3 scripts/dyzury/optymalizuj_html.py PLAN.html DYZURY.xml wynik.json 1500000 2 lokalnie 6
python3 scripts/dyzury/eksport.py DYZURY.xml wynik.json plan.xlsx plan.xml   # arkusz „Zmiany” względem DYZURY.xml
python3 scripts/dyzury/sprawdz_html.py PLAN.html plan.xml
python3 scripts/dyzury/aktualizuj_strone.py public/plan-lekcji-…-projekt.html plan.xml
```

`aktualizuj_strone.py` podmienia na stronie tylko tabele miejsc dyżurów i dane
`duty-schedule-data` (resztę strony zostawia). Uruchomiony z obecnym XML-em
odtwarza stronę bajt w bajt, co jest dobrą kontrolą przed podmianą.

## Strona projektu planu

Dyżury na stronie `public/plan-lekcji-…-projekt.html` w układzie jak w planie z 07.09:
wiersz „Przerwa N” w planie nauczyciela (godzina i miejsce) i tabele „Miejsca dyżurów”.
**Bez** sumy dyżurów i minut przy nazwisku i bez liczby minut przy dyżurze
(decyzja użytkownika 09.12.2026).

## Publikacja w serwisie

Serwis bierze dyżury z `sources.xml` w `publication.json`. Eksport z 13 lekcjami
i dyżurem `break="14"` (po 13. lekcji) zatrzyma build (`Niekompletny dyżur XML`
w `scripts/build/data.mjs`): przed podmianą źródła trzeba obsłużyć przerwę po
ostatniej lekcji albo usunąć te dyżury.
