// Odczyt eksportów VULCAN do generatora godzin: zbiorcze zestawienie zmian,
// informacje o zastępstwach i o przeniesieniach. Zostaje tylko to, co potrzebne
// do policzenia godzin: data, numer lekcji, nauczyciel (nieobecny, zastępca,
// prowadzący przeniesioną lekcję), oddział z grupą, przedmiot, powód
// nieobecności, skutek i forma płatności. Nazwy dzienników zajęć innych (mogą
// zawierać imię i nazwisko ucznia) są odrzucane od razu, nie trafiają nawet do
// pamięci wyników.
import { identify, periodOf, table } from "../update/checks.mjs";

const clean = (v) => String(v ?? "").trim();
const lower = (v) => clean(v).toLocaleLowerCase("pl");
const iso = (d) => d.split(".").reverse().join("-");

/** Data z komórki: liczba seryjna Excela, dd.mm.rrrr (także z dopiskiem) albo ISO. */
export function cellDate(v) {
  const t = clean(v);
  if (/^\d+(\.\d+)?$/.test(t))
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(t)) * 864e5)
      .toISOString()
      .slice(0, 10);
  const pl = /^(\d{2}\.\d{2}\.\d{4})/.exec(t);
  if (pl) return iso(pl[1]);
  return /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : "";
}
const lessonNo = (v) => Number(/^\s*(\d+)/.exec(clean(v))?.[1]) || 0;
/** „08:50-09:35” albo „27.11.2026, 08:50-09:35” → „08:50”. */
const startTime = (v) => {
  const m = /(\d{1,2}):(\d{2})\s*-/.exec(clean(v));
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : "";
};
/** „KL|grupa” → {oddzial, grupa} (grupa małymi literami albo ""). */
export function unit(v) {
  const [code = "", group = ""] = clean(v).split("|");
  return { oddzial: clean(code), grupa: lower(group) };
}
const isInd = (v) =>
  /^\s*IND?\b/i.test(clean(v)) || /\|\s*IND\b/i.test(clean(v));
/** Wpis w kolumnie zastępcy, który nie jest osobą. */
const NOT_A_PERSON =
  /^(-|zastępstwo|uczniowie|okienko|bez konsekwencji|przeniesiona|lekcja odwołana|brak|zajęcia odwołane|vacat|wakat)/i;
export const isPerson = (v) =>
  Boolean(clean(v)) && !NOT_A_PERSON.test(clean(v));
const noCode = (v) => clean(v).replace(/\s*\[[^\]]*\]\s*$/, "");

export const RODZAJE = {
  overview: "Zbiorcze zestawienie zmian",
  substitutions: "Informacje o zastępstwach",
  transfers: "Informacje o przeniesieniach",
};

/**
 * Skoroszyt (arkusze jako tablice tekstów) → {rodzaj, okres: {od, do},
 * nieobecnosci, zastepstwa, oddzialy, przeniesienia}. Godzina zamiast numeru
 * lekcji (dzienniki zajęć innych) zostaje w polu `start` — numer dopasowuje
 * silnik według planu.
 */
export function czytajSkoroszyt(sheets) {
  const rodzaj = identify(sheets);
  if (!rodzaj)
    throw Error(
      "Nie rozpoznano pliku. Wgraj ZbiorczeZestawienieZmian, InformacjeOZastepstwach albo InformacjeOPrzeniesieniach z dziennika.",
    );
  const p = periodOf(sheets);
  const out = {
    rodzaj,
    okres: p ? { od: p.from, do: p.to } : null,
    nieobecnosci: [],
    zastepstwa: [],
    oddzialy: [],
    przeniesienia: [],
    pominieteInd: 0,
  };
  if (rodzaj === "overview") overview(sheets, out);
  if (rodzaj === "substitutions") substitutions(sheets, out);
  if (rodzaj === "transfers") transfers(sheets, out);
  if (!out.okres) {
    const dates = [
      ...out.nieobecnosci,
      ...out.zastepstwa,
      ...out.oddzialy,
      ...out.przeniesienia.map((t) => t.z),
    ]
      .map((e) => e.data)
      .filter(Boolean)
      .sort();
    if (!dates.length)
      throw Error(`${RODZAJE[rodzaj]}: nie da się ustalić okresu.`);
    out.okres = { od: dates[0], do: dates.at(-1) };
  }
  return out;
}

function need(rows, cols, label) {
  const have = new Set(Object.keys(rows[0] ?? {}));
  const missing = rows.length ? cols.filter((c) => !have.has(c)) : [];
  if (missing.length)
    throw Error(`${label}: brak kolumn ${missing.join(", ")}.`);
  return rows;
}

function overview(sheets, out) {
  const absent = need(
    table(sheets, "Dane nieobecności"),
    ["Data", "Numer lekcji", "Typ danych", "Prowadzący", "Powód nieobecności"],
    "Zestawienie, arkusz „Dane nieobecności”",
  );
  const subs = need(
    table(sheets, "Dane zastępstwa"),
    [
      "Data",
      "Numer lekcji",
      "Typ danych",
      "Prowadzący",
      "Zastępstwo",
      "Forma płatności",
    ],
    "Zestawienie, arkusz „Dane zastępstwa”",
  );
  const classes = need(
    table(sheets, "Dane nieobecności oddziałów"),
    ["Data", "Numer lekcji", "Oddział/dziennik/grupa z podziałem"],
    "Zestawienie, arkusz „Dane nieobecności oddziałów”",
  );
  const lessonType = (r) => {
    const t = lower(r["Typ danych"]);
    return t === "oddział"
      ? "oddzial"
      : t.startsWith("dziennik")
        ? "inne"
        : null;
  };
  const where = (r) =>
    r["Oddział/dziennik/grupa/miejsce dyżuru z podziałem"] ||
    r["Oddział/dziennik/grupa/miejsce dyżuru"];
  // Nieobecny nauczyciel: wiersz bez zastępcy („Dane nieobecności”) albo
  // z zastępcą („Dane zastępstwa”) — powód jest w obu. Skutek „Przeniesiona”
  // to też nieobecność: w miejsce lekcji weszła inna, przeniesiona lekcja
  // (często innego nauczyciela). Gdy przeniesiono lekcję samej nieobecnej
  // osoby, plik przeniesień i tak zdejmuje ją z planu dnia.
  for (const r of [...absent, ...subs]) {
    const typ = lessonType(r);
    const data = cellDate(r["Data"]);
    if (!typ || !data || !isPerson(noCode(r["Prowadzący"]))) continue;
    out.nieobecnosci.push({
      data,
      lekcja: lessonNo(r["Numer lekcji"]),
      start: startTime(`${r["Godzina od"]}-`),
      osoba: noCode(r["Prowadzący"]),
      powod: clean(r["Powód nieobecności"]),
      skutek: clean(r["Skutek nieobecności"]),
      typ,
      ...(typ === "oddzial" ? unit(where(r)) : { oddzial: "IND", grupa: "" }),
    });
  }
  for (const r of subs) {
    const typ = lessonType(r);
    const data = cellDate(r["Data"]);
    if (
      !typ ||
      !data ||
      !isPerson(noCode(r["Zastępstwo"])) ||
      !/\[/.test(r["Zastępstwo"])
    )
      continue;
    out.zastepstwa.push({
      data,
      lekcja: lessonNo(r["Numer lekcji"]),
      start: startTime(`${r["Godzina od"]}-`),
      osoba: noCode(r["Zastępstwo"]),
      forma: clean(r["Forma płatności"]),
      skutek: clean(r["Skutek nieobecności"]),
      zaKogo: noCode(r["Prowadzący"]),
      przedmiot: clean(r["Realizowana nazwa zajęć"] || r["Nazwa zajęć"]),
      typ,
      ...(typ === "oddzial" ? unit(where(r)) : { oddzial: "IND", grupa: "" }),
    });
  }
  for (const r of classes) {
    const data = cellDate(r["Data"]);
    if (!data || lower(r["Typ danych"] || "oddział") !== "oddział") continue;
    const u = unit(
      r["Oddział/dziennik/grupa z podziałem"] || r["Oddział/dziennik/grupa"],
    );
    if (isInd(u.oddzial) || isInd(u.grupa)) continue;
    out.oddzialy.push({
      data,
      lekcja: lessonNo(r["Numer lekcji"]),
      ...u,
      przedmiot: clean(r["Nazwa zajęć"]),
    });
  }
}

function substitutions(sheets, out) {
  const rows = table(sheets, "Oddziały");
  if (rows.length)
    need(
      rows,
      [
        "Dzień",
        "Lekcja",
        "Nauczyciel/wakat",
        "Oddział",
        "Zastępca",
        "Forma płatności",
      ],
      "Informacje o zastępstwach",
    );
  const add = (r, typ, lekcja, start, u) => {
    const data = cellDate(r["Dzień"]);
    if (!data) return;
    const zastepca = clean(r["Zastępca"]);
    if (isPerson(r["Nauczyciel/wakat"] ?? r["Nauczyciel"]))
      out.nieobecnosci.push({
        data,
        lekcja,
        start,
        osoba: clean(r["Nauczyciel/wakat"] ?? r["Nauczyciel"]),
        powod: "",
        skutek: isPerson(zastepca) ? "Zastępstwo" : zastepca,
        typ,
        ...u,
      });
    const forma = clean(r["Forma płatności"]);
    if (isPerson(zastepca) && forma && forma !== "-")
      out.zastepstwa.push({
        data,
        lekcja,
        start,
        osoba: zastepca,
        forma,
        skutek: "",
        zaKogo: clean(r["Nauczyciel/wakat"] ?? r["Nauczyciel"]),
        przedmiot: clean(r["Przedmiot"] ?? r["Opis zajęć"]),
        typ,
        ...u,
      });
  };
  for (const r of rows) {
    const u = unit(r["Oddział"]);
    if (isInd(u.oddzial) || isInd(u.grupa)) {
      out.pominieteInd++;
      add(r, "inne", lessonNo(r["Lekcja"]), startTime(r["Lekcja"]), {
        oddzial: "IND",
        grupa: "",
      });
      continue;
    }
    add(r, "oddzial", lessonNo(r["Lekcja"]), startTime(r["Lekcja"]), u);
  }
  // Zajęcia inne: tylko godzina; nazwa dziennika nie jest czytana.
  for (const r of table(sheets, "Dzienniki zajeć innych"))
    add(r, "inne", 0, startTime(r["Godzina"]), { oddzial: "IND", grupa: "" });
}

/** „02.11.2026, 4, 10:35-11:20, sala: 40” albo „27.11.2026, 08:50-09:35”. */
function term(v) {
  const t = clean(v);
  const data = cellDate(t);
  const m = /^\d{2}\.\d{2}\.\d{4},\s*(\d+)\s*,/.exec(t);
  return { data, lekcja: m ? Number(m[1]) : 0, start: startTime(t) };
}

function transfers(sheets, out) {
  const rows = table(sheets, "Oddziały");
  if (rows.length)
    need(
      rows,
      ["Przeniesiono z", "Przeniesiono na", "Nauczyciel/wakat", "Oddział"],
      "Informacje o przeniesieniach",
    );
  const add = (r, osoby, u, typ) => {
    const z = term(r["Przeniesiono z"]);
    const na = term(r["Przeniesiono na"]);
    if (!z.data) return;
    if (
      na.data === z.data &&
      (na.lekcja ? na.lekcja === z.lekcja : na.start === z.start)
    )
      return; // sama zmiana sali
    out.przeniesienia.push({
      z,
      na: na.data ? na : null,
      osoby: osoby.filter(isPerson),
      typ,
      ...u,
      przedmiot: clean(r["Przedmiot"] ?? r["Opis zajęć"]),
    });
  };
  for (const r of rows) {
    const u = unit(r["Oddział"]);
    const ind = isInd(u.oddzial) || isInd(u.grupa);
    add(
      r,
      [clean(r["Nauczyciel/wakat"]), clean(r["Nauczyciel/wakat wspomagający"])],
      ind ? { oddzial: "IND", grupa: "" } : u,
      ind ? "inne" : "oddzial",
    );
  }
  for (const r of table(sheets, "Dzienniki zajeć innych"))
    add(r, [clean(r["Nauczyciel"])], { oddzial: "IND", grupa: "" }, "inne");
}
