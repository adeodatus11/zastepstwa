// Kontrole paczki przed publikacją — to, co dotąd sprawdzał człowiek:
// struktura plików, okres, co znika i co się zmienia względem opublikowanej
// paczki, oraz reguły szkoły dla złączeń grup i zajęć bibliotecznych.
// Zbiorcze zestawienie zmian (opcjonalne) dokłada nieobecności oddziałów
// (wycieczki) i złączenia grup zapisane wprost w dzienniku. Zawiera powody
// nieobecności nauczycieli, więc służy tylko do kontroli i nie jest wysyłane.
import { isIndividual } from "./sanitize.mjs";

const SUBS = [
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
const MOVES = [
  "Przeniesiono z",
  "Przeniesiono na",
  "Nauczyciel/wakat",
  "Oddział",
  "Przedmiot",
];
const clean = (v) => String(v ?? "").trim();
const lower = (v) => clean(v).toLocaleLowerCase("pl");

/** Wiersze arkusza jako obiekty {nagłówek: wartość}. */
export function table(sheets, name) {
  const [head = [], ...body] = sheets?.[name] ?? [];
  const keys = head.map(clean);
  return body
    .filter((r) => r.some((v) => clean(v)))
    .map((r) => Object.fromEntries(keys.map((k, i) => [k, clean(r[i])])));
}

/**
 * Pusty eksport: dziennik pomija wtedy arkusz „Oddziały” i pisze w „Opisie
 * parametrów” „Brak informacji o przeniesieniach” (albo „…o zastępstwach”).
 * Zwraca rodzaj pliku albo null.
 */
export function emptyExport(sheets) {
  if (sheets["Oddziały"]) return null;
  const all = lower((sheets["Opis parametrów"] ?? []).flat().join(" "));
  if (all.includes("brak informacji o przeniesieniach")) return "transfers";
  if (all.includes("brak informacji o zastępstwach")) return "substitutions";
  return null;
}

/** Który to plik: po zawartości, nie po nazwie. */
export function identify(sheets) {
  const head = (sheets["Oddziały"]?.[0] ?? []).map(clean);
  if (head.includes("Przeniesiono z")) return "transfers";
  if (head.includes("Zastępca")) return "substitutions";
  const empty = emptyExport(sheets);
  if (empty) return empty;
  if (sheets[ABSENT] || sheets["Dane zastępstwa"]) return "overview";
  return null;
}

const iso = (d) => d.split(".").reverse().join("-");
/** Okres z arkusza „Opis parametrów”: {from, to} w ISO albo null. */
export function periodOf(sheets) {
  const all = (sheets["Opis parametrów"] ?? []).flat().map(clean).join(" ");
  const dates = all.match(/\d{2}\.\d{2}\.\d{4}/g);
  return dates?.length === 2
    ? { from: iso(dates[0]), to: iso(dates[1]) }
    : null;
}

const ABSENT = "Dane nieobecności oddziałów";
const ABSENT_COLS = [
  "Data",
  "Numer lekcji",
  "Oddział/dziennik/grupa z podziałem",
  "Nazwa zajęć",
];
const plDate = (isoDate) => isoDate.split("-").reverse().join(".");
const period = (lekcja) => Number(/^\d+/.exec(clean(lekcja))?.[0]);
const rowDate = (dzien) =>
  /^\d{2}\.\d{2}\.\d{4}$/.test(clean(dzien)) ? iso(clean(dzien)) : "";
/** Data z komórki zestawienia: liczba seryjna Excela albo dd.mm.rrrr. */
const cellDate = (v) => {
  const t = clean(v);
  if (/^\d+(\.\d+)?$/.test(t))
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(t)) * 864e5)
      .toISOString()
      .slice(0, 10);
  return (
    rowDate(t.slice(0, 10)) ||
    (/^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : "")
  );
};
const moveDate = (v) =>
  /^(\d{2}\.\d{2}\.\d{4}),\s*(\d+).*?sala:\s*(\S+)/.exec(clean(v));

/** Klucz osoby jak w generatorach: bez kolejności słów, znaków diakrytycznych i tytułów. */
const TITLES = new Set(["ks", "ksiadz", "dr", "mgr", "inz", "prof", "hab"]);
export function personKey(v) {
  const t = clean(v)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/ł/g, "l");
  return (t.match(/[a-z0-9]+/g) ?? [])
    .filter((x) => !TITLES.has(x))
    .sort()
    .join(" ");
}

/**
 * Dopasowanie przybliżone nazwiska z eksportu do osoby z planu — ta sama reguła
 * co guessPerson w schedule-changes.js: podwójne nazwisko (wystarczy jeden
 * człon) albo literówka. Plan podaje „Imię Nazwisko”, samo imię nie wystarcza.
 */
const tokens = (v) =>
  personKey(clean(v).replace(/\[[^\]]*\]/g, ""))
    ? clean(v)
        .replace(/\[[^\]]*\]/g, "")
        .normalize("NFKD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/ł/g, "l")
        .match(/[a-z0-9]+/g)
        .filter((x) => !TITLES.has(x))
    : [];
function editDistance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        prev + (a[i - 1] !== b[j - 1]),
      );
      prev = cur;
    }
  }
  return row[b.length];
}
const close = (a, b) => {
  const n = Math.min(a.length, b.length),
    d = editDistance(a, b);
  return a === b || (n >= 4 && d <= 1) || (n >= 7 && d <= 2);
};
const NOT_A_PERSON = /^(uczniowie|zastępstwo|okienko|bez |zajęcia|-)/i;
export function guessPerson(raw, names) {
  if (!clean(raw) || NOT_A_PERSON.test(clean(raw))) return null;
  const query = tokens(raw);
  let best = null,
    bestScore = 0;
  for (const name of names) {
    const [first = "", ...rest] = tokens(name);
    const last = rest.length ? rest : [first];
    let score = 0;
    for (const t of query)
      score += last.includes(t)
        ? 1
        : last.some((p) => close(t, p))
          ? 0.7
          : rest.length && close(t, first)
            ? 0.5
            : -0.5;
    if (score >= 1 && score > bestScore) [best, bestScore] = [name, score];
  }
  return best;
}

export const isMessage = (v) => {
  const s = lower(v);
  return (
    !s ||
    s === "-" ||
    s === "zastępstwo" ||
    s.startsWith("uczniowie ") ||
    s.startsWith("okienko") ||
    s.startsWith("bez konsekwencji") ||
    s.includes("złączenie grup")
  );
};
/** Zastępca jeszcze nieprzypisany: „Zastępstwo” bez nazwiska albo pusto. Nie publikujemy. */
export const unassigned = (r) =>
  !clean(r["Zastępca"]) || lower(r["Zastępca"]) === "zastępstwo";
const isPE = (v) => lower(v).includes("wychowanie fizyczne");
/** Zawsze zajęcia biblioteczne i zawsze „Bezpłatne” (jak w planie: „Imię Nazwisko”). */
const LIBRARIANS = ["Barbara Wrzeszcz", "Ewa Zając"];
/**
 * Praktyki zawodowe: klasy są wtedy u pracodawcy, w szkole nie mają lekcji.
 * Zastępca, który miał według planu lekcję z taką klasą, jest wolny, ale jego
 * zastępstwo ma być „Dodatkowo płatne” — nie „Godzina do zliczenia”, jak przy
 * wycieczce innej klasy (decyzja użytkownika z 02.12.2026). Okres według
 * kalendarza szkoły („Praktyki zawodowe - klasy 3 technikum”).
 */
export const PRACTICE = [
  { from: "2026-11-16", to: "2026-12-11", classes: ["3TFA", "3TFB"] },
];
/** Oddział (kod z eksportu albo nazwa z planu) jest danego dnia na praktykach. */
export const onPractice = (date, code) =>
  PRACTICE.find(
    (p) => date >= p.from && date <= p.to && p.classes.includes(clean(code)),
  ) ?? null;
const practiceSpan = (p) => `${plDate(p.from).slice(0, 5)}–${plDate(p.to)}`;
const where = (r) =>
  `${r["Dzień"]}, lekcja ${period(r["Lekcja"])}, ${r["Oddział"]} (${r["Przedmiot"]})`;

function structure(kind, sheets) {
  const out = [];
  const need = kind === "substitutions" ? SUBS : MOVES;
  const head = (sheets["Oddziały"]?.[0] ?? []).map(clean);
  const missing =
    emptyExport(sheets) === kind ? [] : need.filter((c) => !head.includes(c));
  if (missing.length)
    out.push({
      level: "error",
      group: "Plik",
      text: `Brak kolumn w arkuszu „Oddziały”: ${missing.join(", ")}.`,
    });
  if (!periodOf(sheets))
    out.push({
      level: "error",
      group: "Plik",
      text: "Nie da się odczytać okresu z arkusza „Opis parametrów”.",
    });
  if (missing.length) return out;
  table(sheets, "Oddziały").forEach((r, i) => {
    const line = `wiersz ${i + 2}`;
    if (kind === "substitutions") {
      if (!rowDate(r["Dzień"]) || !period(r["Lekcja"]) || !r["Oddział"])
        out.push({
          level: "error",
          group: "Plik",
          text: `Niekompletne zastępstwo (${line}): brak daty, lekcji albo oddziału.`,
        });
    } else if (
      !moveDate(r["Przeniesiono z"]) ||
      !moveDate(r["Przeniesiono na"]) ||
      !r["Oddział"]
    )
      out.push({
        level: "error",
        group: "Plik",
        text: `Nieczytelne przeniesienie (${line}).`,
      });
  });
  return out;
}

/** Liczby do podsumowania. */
export function summarize(subs, moves, overview) {
  const rows = table(subs, "Oddziały");
  const other = table(subs, "Dzienniki zajeć innych");
  const ind = (r) => r["Oddział"].split("|").some(isIndividual);
  const absent = overview ? absentLessons(overview) : new Map();
  const taken = moves ? movedInLessons(moves) : new Map();
  const open = rows.filter((r) => !ind(r) && unassigned(r));
  // Bez zastępcy, ale nie ma czego zastępować: oddział jest wtedy nieobecny
  // (wycieczka) albo na tę godzinę przeniesiono do niego inną lekcję.
  const away = open.filter((r) => classAwayRow(absent, r));
  const moved = open.filter(
    (r) => !classAwayRow(absent, r) && takenByTransfer(taken, r),
  );
  return {
    period: periodOf(subs),
    substitutions: rows.filter((r) => !ind(r) && !unassigned(r)).length,
    unassigned: open.length - away.length - moved.length,
    unassignedAway: away.length,
    unassignedMoved: moved.length,
    transfers: moves
      ? table(moves, "Oddziały").filter((r) => !ind(r)).length
      : null,
    classAbsences: overview ? table(overview, ABSENT).length : null,
    duties: table(subs, "Dyżury").length,
    other: other.filter((r) => !isIndividual(r["Dziennik zajęć innych"]))
      .length,
    individual:
      rows.filter(ind).length +
      other.filter((r) => isIndividual(r["Dziennik zajęć innych"])).length,
  };
}

const lessonKey = (r) =>
  [
    r["Dzień"],
    period(r["Lekcja"]),
    personKey(r["Nauczyciel/wakat"]),
    r["Oddział"],
  ].join("|");
const moveKey = (r) =>
  [r["Przeniesiono z"], personKey(r["Nauczyciel/wakat"]), r["Oddział"]].join(
    "|",
  );

/** Różnice względem opublikowanej paczki. */
function compare(subs, moves, published) {
  const out = [];
  const now = periodOf(subs),
    before = periodOf(published.subs);
  if (now && before && now.to < before.to)
    out.push({
      level: "warn",
      group: "Okres",
      text: `Nowa paczka kończy się ${plDate(now.to)}, a opublikowana ${plDate(before.to)}. Zastępstwa z dni po ${plDate(now.to)} znikną ze stron.`,
    });
  const inWindow = (r) =>
    now && rowDate(r["Dzień"]) >= now.from && rowDate(r["Dzień"]) <= now.to;
  // Nieprzypisane zastępstwa nie są publikowane, więc nie biorą udziału w porównaniu.
  const fresh = new Map(
    table(subs, "Oddziały")
      .filter((r) => !unassigned(r))
      .map((r) => [lessonKey(r), r]),
  );
  for (const r of table(published.subs, "Oddziały").filter(
    (r) => !unassigned(r),
  )) {
    const n = fresh.get(lessonKey(r));
    if (!n) {
      if (inWindow(r))
        out.push({
          level: "warn",
          group: "Zmiany",
          text: `Znika zastępstwo: ${where(r)}, było: ${r["Zastępca"]}.`,
        });
      continue;
    }
    const changed = ["Przedmiot", "Sala", "Zastępca", "Uwagi"].filter(
      (k) => r[k] !== n[k],
    );
    if (changed.length && lower(r["Uwagi"]).includes("złączenie grup"))
      out.push({
        level: "warn",
        group: "Ręczne poprawki",
        text: `${where(r)} — dziennik zapisał tę lekcję inaczej niż opublikowana poprawka: ${changed.map((k) => `${k.toLowerCase()} „${r[k]}” → „${n[k]}”`).join(", ")}.`,
      });
  }
  if (!moves) return out;
  const freshMoves = new Set(table(moves, "Oddziały").map(moveKey));
  for (const r of table(published.moves, "Oddziały")) {
    const target = moveDate(r["Przeniesiono na"]);
    if (
      !freshMoves.has(moveKey(r)) &&
      target &&
      iso(target[1]) >= (now?.from ?? "")
    )
      out.push({
        level: "warn",
        group: "Zmiany",
        text: `Znika przeniesienie ${r["Oddział"]} (${r["Przedmiot"]}): ${target[1]}, lekcja ${target[2]}. Sprawdź, czy zostało odwołane, czy wypadło z okresu eksportu.`,
      });
  }
  return out;
}

const MIXED = "Różne powody nieobecności";
const teacherName = (v) => clean(v).replace(/\s*\[[^\]]*\]\s*$/, "");

/**
 * Dni, w których nauczyciel ma nieobecności z różnymi powodami (lekcje i dyżury
 * z „Dane nieobecności” i „Dane zastępstwa”). Zwraca tylko datę i osobę —
 * same powody są porównywane tutaj i nigdzie nie zostają.
 */
function mixedReasons(sheets) {
  const seen = new Map();
  for (const name of ["Dane nieobecności", "Dane zastępstwa"]) {
    const [head = [], ...body] = sheets[name] ?? [];
    const col = (c) => head.map(clean).indexOf(c);
    const [d, t, why] = ["Data", "Prowadzący", "Powód nieobecności"].map(col);
    if (d < 0 || t < 0 || why < 0) continue;
    for (const r of body) {
      const date = cellDate(r[d]),
        who = teacherName(r[t]);
      if (!date || !who) continue;
      const k = `${date}|${who}`;
      seen.set(k, (seen.get(k) ?? new Set()).add(lower(r[why])));
    }
  }
  return [
    ["Data", "Nauczyciel"],
    ...[...seen]
      .filter(([, reasons]) => reasons.size > 1)
      .map(([k]) => k.split("|")),
  ];
}

/** Kolumny zestawienia, których potrzebuje kontrola; reszta jest odrzucana. */
const OVERVIEW_KEEP = {
  "Opis parametrów": null,
  [ABSENT]: ABSENT_COLS,
  "Dane zastępstwa": [
    "Data",
    "Numer lekcji",
    "Oddział/dziennik/grupa/miejsce dyżuru z podziałem",
    "Zastępstwo",
    "Skutek nieobecności",
  ],
};

/**
 * Zestawienie okrojone zaraz po odczycie: bez powodów nieobecności nauczycieli,
 * bez arkusza „Dane nieobecności” (tam bywają też nazwy dzienników uczniów)
 * i bez raportów. Z powodów zostaje jedynie informacja, że danego dnia
 * nauczyciel ma ich kilka różnych. Nic poza tym wynikiem nie jest przechowywane.
 */
export function reduceOverview(sheets) {
  const out = {};
  for (const [name, cols] of Object.entries(OVERVIEW_KEEP)) {
    const rows = sheets[name];
    if (!rows) continue;
    if (!cols) {
      out[name] = rows.map((r) =>
        r.map((v) => (/\d{2}\.\d{2}\.\d{4}/.test(v) ? v : "")),
      );
      continue;
    }
    const head = (rows[0] ?? []).map(clean);
    const idx = cols.map((c) => head.indexOf(c));
    out[name] = rows.map((r, y) =>
      idx.map((i, x) => (y === 0 ? cols[x] : i < 0 ? "" : clean(r[i]))),
    );
  }
  out[MIXED] = mixedReasons(sheets);
  return out;
}

/** Lekcje nieobecnych oddziałów (wycieczki): data|lekcja|oddział → grupy i zajęcia. */
function absentLessons(overview) {
  const absent = new Map();
  for (const r of table(overview, ABSENT)) {
    const [code, group = ""] = clean(
      r["Oddział/dziennik/grupa z podziałem"],
    ).split("|");
    const k = [cellDate(r["Data"]), period(r["Numer lekcji"]), code].join("|");
    absent.set(k, [
      ...(absent.get(k) ?? []),
      { group: lower(group), subject: lower(r["Nazwa zajęć"]) },
    ]);
  }
  return absent;
}

/**
 * Wiersz eksportu zastępstw dotyczy lekcji, której oddział (albo jego grupa)
 * jest wtedy nieobecny według zestawienia — np. wycieczka. Nie ma tam czego
 * zastępować, więc nieobecny nauczyciel bez zastępcy to nie jest usterka.
 */
export function classAwayRow(absent, r) {
  const [code, group = ""] = clean(r["Oddział"]).split("|");
  const date = rowDate(r["Dzień"]);
  if (!date || !code) return false;
  if (onPractice(date, code)) return true;
  return (absent.get([date, period(r["Lekcja"]), code].join("|")) ?? []).some(
    (a) =>
      !a.group ||
      (group ? a.group === lower(group) : a.subject === lower(r["Przedmiot"])),
  );
}

/**
 * Lekcje oddziałów zajęte przeniesieniem: data|lekcja|oddział → grupy, których
 * dotyczy przeniesienie na tę godzinę (pusta = cały oddział).
 */
function movedInLessons(moves) {
  const taken = new Map();
  for (const r of table(moves, "Oddziały")) {
    const to = moveDate(r["Przeniesiono na"]);
    if (!to) continue;
    const [code, group = ""] = clean(r["Oddział"]).split("|");
    if (isIndividual(code) || isIndividual(group)) continue;
    const k = [iso(to[1]), Number(to[2]), code].join("|");
    taken.set(k, [...(taken.get(k) ?? []), lower(group)]);
  }
  return taken;
}

/**
 * Na tę godzinę przeniesiono do tego oddziału (i grupy) inną lekcję, więc
 * lekcja z wiersza się nie odbywa — dziennik zostawia przy niej puste
 * „Zastępstwo”, ale nie ma czego zastępować.
 */
export function takenByTransfer(taken, r) {
  const [code, group = ""] = clean(r["Oddział"]).split("|");
  const date = rowDate(r["Dzień"]);
  if (!date || !code) return false;
  return (taken.get([date, period(r["Lekcja"]), code].join("|")) ?? []).some(
    (g) => !g || g === lower(group),
  );
}

/** Z zestawienia: lekcje nieobecnych oddziałów i złączenia grup z dziennika. */
export function overviewFacts(overview, who = personKey) {
  const absent = absentLessons(overview);
  const merges = new Set(
    table(overview, "Dane zastępstwa")
      .filter((r) => lower(r["Skutek nieobecności"]) === "złączenie grup")
      .map((r) =>
        [
          cellDate(r["Data"]),
          period(r["Numer lekcji"]),
          r["Oddział/dziennik/grupa/miejsce dyżuru z podziałem"],
          who(r["Zastępstwo"].replace(/\[[^\]]*\]/g, "")),
        ].join("|"),
      ),
  );
  return { absent, merges };
}

/**
 * Reguły szkoły: złączenie grup (sala i płatność) i zajęcia biblioteczne.
 * `rooms: false` pomija kontrole sal, a `onFree(wiersz)` dostaje zastępstwa osoby,
 * która nie ma wtedy żadnej lekcji w planie (kontrola płatności, /raport).
 * Uwagi o płatnościach mają też pola `rows` (wiersze eksportu) i `want` (forma).
 */
export function schoolRules(
  subs,
  moves,
  plan,
  overview,
  { rooms = true, onFree } = {},
) {
  const out = [];
  // Klucz osoby: dokładny, a gdy nikogo takiego nie ma w planie — zgadnięty.
  const planNames = [...new Set(plan.lessons.flatMap((l) => l.teacherNames))];
  const planKeys = new Set(planNames.map(personKey));
  const known = new Map();
  const who = (name) => {
    const k = personKey(name);
    if (planKeys.has(k)) return k;
    if (!known.has(k)) {
      const guess = guessPerson(name, planNames);
      known.set(k, guess ? personKey(guess) : k);
    }
    return known.get(k);
  };
  const facts = overview
    ? overviewFacts(overview, who)
    : { absent: new Map(), merges: new Set() };
  const rows = table(subs, "Oddziały");
  const shortOf = (dict, id) => clean(plan.shorts?.[dict]?.[id]);
  const roomCodes = (l) =>
    new Set(
      l.roomIds
        .flatMap((id, i) => [
          lower(shortOf("rooms", id)),
          lower(l.roomNames[i]),
          lower(l.roomNames[i]).split(/[\s(]/)[0],
        ])
        .filter(Boolean),
    );
  // Kody oddziału w eksporcie dla klasy z planu: nazwa i skrót.
  const codesOf = new Map(
    Object.entries(plan.classes).map(([id, name]) => [
      name,
      [name, shortOf("classes", id)].filter(Boolean),
    ]),
  );
  // Lekcja z planu z klasą na praktykach zawodowych — zwraca okres praktyk.
  const practiceOf = (l, date) => {
    const spans = l.classNames.map((c) =>
      (codesOf.get(c) ?? [c])
        .map((code) => onPractice(date, code))
        .find(Boolean),
    );
    return spans.length && spans.every(Boolean) ? spans[0] : null;
  };
  // Lekcja z planu odwołana, bo oddział jest nieobecny (np. wycieczka)
  // albo na praktykach zawodowych (wtedy nawet bez zbiorczego zestawienia).
  const classAway = (l, date, p) =>
    l.classNames.length > 0 &&
    l.classNames.every((c) =>
      (codesOf.get(c) ?? [c]).some(
        (code) =>
          onPractice(date, code) ||
          (facts.absent.get([date, p, code].join("|")) ?? []).some(
            (a) => !a.group || a.subject === lower(l.subject),
          ),
      ),
    );
  const classNames = (code) =>
    new Set(
      Object.entries(plan.classes)
        .filter(
          ([id, name]) => name === code || shortOf("classes", id) === code,
        )
        .map(([, name]) => name),
    );
  const slots = new Map();
  for (const l of plan.lessons)
    for (const name of l.teacherNames) {
      const k = [personKey(name), l.day, l.period].join("|");
      slots.set(k, [...(slots.get(k) ?? []), l]);
    }
  // Zastępca jest wolny, jeśli jego własna lekcja tego dnia też jest w eksporcie.
  const freed = new Set(
    rows.map((r) =>
      [who(r["Nauczyciel/wakat"]), r["Dzień"], period(r["Lekcja"])].join("|"),
    ),
  );
  const moved = new Map();
  for (const r of table(moves, "Oddziały")) {
    const a = moveDate(r["Przeniesiono z"]),
      b = moveDate(r["Przeniesiono na"]);
    if (a && b && a[1] === b[1] && a[2] === b[2])
      moved.set(
        [who(r["Nauczyciel/wakat"]), a[1], Number(a[2])].join("|"),
        lower(b[3]),
      );
  }
  // Przeniesienie na inny termin: lekcja z planu znika ze swojego miejsca
  // (nauczyciel jest wtedy wolny) i odbywa się w nowym (wtedy jest zajęty).
  const movedOut = new Map(),
    movedIn = new Map();
  const add = (map, k, v) => map.set(k, [...(map.get(k) ?? []), v]);
  for (const r of table(moves, "Oddziały")) {
    const a = moveDate(r["Przeniesiono z"]),
      b = moveDate(r["Przeniesiono na"]);
    if (!a || !b || (a[1] === b[1] && a[2] === b[2])) continue;
    const t = who(r["Nauczyciel/wakat"]),
      [code, group = ""] = r["Oddział"].split("|"),
      names = classNames(code);
    add(movedOut, [t, a[1], Number(a[2])].join("|"), names);
    add(movedIn, [t, b[1], Number(b[2])].join("|"), {
      movedIn: true,
      teacherNames: [],
      classNames: names.size ? [...names] : [code],
      groupNames: [group || "Cała klasa"],
      roomIds: [""],
      roomNames: [b[3]],
      subject: r["Przedmiot"],
    });
  }
  const scheduled = (slot, k) => [
    ...(slots.get(k) ?? []).filter(
      (l) =>
        !(movedOut.get(slot) ?? []).some((names) =>
          l.classNames.some((c) => names.has(c)),
        ),
    ),
    ...(movedIn.get(slot) ?? []),
  ];

  /**
   * Sala zajęta przez dwóch różnych nauczycieli na tej samej lekcji — dziennik
   * tego nie pilnuje. Plan dnia po przeniesieniach, zastępstwach i nieobecnych
   * oddziałach; sprawdzane są tylko lekcje, których dotyczy jakaś zmiana.
   * Jeden nauczyciel z kilkoma grupami (złączenie) w jednej sali jest w porządku.
   */
  function roomClashes() {
    const index = new Map(),
      ambiguous = new Set();
    for (const l of plan.lessons)
      l.roomIds.forEach((id, i) => {
        const name = lower(l.roomNames[i]);
        for (const c of [
          lower(shortOf("rooms", id)),
          name,
          name.split(/[\s(]/)[0],
        ])
          if (c && index.has(c) && index.get(c) !== id) ambiguous.add(c);
          else if (c) index.set(c, id);
      });
    const roomOf = (code) => {
      const c = lower(code);
      return !ambiguous.has(c) && index.get(c) ? index.get(c) : `?${c}`;
    };
    const roomLabel = (key) =>
      key.startsWith("?") ? key.slice(1) : shortOf("rooms", key) || key;
    const isInd = (r) => r["Oddział"].split("|").some(isIndividual);
    const transfers = table(moves, "Oddziały")
      .filter((r) => !isInd(r))
      .map((r) => ({
        r,
        a: moveDate(r["Przeniesiono z"]),
        b: moveDate(r["Przeniesiono na"]),
      }))
      .filter((m) => m.a && m.b);
    const subRows = rows.filter((r) => !isInd(r) && rowDate(r["Dzień"]));
    const touched = new Set([
      ...subRows.map((r) => `${rowDate(r["Dzień"])}|${period(r["Lekcja"])}`),
      ...transfers.flatMap(({ a, b }) => [
        `${iso(a[1])}|${Number(a[2])}`,
        `${iso(b[1])}|${Number(b[2])}`,
      ]),
    ]);
    // Lekcje nauczyciela t z danej klasy (albo w danej sali) w tym czasie.
    const mine = (occ, t, code, room) => {
      const names = classNames(code.split("|")[0]);
      const own = occ.filter((o) => o.teachers.has(t));
      const hit = own.filter(
        (o) => o.classNames.some((c) => names.has(c)) || o.room === room,
      );
      return hit.length ? hit : own.length === 1 ? own : [];
    };
    const out = [];
    // Poza okresem pliku zastępstw nie wiadomo, kto jest nieobecny.
    const span = periodOf(subs);
    for (const slot of [...touched].sort()) {
      const [date, ps] = slot.split("|"),
        p = Number(ps),
        pl = plDate(date);
      if (!span || date < span.from || date > span.to) continue;
      const day = new Date(date + "T12:00:00Z").getUTCDay();
      let occ = plan.lessons
        .filter(
          (l) => l.day === day && l.period === p && !classAway(l, date, p),
        )
        .flatMap((l) =>
          l.roomIds.map((id) => ({
            teachers: new Set(l.teacherNames.map(personKey)),
            who: l.teacherNames.join(", "),
            what: `${l.classNames.join("/")}${l.groupNames.join("/") === "Cała klasa" ? "" : ` ${l.groupNames.join("/")}`}, ${l.subject}`,
            classNames: l.classNames,
            room: id,
            changed: false,
          })),
        );
      for (const { r, a, b } of transfers) {
        const t = who(r["Nauczyciel/wakat"]);
        const from = a[1] === pl && Number(a[2]) === p,
          to = b[1] === pl && Number(b[2]) === p;
        if (from) {
          const gone = new Set(mine(occ, t, r["Oddział"], roomOf(a[3])));
          occ = occ.filter((o) => !gone.has(o));
        }
        if (to)
          occ.push({
            teachers: new Set([t]),
            who: r["Nauczyciel/wakat"],
            what: `${r["Oddział"]}, ${r["Przedmiot"]}, ${from ? "zmiana sali" : `przeniesienie z ${a[1]}, lekcja ${a[2]}`}`,
            classNames: [...classNames(r["Oddział"].split("|")[0])],
            room: roomOf(b[3]),
            changed: true,
          });
      }
      for (const r of subRows) {
        if (rowDate(r["Dzień"]) !== date || period(r["Lekcja"]) !== p) continue;
        const gone = new Set(
          mine(
            occ,
            who(r["Nauczyciel/wakat"]),
            r["Oddział"],
            roomOf(r["Sala"]),
          ),
        );
        occ = occ.filter((o) => !gone.has(o));
        // Odwołana albo jeszcze bez zastępcy (tej nie publikujemy) — sala wolna.
        const sub = r["Zastępca"];
        if (!clean(r["Sala"]) || isMessage(sub) || /^przeniesion/i.test(sub))
          continue;
        occ.push({
          teachers: new Set([who(sub)]),
          who: sub,
          what: `${r["Oddział"]}, ${r["Przedmiot"]}, zastępstwo`,
          classNames: [...classNames(r["Oddział"].split("|")[0])],
          room: roomOf(r["Sala"]),
          changed: true,
        });
      }
      const byRoom = new Map();
      for (const o of occ)
        byRoom.set(o.room, [...(byRoom.get(o.room) ?? []), o]);
      for (const [room, here] of byRoom) {
        const clash = here.some((x) =>
          here.some(
            (y) =>
              (x.changed || y.changed) &&
              ![...x.teachers].some((t) => y.teachers.has(t)),
          ),
        );
        if (clash)
          out.push({
            level: "warn",
            group: "Sala zajęta",
            text: `${pl}, lekcja ${p}, sala ${roomLabel(room)}: kilku nauczycieli naraz — ${[...new Set(here.map((o) => `${o.who} (${o.what})`))].join("; ")}. W jednej sali może być tylko jeden nauczyciel (złączenie grup u jednego nauczyciela jest w porządku).`,
          });
      }
    }
    return out;
  }
  // Zastępstwa jednej osoby na tej samej lekcji oceniamy razem (kilka grup naraz).
  const groups = new Map();
  for (const r of rows) {
    if (r["Oddział"].split("|").some(isIndividual)) continue;
    const pay = r["Forma płatności"],
      sub = r["Zastępca"],
      library = lower(r["Przedmiot"]).includes("biblioteczn");
    if (guessPerson(sub, LIBRARIANS)) {
      // Bibliotekarki zawsze prowadzą zajęcia biblioteczne, zawsze bezpłatnie.
      if (!library)
        out.push({
          level: "warn",
          group: "Zajęcia biblioteczne",
          text: `${where(r)}: ${sub} powinna mieć zajęcia biblioteczne, w eksporcie jest „${r["Przedmiot"]}”.`,
        });
      if (pay !== "Bezpłatne")
        out.push({
          level: "warn",
          group: "Zajęcia biblioteczne",
          text: `${where(r)}, zastępca ${sub}: forma płatności „${pay}”, powinno być „Bezpłatne”.`,
          rows: [r],
          want: "Bezpłatne",
        });
      continue;
    }
    if (library && pay !== "Bezpłatne")
      out.push({
        level: "warn",
        group: "Zajęcia biblioteczne",
        text: `${where(r)}, zastępca ${sub}: forma płatności „${pay}”, powinno być „Bezpłatne”.`,
        rows: [r],
        want: "Bezpłatne",
      });
    if (isMessage(sub) && !lower(r["Uwagi"]).includes("złączenie grup"))
      continue;
    if (!rowDate(r["Dzień"])) continue;
    const k = [who(sub), r["Dzień"], period(r["Lekcja"])].join("|");
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  for (const [slot, same] of groups) {
    const [r0] = same,
      sub = r0["Zastępca"],
      date = rowDate(r0["Dzień"]),
      p = period(r0["Lekcja"]);
    const day = new Date(date + "T12:00:00Z").getUTCDay();
    // Zastępstwo z przeniesieniem: zastępca przenosi na tę godzinę tę samą
    // lekcję (ten oddział i grupę), którą przejął — to jedna lekcja, nie złączenie.
    const sameLesson = (l) =>
      l.movedIn &&
      same.some((r) => {
        const [code, group = ""] = r["Oddział"].split("|");
        const names = classNames(code);
        return (
          l.classNames.some((c) => c === code || names.has(c)) &&
          lower(l.groupNames[0]) === lower(group || "Cała klasa")
        );
      });
    const planned = (
      freed.has(slot) ? [] : scheduled(slot, [who(sub), day, p].join("|"))
    ).filter((l) => !sameLesson(l));
    const busy = planned.filter((l) => !classAway(l, date, p));
    const away = planned.filter((l) => classAway(l, date, p));
    // Zastępca wolny, bo jego oddział jest nieobecny: wycieczka — „Godzina do
    // zliczenia”; wszystkie jego lekcje z klasami na praktykach — „Dodatkowo płatne”.
    const practice =
      away.length && away.every((l) => practiceOf(l, date))
        ? practiceOf(away[0], date)
        : null;
    const want = !away.length
      ? null
      : practice
        ? "Dodatkowo płatne"
        : "Godzina do zliczenia";
    const awayText = (lead) =>
      practice
        ? `${lead} ${away.flatMap((l) => l.classNames).join("/")} (${away.map((l) => l.subject).join("/")}), a ta klasa jest na praktykach zawodowych (${practiceSpan(practice)})`
        : `${lead} ${away.flatMap((l) => l.classNames).join("/")} (${away.map((l) => l.subject).join("/")}), ale ten oddział jest nieobecny`;
    const awayGroup = practice ? "Praktyki zawodowe" : "Oddział nieobecny";
    const isMarked = (r) =>
      lower(r["Uwagi"]).includes("złączenie grup") ||
      facts.merges.has([date, p, r["Oddział"], who(sub)].join("|"));
    const at = `${r0["Dzień"]}, lekcja ${p}`;
    const list = same.map((r) => `${r["Oddział"]} „${r["Forma płatności"]}”`);
    if (!busy.length && same.length > 1) {
      // Kilka grup naraz bez własnej lekcji: jedna płatna, reszta „Bezpłatne”.
      const charged = same.filter((r) => r["Forma płatności"] !== "Bezpłatne");
      if (charged.length !== 1)
        out.push({
          level: "warn",
          group: "Złączenie grup",
          text: `${at}: ${sub} ma jednocześnie ${same.length} zastępstwa (${list.join(", ")}). ${charged.length ? "Płatna może być tylko jedna grupa" : "Żadna grupa nie jest płatna — jedna powinna być płatna"}, pozostałe „Bezpłatne”.`,
          rows: same,
          want: null,
        });
      if (
        want &&
        charged.length === 1 &&
        charged[0]["Forma płatności"] !== want
      )
        out.push({
          level: "warn",
          group: awayGroup,
          text: `${where(charged[0])}: ${awayText(`${sub} ma wtedy lekcję z`)} — zastępstwo powinno być „${want}”, jest „${charged[0]["Forma płatności"]}”.`,
          rows: [charged[0]],
          want,
        });
      if (!want && charged.length === 1) onFree?.(charged[0]);
      continue;
    }
    for (const r of same) {
      const pay = r["Forma płatności"];
      const marked = isMarked(r);
      if (!busy.length && !marked) {
        // Zastępca wolny, bo jego oddział jest nieobecny (wycieczka, praktyki).
        if (want && pay !== want)
          out.push({
            level: "warn",
            group: awayGroup,
            text: `${where(r)}: ${awayText(`${sub} ma wtedy według planu lekcję z`)}. Zastępstwo powinno być „${want}”, jest „${pay}”.`,
            rows: [r],
            want,
          });
        if (!want) onFree?.(r);
        continue;
      }
      const mine = classNames(r["Oddział"].split("|")[0]);
      const host =
        busy.find((l) => l.classNames.some((c) => mine.has(c))) ?? busy[0];
      const other = host && !host.classNames.some((c) => mine.has(c));
      const label = host
        ? `${sub} prowadzi wtedy ${host.groupNames.join("/") === "Cała klasa" ? "" : `grupę ${host.groupNames.join("/")} `}${other ? `klasy ${host.classNames.join("/")}` : "tej samej klasy"} (${host.subject})`
        : `${sub} ma złączenie grup${marked && !lower(r["Uwagi"]).includes("złączenie grup") ? " (według dziennika)" : ""}`;
      if (pay !== "Bezpłatne")
        out.push({
          level: "warn",
          group: "Złączenie grup",
          text: `${where(r)}: ${label} — złączenie powinno być „Bezpłatne”, jest „${pay}”.`,
          rows: [r],
          want: "Bezpłatne",
        });
      if (rooms && host && !isPE(r["Przedmiot"]) && !isPE(host.subject)) {
        const expected = moved.has(slot)
          ? new Set([moved.get(slot)])
          : roomCodes(host);
        if (expected.size && !expected.has(lower(r["Sala"])))
          out.push({
            level: "warn",
            group: "Złączenie grup",
            text: `${where(r)}: sala ${r["Sala"] || "(brak)"}, a ${label} w sali ${host.roomNames.join("/")}. Przy złączeniu sala powinna być ta, w której zastępca prowadzi swoją grupę.`,
          });
      }
    }
  }
  if (rooms) out.push(...roomClashes());
  // Ten sam nauczyciel tego samego dnia nieobecny z różnych powodów.
  for (const r of table(overview, MIXED))
    out.push({
      level: "warn",
      group: "Powody nieobecności",
      text: `${plDate(r["Data"])} — ${r["Nauczyciel"]}: różne powody nieobecności tego dnia.`,
    });
  return out;
}

/** Pełny przegląd paczki. Tylko plik zastępstw jest wymagany. */
export function review({ subs, moves, overview, published, plan }) {
  const messages = [
    ...structure("substitutions", subs),
    ...(moves ? structure("transfers", moves) : []),
  ];
  const a = periodOf(subs),
    b = moves && periodOf(moves),
    c = overview && periodOf(overview);
  if (!moves)
    messages.push({
      level: "info",
      group: "Pliki",
      text: "Bez pliku przeniesień — na stronach zostają obecnie opublikowane przeniesienia.",
    });
  if (!overview)
    messages.push({
      level: "info",
      group: "Pliki",
      text: "Bez zbiorczego zestawienia zmian — kontrola nie wie o nieobecnościach oddziałów (np. wycieczkach) ani o złączeniach zapisanych w dzienniku.",
    });
  else if (
    !ABSENT_COLS.every((k) =>
      (overview[ABSENT]?.[0] ?? []).map(clean).includes(k),
    )
  )
    messages.push({
      level: "warn",
      group: "Pliki",
      text: `W zbiorczym zestawieniu brak arkusza „${ABSENT}” albo jego kolumn — nieobecności oddziałów nie zostały uwzględnione.`,
    });
  if (a && c && (a.from !== c.from || a.to !== c.to))
    messages.push({
      level: "warn",
      group: "Okres",
      text: `Zbiorcze zestawienie obejmuje ${plDate(c.from)}–${plDate(c.to)}, a zastępstwa ${plDate(a.from)}–${plDate(a.to)}. Nieobecności oddziałów spoza tego okresu nie są znane.`,
    });
  if (a && b && (a.from !== b.from || a.to !== b.to))
    messages.push({
      level: "warn",
      group: "Okres",
      text: `Pliki mają różne okresy: zastępstwa ${plDate(a.from)}–${plDate(a.to)}, przeniesienia ${plDate(b.from)}–${plDate(b.to)}. Plan uczniowski pokaże zastępstwa tylko w okresie pliku zastępstw.`,
    });
  if (!messages.some((m) => m.level === "error")) {
    if (published) messages.push(...compare(subs, moves, published));
    if (plan) messages.push(...schoolRules(subs, moves, plan, overview));
  }
  const summary = summarize(subs, moves, overview);
  if (summary.unassigned) {
    const n = summary.unassigned;
    const word =
      n === 1
        ? "zastępstwo"
        : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100)
          ? "zastępstwa"
          : "zastępstw";
    const absent = overview ? absentLessons(overview) : new Map();
    const taken = moves ? movedInLessons(moves) : new Map();
    const list = table(subs, "Oddziały")
      .filter(
        (r) =>
          !r["Oddział"].split("|").some(isIndividual) &&
          unassigned(r) &&
          !classAwayRow(absent, r) &&
          !takenByTransfer(taken, r),
      )
      .map((r) => `${where(r)}, za: ${r["Nauczyciel/wakat"] || "(brak)"}`);
    messages.push({
      level: "info",
      group: "Pliki",
      text: `Pominięto ${n} ${word} bez przypisanego zastępcy („Zastępstwo” bez nazwiska) — nie będą opublikowane, dopóki dziennik nie poda zastępcy: ${list.join("; ")}.`,
    });
  }
  return { summary, messages };
}
