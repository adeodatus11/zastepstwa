// Rozliczenie miesiąca w generatorze godzin: silnik art. 35 ust. 3f i 3h KN
// (przykłady z załączników MEN, jak w aplikacji rozliczanie-godzin), pule
// (rozdziały 80115/80117/80118/KKZ) i rozliczenie z matrycy na danych zmyślonych.
import test from "node:test";
import assert from "node:assert/strict";
import {
  rozliczMiesiac,
  godzinyDoWyplaty,
  rachunekTygodnia,
  rozliczOkres,
  pelnyMiesiac,
  tygodnieMiesiaca,
  konfiguracjaDomyslna,
  opisTygodnia,
} from "../src/lib/godziny/rozliczenie.mjs";
import {
  pulaOddzialu,
  pulaLekcji,
  podzielProporcjonalnie,
} from "../src/lib/godziny/pule.mjs";
import {
  konfiguracjaZArkusza,
  plikKonfiguracji,
  czytajPlikKonfiguracji,
} from "../src/lib/godziny/konfiguracja.mjs";
import { policz } from "../src/lib/godziny/silnik.mjs";
import { arkuszeRozliczenia } from "../src/lib/godziny/eksport.mjs";
import { personKey } from "../src/lib/update/checks.mjs";

// --- Silnik: przykłady z załączników do prezentacji MEN (wrzesień 2025) -----
const wrzesien = "2025-09";
const kalWrz = { "2025-09-01": "wolne" };
function dni(tygodnie) {
  const out = {};
  tygodnie.forEach((tydz, t) =>
    tydz.forEach((g, i) => {
      const d = new Date(Date.UTC(2025, 8, 1 + 7 * t + i));
      if (d.getUTCMonth() === 8 && g != null)
        out[d.toISOString().slice(0, 10)] = g;
    }),
  );
  return out;
}
const nieobecnosc = (...daty) =>
  Object.fromEntries(daty.map((d) => [d, { odliczenie: "nieobecnosc" }]));

test("Rounding for payment: up to 0.5 down, above 0.5 up (art. 35 ust. 3h)", () => {
  assert.equal(godzinyDoWyplaty(20.6), 21);
  assert.equal(godzinyDoWyplaty(17.5), 17);
  assert.equal(godzinyDoWyplaty(23.4), 23);
  assert.equal(godzinyDoWyplaty(33.6), 34);
  assert.equal(godzinyDoWyplaty(0.34), 0);
  assert.equal(godzinyDoWyplaty(27.99), 28);
});

test("MEN slide 52: 18 hours, 2 of 5 days → pensum 7.2", () => {
  assert.deepEqual(rachunekTygodnia({ suma: 10, pensum: 7.2, maks: 6 }), {
    nadPensum: 2.8,
    doRozliczenia: 2.8,
  });
});

test("MEN att. 4: five-day week, absence 11–12.09", () => {
  const n = { tryb: "tematy", pensum: 18, dniPracy: [1, 2, 3, 4, 5], maks: 6 };
  const m = rozliczMiesiac(n, {
    miesiac: wrzesien,
    kalendarz: kalWrz,
    realizacja: dni([
      [0, 4, 3, 5, 5],
      [7, 4, 3, 0, 0],
      [7, 4, 3, 5, 5],
      [7, 4, 3, 5, 5],
      [7, 4],
    ]),
    decyzje: nieobecnosc("2025-09-11", "2025-09-12"),
  });
  assert.deepEqual(
    m.tygodnie.map((t) => t.pensum),
    [14.4, 10.8, 18, 18, 7.2],
  );
  assert.deepEqual(
    m.tygodnie.map((t) => t.doRozliczenia),
    [2.6, 3.2, 6, 6, 3.8],
  );
  assert.equal(m.suma, 21.6);
  assert.equal(m.doWyplaty, 22);
});

test("MEN att. 4a: hours above the assignment are capped (20.6 → 21)", () => {
  const n = { tryb: "tematy", pensum: 18, dniPracy: [1, 2, 3, 4, 5], maks: 6 };
  const m = rozliczMiesiac(n, {
    miesiac: wrzesien,
    kalendarz: kalWrz,
    realizacja: dni([
      [0, 7, 6, 2, 2],
      [7, 7, 6, 0, 0],
      [null],
      [7, 7, 6, 2, 2],
      [7, 7],
    ]),
    decyzje: nieobecnosc(
      "2025-09-11",
      "2025-09-12",
      "2025-09-15",
      "2025-09-16",
      "2025-09-17",
      "2025-09-18",
      "2025-09-19",
    ),
  });
  const bez = m.tygodnie.filter((t) => t.poniedzialek !== "2025-09-15");
  assert.deepEqual(
    bez.map((t) => t.nadPensum),
    [2.6, 9.2, 6, 6.8],
  );
  assert.deepEqual(
    bez.map((t) => t.doRozliczenia),
    [2.6, 6, 6, 6],
  );
  assert.equal(m.doWyplaty, 21);
});

test("MEN att. 8: four-day week (Monday off), pensum 18/4", () => {
  const n = { tryb: "tematy", pensum: 18, dniPracy: [2, 3, 4, 5], maks: 4 };
  const m = rozliczMiesiac(n, {
    miesiac: wrzesien,
    kalendarz: kalWrz,
    realizacja: dni([
      [0, 7, 6, 6, 3],
      [0, 7, 6, 0, 0],
      [0, 7, 6, 6, 3],
      [0, 7, 6, 4, 4],
      [0, 7],
    ]),
    decyzje: nieobecnosc("2025-09-11", "2025-09-12"),
  });
  assert.deepEqual(
    m.tygodnie.map((t) => t.pensum),
    [18, 9, 18, 18, 4.5],
  );
  assert.deepEqual(
    m.tygodnie.map((t) => t.doRozliczenia),
    [4, 4, 4, 3, 2.5],
  );
  assert.equal(m.doWyplaty, 17);
});

test("MEN att. 9: averaged pensum 23.63 (4.726 a day)", () => {
  const sr = 23.63 / 5;
  const n = {
    tryb: "srednia",
    pensum: 18,
    dniPracy: [1, 2, 3, 4, 5],
    maks: 5.63,
    dzienne: { 1: sr, 2: sr, 3: sr, 4: sr, 5: sr },
  };
  const m = rozliczMiesiac(n, {
    miesiac: wrzesien,
    kalendarz: kalWrz,
    decyzje: nieobecnosc("2025-09-25", "2025-09-26"),
  });
  assert.deepEqual(
    m.tygodnie.map((t) => t.doRozliczenia),
    [4.5, 5.63, 5.63, 3.38, 2.25],
  );
  assert.equal(m.doWyplaty, 21);
});

test("MEN att. 6: head teacher, reduced pensum 5 on days with lessons (Tue, Wed)", () => {
  const n = { tryb: "tematy", pensum: 5, dniPracy: [2, 3], maks: 2 };
  const m = rozliczMiesiac(n, {
    miesiac: wrzesien,
    kalendarz: kalWrz,
    realizacja: dni([
      [0, 4, 3, 0, 0],
      [0, 4, 3, 0, 0],
      [0, 4, 3, 0, 0],
      [0, 4, 3, 0, 0],
      [0, 4],
    ]),
    decyzje: nieobecnosc("2025-09-11", "2025-09-12"),
  });
  assert.deepEqual(
    m.tygodnie.map((t) => t.doRozliczenia),
    [2, 2, 2, 2, 1.5],
  );
  assert.equal(m.doWyplaty, 9);
});

test("Month helpers: full month, weeks of a month", () => {
  assert.equal(pelnyMiesiac("2026-11-01", "2026-11-30"), "2026-11");
  assert.equal(pelnyMiesiac("2026-02-01", "2026-02-28"), "2026-02");
  assert.equal(pelnyMiesiac("2026-11-02", "2026-11-30"), null);
  assert.equal(pelnyMiesiac("2026-11-01", "2026-12-31"), null);
  assert.deepEqual(tygodnieMiesiaca("2026-11"), [
    "2026-11-02",
    "2026-11-09",
    "2026-11-16",
    "2026-11-23",
    "2026-11-30",
  ]);
  assert.deepEqual(tygodnieMiesiaca("2026-12"), [
    "2026-11-30",
    "2026-12-07",
    "2026-12-14",
    "2026-12-21",
    "2026-12-28",
  ]);
});

// --- Pule -------------------------------------------------------------------
test("Pools: technikum, BS I, BS II general vs vocational (KKZ)", () => {
  assert.equal(pulaOddzialu("2TFB"), "80115");
  assert.equal(pulaOddzialu("5TH"), "80115");
  assert.equal(pulaOddzialu("1FA"), "80117");
  assert.equal(pulaOddzialu("2K"), "80117");
  assert.equal(pulaOddzialu("1WA"), "80117");
  assert.equal(pulaOddzialu("1B", "Matematyka"), "80118");
  assert.equal(pulaOddzialu("3B", "Język polski"), "80118");
  assert.equal(pulaOddzialu("1B", "Język angielski zawodowy"), "KKZ");
  assert.equal(pulaOddzialu("3B", "Projektowanie fryzur"), "KKZ");
  assert.equal(pulaOddzialu("IND"), null);
  assert.deepEqual(pulaLekcji(["1FA", "1TFA"], "WF"), {
    80117: 0.5,
    80115: 0.5,
  });
  assert.deepEqual(pulaLekcji(["IND"]), { "?": 1 });
  // Największe reszty: części sumują się do całości.
  assert.deepEqual(
    podzielProporcjonalnie(18, { 80115: 41, 80117: 15, 80118: 15, KKZ: 12 }),
    { 80115: 9, 80117: 3, 80118: 3, KKZ: 3 },
  );
});

// --- Rozliczenie z matrycy: listopad 2026 na danych zmyślonych --------------
// Ewa Kot: pn 5 lekcji 2TFB, wt 5 lekcji 1K, śr 5 lekcji 1B (matematyka),
// cz 4 lekcje 1B (projektowanie fryzur, KKZ), pt 4 lekcje 2TFB = 23 godziny.
const godziny = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => [n, "", ""]);
const lekcje = (dzien, ile, oddzial, przedmiot) =>
  Array.from({ length: ile }, (_, i) => [dzien, i + 1, oddzial, przedmiot]);
const PLAN = {
  od: "2026-09-07",
  do: "2026-12-11",
  zrodlo: "test",
  godziny,
  n: {
    "Ewa Kot": [
      ...lekcje(1, 5, "2TFB", "Matematyka"),
      ...lekcje(2, 5, "1K", "Historia"),
      ...lekcje(3, 5, "1B", "Matematyka"),
      ...lekcje(4, 4, "1B", "Projektowanie fryzur"),
      ...lekcje(5, 4, "2TFB", "Fizyka"),
      [1, 6, "IND", "Matematyka"],
    ],
  },
};
const KAL = { wolne: { "2026-11-11": "Narodowe Święto Niepodległości" } };
const nieob = (data, lekcja, powod, oddzial) => ({
  data,
  lekcja,
  start: "",
  osoba: "Kot Ewa [EK]",
  powod,
  skutek: "Zastępstwo",
  typ: "oddzial",
  oddzial,
  grupa: "",
});
const zastepstwo = (data, lekcja, forma, oddzial, typ = "oddzial") => ({
  data,
  lekcja,
  start: "",
  osoba: "Kot Ewa [EK]",
  forma,
  skutek: "",
  zaKogo: "Lis Jan",
  przedmiot: "Polski",
  typ,
  oddzial,
  grupa: "",
});
const zestawienie = {
  rodzaj: "overview",
  okres: { od: "2026-11-01", do: "2026-11-30" },
  nieobecnosci: [
    // L4 we wtorek 17.11 (wszystkie lekcje), konferencja w czwartek 26.11.
    ...[1, 2, 3, 4, 5].map((l) =>
      nieob("2026-11-17", l, "Zwolnienie lekarskie", "1K"),
    ),
    ...[1, 2, 3, 4].map((l) =>
      nieob("2026-11-26", l, "Konferencja metodyczna", "1B"),
    ),
    // Prywatna nieobecność na jednej lekcji w środę 4.11.
    nieob("2026-11-04", 5, "urlop", "1B"),
  ],
  zastepstwa: [
    zastepstwo("2026-11-23", 7, "Dodatkowo płatne", "4TH"),
    zastepstwo("2026-11-24", 7, "Dodatkowo płatne", "IND", "inne"),
  ],
  // 2TFB na wycieczce w piątek 27.11.
  oddzialy: [1, 2, 3, 4].map((l) => ({
    data: "2026-11-27",
    lekcja: l,
    oddzial: "2TFB",
    grupa: "",
    przedmiot: "Fizyka",
  })),
  przeniesienia: [],
  pominieteInd: 0,
};
const KLUCZ = personKey("Ewa Kot");
const KONF = {
  [KLUCZ]: { pensum: 18, maks: 5, dniPracy: [1, 2, 3, 4, 5], tryb: "tematy" },
};
const wynikListopad = () =>
  policz({
    plany: [PLAN],
    kalendarz: KAL,
    zrodla: [zestawienie],
    od: "2026-11-01",
    do: "2026-11-30",
    praktyki: [],
  });

test("Month settlement from the matrix: L4, holiday, training, trip, other month", () => {
  const wynik = wynikListopad();
  const r = rozliczOkres({
    wynik,
    konfiguracja: KONF,
    kalendarz: KAL,
    plany: [PLAN],
  });
  assert.equal(r.miesiac, "2026-11");
  const o = r.osoby.find((x) => x.klucz === KLUCZ);
  // IND w planie nie liczy się (pn: 5, a nie 6).
  assert.equal(wynik.nauczyciele[0].komorki["2026-11-02"].doZliczenia, 5);
  assert.deepEqual(
    o.tygodnie.map((t) => t.pensum),
    [18, 14.4, 14.4, 14.4, 3.6],
  );
  // śr 4.11: lekcja 5 nieobecna (urlop) — dzień nie odliczony, godzina nie liczy się.
  assert.deepEqual(
    o.tygodnie.map((t) => t.suma),
    [22, 18, 18, 19, 5],
  );
  assert.deepEqual(
    o.tygodnie.map((t) => t.doRozliczenia),
    [4, 3.6, 3.6, 4.6, 1.4],
  );
  assert.equal(o.suma, 17.2);
  assert.equal(o.doWyplaty, 17);
  // Odliczenia z dziennika: L4 i konferencja (doskonalenie).
  assert.equal(o.odliczeniaAuto["2026-11-17"].odliczenie, "nieobecnosc");
  assert.equal(o.odliczeniaAuto["2026-11-26"].odliczenie, "doskonalenie");
  assert.equal(o.doskonalenieDni, 1);
  // Częściowa nieobecność — do decyzji, bez odliczenia.
  assert.ok(o.doDecyzji.some((x) => x.data === "2026-11-04"));
  // Doraźne: jedno (4TH, technikum); zastępstwo za IND pominięte.
  assert.equal(o.dorazne, 1);
  assert.equal(o.pule["80115"].dorazne, 1);
  assert.equal(o.razem, 18);
  // Pule ponadwymiarowych: proporcjonalnie do godzin liczonych w miesiącu.
  assert.equal(o.zrodloPul, "godziny liczone w miesiącu");
  assert.deepEqual(o.podstawaPul, {
    80115: 41,
    80117: 15,
    80118: 14,
    KKZ: 12,
  });
  const ponad = Object.fromEntries(
    Object.entries(o.pule).map(([p, x]) => [p, x.ponadwymiarowe]),
  );
  assert.equal(
    Object.values(ponad).reduce((s, x) => s + x, 0),
    o.doWyplaty,
  );
  assert.deepEqual(ponad, { 80115: 9, 80117: 3, 80118: 3, KKZ: 2 });
  // Opis tygodnia z L4.
  const op = opisTygodnia(o.tygodnie[2], o.konf);
  assert.equal(op.pensum, "18 − 1 × 18/5 = 14,4");
  assert.equal(op.nadPensum, "18 − 14,4 = 3,6");
  // Sumy miesiąca i arkusze XLSX.
  assert.equal(r.sumy.doWyplaty, 17);
  assert.equal(r.sumy.pule["80115"].razem, 10);
  const ark = arkuszeRozliczenia(r);
  assert.deepEqual(
    ark.map((a) => a.nazwa),
    ["Do wypłaty", "Pule", "Tygodnie", "Doraźne — lista", "Konfiguracja"],
  );
  assert.equal(ark[0].wiersze[1][4], 17);
});

test("Decisions override the diary; default configuration comes from the plan", () => {
  const wynik = wynikListopad();
  const r = rozliczOkres({
    wynik,
    konfiguracja: KONF,
    decyzje: { [KLUCZ]: { "2026-11-17": { odliczenie: "" } } },
    kalendarz: KAL,
    plany: [PLAN],
  });
  const o = r.osoby[0];
  // L4 nieodliczone: pensum 18, zrealizowane 18 → 0.
  assert.equal(o.tygodnie[2].pensum, 18);
  assert.equal(o.tygodnie[2].doRozliczenia, 0);
  assert.equal(o.doWyplaty, 14);
  // Bez konfiguracji: pensum 18, przydział 23 − 18 = 5 (bez IND), 5 dni pracy.
  const d = rozliczOkres({ wynik, kalendarz: KAL, plany: [PLAN] }).osoby[0];
  assert.equal(d.konf.domyslna, true);
  assert.equal(d.konf.maks, 5);
  assert.deepEqual(d.konf.dniPracy, [1, 2, 3, 4, 5]);
  assert.ok(d.uwagi.some((u) => /domyślne/.test(u)));
  assert.equal(d.doWyplaty, 17);
  // Plan z lekcjami w 4 dni → czterodniowy tydzień pracy.
  const cztery = konfiguracjaDomyslna(
    "X Y",
    [
      {
        od: "2026-09-01",
        n: {
          "X Y": [
            ...lekcje(2, 6, "1K", "a"),
            ...lekcje(3, 6, "1K", "a"),
            ...lekcje(4, 6, "1K", "a"),
            ...lekcje(5, 6, "1K", "a"),
          ],
        },
      },
    ],
    "2026-11",
  );
  assert.deepEqual(cztery.dniPracy, [2, 3, 4, 5]);
  assert.equal(cztery.maks, 6);
  // „Inne rozliczenie” — osoba poza widokiem do wypłaty.
  const pom = rozliczOkres({
    wynik,
    konfiguracja: { [KLUCZ]: { ...KONF[KLUCZ], tryb: "pomin" } },
    kalendarz: KAL,
    plany: [PLAN],
  });
  assert.equal(pom.osoby.length, 0);
  assert.deepEqual(pom.pominieci, ["Kot Ewa"]);
  // Trzy dni pracy → pensum maleje o 1/3 za dzień.
  const trzy = rozliczOkres({
    wynik,
    konfiguracja: {
      [KLUCZ]: { ...KONF[KLUCZ], dniPracy: [1, 2, 3] },
    },
    kalendarz: KAL,
    plany: [PLAN],
  }).osoby[0];
  // tydzień 16–20.11: L4 we wtorek → 18 − 6 = 12.
  assert.equal(trzy.tygodnie[2].pensum, 12);
  // Okres inny niż pełny miesiąc — brak rozliczenia.
  assert.equal(
    rozliczOkres({
      wynik: { ...wynik, od: "2026-11-02" },
      kalendarz: KAL,
      plany: [PLAN],
    }),
    null,
  );
});

test("PLANOWE workbook gives pensum, assignment, working days and pools; config file round-trips", () => {
  // Arkusz zmyślony: listopad 2026, tydzień 2–6.11, dwie osoby.
  const dzien = (data, nazwa, a, b) => ["", data, nazwa, "", "tak", "", a, b];
  const godzinyPlanowe = [
    ["", "data", "dzień", "", "lekcje", "opis", "Kot Ewa", "Nowak Jan\nzniżka"],
    dzien("02.11.2026", "poniedziałek", 5, 0),
    dzien("03.11.2026", "wtorek", 5, 4),
    dzien("04.11.2026", "środa", 5, 3),
    dzien("05.11.2026", "czwartek", 4, 0),
    dzien("06.11.2026", "piątek", 4, 0),
    ["", "", "SUMA", "", "", "", 23, 7],
    ["", "", "PENSUM", "", "", "", 18, 5],
    ["", "", "MAKS. PONADWYM.", "", "", "", 5, 2],
    ["", "", "godziny wg pabs [wiersz kontrolny]", "", "", "", 23, 7],
  ];
  const rozdzialy = [
    ["Nauczyciel", "80115", "80117", "80118", "KKZ"],
    ["Kot Ewa", 9, 5, 5, 4],
  ];
  const { konfiguracja, nierozpoznane, miesiac } = konfiguracjaZArkusza(
    {
      "godziny planowe": godzinyPlanowe,
      "planowe rozl. wg rozdziałów": rozdzialy,
    },
    {
      nazwy: ["Ewa Kot", "Jan Nowak"],
      dniLekcji: (n) => (n === "Jan Nowak" ? [2, 3] : [1, 2, 3, 4, 5]),
    },
  );
  assert.equal(miesiac, "2026-11");
  assert.deepEqual(nierozpoznane, []);
  const kot = konfiguracja[personKey("Ewa Kot")];
  assert.equal(kot.pensum, 18);
  assert.equal(kot.maks, 5);
  assert.deepEqual(kot.dniPracy, [1, 2, 3, 4, 5]);
  assert.deepEqual(kot.rozdzialy, { 80115: 9, 80117: 5, 80118: 5, KKZ: 4 });
  const nowak = konfiguracja[personKey("Jan Nowak")];
  assert.equal(nowak.pensum, 5);
  assert.equal(nowak.maks, 2);
  assert.match(nowak.uwagi, /zniżka/);
  // Plik konfiguracji.
  const tekst = plikKonfiguracji(konfiguracja, {
    [personKey("Ewa Kot")]: { "2026-11-17": { odliczenie: "" } },
  });
  const wczytany = czytajPlikKonfiguracji(tekst);
  assert.deepEqual(wczytany.konfiguracja, konfiguracja);
  assert.equal(
    wczytany.decyzje[personKey("Ewa Kot")]["2026-11-17"].odliczenie,
    "",
  );
  assert.throws(() => czytajPlikKonfiguracji('{"a":1}'), /nie jest plik/);
});
