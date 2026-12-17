// Kontrola zastępstw za wybrany okres (public/raport/generator-zastepstw.html):
//  1. nauczyciel ma jednego dnia różne powody nieobecności albo brak powodu
//     (tylko lekcje z arkusza „Oddziały”, bez dyżurów i dzienników zajęć innych),
//  2. forma płatności niezgodna z regułami szkoły — te same reguły, co w kontroli
//     strony aktualizacji (schoolRules w src/lib/update/checks.mjs), a nadmiar
//     „Godzin do zliczenia” z silnika generatora godzin.
// Wszystko liczy się w przeglądarce, niczego nie zapisujemy.
import {
  guessPerson,
  identify,
  isMessage,
  periodOf,
  personKey,
  schoolRules,
  table,
  unassigned,
} from "../update/checks.mjs";
import { isIndividual } from "../update/sanitize.mjs";
import { cellDate, czytajSkoroszyt, RODZAJE } from "../godziny/zrodla.mjs";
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
/** Nagłówek powodu bywa krótki („Powód”) albo pełny („Powód nieobecności”). */
const kolumna = (klucze, wzor) => klucze.find((k) => wzor.test(clean(k)));

/** Skoroszyt z dziennika → plik do kontroli {rodzaj, okres, sheets, wiersze, maPowod, maForme}. */
export function czytajPlik(sheets) {
  const rodzaj = identify(sheets);
  if (!rodzaj)
    throw Error(
      "Nie rozpoznano pliku. Wgraj InformacjeOZastepstwach, InformacjeOPrzeniesieniach albo ZbiorczeZestawienieZmian z dziennika.",
    );
  if (rodzaj === "substitutions") {
    const raw = table(sheets, "Oddziały");
    const head = (sheets["Oddziały"]?.[0] ?? []).map(clean);
    const brak = head.length
      ? KOLUMNY.filter(
          (k) => k !== "Uwagi" && k !== "Sala" && !head.includes(k),
        )
      : [];
    if (brak.length)
      throw Error(`${RODZAJE[rodzaj]}: brak kolumn ${brak.join(", ")}.`);
    const powod = kolumna(head, /^powód/i);
    const forma = kolumna(head, /^(forma płatności|płatność)/i);
    const wiersze = raw
      .map((r) => ({
        ...Object.fromEntries(KOLUMNY.map((k) => [k, clean(r[k])])),
        data: cellDate(r["Dzień"]),
        [POWOD]: powod ? clean(r[powod]) : null,
        [FORMA]: forma ? clean(r[forma]) : null,
      }))
      .filter((r) => r.data)
      .map((r) => ({ ...r, Dzień: plData(r.data) }));
    return koniec({
      rodzaj,
      sheets,
      wiersze,
      maPowod: !!powod,
      maForme: !!forma,
    });
  }
  if (rodzaj === "overview")
    return koniec({
      rodzaj,
      sheets,
      dane: czytajSkoroszyt(sheets),
      wiersze: zZestawienia(sheets),
      maPowod: true,
      maForme: true,
    });
  return koniec({ rodzaj, sheets, dane: czytajSkoroszyt(sheets), wiersze: [] });
}

function koniec(p) {
  const o = periodOf(p.sheets);
  const daty = p.wiersze.map((r) => r.data).sort();
  const okres =
    p.dane?.okres ??
    (o
      ? { od: o.from, do: o.to }
      : daty.length
        ? { od: daty[0], do: daty.at(-1) }
        : null);
  if (!okres) throw Error(`${RODZAJE[p.rodzaj]}: nie da się ustalić okresu.`);
  return { ...p, okres };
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

const klucz = (r) =>
  [
    r.data,
    nrLekcji(r["Lekcja"]),
    lower(r["Oddział"]),
    personKey(noCode(r["Nauczyciel/wakat"])),
  ].join("|");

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
  const wybrany = (rodzaj, data) =>
    pliki.findLast(
      (p) => p.rodzaj === rodzaj && p.okres.od <= data && p.okres.do >= data,
    );
  const wOkresie = (d) => d >= od && d <= doDnia;
  const planNa = (d) =>
    plany.filter((p) => p.od <= d && (!p.do || p.do >= d)).at(-1) ?? null;

  // Wiersze: eksport zastępstw, a za dni bez niego — zbiorcze zestawienie.
  // Brakujący powód albo forma (brak kolumny) jest uzupełniana z zestawienia.
  const wiersze = [];
  for (const p of pliki) {
    if (p.rodzaj === "transfers") continue;
    for (const r of p.wiersze) {
      if (!wOkresie(r.data)) continue;
      const glowny =
        wybrany("substitutions", r.data) ?? wybrany("overview", r.data);
      if (glowny !== p) continue;
      if (r["Oddział"].split("|").some(isIndividual)) continue;
      wiersze.push({ ...r });
    }
  }
  const zest = new Map();
  for (const p of pliki)
    if (p.rodzaj === "overview")
      for (const r of p.wiersze)
        if (wybrany("overview", r.data) === p) zest.set(klucz(r), r);
  for (const r of wiersze)
    for (const k of [POWOD, FORMA])
      if (r[k] === null) r[k] = zest.get(klucz(r))?.[k] ?? null;
  wiersze.sort(
    (a, b) =>
      a.data.localeCompare(b.data) ||
      nrLekcji(a["Lekcja"]) - nrLekcji(b["Lekcja"]) ||
      a["Nauczyciel/wakat"].localeCompare(b["Nauczyciel/wakat"], "pl"),
  );

  // --- 1. powody nieobecności ---
  const dni = new Map();
  let bezKolumnyPowodu = 0;
  for (const r of wiersze) {
    const n = noCode(r["Nauczyciel/wakat"]);
    if (pusty(n) || /^(wakat|vacat)/i.test(n)) continue;
    if (r[POWOD] === null) {
      bezKolumnyPowodu++;
      continue;
    }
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
  const zPlatnoscia = wiersze.filter((r) => osoba(r) && r[FORMA] !== null);
  const bezFormy = wiersze.filter((r) => osoba(r) && r[FORMA] === null).length;
  const nieprzypisane = wiersze.filter((r) => unassigned(r)).length;
  const bezPlanu = new Set();
  const maZest = (d) => !!wybrany("overview", d);

  // Nadmiar „Godzin do zliczenia” (więcej niż odwołanych własnych lekcji) — silnik godzin.
  const nadmiar = new Set();
  const zrodla = pliki.filter((p) => p.dane).map((p) => p.dane);
  if (zrodla.length)
    for (const n of policz({ plany, kalendarz, zrodla, od, do: doDnia })
      .nauczyciele)
      for (const c of Object.values(n.komorki))
        for (const z of c.zastepstwa)
          if (/ponad odwołane własne lekcje/.test(z.uwaga))
            nadmiar.add(`${c.data}|${z.nr}|${n.klucz}`);

  const moves = { Oddziały: [[], []] };
  const wiersz2 = (r) => [
    r["Dzień"],
    String(nrLekcji(r["Lekcja"])),
    ...KOLUMNY.slice(2).map((k) => r[k]),
    r[FORMA] ?? "",
  ];
  const przen = pliki.filter((p) => p.rodzaj === "transfers");
  const gl = przen.map((p) => p.sheets["Oddziały"]).find(Boolean);
  // Przeniesienia: każdy plik daje wiersze, których dzień źródłowy do niego należy.
  moves["Oddziały"] = gl
    ? [
        gl[0],
        ...przen.flatMap((p) => {
          const tu = p.sheets["Oddziały"];
          if (!tu) return [];
          const idx = gl[0].map((h) => tu[0].map(clean).indexOf(clean(h)));
          const z = tu[0].map(clean).indexOf("Przeniesiono z");
          return tu
            .slice(1)
            .filter((w) => wybrany("transfers", cellDate(w[z])) === p)
            .map((w) => idx.map((i) => (i < 0 ? "" : w[i])));
        }),
      ]
    : [
        [
          "Przeniesiono z",
          "Przeniesiono na",
          "Nauczyciel/wakat",
          "Oddział",
          "Przedmiot",
        ],
      ];

  const grupyPlanu = new Map();
  for (const r of wiersze) {
    const p = planNa(r.data);
    if (!p) {
      if (osoba(r)) bezPlanu.add(r.data);
      continue;
    }
    const k = `${plany.indexOf(p)}|${pliki.indexOf(wybrany("overview", r.data))}`;
    if (!grupyPlanu.has(k))
      grupyPlanu.set(k, { plan: p, ov: wybrany("overview", r.data), w: [] });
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
      ov?.sheets,
      {
        rooms: false,
        onFree(x) {
          const r = skad(x);
          if (!r || r[FORMA] === null || pusty(r[FORMA]) || !osoba(r)) return;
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
            if (!maZest(r.data))
              dodaj(
                r,
                "Godzina do zliczenia",
                "",
                "Bez zbiorczego zestawienia nie wiadomo, czy zastępcy odpadła tego dnia własna lekcja.",
                "sprawdz",
              );
            else if (nadmiar.has(`${r.data}|${nrLekcji(r["Lekcja"])}|${g}`))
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
      const rs = u.rows.map(skad).filter((r) => r && r[FORMA] !== null);
      if (!rs.length) continue;
      const pewne =
        maZest(rs[0].data) ||
        u.group === "Praktyki zawodowe" ||
        u.group === "Zajęcia biblioteczne";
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
      const wycieczka = !pewne && u.group === "Złączenie grup";
      const niepewne = wycieczka && r[FORMA] === "Godzina do zliczenia";
      dodaj(
        r,
        u.group,
        wycieczka && !niepewne
          ? "Bezpłatne (albo Godzina do zliczenia, jeśli klasa zastępcy była na wycieczce)"
          : u.want,
        opisUwagi(u) +
          (niepewne
            ? " Poprawne, jeśli ta klasa była na wycieczce: potwierdzi to zbiorcze zestawienie."
            : ""),
        niepewne ? "sprawdz" : "blad",
      );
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

  const daty = [...new Set(wiersze.map((r) => r.data))];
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
    braki: {
      powod: bezKolumnyPowodu,
      forma: bezFormy,
      plan: [...bezPlanu],
      zestawienie: daty.filter((d) => !maZest(d)),
      przeniesienia: daty.filter((d) => !wybrany("transfers", d)),
    },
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
