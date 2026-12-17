// Kontrola zastępstw (/raport/generator-zastepstw.html): powody nieobecności
// i formy płatności. Dane zmyślone.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { czytajPlik, sprawdz } from "../src/lib/kontrola/kontrola.mjs";
import { checkGenerator } from "../src/lib/raporty.mjs";
import { zbuduj, WYJSCIE } from "../scripts/build/generator-zastepstw.mjs";

const HEAD = [
  "Dzień",
  "Lekcja",
  "Nauczyciel/wakat",
  "Oddział",
  "Przedmiot",
  "Sala",
  "Zastępca",
  "Powód",
  "Uwagi",
  "Forma płatności",
];
const opis = (od, doD) => [["Rok szkolny"], [`Okres: ${od} (pon.) - ${doD}`]];
// Poniedziałek 05.10.2026; Lis uczy wtedy 1A (lekcja 2), Kos nie ma lekcji 2.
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
const w = (
  l,
  kto,
  odz,
  sub,
  powod,
  forma,
  uw = "",
  d = "05.10.2026",
  p = "Fizyka",
) => [d, `${l}, 08:00-08:45`, kto, odz, p, "1", sub, powod, uw, forma];
const subs = (rows, head = HEAD, extra = {}) =>
  czytajPlik({
    "Opis parametrów": opis("05.10.2026", "11.10.2026"),
    Oddziały: [head, ...rows],
    ...extra,
  });
const run = (...pliki) =>
  sprawdz({ pliki, plany, od: "2026-10-05", do: "2026-10-11" });
const DP = "Dodatkowo płatne",
  BP = "Bezpłatne",
  GZ = "Godzina do zliczenia";

test("Different reasons on one day are reported, duties and other days are not", () => {
  const r = run(
    subs(
      [
        w(1, "Sroka Ewa", "2B", "Kos Jan", "zwolnienie lekarskie", DP),
        w(2, "Sroka Ewa", "2B", "Kos Jan", "Zwolnienie  lekarskie", DP),
        w(
          3,
          "Sroka Ewa",
          "2B",
          "Uczniowie zwolnieni do domu",
          "szkolenie",
          "-",
        ),
        w(1, "Kos Jan", "2B", "Uczniowie przychodzą później", "urlop", "-"),
        w(
          1,
          "Kos Jan",
          "2B",
          "Uczniowie przychodzą później",
          "szkolenie",
          "-",
          "",
          "06.10.2026",
        ),
      ],
      HEAD,
      {
        Dyżury: [
          [
            "Dzień",
            "Godzina",
            "Nauczyciel",
            "Miejsce dyżuru",
            "Zastępca",
            "Powód",
            "Uwagi",
          ],
          [
            "05.10.2026",
            "07:55-08:00",
            "Kos Jan",
            "parter",
            "Lis Anna",
            "inny",
            "",
          ],
        ],
      },
    ),
  );
  assert.equal(r.powody.length, 1);
  const [p] = r.powody;
  assert.deepEqual(
    [p.data, p.nauczyciel, p.rodzaj],
    ["2026-10-05", "Sroka Ewa", "różne"],
  );
  assert.deepEqual(
    p.powody.map((x) => [x.powod, x.lekcje.map((l) => l.nr)]),
    [
      ["zwolnienie lekarskie", [1, 2]],
      ["szkolenie", [3]],
    ],
  );
});

test("A missing reason is reported; a missing column only as not checked", () => {
  const r = run(subs([w(1, "Sroka Ewa", "2B", "Kos Jan", "", DP)]));
  assert.equal(r.powody[0].rodzaj, "brak");
  const bez = HEAD.filter((h) => h !== "Powód");
  const r2 = run(
    subs(
      [w(1, "Sroka Ewa", "2B", "Kos Jan", "x", DP).filter((_, i) => i !== 7)],
      bez,
    ),
  );
  assert.deepEqual([r2.powody.length, r2.braki.powod], [0, 1]);
});

test("Payment forms follow the school rules", () => {
  const form = (...rows) =>
    run(subs(rows)).platnosci.map((p) => [p.rodzaj, p.waga]);
  // Wolny zastępca.
  assert.deepEqual(form(w(2, "Sroka Ewa", "2B", "Kos Jan", "u", DP)), []);
  assert.deepEqual(form(w(2, "Sroka Ewa", "2B", "Kos Jan", "u", BP)), [
    ["Wolny zastępca", "sprawdz"],
  ]);
  assert.deepEqual(form(w(2, "Sroka Ewa", "2B", "Kos Jan", "u", "-")), [
    ["Brak formy płatności", "blad"],
  ]);
  // Zastępca z własną lekcją: złączenie.
  assert.deepEqual(form(w(2, "Sroka Ewa", "2B", "Lis Anna", "u", BP)), []);
  assert.deepEqual(form(w(2, "Sroka Ewa", "2B", "Lis Anna", "u", DP)), [
    ["Złączenie grup", "blad"],
  ]);
  // Kilka grup naraz: jedna pozycja na liście.
  const dwie = (a, b) =>
    form(
      w(2, "Sroka Ewa", "2B|gr1", "Kos Jan", "u", a),
      w(2, "Sroka Ewa", "2B|gr2", "Kos Jan", "u", b),
    );
  assert.deepEqual(dwie(DP, BP), []);
  assert.deepEqual(dwie(DP, DP), [["Kilka grup naraz", "blad"]]);
  assert.deepEqual(dwie(BP, BP), [["Kilka grup naraz", "blad"]]);
  // Uczniowie przychodzą później: nie ma płatności do sprawdzenia.
  assert.deepEqual(
    form(w(2, "Sroka Ewa", "2B", "Uczniowie przychodzą później", "u", "-")),
    [],
  );
});

const overview = (absent, zast = []) =>
  czytajPlik({
    "Opis parametrów": opis("05.10.2026", "11.10.2026"),
    "Dane nieobecności": [
      [
        "Data",
        "Numer lekcji",
        "Typ danych",
        "Prowadzący",
        "Powód nieobecności",
      ],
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
    "Dane zastępstwa": [
      [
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
      ],
      ...zast,
    ],
  });
const z = (l, sub, forma, powod = "u", typ = "Oddział") => [
  "05.10.2026",
  String(l),
  typ,
  "2B",
  "Fizyka",
  "Sroka Ewa [SE]",
  sub,
  powod,
  "Zastępstwo",
  forma,
];

test("A trip of the substitute's class needs the overview", () => {
  const rows = [w(2, "Sroka Ewa", "2B", "Lis Anna", "u", GZ)];
  assert.equal(run(subs(rows)).platnosci[0].waga, "sprawdz");
  const ov = overview([[2, "1A"]], [z(2, "Lis Anna [LA]", GZ)]);
  assert.deepEqual(run(subs(rows), ov).platnosci, []);
  const zle = run(
    subs([w(2, "Sroka Ewa", "2B", "Lis Anna", "u", DP)]),
    ov,
  ).platnosci;
  assert.deepEqual([zle[0].rodzaj, zle[0].powinno], ["Oddział nieobecny", GZ]);
  // Więcej godzin do zliczenia niż odwołanych lekcji.
  const nad = run(
    subs([w(1, "Sroka Ewa", "2B", "Kos Jan", "u", GZ)]),
    overview([], [z(1, "Kos Jan [KJ]", GZ)]),
  ).platnosci;
  assert.deepEqual([nad[0].rodzaj, nad[0].waga], [GZ, "blad"]);
});

test("The overview alone is enough and fills missing columns; duties stay out", () => {
  const ov = overview(
    [],
    [
      z(1, "Kos Jan [KJ]", DP, "urlop"),
      z(2, "Kos Jan [KJ]", DP, "szkolenie"),
      z(2, "Kos Jan [KJ]", "", "dyżur", "Dyżur"),
    ],
  );
  const r = run(ov);
  assert.deepEqual(r.powody[0].powody.map((x) => x.powod).sort(), [
    "szkolenie",
    "urlop",
  ]);
  const bez = HEAD.slice(0, 7);
  const r2 = run(
    subs(
      [1, 2].map((l) => w(l, "Sroka Ewa", "2B", "Kos Jan", "", "").slice(0, 7)),
      bez,
    ),
    ov,
  );
  assert.equal(r2.powody.length, 1);
  assert.equal(r2.licznik.zastepstwa, 2);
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
