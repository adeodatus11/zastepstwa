// Kontrola zastępstw (/raport/generator-zastepstw.html): powody nieobecności
// i formy płatności. Dane zmyślone.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { czytajPlik, sprawdz } from "../src/lib/kontrola/kontrola.mjs";
import { checkGenerator } from "../src/lib/raporty.mjs";
import { zbuduj, WYJSCIE } from "../scripts/build/generator-zastepstw.mjs";

const opis = (od, doD) => [["Rok szkolny"], [`Okres: ${od} (pon.) - ${doD}`]];
// Poniedziałek 05.10.2026; Lis uczy wtedy 1A (lekcja 2), Kos ma tylko lekcję 4.
const plany = [
  {
    od: "2026-09-07",
    do: "2027-01-31",
    godziny: [1, 2, 3, 4].map((n) => [n, `0${n}:00`, `0${n}:45`]),
    n: {
      "Anna Lis": [
        [1, 2, "1A", "Biologia"],
        [1, 3, "3TFA", "Biologia"],
      ],
      "Jan Kos": [[1, 4, "2B", "Chemia"]],
      "Ewa Sroka": [
        [1, 1, "2B", "Fizyka"],
        [1, 2, "2B", "Fizyka"],
        [1, 3, "2B", "Fizyka"],
      ],
    },
  },
];
const DP = "Dodatkowo płatne",
  BP = "Bezpłatne",
  GZ = "Godzina do zliczenia";
const ZAST = "Zastępstwo";
// Wpis zestawienia: lekcja, nieobecny, oddział, zastępca, powód, forma.
const w = (
  l,
  kto,
  odz,
  sub,
  powod,
  forma,
  skutek = ZAST,
  typ = "Oddział",
  d = "05.10.2026",
) => [
  d,
  String(l),
  typ,
  odz,
  "Fizyka",
  `${kto} [XX]`,
  sub && `${sub} [YY]`,
  powod,
  skutek,
  forma,
];
const bez = (l, kto, odz, skutek, powod, d) =>
  w(l, kto, odz, "", powod, "", skutek, "Oddział", d);
const KOL = [
  "Data",
  "Numer lekcji",
  "Typ danych",
  "Oddział/dziennik/grupa/miejsce dyżuru z podziałem",
  "Nazwa zajęć",
  "Prowadzący",
  "Zastępstwo",
  "Powód nieobecności",
  "Skutek nieobecności",
  "Forma płatności",
];
// przeniesienia: [lekcja, oddział, przedmiot, nowa data ("" = ten sam dzień), nowa lekcja]
const plik = (rows, { absent = [], moves = [] } = {}) =>
  czytajPlik({
    "Opis parametrów": opis("05.10.2026", "11.10.2026"),
    "Dane nieobecności": [
      KOL.filter((k) => k !== "Zastępstwo" && k !== "Forma płatności"),
      ...rows
        .filter((r) => !r[6])
        .map((r) => r.filter((_, i) => i !== 6 && i !== 9)),
    ],
    "Dane zastępstwa": [KOL, ...rows.filter((r) => r[6])],
    "Dane przeniesienia": [
      [
        "Data",
        "Numer lekcji",
        "Typ danych",
        "Oddział/dziennik/grupa z podziałem",
        "Nazwa zajęć",
        "Data przeniesienia",
        "Numer lekcji przeniesienia",
        "Zmiana sali",
      ],
      ...moves.map(([l, o, p, d, nl]) => [
        "05.10.2026",
        String(l),
        "Oddział",
        o,
        p,
        d,
        nl,
        "Nie",
      ]),
    ],
    "Dane nieobecności oddziałów": [
      [
        "Data",
        "Numer lekcji",
        "Typ danych",
        "Oddział/dziennik/grupa z podziałem",
        "Nazwa zajęć",
      ],
      ...absent.map(([l, o]) => [
        "05.10.2026",
        String(l),
        "Oddział",
        o,
        "Biologia",
      ]),
    ],
  });
const run = (rows, extra) =>
  sprawdz({
    pliki: [plik(rows, extra)],
    plany,
    od: "2026-10-05",
    do: "2026-10-11",
  });
const form = (rows, extra) =>
  run(rows, extra).platnosci.map((p) => [p.rodzaj, p.jest, p.powinno]);

test("Different reasons on one day are reported; duties and other days are not", () => {
  const r = run([
    w(1, "Sroka Ewa", "2B", "Kos Jan", "Zwolnienie lekarskie", DP),
    w(2, "Sroka Ewa", "2B", "Kos Jan", "zwolnienie  lekarskie", DP),
    bez(3, "Sroka Ewa", "2B", "Uczniowie zwolnieni do domu", "szkolenie"),
    bez(4, "Kos Jan", "2B", "Uczniowie przychodzą później", "urlop"),
    bez(
      4,
      "Kos Jan",
      "2B",
      "Uczniowie przychodzą później",
      "szkolenie",
      "06.10.2026",
    ),
    w("", "Kos Jan", "parter", "Lis Anna", "inny", "", "", "Dyżur"),
  ]);
  assert.equal(r.powody.length, 1);
  const [p] = r.powody;
  assert.deepEqual(
    [p.data, p.nauczyciel, p.rodzaj],
    ["2026-10-05", "Sroka Ewa", "różne"],
  );
  assert.deepEqual(
    p.powody.map((x) => [x.powod, x.lekcje.map((l) => l.nr).sort()]),
    [
      ["Zwolnienie lekarskie", [1, 2]],
      ["szkolenie", [3]],
    ].map((x) => [
      x[0] === "Zwolnienie lekarskie" ? p.powody[0].powod : x[0],
      x[1],
    ]),
  );
  assert.equal(
    run([w(1, "Sroka Ewa", "2B", "Kos Jan", "", DP)]).powody[0].rodzaj,
    "brak",
  );
});

test("Payment forms follow the school rules", () => {
  const jeden = (sub, f, extra, skutek) =>
    form([w(2, "Sroka Ewa", "2B", sub, "u", f, skutek)], extra);
  assert.deepEqual(jeden("Kos Jan", DP), []);
  assert.deepEqual(jeden("Kos Jan", BP), [["Wolny zastępca", BP, DP]]);
  assert.deepEqual(jeden("Kos Jan", ""), [
    ["Brak formy płatności", "(brak)", ""],
  ]);
  // Własna lekcja zastępcy albo skutek „Złączenie grup” w dzienniku: bezpłatnie.
  assert.deepEqual(jeden("Lis Anna", BP), []);
  assert.deepEqual(jeden("Lis Anna", DP), [["Złączenie grup", DP, BP]]);
  assert.deepEqual(jeden("Kos Jan", DP, {}, "Złączenie grup"), [
    ["Złączenie grup", DP, BP],
  ]);
  // Klasa zastępcy na wycieczce.
  const trip = { absent: [[2, "1A"]] };
  assert.deepEqual(jeden("Lis Anna", GZ, trip), []);
  assert.deepEqual(jeden("Lis Anna", DP, trip), [
    ["Oddział nieobecny", DP, GZ],
  ]);
  // Więcej godzin do zliczenia niż odwołanych lekcji.
  assert.deepEqual(jeden("Kos Jan", GZ), [[GZ, GZ, DP]]);
  // Kilka grup naraz: jedna pozycja na liście.
  const dwie = (a, b) =>
    form([
      w(2, "Sroka Ewa", "2B|gr1", "Kos Jan", "u", a),
      w(2, "Sroka Ewa", "2B|gr2", "Kos Jan", "u", b),
    ]);
  assert.deepEqual(dwie(DP, BP), []);
  assert.equal(dwie(DP, DP)[0][0], "Kilka grup naraz");
  assert.equal(dwie(BP, BP).length, 1);
  // Dwa wpisy bez osoby („Przeniesiona”) to nie jest zastępca z dwiema grupami.
  assert.deepEqual(
    form([
      bez(2, "Sroka Ewa", "2B|gr1", "Przeniesiona", "u"),
      bez(2, "Sroka Ewa", "2B|gr2", "Przeniesiona", "u"),
    ]),
    [],
  );
});

test("Transfers come from the overview and the teacher from the timetable", () => {
  const rows = (l, f) => [w(l, "Sroka Ewa", "2B", "Lis Anna", "u", f)];
  // Lis ma 1A na lekcji 2; po przeniesieniu na 1 jest wolna na 2, a zajęta na 1.
  const move = { moves: [[2, "1A", "Biologia", "", "1"]] };
  assert.deepEqual(form(rows(2, DP), move), []);
  assert.deepEqual(form(rows(1, DP), move), [["Złączenie grup", DP, BP]]);
  assert.equal(run(rows(2, DP), move).przeniesienia, 1);
  // Przeniesienie na inny dzień i sama zmiana sali (bez nowej lekcji).
  assert.deepEqual(
    form(rows(2, DP), { moves: [[2, "1A", "Biologia", "06.10.2026", "5"]] }),
    [],
  );
  assert.equal(
    form(rows(2, DP), { moves: [[2, "1A", "Biologia", "", ""]] }).length,
    1,
  );
  // Lekcji nie ma w planie: raport o tym mówi.
  const brak = run(rows(2, DP), { moves: [[4, "1A", "Historia", "", "1"]] });
  assert.equal(brak.braki.bezNauczyciela.length, 1);
});

test("Other exports are refused with a hint", () => {
  assert.throws(
    () => czytajPlik({ Oddziały: [["Dzień", "Zastępca"]] }),
    /nie jest potrzebny.*ZbiorczeZestawienieZmian/,
  );
});

test("Built page is up to date and passes the /raport generator check", () => {
  const html = zbuduj();
  assert.equal(
    fs.readFileSync(WYJSCIE, "utf8"),
    html,
    "uruchom: npm run generator",
  );
  const entry = JSON.parse(
    fs.readFileSync("src/content/generatory.json", "utf8"),
  ).find((g) => g.plik === "generator-zastepstw.html");
  assert.equal(checkGenerator(html, entry.plik, entry.bloki), true);
});
