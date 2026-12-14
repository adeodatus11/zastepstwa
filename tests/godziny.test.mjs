// Generator raportu godzin (/raport/generator-godzin.html): plan z XML, odczyt
// eksportów, reguły liczenia godzin i zgodność zbudowanego pliku.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DOMParser } from "@xmldom/xmldom";
import { planZXml, xmlText } from "../src/lib/godziny/plan.mjs";
import { czytajSkoroszyt, cellDate } from "../src/lib/godziny/zrodla.mjs";
import {
  policz,
  kategoriaPowodu,
  dniRobocze,
  zakresy,
} from "../src/lib/godziny/silnik.mjs";
import { arkuszeRaportu, zapiszXlsx } from "../src/lib/godziny/eksport.mjs";
import { readWorkbook } from "../src/lib/update/xlsx.mjs";
import { checkGenerator } from "../src/lib/raporty.mjs";
import { zbuduj, WYJSCIE } from "../scripts/build/generator-godzin.mjs";

const config = JSON.parse(fs.readFileSync("publication.json", "utf8"));

test("Plan XML becomes a per-teacher lesson matrix without IND class names", () => {
  const plan = planZXml(
    xmlText(fs.readFileSync(config.sources.xml)),
    DOMParser,
  );
  const teachers = Object.keys(plan.n);
  assert.ok(teachers.length > 40, "nauczyciele z planu");
  assert.ok(plan.godziny.length >= 8 && plan.godziny[0][0] === 1);
  for (const list of Object.values(plan.n))
    for (const [dzien, nr, units] of list) {
      assert.ok(dzien >= 1 && dzien <= 5 && nr >= 1);
      for (const u of units.split(";"))
        assert.match(u, /^(IND|[0-9][A-Z]{1,4}(\|.+)?)$/, u);
    }
  // Liczba lekcji nauczycieli = karty × dni × nauczyciele lekcji.
  assert.ok(Object.values(plan.n).reduce((s, l) => s + l.length, 0) > 1000);
});

test("aSc class named like a person is reduced to the IND marker", () => {
  const xml = `<?xml version="1.0" encoding="utf-8"?><timetable><periods><period period="1" starttime="8:00" endtime="8:45"/></periods>
<teachers><teacher id="t1" firstname="Anna" lastname="Nowak"/></teachers>
<classes><class id="c1" name="Jan Kowalski" short="4JK"/><class id="c2" name="2TFB" short="2TFB"/></classes>
<groups><group id="g1" name="dz" classid="c2" entireclass="0"/><group id="g2" name="Cała klasa" classid="c2" entireclass="1"/></groups>
<subjects><subject id="s1" name="Matematyka"/></subjects>
<lessons><lesson id="l1" classids="c1" teacherids="t1" subjectid="s1" groupids=""/><lesson id="l2" classids="c2" teacherids="t1" subjectid="s1" groupids="g1"/><lesson id="l3" classids="c2" teacherids="t1" subjectid="s1" groupids="g2"/></lessons>
<cards><card lessonid="l1" period="1" days="10000"/><card lessonid="l2" period="1" days="01000"/><card lessonid="l3" period="1" days="00100"/></cards></timetable>`;
  const plan = planZXml(xml, DOMParser);
  assert.deepEqual(plan.n["Anna Nowak"], [
    [1, 1, "IND", "Matematyka"],
    [2, 1, "2TFB|dz", "Matematyka"],
    [3, 1, "2TFB", "Matematyka"],
  ]);
  assert.ok(!JSON.stringify(plan).includes("Kowalski"));
});

test("Export dates and helpers", () => {
  assert.equal(cellDate("46328"), "2026-11-02");
  assert.equal(cellDate("02.11.2026"), "2026-11-02");
  assert.equal(cellDate("27.11.2026, 08:50-09:35"), "2026-11-27");
  assert.deepEqual(dniRobocze("2026-11-06", "2026-11-10"), [
    "2026-11-06",
    "2026-11-09",
    "2026-11-10",
  ]);
  assert.equal(
    zakresy(["2026-11-05", "2026-11-06", "2026-11-09", "2026-11-12"]),
    "05.11–09.11.2026, 12.11.2026",
  );
  assert.equal(kategoriaPowodu("Wycieczka"), "zadanie");
  assert.equal(
    kategoriaPowodu("inne obowiązki w szkole (z uczniami)"),
    "zadanie",
  );
  assert.equal(kategoriaPowodu("Konferencja metodyczna"), "doskonalenie");
  assert.equal(kategoriaPowodu("Zwolnienie lekarskie"), "nieobecnosc");
  assert.equal(kategoriaPowodu('urlop "siła wyższa"'), "nieobecnosc");
});

// --- Reguły na danych zmyślonych -------------------------------------------
// Tydzień 23–27.11.2026 (pn–pt). Plan: Anna Nowak ma w poniedziałek lekcje
// 1–3 z 2TFB, 4 z 3TFA (praktyki) i 5 z 1K; Jan Lis we wtorek lekcje 1–2 z 1K.
const PLAN = {
  od: "2026-09-07",
  do: "2026-12-11",
  zrodlo: "test",
  godziny: [
    [1, "08:00", "08:45"],
    [2, "08:50", "09:35"],
    [3, "09:40", "10:25"],
    [4, "10:35", "11:20"],
    [5, "11:25", "12:10"],
    [6, "12:25", "13:10"],
    [7, "13:15", "14:00"],
  ],
  n: {
    "Anna Nowak": [
      [1, 1, "2TFB", "Matematyka"],
      [1, 2, "2TFB", "Matematyka"],
      [1, 3, "2TFB|dz", "WF"],
      [1, 4, "3TFA", "Fizyka"],
      [1, 5, "1K", "Fizyka"],
    ],
    "Jan Lis": [
      [2, 1, "1K", "Historia"],
      [2, 2, "1K", "Historia"],
      [3, 1, "1K", "Historia"],
    ],
  },
};
const PRAKTYKI = [
  {
    od: "2026-11-16",
    do: "2026-12-11",
    oddzialy: ["3TFA", "3TFB"],
    opis: "praktyki",
  },
];
const okres = { od: "2026-11-23", do: "2026-11-27" };
const plik = (rodzaj, extra = {}) => ({
  rodzaj,
  okres,
  nieobecnosci: [],
  zastepstwa: [],
  oddzialy: [],
  przeniesienia: [],
  pominieteInd: 0,
  ...extra,
});
const zast = (data, lekcja, osoba, forma, oddzial = "4TH") => ({
  data,
  lekcja,
  start: "",
  osoba,
  forma,
  skutek: "",
  zaKogo: "Kot Ola",
  przedmiot: "Polski",
  typ: "oddzial",
  oddzial,
  grupa: "",
});
const run = (zrodla, extra = {}) =>
  policz({
    plany: [PLAN],
    kalendarz: { wolne: { "2026-11-25": "dzień wolny" } },
    zrodla,
    praktyki: PRAKTYKI,
    ...okres,
    ...extra,
  });
const cell = (r, kto, data) =>
  r.nauczyciele.find((n) => n.nazwa === kto).komorki[data];

test("Plan hours, class trip, practice and the substitution forms that follow from them", () => {
  const r = run([
    plik("overview", {
      // 2TFB na wycieczce na lekcji 2 (cały oddział) i grupa dz na lekcji 3.
      oddzialy: [
        {
          data: "2026-11-23",
          lekcja: 2,
          oddzial: "2TFB",
          grupa: "",
          przedmiot: "Matematyka",
        },
        {
          data: "2026-11-23",
          lekcja: 3,
          oddzial: "2TFB",
          grupa: "dz",
          przedmiot: "WF",
        },
      ],
      zastepstwa: [
        zast("2026-11-23", 2, "Nowak Anna", "Dodatkowo płatne"), // wycieczka → Godzina do zliczenia
        zast("2026-11-23", 4, "Nowak Anna", "Godzina do zliczenia"), // praktyki → Dodatkowo płatne
        zast("2026-11-23", 1, "Nowak Anna", "Dodatkowo płatne"), // własna lekcja → złączenie, Bezpłatne
        zast("2026-11-23", 6, "Nowak Anna", "Godzina do zliczenia"), // w miejsce odwołanej lekcji 3
        zast("2026-11-23", 7, "Nowak Anna", "Godzina do zliczenia"), // ponad odwołane → +1 i uwaga
      ],
    }),
  ]);
  const c = cell(r, "Anna Nowak", "2026-11-23");
  assert.equal(c.plan, 5);
  assert.deepEqual(
    c.lekcje.map((l) => l.status),
    ["odbyta", "oddzial", "oddzial", "praktyki", "odbyta"],
  );
  assert.deepEqual(
    c.zastepstwa.map((z) => z.liczona),
    [
      "Bezpłatne",
      "Godzina do zliczenia",
      "Dodatkowo płatne",
      "Godzina do zliczenia",
      "Godzina do zliczenia",
    ],
  );
  // Odbyte 1, 5 + wycieczka 2, 3 (liczą się) + lekcja 7 ponad odwołane = 5; praktyki (4) nie.
  assert.equal(c.doZliczenia, 5);
  assert.equal(c.praktyki, 1);
  assert.equal(c.dorazne, 1);
  assert.equal(c.bezplatne, 1);
  assert.equal(c.uwagi.length, 4, c.uwagi.join("\n"));
  assert.ok(
    c.uwagi.some((u) =>
      /lekcja 2: .*powinno być „Godzina do zliczenia”/.test(u),
    ),
  );
  assert.ok(
    c.uwagi.some((u) =>
      /lekcja 4: .*praktykach — powinno być „Dodatkowo płatne”/.test(u),
    ),
  );
  assert.ok(c.uwagi.some((u) => /lekcja 1: .*złączenie grup/.test(u)));
  assert.ok(c.uwagi.some((u) => /lekcja 7: .*ponad odwołane/.test(u)));
  assert.ok(r.ostrzezenia.some((o) => o.startsWith("Praktyki zawodowe")));
});

test("Teacher absence: reason decides whether the hour counts; whole-day absence is marked", () => {
  const nieob = (lekcja, powod, data = "2026-11-24") => ({
    data,
    lekcja,
    start: "",
    osoba: "Lis Jan [JL]",
    powod,
    skutek: "Zastępstwo",
    typ: "oddzial",
    oddzial: "1K",
    grupa: "",
  });
  const r = run([
    plik("overview", {
      nieobecnosci: [
        nieob(1, "Wycieczka"),
        nieob(2, "Konferencja metodyczna"),
        nieob(1, "Zwolnienie lekarskie", "2026-11-26"),
      ],
    }),
  ]);
  const wt = cell(r, "Jan Lis", "2026-11-24");
  assert.deepEqual(
    wt.lekcje.map((l) => l.status),
    ["zadanie", "doskonalenie"],
  );
  assert.equal(wt.doZliczenia, 1);
  assert.equal(wt.doskonalenie, 1);
  const cz = cell(r, "Jan Lis", "2026-11-26");
  assert.equal(cz.plan, 0); // czwartek bez lekcji w planie
  const sr = cell(r, "Jan Lis", "2026-11-25");
  assert.equal(sr.wolne, "dzień wolny");
  assert.equal(sr.doZliczenia, 0);
  const r2 = run([
    plik("overview", {
      nieobecnosci: [
        nieob(1, "Zwolnienie lekarskie"),
        nieob(2, "Zwolnienie lekarskie"),
      ],
    }),
  ]);
  const c2 = cell(r2, "Jan Lis", "2026-11-24");
  assert.equal(c2.doZliczenia, 0);
  assert.equal(c2.nieobecnosc, 2);
  assert.equal(c2.calyDzien, true);
  assert.equal(
    r2.nauczyciele.find((n) => n.nazwa === "Jan Lis").suma.dniCale,
    1,
  );
});

test("Transfers move hours between days only when the source lesson is the teacher's own", () => {
  const t = (z, na, osoba, oddzial = "1K") => ({
    z: { data: z[0], lekcja: z[1], start: "" },
    na: { data: na[0], lekcja: na[1], start: "" },
    osoby: [osoba],
    typ: "oddzial",
    oddzial,
    grupa: "",
    przedmiot: "Historia",
  });
  const r = run([
    plik("substitutions"),
    plik("transfers", {
      przeniesienia: [
        t(["2026-11-24", 2], ["2026-11-27", 6], "Lis Jan"), // własna: wt −1, pt +1
        t(["2026-11-24", 5], ["2026-11-24", 6], "Nowak Anna", "4TH"), // nie jej lekcja — bez zmian
      ],
    }),
  ]);
  assert.equal(cell(r, "Jan Lis", "2026-11-24").doZliczenia, 1);
  assert.equal(cell(r, "Jan Lis", "2026-11-27").doZliczenia, 1);
  assert.equal(
    cell(r, "Jan Lis", "2026-11-27").lekcje[0].zrodlo,
    "przeniesienie",
  );
  assert.equal(cell(r, "Anna Nowak", "2026-11-24").doZliczenia, 0);
  assert.ok(
    cell(r, "Anna Nowak", "2026-11-24").uwagi[0].includes(
      "nie zmienia jej godzin",
    ),
  );
});

test("A later file replaces an earlier one for shared days; missing data is reported", () => {
  const stary = plik("substitutions", {
    zastepstwa: [zast("2026-11-24", 3, "Lis Jan", "Dodatkowo płatne")],
  });
  const nowy = plik("substitutions", {
    zastepstwa: [zast("2026-11-24", 4, "Lis Jan", "Dodatkowo płatne")],
  });
  const r = run([stary, nowy]);
  assert.deepEqual(
    cell(r, "Jan Lis", "2026-11-24").zastepstwa.map((z) => z.nr),
    [4],
  );
  assert.ok(
    r.ostrzezenia.some((o) => o.includes("nie ma zbiorczego zestawienia")),
  );
  assert.ok(
    r.ostrzezenia.some((o) => o.includes("Brak informacji o przeniesieniach")),
  );
  const poza = run([], { od: "2026-12-14", do: "2026-12-15" });
  assert.ok(
    poza.ostrzezenia.some((o) =>
      o.startsWith("Brak planu lekcji na 14.12–15.12.2026"),
    ),
  );
  // Osoba spoza planu (biblioteka) ma w matrycy same zastępstwa.
  const b = run([
    plik("substitutions", {
      zastepstwa: [zast("2026-11-24", 3, "Wrzeszcz Barbara", "Bezpłatne")],
    }),
  ]);
  const n = b.nauczyciele.find((x) => !x.wPlanie);
  assert.equal(n.wyswietlana, "Wrzeszcz Barbara");
  assert.equal(n.suma.bezplatne, 1);
});

test("Workbooks from the diary are read without diary (student) names", async () => {
  const { sheets } = await readWorkbook(
    fs.readFileSync("tests/fixtures/InformacjeOZastepstwach.xlsx"),
    DOMParser,
  );
  const z = czytajSkoroszyt(sheets);
  assert.equal(z.rodzaj, "substitutions");
  assert.ok(z.okres.od <= z.okres.do);
  const diary = (sheets["Dzienniki zajeć innych"] ?? [])
    .slice(1)
    .map((r) => r[3])
    .filter((v) => v && v.length > 4);
  const text = JSON.stringify(z);
  for (const name of diary)
    assert.ok(!text.includes(name), "nazwa dziennika w danych generatora");
  const { sheets: moves } = await readWorkbook(
    fs.readFileSync("tests/fixtures/InformacjeOPrzeniesieniach.xlsx"),
    DOMParser,
  );
  assert.equal(czytajSkoroszyt(moves).rodzaj, "transfers");
});

test("XLSX export round-trips through the workbook reader", async () => {
  const r = run([
    plik("overview", {
      zastepstwa: [zast("2026-11-23", 6, "Nowak Anna", "Dodatkowo płatne")],
    }),
  ]);
  const bytes = await zapiszXlsx(arkuszeRaportu(r));
  const { sheets } = await readWorkbook(bytes, DOMParser);
  assert.deepEqual(Object.keys(sheets), [
    "Do zliczenia",
    "Doraźne",
    "Razem",
    "Plan",
    "Podsumowanie",
    "Szczegóły",
    "Uwagi",
    "Informacje",
  ]);
  const row = sheets["Doraźne"].find((w) => w[0] === "Nowak Anna");
  assert.equal(row.at(-1), "1");
  assert.equal(sheets["Do zliczenia"][0][3], "śr 25.11");
  assert.equal(
    sheets["Do zliczenia"].find((w) => w[0] === "Nowak Anna")[3],
    "wolne",
  );
});

test("Built generator is up to date and passes the /raport generator check", () => {
  const html = zbuduj();
  assert.equal(
    fs.readFileSync(WYJSCIE, "utf8"),
    html,
    "uruchom: node scripts/build/generator-godzin.mjs",
  );
  const entry = JSON.parse(
    fs.readFileSync("src/content/generatory.json", "utf8"),
  ).find((g) => g.plik === "generator-godzin.html");
  assert.ok(entry, "wpis w src/content/generatory.json");
  assert.equal(checkGenerator(html, entry.plik, entry.bloki), true);
  const plany = JSON.parse(/id="plany">(.*?)<\/script>/s.exec(html)[1]);
  assert.equal(plany.at(-1).od, config.validFrom);
  assert.equal(plany.at(-1).do, config.validTo);
  for (const [i, p] of plany.entries())
    if (i) assert.ok(plany[i - 1].do < p.od, "plany bez nakładania się");
  const kal = JSON.parse(/id="kalendarz">(.*?)<\/script>/s.exec(html)[1]);
  assert.ok(kal.wolne["2026-11-11"] && kal.wolne["2026-12-28"]);
  assert.ok(!kal.wolne["2026-12-27"], "bez weekendów");
  // Skrypt w jednym kawałku, bez importów (CSP blokuje sieć).
  assert.doesNotMatch(html, /\bimport\s*\{|\bfrom\s+"\.\.?\//);
});

test("An absence marked „Przeniesiona” (another lesson moved into the slot) is still an absence", () => {
  const r = run([
    plik("overview", {
      nieobecnosci: [1, 2].map((lekcja) => ({
        data: "2026-11-24",
        lekcja,
        start: "",
        osoba: "Lis Jan",
        powod: "Zwolnienie lekarskie",
        skutek: lekcja === 2 ? "Przeniesiona" : "Zastępstwo",
        typ: "oddzial",
        oddzial: "1K",
        grupa: "",
      })),
    }),
    plik("transfers"),
  ]);
  const c = cell(r, "Jan Lis", "2026-11-24");
  assert.deepEqual(
    c.lekcje.map((l) => l.status),
    ["nieobecnosc", "nieobecnosc"],
  );
  assert.match(c.lekcje[1].opis, /przeniesiona/);
  assert.equal(c.doZliczenia, 0);
  assert.equal(c.calyDzien, true);
});
