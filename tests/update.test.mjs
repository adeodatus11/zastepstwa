import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import { readZip, writeZip } from "../src/lib/update/zip.mjs";
import { readWorkbook } from "../src/lib/update/xlsx.mjs";
import {
  sanitize,
  sensitiveValues,
  INDIVIDUAL_MARKER,
} from "../src/lib/update/sanitize.mjs";
import {
  guessPerson,
  identify,
  periodOf,
  review,
  reduceOverview,
  schoolRules,
  summarize,
} from "../src/lib/update/checks.mjs";

const dom = { DOMParser, XMLSerializer };
const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
// Stała, oczyszczona paczka z arkuszem zajęć innych i zgodnymi okresami —
// bieżące pliki zmieniają się co tydzień i nie muszą mieć ani jednego, ani drugiego.
const published = fs.readFileSync(
  "tests/fixtures/InformacjeOZastepstwach.xlsx",
);

// Syntetyczny identyfikator w kopii opublikowanego pliku — w repozytorium
// nie ma i nie może być prawdziwych nazw dzienników.
async function withDiary(text) {
  const files = await readZip(published);
  const out = files.map((f) => {
    if (f.name !== "xl/worksheets/sheet3.xml") return f;
    const doc = new DOMParser().parseFromString(
      new TextDecoder().decode(f.bytes),
      "application/xml",
    );
    const cell = Array.from(doc.getElementsByTagName("c")).find(
      (c) => c.getAttribute("r") === "D2",
    );
    while (cell.firstChild) cell.removeChild(cell.firstChild);
    cell.setAttribute("t", "inlineStr");
    const is = doc.createElementNS(NS, "is");
    const t = doc.createElementNS(NS, "t");
    t.appendChild(doc.createTextNode(text));
    is.appendChild(t);
    cell.appendChild(is);
    return {
      ...f,
      bytes: new TextEncoder().encode(
        new XMLSerializer().serializeToString(doc),
      ),
    };
  });
  return writeZip(out);
}

const diary = (sheets) => {
  const [head, ...rows] = sheets["Dzienniki zajeć innych"];
  const i = head.indexOf("Dziennik zajęć innych");
  return rows.map((r) => r[i] ?? "");
};

function pythonLeaks(bytes) {
  const file = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), "upd-")),
    "x.xlsx",
  );
  fs.writeFileSync(file, bytes);
  return execFileSync(process.env.PYTHON || "python3", [
    "-c",
    "import sys;sys.path.insert(0,'scripts');from privacy_xlsx import sensitive_values;from pathlib import Path;print(len(sensitive_values(Path(sys.argv[1]).read_bytes())))",
    file,
  ])
    .toString()
    .trim();
}

test("Zip roundtrip keeps every part byte for byte", async () => {
  const files = await readZip(published);
  const again = await readZip(await writeZip(files));
  assert.deepEqual(
    again.map((f) => f.name),
    files.map((f) => f.name),
  );
  files.forEach((f, i) => assert.deepEqual(again[i].bytes, f.bytes, f.name));
});

test("Browser sanitizer removes diary names like privacy_xlsx.py and keeps every other cell", async () => {
  const tainted = await withDiary("TEST STUDENT DIARY");
  const before = (await readWorkbook(tainted, DOMParser)).sheets;
  assert.deepEqual([...sensitiveValues(before)], ["TEST STUDENT DIARY"]);
  assert.equal(pythonLeaks(tainted), "1");
  const clean = await sanitize(tainted, dom);
  assert.equal(clean.removed, 1);
  assert.equal(sensitiveValues(clean.sheets).size, 0);
  assert.equal(pythonLeaks(clean.bytes), "0");
  assert.equal(diary(clean.sheets)[0], "");
  for (const [name, rows] of Object.entries(before))
    rows.forEach((row, y) =>
      row.forEach((v, x) => {
        if (name === "Dzienniki zajeć innych" && y === 1 && x === 3) return;
        assert.equal(clean.sheets[name][y][x], v, `${name} ${y}:${x}`);
      }),
    );
});

test("Individual tuition keeps only the IND marker and no pupil anywhere in the archive", async () => {
  const clean = await sanitize(
    await withDiary("IND - Nazwisko Imie [1A]"),
    dom,
  );
  assert.equal(diary(clean.sheets)[0], INDIVIDUAL_MARKER);
  assert.equal(pythonLeaks(clean.bytes), "0");
  const text = (await readZip(clean.bytes))
    .map((f) => new TextDecoder().decode(f.bytes))
    .join("");
  assert.ok(!text.includes("Nazwisko"));
});

test("Package files are recognised by content and pass the review", async () => {
  const subs = (await readWorkbook(published, DOMParser)).sheets;
  const moves = (
    await readWorkbook(
      fs.readFileSync("tests/fixtures/InformacjeOPrzeniesieniach.xlsx"),
      DOMParser,
    )
  ).sheets;
  assert.equal(identify(subs), "substitutions");
  assert.equal(identify(moves), "transfers");
  assert.match(periodOf(subs).from, /^\d{4}-\d{2}-\d{2}$/);
  const manifest = JSON.parse(fs.readFileSync("public/data/manifest.json"));
  const plan = JSON.parse(fs.readFileSync("public" + manifest.files.plan));
  const { summary, messages } = review({
    subs,
    moves,
    published: { subs, moves },
    plan,
  });
  assert.ok(summary.substitutions > 0);
  assert.deepEqual(
    messages.filter((m) => m.level === "error"),
    [],
  );
  // Ta sama paczka co opublikowana: nic nie znika i nic się nie zmienia.
  assert.deepEqual(
    messages.filter((m) =>
      ["Zmiany", "Ręczne poprawki", "Okres"].includes(m.group),
    ),
    [],
  );
});

// Mały plan: w poniedziałek na lekcji 2 Skarupa uczy grupę sprzedawców 3K w sali 41,
// a Nowak ma WF z 2A w sali gimnastycznej.
const plan = {
  classes: { k: "3KS", a: "2A" },
  shorts: { classes: { k: "3K", a: "2A" }, rooms: { r41: "41", sg: "SG" } },
  lessons: [
    {
      teacherNames: ["Agnieszka Skarupa"],
      day: 1,
      period: 2,
      classNames: ["3KS"],
      groupNames: ["sprzedawca"],
      roomIds: ["r41"],
      roomNames: ["41"],
      subject: "Obsługa klienta",
    },
    {
      teacherNames: ["Jan Nowak"],
      day: 1,
      period: 2,
      classNames: ["2A"],
      groupNames: ["Cała klasa"],
      roomIds: ["sg"],
      roomNames: ["sala gimnastyczna"],
      subject: "Wychowanie fizyczne",
    },
  ],
};
const HEAD = [
  "Dzień",
  "Lekcja",
  "Nauczyciel/wakat",
  "Oddział",
  "Przedmiot",
  "Sala",
  "Zastępca",
  "Uwagi",
  "Forma płatności",
];
const rules = (...rows) =>
  schoolRules(
    { Oddziały: [HEAD, ...rows] },
    {
      Oddziały: [
        [
          "Przeniesiono z",
          "Przeniesiono na",
          "Nauczyciel/wakat",
          "Oddział",
          "Przedmiot",
        ],
      ],
    },
    plan,
  ).map((m) => m.text);

test("Group merge: room of the host group and free of charge", () => {
  const ok = [
    "28.09.2026",
    "2",
    "Kowalska Anna",
    "3K|kucharz",
    "Technologia",
    "41",
    "Skarupa Agnieszka",
    "złączenie grup",
    "Bezpłatne",
  ];
  assert.deepEqual(rules(ok), []);
  const room = rules(ok.with(5, "40"));
  assert.equal(room.length, 1);
  assert.match(
    room[0],
    /sala 40, a Skarupa Agnieszka prowadzi wtedy grupę sprzedawca tej samej klasy .* w sali 41/,
  );
  const paid = rules(ok.with(8, "Dodatkowo płatne"));
  assert.equal(paid.length, 1);
  assert.match(paid[0], /powinno być „Bezpłatne”, jest „Dodatkowo płatne”/);
  // Złączenie rozpoznane z planu, bez słowa w uwagach — też z innej klasy.
  const other = rules([
    "28.09.2026",
    "2",
    "Kowalska Anna",
    "1TFH",
    "Biologia",
    "12",
    "Skarupa Agnieszka",
    "",
    "Dodatkowo płatne",
  ]);
  assert.equal(other.length, 2);
  assert.match(other[0], /klasy 3KS/);
  // Zastępca z własną lekcją odwołaną tego dnia nie łączy grup.
  assert.deepEqual(
    rules(
      [
        "28.09.2026",
        "2",
        "Kowalska Anna",
        "1TFH",
        "Biologia",
        "12",
        "Skarupa Agnieszka",
        "",
        "Dodatkowo płatne",
      ],
      [
        "28.09.2026",
        "2",
        "Skarupa Agnieszka",
        "3K|sprzedawca",
        "Obsługa klienta",
        "41",
        "Uczniowie zwolnieni do domu",
        "",
        "",
      ],
    ),
    [],
  );
});

const withMoves = (moves, ...rows) =>
  schoolRules(
    { Oddziały: [HEAD, ...rows] },
    {
      Oddziały: [
        [
          "Przeniesiono z",
          "Przeniesiono na",
          "Nauczyciel/wakat",
          "Oddział",
          "Przedmiot",
        ],
        ...moves,
      ],
    },
    plan,
  ).map((m) => m.text);

test("Transfers free the substitute's slot or occupy another one", () => {
  const sub = [
    "28.09.2026",
    "2",
    "Kowalska Anna",
    "1TFH",
    "Biologia",
    "12",
    "Skarupa Agnieszka",
    "",
    "Dodatkowo płatne",
  ];
  // Lekcja Skarupy z 3K przeniesiona z 2. na 5. — na 2. jest wolna, płatne w porządku.
  const away = [
    "28.09.2026, 2, 08:50-09:35, sala: 41",
    "28.09.2026, 5, 11:25-12:10, sala: 41",
    "Skarupa Agnieszka",
    "3K|sprzedawca",
    "Obsługa klienta",
  ];
  assert.deepEqual(withMoves([away], sub), []);
  // Przeniesiona na lekcję 5 — tam Skarupa jest zajęta, więc to złączenie.
  const busy = withMoves([away], sub.with(1, "5").with(5, "41"));
  assert.equal(busy.length, 1);
  assert.match(
    busy[0],
    /prowadzi wtedy grupę sprzedawca klasy 3KS \(Obsługa klienta\) — złączenie powinno być „Bezpłatne”, jest „Dodatkowo płatne”/,
  );
  assert.deepEqual(
    withMoves([away], sub.with(1, "5").with(5, "41").with(8, "Bezpłatne")),
    [],
  );
});

test("Two different teachers in one room at the same lesson are flagged", () => {
  const clashes = (moves, ...rows) =>
    schoolRules(
      {
        "Opis parametrów": [["Okres: 28.09.2026 (pon.) - 04.10.2026 (niedz.)"]],
        Oddziały: [HEAD, ...rows],
      },
      {
        Oddziały: [
          [
            "Przeniesiono z",
            "Przeniesiono na",
            "Nauczyciel/wakat",
            "Oddział",
            "Przedmiot",
          ],
          ...moves,
        ],
      },
      plan,
    )
      .filter((m) => m.group === "Sala zajęta")
      .map((m) => m.text);
  // Zielińska nie ma lekcji w planie; w sali 41 uczy wtedy Skarupa.
  const sub = [
    "28.09.2026",
    "2",
    "Kowalska Anna",
    "1TFH",
    "Biologia",
    "41",
    "Zielińska Ewa",
    "",
    "Dodatkowo płatne",
  ];
  const out = clashes([], sub);
  assert.equal(out.length, 1);
  assert.match(
    out[0],
    /28\.09\.2026, lekcja 2, sala 41: kilku nauczycieli naraz — Agnieszka Skarupa \(3KS sprzedawca, Obsługa klienta\); Zielińska Ewa \(1TFH, Biologia, zastępstwo\)/,
  );
  assert.deepEqual(clashes([], sub.with(5, "12")), []);
  // Złączenie grup: jeden nauczyciel, kilka grup w jednej sali — w porządku.
  assert.deepEqual(
    clashes([], sub.with(6, "Skarupa Agnieszka").with(8, "Bezpłatne")),
    [],
  );
  // Lekcja bez zastępcy albo przeniesiona nie zajmuje sali.
  assert.deepEqual(clashes([], sub.with(6, "Zastępstwo")), []);
  assert.deepEqual(clashes([], sub.with(6, "Przeniesiona")), []);
  // Skarupa przeniesiona z lekcji 2 na 5: sala 41 na lekcji 2 jest wolna…
  const away = [
    "28.09.2026, 2, 08:50-09:35, sala: 41",
    "28.09.2026, 5, 11:25-12:10, sala: 41",
    "Skarupa Agnieszka",
    "3K|sprzedawca",
    "Obsługa klienta",
  ];
  assert.deepEqual(clashes([away], sub), []);
  // …a na lekcji 5 zajęta.
  const late = clashes([away], sub.with(1, "5"));
  assert.equal(late.length, 1);
  assert.match(late[0], /przeniesienie z 28\.09\.2026, lekcja 2/);
  // Poza okresem pliku zastępstw nie sprawdzamy (brak danych o nieobecnościach).
  assert.deepEqual(
    clashes([
      [
        "05.10.2026, 2, 08:50-09:35, sala: 12",
        "05.10.2026, 2, 08:50-09:35, sala: 41",
        "Nowak Jan",
        "2A",
        "Matematyka",
      ],
    ]),
    [],
  );
});

test("Physical education merges may use another room, but stay free", () => {
  const pe = [
    "28.09.2026",
    "2",
    "Kowalska Anna",
    "2A|dz",
    "Wychowanie fizyczne",
    "8",
    "Nowak Jan",
    "złączenie grup",
    "Bezpłatne",
  ];
  assert.deepEqual(rules(pe), []);
  assert.equal(rules(pe.with(8, "Płatne")).length, 1);
});

test("Library lessons must be free of charge", () => {
  const lib = [
    "29.09.2026",
    "5",
    "Kowalska Anna",
    "2A",
    "Zajęcia biblioteczne",
    "bib",
    "Wrzeszcz Barbara",
    "",
    "Płatne",
  ];
  assert.match(
    rules(lib)[0],
    /Zajęcia biblioteczne|zastępca Wrzeszcz Barbara: forma płatności „Płatne”/,
  );
  assert.deepEqual(rules(lib.with(8, "Bezpłatne")), []);
});

// Zbiorcze zestawienie (syntetyczne): 28.09.2026 to liczba seryjna 46293.
const ABSENT_HEAD = [
  "Data",
  "Godzina od",
  "Godzina do",
  "Numer lekcji",
  "Liczba godzin",
  "Typ danych",
  "Oddział/dziennik/grupa",
  "Oddział/dziennik/grupa z podziałem",
  "Nazwa zajęć",
];
const overview = (absent = [], merges = []) => ({
  "Opis parametrów": [["Okres: 28.09.2026 (pon.) - 04.10.2026 (niedz.)"]],
  "Dane nieobecności oddziałów": [ABSENT_HEAD, ...absent],
  "Dane zastępstwa": [
    [
      "Data",
      "Numer lekcji",
      "Oddział/dziennik/grupa/miejsce dyżuru z podziałem",
      "Zastępstwo",
      "Skutek nieobecności",
    ],
    ...merges,
  ],
});
const paidSub = [
  "28.09.2026",
  "2",
  "Kowalska Anna",
  "1TFH",
  "Biologia",
  "12",
  "Skarupa Agnieszka",
  "",
  "Dodatkowo płatne",
];
const withOverview = (ov, ...rows) =>
  schoolRules({ Oddziały: [HEAD, ...rows] }, undefined, plan, ov).map(
    (m) => m.text,
  );

test("Class away on a trip: no merge, the hour is to be counted", () => {
  assert.equal(identify(overview()), "overview");
  const trip = overview([
    [
      "46293",
      "08:50",
      "09:35",
      "2",
      "1",
      "Oddział",
      "3K",
      "3K|sprzedawca",
      "Obsługa klienta",
    ],
  ]);
  const out = withOverview(trip, paidSub);
  assert.equal(out.length, 1);
  assert.match(
    out[0],
    /lekcję z 3KS \(Obsługa klienta\), ale ten oddział jest nieobecny\. Zastępstwo powinno być „Godzina do zliczenia”, jest „Dodatkowo płatne”/,
  );
  assert.equal(withOverview(trip, paidSub.with(8, "Bezpłatne")).length, 1);
  assert.deepEqual(
    withOverview(trip, paidSub.with(8, "Godzina do zliczenia")),
    [],
  );
  // Nieobecna inna grupa tej klasy nie zwalnia zastępcy.
  const other = overview([
    [
      "46293",
      "08:50",
      "09:35",
      "2",
      "1",
      "Oddział",
      "3K",
      "3K|kucharz",
      "Technologia",
    ],
  ]);
  assert.match(
    withOverview(other, paidSub)[0],
    /złączenie powinno być „Bezpłatne”/,
  );
});

// Praktyki zawodowe 3TFA i 3TFB (16.11–11.12.2026): w poniedziałek na lekcji 3
// Skarupa uczy 3TFA, a Nowak 2A (ta może być na wycieczce).
const practicePlan = {
  classes: { f: "3TFA", a: "2A" },
  shorts: { classes: { f: "3TFA", a: "2A" }, rooms: { r12: "12" } },
  lessons: [
    {
      teacherNames: ["Agnieszka Skarupa"],
      day: 1,
      period: 3,
      classNames: ["3TFA"],
      groupNames: ["Cała klasa"],
      roomIds: ["r12"],
      roomNames: ["12"],
      subject: "Chemia",
    },
    {
      teacherNames: ["Jan Nowak"],
      day: 1,
      period: 3,
      classNames: ["2A"],
      groupNames: ["Cała klasa"],
      roomIds: ["r12"],
      roomNames: ["12"],
      subject: "Matematyka",
    },
  ],
};
const practiceSub = [
  "16.11.2026",
  "3",
  "Kowalska Anna",
  "1TFH",
  "Biologia",
  "14",
  "Skarupa Agnieszka",
  "",
  "Dodatkowo płatne",
];
const practiceRules = (ov, ...rows) =>
  schoolRules({ Oddziały: [HEAD, ...rows] }, undefined, practicePlan, ov).map(
    (m) => m.text,
  );

test("Class 3TFA/3TFB on work placement: the substitution is paid extra", () => {
  // Bez zbiorczego zestawienia praktyki i tak zwalniają zastępcę.
  assert.deepEqual(practiceRules(undefined, practiceSub), []);
  const counted = practiceRules(
    undefined,
    practiceSub.with(8, "Godzina do zliczenia"),
  );
  assert.equal(counted.length, 1);
  assert.match(
    counted[0],
    /lekcję z 3TFA \(Chemia\), a ta klasa jest na praktykach zawodowych \(16\.11–11\.12\.2026\)\. Zastępstwo powinno być „Dodatkowo płatne”, jest „Godzina do zliczenia”/,
  );
  assert.equal(
    practiceRules(undefined, practiceSub.with(8, "Bezpłatne")).length,
    1,
  );
  // Zestawienie też podaje 3TFA jako nieobecną — wynik ten sam.
  const absent3TFA = overview([
    ["46342", "10:00", "10:45", "3", "1", "Oddział", "3TFA", "3TFA", "Chemia"],
  ]);
  assert.deepEqual(practiceRules(absent3TFA, practiceSub), []);
  // Dwie grupy naraz: jedna płatna („Dodatkowo płatne”), druga bezpłatna.
  const second = practiceSub.with(3, "1TFH|gr2").with(8, "Bezpłatne");
  assert.deepEqual(practiceRules(undefined, practiceSub, second), []);
  assert.match(
    practiceRules(
      undefined,
      practiceSub.with(8, "Godzina do zliczenia"),
      second,
    )[0],
    /praktykach zawodowych .* powinno być „Dodatkowo płatne”, jest „Godzina do zliczenia”/,
  );
});

test("Work placement applies only to its classes and dates", () => {
  // Przed praktykami i po nich 3TFA jest w szkole — to złączenie grup.
  for (const day of ["09.11.2026", "14.12.2026"])
    assert.match(
      practiceRules(undefined, practiceSub.with(0, day))[0],
      /złączenie powinno być „Bezpłatne”, jest „Dodatkowo płatne”/,
    );
  // W okresie praktyk wycieczka innej klasy: nadal „Godzina do zliczenia”.
  const trip = overview([
    ["46342", "10:00", "10:45", "3", "1", "Oddział", "2A", "2A", "Matematyka"],
  ]);
  const nowak = practiceSub.with(6, "Nowak Jan");
  const out = practiceRules(trip, nowak);
  assert.equal(out.length, 1);
  assert.match(
    out[0],
    /lekcję z 2A \(Matematyka\), ale ten oddział jest nieobecny\. Zastępstwo powinno być „Godzina do zliczenia”, jest „Dodatkowo płatne”/,
  );
  assert.deepEqual(
    practiceRules(trip, nowak.with(8, "Godzina do zliczenia")),
    [],
  );
});

test("Unassigned lesson of a class on work placement is not a gap", () => {
  const row = (date, cls) => [
    date,
    "3",
    "Skarupa Agnieszka",
    cls,
    "Chemia",
    "12",
    "Zastępstwo",
    "",
    "-",
  ];
  const s = summarize({
    Oddziały: [
      HEAD,
      row("16.11.2026", "3TFB"),
      row("16.11.2026", "3TFA|gr1"),
      row("14.12.2026", "3TFA"),
      row("16.11.2026", "3TFC"),
    ],
  });
  assert.equal(s.unassignedAway, 2);
  assert.equal(s.unassigned, 2);
});

test("Merge recorded only in the diary is still checked", () => {
  const sub = [
    "28.09.2026",
    "2",
    "Kowalska Anna",
    "2A",
    "Matematyka",
    "12",
    "Nowicka Ewa",
    "",
    "Dodatkowo płatne",
  ];
  assert.deepEqual(withOverview(overview(), sub), []);
  const out = withOverview(
    overview([], [["46293", "2", "2A", "Nowicka Ewa [NE]", "Złączenie grup"]]),
    sub,
  );
  assert.equal(out.length, 1);
  assert.match(
    out[0],
    /ma złączenie grup \(według dziennika\) — złączenie powinno być „Bezpłatne”/,
  );
});

test("Only the substitutions file is required", async () => {
  const subs = (await readWorkbook(published, DOMParser)).sheets;
  const { summary, messages } = review({ subs });
  assert.equal(summary.transfers, null);
  assert.equal(summary.classAbsences, null);
  assert.deepEqual(
    messages.filter((m) => m.level !== "info"),
    [],
  );
  assert.ok(messages.some((m) => m.text.startsWith("Bez pliku przeniesień")));
  assert.ok(
    messages.some((m) => m.text.startsWith("Bez zbiorczego zestawienia")),
  );
  const withOv = review({ subs, overview: overview() });
  assert.equal(withOv.summary.classAbsences, 0);
});

test("Combined overview keeps no absence reasons and no diary names", () => {
  const raw = {
    ...overview([
      [
        "46293",
        "08:50",
        "09:35",
        "2",
        "1",
        "Oddział",
        "3K",
        "3K|sprzedawca",
        "Obsługa klienta",
      ],
    ]),
    "Dane nieobecności": [
      [
        "Data",
        "Oddział/dziennik/grupa/miejsce dyżuru",
        "Prowadzący",
        "Powód nieobecności",
      ],
      [
        "46293",
        "IN - Nazwisko Imie [1A]",
        "Kowalska Anna",
        "Zwolnienie lekarskie",
      ],
    ],
    "Dane zastępstwa": [
      [
        "Data",
        "Numer lekcji",
        "Oddział/dziennik/grupa/miejsce dyżuru z podziałem",
        "Prowadzący",
        "Zastępstwo",
        "Powód nieobecności",
        "Skutek nieobecności",
      ],
      [
        "46293",
        "2",
        "2A",
        "Kowalska Anna",
        "Nowicka Ewa [NE]",
        "Zwolnienie lekarskie",
        "Złączenie grup",
      ],
    ],
    "Raport nieobecności": [["Powód nieobecności", "Zwolnienie lekarskie"]],
  };
  const reduced = reduceOverview(raw);
  const text = JSON.stringify(reduced);
  for (const secret of ["Zwolnienie", "Powód", "Nazwisko", "Kowalska"])
    assert.ok(!text.includes(secret), secret);
  assert.deepEqual(Object.keys(reduced).sort(), [
    "Dane nieobecności oddziałów",
    "Dane zastępstwa",
    "Opis parametrów",
    "Różne powody nieobecności",
  ]);
  const sub = [
    "28.09.2026",
    "2",
    "Kowalska Anna",
    "2A",
    "Matematyka",
    "12",
    "Nowicka Ewa",
    "",
    "Dodatkowo płatne",
  ];
  assert.match(withOverview(reduced, sub)[0], /według dziennika/);
  assert.equal(periodOf(reduced).from, "2026-09-28");
});

test("Librarians always teach library lessons, free of charge", () => {
  const lib = [
    "29.09.2026",
    "5",
    "Kowalska Anna",
    "2A",
    "Zajęcia biblioteczne",
    "bib",
    "Zając Ewa",
    "",
    "Bezpłatne",
  ];
  assert.deepEqual(rules(lib), []);
  const subject = rules(lib.with(4, "Matematyka"));
  assert.equal(subject.length, 1);
  assert.match(
    subject[0],
    /Zając Ewa powinna mieć zajęcia biblioteczne, w eksporcie jest „Matematyka”/,
  );
  const both = rules(lib.with(4, "Matematyka").with(8, "Dodatkowo płatne"));
  assert.equal(both.length, 2);
  assert.match(
    both[1],
    /forma płatności „Dodatkowo płatne”, powinno być „Bezpłatne”/,
  );
});

test("Two groups at once: exactly one paid, the other free", () => {
  // Nowicka nie ma lekcji w planie; dostaje dwie grupy 2K na tej samej lekcji.
  const g = (group, pay) => [
    "28.09.2026",
    "2",
    "Kowalska Anna",
    `2K|${group}`,
    "Język angielski",
    "43",
    "Nowicka Ewa",
    "",
    pay,
  ];
  assert.deepEqual(
    rules(g("gr1", "Dodatkowo płatne"), g("gr2", "Bezpłatne")),
    [],
  );
  assert.deepEqual(
    rules(g("gr1", "Bezpłatne"), g("gr2", "Dodatkowo płatne")),
    [],
  );
  const paid = rules(
    g("gr1", "Dodatkowo płatne"),
    g("gr2", "Dodatkowo płatne"),
  );
  assert.equal(paid.length, 1);
  assert.match(
    paid[0],
    /Nowicka Ewa ma jednocześnie 2 zastępstwa .*Płatna może być tylko jedna grupa/,
  );
  const free = rules(g("gr1", "Bezpłatne"), g("gr2", "Bezpłatne"));
  assert.equal(free.length, 1);
  assert.match(free[0], /Żadna grupa nie jest płatna/);
  // Złączenie zapisane w dzienniku przy obu grupach nie zmienia oceny pary.
  const ov = overview(
    [],
    [
      ["46293", "2", "2K|gr1", "Nowicka Ewa [NE]", "Złączenie grup"],
      ["46293", "2", "2K|gr2", "Nowicka Ewa [NE]", "Złączenie grup"],
    ],
  );
  assert.deepEqual(
    withOverview(ov, g("gr1", "Dodatkowo płatne"), g("gr2", "Bezpłatne")),
    [],
  );
});

test("Own lesson at that hour: an extra substitution is never paid", () => {
  const out = rules([
    "28.09.2026",
    "2",
    "Kowalska Anna",
    "3K|kucharz",
    "Technologia",
    "41",
    "Skarupa Agnieszka",
    "",
    "Dodatkowo płatne",
  ]);
  assert.equal(out.length, 1);
  assert.match(
    out[0],
    /prowadzi wtedy grupę sprzedawca .* powinno być „Bezpłatne”, jest „Dodatkowo płatne”/,
  );
});

test("Different absence reasons on one day are flagged without the reasons", () => {
  const raw = {
    ...overview(),
    "Dane nieobecności": [
      ["Data", "Numer lekcji", "Prowadzący", "Powód nieobecności"],
      ["46293", "1", "Kowalska Anna [KA]", "Powód A"],
      ["46293", "2", "Kowalska Anna [KA]", "Powód A"],
      ["46293", "1", "Nowak Jan [NJ]", "Powód A"],
      ["46294", "1", "Kowalska Anna [KA]", "Powód A"],
    ],
    "Dane zastępstwa": [
      [
        "Data",
        "Numer lekcji",
        "Oddział/dziennik/grupa/miejsce dyżuru z podziałem",
        "Prowadzący",
        "Zastępstwo",
        "Powód nieobecności",
        "Skutek nieobecności",
      ],
      [
        "46293",
        "3",
        "2A",
        "Kowalska Anna [KA]",
        "Nowicka Ewa [NE]",
        "Powód B",
        "Zastępstwo",
      ],
      [
        "46294",
        "2",
        "2A",
        "Kowalska Anna [KA]",
        "Nowicka Ewa [NE]",
        "Powód A",
        "Zastępstwo",
      ],
    ],
  };
  const reduced = reduceOverview(raw);
  assert.ok(!JSON.stringify(reduced).includes("Powód A"));
  assert.ok(!JSON.stringify(reduced).includes("Powód B"));
  const out = withOverview(reduced);
  assert.deepEqual(out, [
    "28.09.2026 — Kowalska Anna: różne powody nieobecności tego dnia.",
  ]);
});

test("Empty transfers export (no „Oddziały” sheet) is recognised and passes", () => {
  const empty = {
    "Opis parametrów": [
      ["Rok szkolny: 2026/2027"],
      ["Okres: 05.10.2026 (pon.) - 05.10.2026 (pon.)"],
      [""],
      ["Brak informacji o przeniesieniach"],
    ],
  };
  assert.equal(identify(empty), "transfers");
  const subs = {
    "Opis parametrów": [["Okres: 05.10.2026 (pon.) - 05.10.2026 (pon.)"]],
    Oddziały: [HEAD],
  };
  const { summary, messages } = review({ subs, moves: empty });
  assert.equal(summary.transfers, 0);
  assert.deepEqual(
    messages.filter((m) => m.level !== "info"),
    [],
  );
  // Sam „Opis parametrów” bez tej frazy to nadal nie jest eksport.
  assert.equal(
    identify({ "Opis parametrów": [["Okres: 05.10.2026 - 05.10.2026"]] }),
    null,
  );
});

test("Names: double surname, one part or a typo still find the teacher", () => {
  const names = [
    "Eleonora Smirnow-Zechman",
    "Anna Filipek",
    "Wojciech Biczysko",
    "Krystyna Dalach",
    "Sławomir Dalach",
    "ks. Paweł Stypa",
  ];
  const g = (n) => guessPerson(n, names);
  assert.equal(g("Smirnow Eleonora"), "Eleonora Smirnow-Zechman");
  assert.equal(g("Zechman Eleonora"), "Eleonora Smirnow-Zechman");
  assert.equal(g("Biczyskp Wojciech"), "Wojciech Biczysko");
  assert.equal(g("Dalach Sławomir"), "Sławomir Dalach");
  assert.equal(g("Stypa Paweł"), "ks. Paweł Stypa");
  // Inna osoba o podobnym nazwisku i innym imieniu — nie zgadujemy.
  assert.equal(g("Filipiak Wiesław"), null);
  assert.equal(g("Kowalska Anna"), null);
  assert.equal(g("Uczniowie zwolnieni do domu"), null);
  assert.equal(g("Zastępstwo"), null);
  // Literówka w nazwisku zastępcy nie wyłącza kontroli złączenia.
  const out = rules([
    "28.09.2026",
    "2",
    "Kowalska Anna",
    "3K|kucharz",
    "Technologia",
    "41",
    "Skarpa Agnieszka",
    "",
    "Dodatkowo płatne",
  ]);
  assert.equal(out.length, 1);
  assert.match(out[0], /prowadzi wtedy grupę sprzedawca/);
  // Bibliotekarka z literówką to nadal bibliotekarka.
  assert.equal(
    rules([
      "29.09.2026",
      "5",
      "Kowalska Anna",
      "2A",
      "Matematyka",
      "bib",
      "Zajac Ewa",
      "",
      "Bezpłatne",
    ]).length,
    1,
  );
});

test("Substitutions without an assigned teacher are skipped, not published", () => {
  const row = (who, pay = "-") => [
    "05.10.2026",
    "3, 9:40-10:25",
    "Kowalska Anna",
    "2A",
    "Matematyka",
    "12",
    who,
    "",
    pay,
  ];
  const subs = {
    "Opis parametrów": [["Okres: 05.10.2026 (pon.) - 05.10.2026 (pon.)"]],
    Oddziały: [
      HEAD,
      row("Zastępstwo"),
      row(""),
      row("Nowicka Ewa", "Bezpłatne"),
    ],
  };
  const { summary, messages } = review({ subs });
  assert.equal(summary.substitutions, 1);
  assert.equal(summary.unassigned, 2);
  assert.deepEqual(
    messages.filter((m) => m.level === "error"),
    [],
  );
  const info = messages.find((m) => m.text.startsWith("Pominięto"));
  assert.match(info.text, /^Pominięto 2 zastępstwa bez przypisanego zastępcy/);
  // Lista pominiętych: dzień, lekcja, oddział, przedmiot i nieobecny nauczyciel.
  assert.match(
    info.text,
    /: 05\.10\.2026, lekcja 3, 2A \(Matematyka\), za: Kowalska Anna; 05\.10\.2026, lekcja 3, 2A \(Matematyka\), za: Kowalska Anna\.$/,
  );
});

test("Substitution without a teacher is not reported when the class is away", () => {
  // Wycieczka: oddział nieobecny, nauczyciel chory — dziennik zostawia
  // „Zastępstwo” bez nazwiska, ale nie ma czego zastępować.
  const row = (day, lesson, cls, who = "Zastępstwo") => [
    day,
    `${lesson}, 9:40-10:25`,
    "Kowalska Anna",
    cls,
    "Matematyka",
    "12",
    who,
    "",
    "-",
  ];
  const subs = {
    "Opis parametrów": [["Okres: 28.09.2026 (pon.) - 04.10.2026 (niedz.)"]],
    Oddziały: [
      HEAD,
      row("28.09.2026", 3, "2A"), // 2A na wycieczce
      row("28.09.2026", 4, "2A"), // lekcja 4 — 2A już wróciła
      row("28.09.2026", 3, "3B|gr2"), // grupa, która nie wyszła
      row("28.09.2026", 3, "1C|gr1"), // grupa, która wyszła
    ],
  };
  const away = (cls, lesson) => [
    "46293",
    "09:40",
    "10:25",
    String(lesson),
    "1",
    "Oddział",
    cls.split("|")[0],
    cls,
    "Matematyka",
  ];
  const ov = overview([away("2A", 3), away("3B|gr1", 3), away("1C", 3)]);
  const { summary, messages } = review({ subs, overview: ov });
  assert.equal(summary.unassigned, 2);
  assert.equal(summary.unassignedAway, 2);
  const info = messages.find((m) => m.text.startsWith("Pominięto"));
  assert.match(info.text, /^Pominięto 2 zastępstwa bez przypisanego/);
  assert.ok(!info.text.includes("lekcja 3, 2A"));
  assert.ok(!info.text.includes("1C|gr1"));
  assert.match(info.text, /lekcja 4, 2A/);
  assert.match(info.text, /lekcja 3, 3B\|gr2/);
  // Bez zestawienia kontrola nie wie o wycieczkach — pokazuje wszystko.
  const without = review({ subs });
  assert.equal(without.summary.unassigned, 4);
  assert.equal(without.summary.unassignedAway, 0);
  // Gdy wszystkie puste zastępstwa wypadają na wycieczkę, komunikatu nie ma.
  const trip = review({
    subs: { ...subs, Oddziały: [HEAD, row("28.09.2026", 3, "2A")] },
    overview: overview([away("2A", 3)]),
  });
  assert.equal(trip.summary.unassigned, 0);
  assert.ok(!trip.messages.some((m) => m.text.startsWith("Pominięto")));
});

test("Substitution without a teacher is not reported when a transfer takes the lesson", () => {
  // Dziennik zostawia puste „Zastępstwo”, bo na tę godzinę przeniesiono
  // do oddziału inną lekcję (np. zajęcia z wychowawcą) — nie ma czego zastępować.
  const row = (day, lesson, cls) => [
    day,
    `${lesson}, 9:40-10:25`,
    "Kowalska Anna",
    cls,
    "Matematyka",
    "12",
    "Zastępstwo",
    "",
    "-",
  ];
  const subs = {
    "Opis parametrów": [["Okres: 28.09.2026 (pon.) - 04.10.2026 (niedz.)"]],
    Oddziały: [
      HEAD,
      row("28.09.2026", 3, "2A"), // na lekcję 3 przeniesiono lekcję 2A
      row("28.09.2026", 4, "2A"), // lekcja 4 — bez przeniesienia
      row("28.09.2026", 3, "3B|gr1"), // przeniesienie dotyczy tylko gr2
      row("28.09.2026", 3, "1C|gr1"), // przeniesienie całej klasy
    ],
  };
  const move = (cls, to) => [
    "28.09.2026, 2, 08:50-09:35, sala: 12",
    `28.09.2026, ${to}, 09:40-10:25, sala: 12`,
    "Nowak Jan",
    cls,
    "Zajęcia z wychowawcą",
  ];
  const moves = {
    "Opis parametrów": [["Okres: 28.09.2026 (pon.) - 04.10.2026 (niedz.)"]],
    Oddziały: [
      [
        "Przeniesiono z",
        "Przeniesiono na",
        "Nauczyciel/wakat",
        "Oddział",
        "Przedmiot",
      ],
      move("2A", 3),
      move("3B|gr2", 3),
      move("1C", 3),
    ],
  };
  const { summary, messages } = review({ subs, moves });
  assert.equal(summary.unassigned, 2);
  assert.equal(summary.unassignedMoved, 2);
  const info = messages.find((m) => m.text.startsWith("Pominięto"));
  assert.match(info.text, /^Pominięto 2 zastępstwa bez przypisanego/);
  assert.ok(!info.text.includes("lekcja 3, 2A"));
  assert.ok(!info.text.includes("1C|gr1"));
  assert.match(info.text, /lekcja 4, 2A/);
  assert.match(info.text, /lekcja 3, 3B\|gr1/);
  // Bez pliku przeniesień kontrola o nich nie wie — pokazuje wszystko.
  assert.equal(review({ subs }).summary.unassigned, 4);
});

test("Substitution with a transfer of the same lesson is not a merge", () => {
  // Skarupa przejmuje 1TFH (za Kowalską) i przenosi tę lekcję z 9. na 2.
  const sub = [
    "28.09.2026",
    "2",
    "Kowalska Anna",
    "1TFH",
    "Biologia",
    "12",
    "Skarupa Agnieszka",
    "",
    "Dodatkowo płatne",
  ];
  const sameLesson = [
    "28.09.2026, 9, 14:55-15:40, sala: 12",
    "28.09.2026, 2, 08:50-09:35, sala: 12",
    "Skarupa Agnieszka",
    "1TFH",
    "Biologia",
  ];
  // Lekcja 2 Skarupy z 3K przeniesiona gdzie indziej — zostaje tylko przejęta 1TFH.
  const ownAway = [
    "28.09.2026, 2, 08:50-09:35, sala: 41",
    "28.09.2026, 7, 13:15-14:00, sala: 41",
    "Skarupa Agnieszka",
    "3K|sprzedawca",
    "Obsługa klienta",
  ];
  assert.deepEqual(withMoves([sameLesson, ownAway], sub), []);
  // Na tę godzinę przychodzi inna grupa — to nadal złączenie.
  const otherGroup = sameLesson.with(3, "1TFH|gr2");
  assert.match(
    withMoves([otherGroup, ownAway], sub.with(3, "1TFH|gr1"))[0],
    /złączenie powinno być „Bezpłatne”/,
  );
});

test("Messages such as a free period for students are not a person", () => {
  const free = (code) => [
    "28.09.2026",
    "4",
    "Kowalska Anna",
    code,
    "Biologia",
    "",
    "Okienko dla uczniów",
    "",
    "-",
  ];
  assert.deepEqual(rules(free("1TFH"), free("2A"), free("3K|kucharz")), []);
});

test("Workbooks saved with prefixed XML (openpyxl) read the same", async () => {
  // privacy_xlsx.py zapisuje <s:si>, <s:t> — czytnik strony musi to rozumieć.
  const tainted = await withDiary("TEST STUDENT DIARY");
  const file = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), "upd-")),
    "x.xlsx",
  );
  fs.writeFileSync(file, tainted);
  execFileSync(process.env.PYTHON || "python3", [
    "scripts/privacy_xlsx.py",
    "--sanitize",
    file,
  ]);
  const python = fs.readFileSync(file);
  const text = (await readZip(python))
    .map((f) => new TextDecoder().decode(f.bytes))
    .join("");
  assert.match(text, /<s:row\b/);
  const viaPython = (await readWorkbook(python, DOMParser)).sheets;
  const viaPage = (await sanitize(tainted, dom)).sheets;
  assert.deepEqual(viaPython, viaPage);
  assert.ok(viaPython["Oddziały"][0].includes("Zastępca"));
});
