// Kontrola zastępstw za wybrany okres (public/raport/generator-zastepstw.html):
//  1. nauczyciel ma jednego dnia różne powody nieobecności albo brak powodu
//     (tylko lekcje, bez dyżurów i dzienników zajęć innych),
//  2. forma płatności niezgodna z regułami szkoły — te same reguły, co w kontroli
//     strony aktualizacji (schoolRules w src/lib/update/checks.mjs), a nadmiar
//     „Godzin do zliczenia” z silnika generatora godzin.
// Jedyne źródło to ZbiorczeZestawienieZmian: ma powody, formy płatności, nieobecne
// oddziały i przeniesienia. Wszystko liczy się w przeglądarce, niczego nie zapisujemy.
import {
  guessPerson,
  identify,
  isMessage,
  personKey,
  schoolRules,
  table,
  unassigned,
} from "../update/checks.mjs";
import { isIndividual } from "../update/sanitize.mjs";
import {
  cellDate,
  czytajSkoroszyt,
  RODZAJE,
  unit,
} from "../godziny/zrodla.mjs";
import { policz } from "../godziny/silnik.mjs";

const clean = (v) =>
  String(v ?? "")
    .replace(/\s+/g, " ")
    .trim();
const lower = (v) => clean(v).toLocaleLowerCase("pl");
const plData = (d) => d.split("-").reverse().join(".");
const noCode = (v) => clean(v).replace(/\s*\[[^\]]*\]\s*$/, "");
const nrLekcji = (v) => Number(/^\s*(\d+)/.exec(clean(v))?.[1]) || 0;
const pusty = (v) => !clean(v) || clean(v) === "-";

export const POWOD = "Powód";
export const FORMA = "Forma płatności";
export const FORMY = [
  "Dodatkowo płatne",
  "Godzina do zliczenia",
  "W ramach pensum",
  "Bezpłatne",
];
const KOLUMNY = [
  "Dzień",
  "Lekcja",
  "Nauczyciel/wakat",
  "Oddział",
  "Przedmiot",
  "Sala",
  "Zastępca",
  "Uwagi",
];
/** Zbiorcze zestawienie zmian → {okres, sheets, dane, wiersze, przeniesienia}. */
export function czytajPlik(sheets) {
  const rodzaj = identify(sheets);
  if (rodzaj && rodzaj !== "overview")
    throw Error(
      `${RODZAJE[rodzaj]}: ten plik nie jest potrzebny. Wystarczy ZbiorczeZestawienieZmian za cały sprawdzany okres.`,
    );
  if (!rodzaj)
    throw Error(
      "Nie rozpoznano pliku. Wgraj ZbiorczeZestawienieZmian z dziennika.",
    );
  const dane = czytajSkoroszyt(sheets);
  return {
    okres: dane.okres,
    sheets,
    dane,
    wiersze: zZestawienia(sheets),
    przeniesienia: przeniesieniaZZestawienia(sheets),
  };
}

/**
 * Arkusz „Dane przeniesienia”: lekcja i jej nowy termin. Pusta data nowego terminu
 * to ten sam dzień, a pusty numer lekcji — sama zmiana sali (pomijana).
 */
function przeniesieniaZZestawienia(sheets) {
  const out = [];
  for (const r of table(sheets, "Dane przeniesienia")) {
    if (lower(r["Typ danych"]) !== "oddział") continue;
    const data = cellDate(r["Data"]);
    const lekcja = nrLekcji(r["Numer lekcji"]);
    const naLekcja = nrLekcji(r["Numer lekcji przeniesienia"]);
    if (!data || !lekcja || !naLekcja) continue;
    const naData = cellDate(r["Data przeniesienia"]) || data;
    if (naData === data && naLekcja === lekcja) continue;
    const u = unit(
      r["Oddział/dziennik/grupa z podziałem"] || r["Oddział/dziennik/grupa"],
    );
    out.push({
      data,
      lekcja,
      naData,
      naLekcja,
      ...u,
      przedmiot: clean(r["Nazwa zajęć"]),
    });
  }
  return out;
}

/**
 * Arkusz przeniesień nie podaje nauczyciela — jest nim ten, kto ma tę lekcję
 * w planie (oddział, grupa, przedmiot). Zwraca nazwiska albo [], gdy lekcji nie ma.
 */
export function czyjaLekcja(plan, t) {
  const day = new Date(`${t.data}T12:00:00Z`).getUTCDay();
  let trafione = [];
  for (const [osoba, lekcje] of Object.entries(plan?.n ?? {}))
    for (const [d, nr, units, przedmiot] of lekcje) {
      if (d !== day || nr !== t.lekcja) continue;
      const u = units.split(";").map((x) => unit(x));
      const ta = u.filter((x) => x.oddzial === t.oddzial);
      if (!ta.length) continue;
      const grupa = !t.grupa || ta.some((x) => !x.grupa || x.grupa === t.grupa);
      trafione.push({
        osoba,
        grupa,
        przedmiot: lower(przedmiot) === lower(t.przedmiot),
      });
    }
  for (const warunek of ["grupa", "przedmiot"])
    if (trafione.some((x) => x[warunek]))
      trafione = trafione.filter((x) => x[warunek]);
  // Kilka grup z różnymi nauczycielami i żadna nie pasuje przedmiotem: nie zgadujemy.
  const osoby = [...new Set(trafione.map((x) => x.osoba))];
  return osoby.length === 1 || trafione.every((x) => x.przedmiot) ? osoby : [];
}

/** Lekcje ze zbiorczego zestawienia w układzie eksportu zastępstw (bez dyżurów). */
function zZestawienia(sheets) {
  const out = [];
  for (const nazwa of ["Dane nieobecności", "Dane zastępstwa"])
    for (const r of table(sheets, nazwa)) {
      if (lower(r["Typ danych"]) !== "oddział") continue;
      const data = cellDate(r["Data"]);
      if (!data) continue;
      const zastepca = noCode(r["Zastępstwo"]);
      out.push({
        data,
        Dzień: plData(data),
        Lekcja: clean(r["Numer lekcji"]),
        "Nauczyciel/wakat": noCode(r["Prowadzący"]),
        Oddział: clean(
          r["Oddział/dziennik/grupa/miejsce dyżuru z podziałem"] ||
            r["Oddział/dziennik/grupa/miejsce dyżuru"],
        ),
        Przedmiot: clean(r["Realizowana nazwa zajęć"] || r["Nazwa zajęć"]),
        Sala: "",
        Zastępca: zastepca || clean(r["Skutek nieobecności"]),
        Uwagi: "",
        [POWOD]: clean(r["Powód nieobecności"]),
        [FORMA]: clean(r["Forma płatności"]),
      });
    }
  return out;
}

/** Plan zwarty (planZXml: skróty oddziałów, bez sal) → kształt dla schoolRules. */
export function planDoRegul(plan) {
  const classes = {};
  const lessons = [];
  for (const [osoba, lekcje] of Object.entries(plan.n))
    for (const [day, period, units, subject] of lekcje) {
      const u = units
        .split(";")
        .filter(Boolean)
        .map((x) => x.split("|"));
      for (const [c] of u) classes[c] = c;
      lessons.push({
        teacherNames: [osoba],
        day,
        period,
        classNames: [...new Set(u.map(([c]) => c))],
        groupNames: u.map(([, g]) => g || "Cała klasa"),
        subject,
        roomIds: [],
        roomNames: [],
      });
    }
  return { classes, shorts: { classes }, lessons };
}

/**
 * pliki: wyniki czytajPlik w kolejności wgrania (późniejszy zastępuje wcześniejszy
 * za wspólne dni), plany i kalendarz jak w generatorze godzin, od/do: RRRR-MM-DD.
 */
export function sprawdz({ pliki, plany, kalendarz = {}, od, do: doDnia }) {
  const wybrany = (data) =>
    pliki.findLast((p) => p.okres.od <= data && p.okres.do >= data);
  const planNa = (d) =>
    plany.filter((p) => p.od <= d && (!p.do || p.do >= d)).at(-1) ?? null;

  const wiersze = pliki.flatMap((p) =>
    p.wiersze.filter(
      (r) =>
        r.data >= od &&
        r.data <= doDnia &&
        wybrany(r.data) === p &&
        !r["Oddział"].split("|").some(isIndividual),
    ),
  );
  wiersze.sort(
    (a, b) =>
      a.data.localeCompare(b.data) ||
      nrLekcji(a["Lekcja"]) - nrLekcji(b["Lekcja"]) ||
      a["Nauczyciel/wakat"].localeCompare(b["Nauczyciel/wakat"], "pl"),
  );

  // --- 1. powody nieobecności ---
  const dni = new Map();
  for (const r of wiersze) {
    const n = noCode(r["Nauczyciel/wakat"]);
    if (pusty(n) || /^(wakat|vacat)/i.test(n)) continue;
    const k = `${r.data}|${personKey(n)}`;
    if (!dni.has(k))
      dni.set(k, { data: r.data, nauczyciel: n, powody: new Map() });
    const powody = dni.get(k).powody;
    const p = pusty(r[POWOD]) ? "" : lower(r[POWOD]);
    if (!powody.has(p)) powody.set(p, { powod: p ? r[POWOD] : "", lekcje: [] });
    powody.get(p).lekcje.push({
      nr: nrLekcji(r["Lekcja"]),
      oddzial: r["Oddział"],
      przedmiot: r["Przedmiot"],
      skutek: r["Zastępca"],
    });
  }
  const powody = [];
  for (const d of dni.values()) {
    const lista = [...d.powody.values()].sort(
      (a, b) => b.lekcje.length - a.lekcje.length,
    );
    const brak = d.powody.has("");
    if (lista.length > 1 || brak)
      powody.push({
        data: d.data,
        nauczyciel: d.nauczyciel,
        rodzaj: lista.filter((x) => x.powod).length > 1 ? "różne" : "brak",
        powody: lista,
      });
  }

  // --- 2. płatności ---
  const platnosci = [];
  const dodaj = (r, rodzaj, powinno, opis, waga = "blad") =>
    platnosci.push({
      data: r.data,
      lekcja: nrLekcji(r["Lekcja"]),
      nauczyciel: r["Nauczyciel/wakat"],
      oddzial: r["Oddział"],
      przedmiot: r["Przedmiot"],
      zastepca: r["Zastępca"],
      jest: pusty(r[FORMA]) ? "(brak)" : r[FORMA],
      powinno,
      rodzaj,
      opis,
      waga,
    });
  // Zastępstwo z osobą (nie „Uczniowie przychodzą później”, „Przeniesiona” itp.).
  const osoba = (r) =>
    !unassigned(r) &&
    !isMessage(r["Zastępca"]) &&
    !/^(przeniesion|lekcja odwołana|brak$|zajęcia odwołane)/i.test(
      r["Zastępca"],
    );
  const zPlatnoscia = wiersze.filter((r) => osoba(r));
  const nieprzypisane = wiersze.filter((r) => unassigned(r)).length;
  const bezPlanu = new Set();

  // Przeniesienia z nauczycielem z planu (dzień źródłowy należy do jednego pliku).
  const bezNauczyciela = [];
  const przen = pliki.flatMap((p) =>
    p.przeniesienia
      .filter((t) => wybrany(t.data) === p)
      .flatMap((t) => {
        const osoby = czyjaLekcja(planNa(t.data), t);
        const wOkresie = [t.data, t.naData].some((d) => d >= od && d <= doDnia);
        if (!osoby.length && wOkresie) bezNauczyciela.push(t);
        return osoby.length ? [{ ...t, osoby }] : [];
      }),
  );
  const termin = (d, l) => `${plData(d)}, ${l}, 00:00-00:00, sala: -`;
  const moves = {
    Oddziały: [
      [
        "Przeniesiono z",
        "Przeniesiono na",
        "Nauczyciel/wakat",
        "Oddział",
        "Przedmiot",
      ],
      ...przen.flatMap((t) =>
        t.osoby.map((o) => [
          termin(t.data, t.lekcja),
          termin(t.naData, t.naLekcja),
          o,
          t.grupa ? `${t.oddzial}|${t.grupa}` : t.oddzial,
          t.przedmiot,
        ]),
      ),
    ],
  };

  // Nadmiar „Godzin do zliczenia” (więcej niż odwołanych własnych lekcji) — silnik godzin.
  const nadmiar = new Set();
  const zrodla = [
    ...pliki.map((p) => p.dane),
    ...(przen.length
      ? [
          {
            rodzaj: "transfers",
            okres: {
              od: pliki.map((p) => p.okres.od).sort()[0],
              do: pliki
                .map((p) => p.okres.do)
                .sort()
                .at(-1),
            },
            nieobecnosci: [],
            zastepstwa: [],
            oddzialy: [],
            przeniesienia: przen.map((t) => ({
              z: { data: t.data, lekcja: t.lekcja, start: "" },
              na: { data: t.naData, lekcja: t.naLekcja, start: "" },
              osoby: t.osoby,
              typ: "oddzial",
              oddzial: t.oddzial,
              grupa: t.grupa,
              przedmiot: t.przedmiot,
            })),
          },
        ]
      : []),
  ];
  for (const n of policz({ plany, kalendarz, zrodla, od, do: doDnia })
    .nauczyciele)
    for (const c of Object.values(n.komorki))
      for (const z of c.zastepstwa)
        if (/ponad odwołane własne lekcje/.test(z.uwaga))
          nadmiar.add(`${c.data}|${z.nr}|${n.klucz}`);

  // Wpis bez osoby (odwołana, „Przeniesiona”, „Brak”) zwalnia tylko nieobecnego.
  const wiersz2 = (r) => [
    r["Dzień"],
    String(nrLekcji(r["Lekcja"])),
    ...KOLUMNY.slice(2).map((k) => (k === "Zastępca" && !osoba(r) ? "" : r[k])),
    r[FORMA],
  ];
  const grupyPlanu = new Map();
  for (const r of wiersze) {
    const p = planNa(r.data);
    if (!p) {
      if (osoba(r)) bezPlanu.add(r.data);
      continue;
    }
    const k = `${plany.indexOf(p)}|${pliki.indexOf(wybrany(r.data))}`;
    if (!grupyPlanu.has(k))
      grupyPlanu.set(k, { plan: p, ov: wybrany(r.data), w: [] });
    grupyPlanu.get(k).w.push(r);
  }
  for (const { plan, ov, w } of grupyPlanu.values()) {
    const poKluczu = new Map(); // wiersz schoolRules → wiersz źródłowy
    const id = (r) =>
      [
        r["Dzień"],
        nrLekcji(r["Lekcja"]),
        r["Oddział"],
        r["Nauczyciel/wakat"],
        r["Zastępca"],
      ].join("|");
    for (const r of w) poKluczu.set(id(r), r);
    const skad = (r) => poKluczu.get(id(r));
    const reguly = planDoRegul(plan);
    const nazwy = [...new Set(reguly.lessons.flatMap((l) => l.teacherNames))];
    const uwagi = schoolRules(
      { Oddziały: [[...KOLUMNY, FORMA], ...w.map(wiersz2)] },
      moves,
      reguly,
      ov.sheets,
      {
        rooms: false,
        onFree(x) {
          const r = skad(x);
          if (!r || pusty(r[FORMA])) return;
          const sub = r["Zastępca"];
          if (r[FORMA] === "Bezpłatne")
            dodaj(
              r,
              "Wolny zastępca",
              "Dodatkowo płatne",
              `${sub} nie ma wtedy własnej lekcji w planie, a zastępstwo jest bezpłatne.`,
              "sprawdz",
            );
          if (r[FORMA] === "Godzina do zliczenia") {
            const naz = personKey(sub);
            const g = nazwy.some((n) => personKey(n) === naz)
              ? naz
              : personKey(guessPerson(sub, nazwy) ?? sub);
            if (nadmiar.has(`${r.data}|${nrLekcji(r["Lekcja"])}|${g}`))
              dodaj(
                r,
                "Godzina do zliczenia",
                "Dodatkowo płatne",
                `${sub} ma tego dnia więcej godzin do zliczenia niż własnych odwołanych lekcji.`,
              );
          }
        },
      },
    );
    for (const u of uwagi) {
      if (!u.rows) continue;
      const rs = u.rows.map(skad).filter(Boolean);
      if (!rs.length) continue;
      if (rs.length > 1) {
        // Kilka grup naraz u jednego zastępcy to jedna pozycja na liście.
        const [r] = rs;
        dodaj(
          {
            ...r,
            Oddział: rs.map((x) => x["Oddział"]).join(", "),
            Przedmiot: [...new Set(rs.map((x) => x["Przedmiot"]))].join(", "),
            "Nauczyciel/wakat": [
              ...new Set(rs.map((x) => x["Nauczyciel/wakat"])),
            ].join(", "),
            [FORMA]: rs.map((x) => x[FORMA] || "-").join(" + "),
          },
          "Kilka grup naraz",
          "jedna płatna, pozostałe „Bezpłatne”",
          `${r["Zastępca"]} ma jednocześnie ${rs.length} zastępstwa i żadnej własnej lekcji.`,
        );
        continue;
      }
      const [r] = rs;
      if (pusty(r[FORMA])) continue; // osobna kategoria niżej
      dodaj(r, u.group, u.want, opisUwagi(u));
    }
  }
  for (const r of zPlatnoscia) {
    if (pusty(r[FORMA]))
      dodaj(
        r,
        "Brak formy płatności",
        "",
        "Zastępstwo ma przypisaną osobę, ale nie ma formy płatności.",
      );
    else if (!FORMY.includes(r[FORMA]))
      dodaj(
        r,
        "Nieznana forma",
        "",
        "Takiej formy płatności nie ma w regułach szkoły.",
        "sprawdz",
      );
  }
  platnosci.sort(
    (a, b) =>
      a.data.localeCompare(b.data) ||
      a.lekcja - b.lekcja ||
      a.zastepca.localeCompare(b.zastepca, "pl"),
  );

  return {
    od,
    do: doDnia,
    powody,
    platnosci,
    licznik: {
      wiersze: wiersze.length,
      nauczycieloDni: dni.size,
      zastepstwa: zPlatnoscia.length,
      nieprzypisane,
    },
    przeniesienia: przen.filter((t) =>
      [t.data, t.naData].some((d) => d >= od && d <= doDnia),
    ).length,
    braki: { plan: [...bezPlanu], bezNauczyciela },
  };
}

/** Tekst reguły bez daty, oddziału i form płatności (mają osobne kolumny w tabeli). */
function opisUwagi(u) {
  if (u.group === "Zajęcia biblioteczne")
    return "Zajęcia biblioteczne są zawsze bezpłatne.";
  const r = u.rows[0];
  const poczatek = `${r["Oddział"]} (${r["Przedmiot"]}): `;
  const i = u.text.indexOf(poczatek);
  return `${(i < 0 ? u.text : u.text.slice(i + poczatek.length))
    .replace(/ — (złączenie|zastępstwo) powinno być.*$/, "")
    .replace(/\.? Zastępstwo powinno być.*$/, "")}.`;
}
