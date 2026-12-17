// Matryca godzin nauczycieli za okres: plan lekcji dnia, przeniesienia,
// nieobecności nauczycieli (z powodem), nieobecności oddziałów (wycieczki),
// praktyki zawodowe i zastępstwa z formą płatności. Zasady jak w module
// „Rozliczanie godzin” (art. 35 ust. 3e KN) i w kontrolach strony aktualizacji:
//  - lekcja, która nie odbyła się, bo oddział jest nieobecny (wycieczka),
//    liczy się jak odbyta; zastępstwo w tym czasie to „Godzina do zliczenia”
//    (godzina liczy się raz, nie jest dodatkowo płatna);
//  - praktyki zawodowe (miesiąc u pracodawcy) wyjmują lekcje z tymi klasami
//    z godzin nauczyciela; zastępstwo w tym czasie jest „Dodatkowo płatne”;
//  - zastępca, który ma wtedy własną odbywającą się lekcję, prowadzi
//    złączenie grup — „Bezpłatne”;
//  - nieobecność z powodu zadania szkoły (wycieczka jako opiekun, delegacja,
//    inne obowiązki w szkole) liczy się jak odbyta lekcja; doskonalenie
//    (konferencja, szkolenie) osobno; pozostałe nieobecności nie liczą się.
import { guessPerson, personKey } from "../update/checks.mjs";
import { PRAKTYKI } from "./praktyki.mjs";
import { pulaLekcji, dodajPule } from "./pule.mjs";

export const STATUSY = {
  odbyta: "odbyta",
  oddzial: "oddział nieobecny — liczy się (art. 35 ust. 3e)",
  zadanie: "nieobecność — zadanie szkoły, liczy się (art. 35 ust. 3e)",
  doskonalenie: "nieobecność — doskonalenie zawodowe (płatne jak urlop)",
  nieobecnosc: "nieobecność — nie liczy się",
  praktyki: "praktyki zawodowe — lekcja nie odbywa się",
  ind: "zajęcia indywidualne (IND) — rozliczane osobno, poza generatorem",
};
export const LICZONE = new Set(["odbyta", "oddzial", "zadanie"]);
const POWOD_ZADANIE =
  /wycieczk|delegac|inne obowiązki|wyjazd służbowy|zawod|konkurs|olimpiad|egzamin/i;
const POWOD_DOSKONALENIE = /konferencj|szkoleni|doskonal|kurs/i;
export function kategoriaPowodu(powod) {
  if (POWOD_ZADANIE.test(powod)) return "zadanie";
  if (POWOD_DOSKONALENIE.test(powod)) return "doskonalenie";
  return "nieobecnosc";
}
const PLATNE = "Dodatkowo płatne";
const DO_ZLICZENIA = "Godzina do zliczenia";
const PENSUM = "W ramach pensum";

export const dzienTygodnia = (data) =>
  new Date(`${data}T12:00:00Z`).getUTCDay();
export const dodajDni = (data, n) => {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** Dni robocze (pon.–pt.) od–do włącznie. */
export function dniRobocze(od, doDnia) {
  const out = [];
  for (let d = od; d <= doDnia; d = dodajDni(d, 1))
    if (dzienTygodnia(d) % 6) out.push(d);
  return out;
}
export const poniedzialek = (data) =>
  dodajDni(data, -((dzienTygodnia(data) + 6) % 7));

/** „Imię Drugie Nazwisko” → „Nazwisko Imię Drugie” (jak w dzienniku). */
export function nazwaWyswietlana(name) {
  const t = String(name).trim().split(/\s+/);
  const last = t.pop();
  return [last, ...t].join(" ");
}

/** Praktyki zawodowe obejmujące lekcję: wszystkie oddziały lekcji są na praktykach. */
export function praktykiLekcji(data, units, praktyki = PRAKTYKI) {
  const codes = units.map((u) => u.oddzial);
  return (
    (codes.length &&
      praktyki.find(
        (p) =>
          data >= p.od &&
          data <= p.do &&
          codes.every((c) => p.oddzialy.includes(c)),
      )) ||
    null
  );
}

const parseUnits = (s) =>
  String(s ?? "")
    .split(";")
    .filter(Boolean)
    .map((x) => {
      const [oddzial, grupa = ""] = x.split("|");
      return { oddzial, grupa: grupa.toLocaleLowerCase("pl") };
    });
const unitsText = (units) =>
  units
    .map((u) => (u.grupa ? `${u.oddzial}|${u.grupa}` : u.oddzial))
    .join(", ");

/**
 * Z każdego rodzaju źródła na każdy dzień bierze ostatnio wgrany plik, który
 * ten dzień obejmuje — ponowne wgranie tego samego okresu zastępuje stare dane.
 */
function wybierz(zrodla, rodzaj) {
  const pliki = zrodla.filter((z) => z.rodzaj === rodzaj);
  const ktory = (data) => {
    for (let i = pliki.length - 1; i >= 0; i--)
      if (pliki[i].okres.od <= data && pliki[i].okres.do >= data) return i;
    return -1;
  };
  return { pliki, ktory, obejmuje: (data) => ktory(data) >= 0 };
}

/**
 * Główny rachunek. Wejście:
 *  plany: [{od, do, zrodlo, godziny: [[nr, start, koniec]], n: {nazwa: [[dzień, nr, "KL|gr;KL2", przedmiot]]}}]
 *  kalendarz: {wolne: {data: opis}, czesciowo: {data: opis}}
 *  zrodla: wyniki czytajSkoroszyt w kolejności wgrania
 *  od, do: okres raportu (RRRR-MM-DD)
 */
export function policz({
  plany = [],
  kalendarz = {},
  zrodla = [],
  od,
  do: doDnia,
  praktyki = PRAKTYKI,
}) {
  const dni = dniRobocze(od, doDnia);
  const planNa = (data) =>
    plany.filter((p) => p.od <= data && (!p.do || p.do >= data)).at(-1) ?? null;
  const ov = wybierz(zrodla, "overview");
  const sb = wybierz(zrodla, "substitutions");
  const tr = wybierz(zrodla, "transfers");
  const ostrzezenia = [];

  // Osoby: klucze z planów; nazwiska z eksportów dopasowane dokładnie albo w przybliżeniu.
  const osoby = new Map(); // klucz → {nazwa, wPlanie}
  for (const p of plany)
    for (const name of Object.keys(p.n))
      osoby.set(personKey(name), { nazwa: name, wPlanie: true });
  const planNames = [...osoby.values()].map((o) => o.nazwa);
  const pamiec = new Map();
  const spoza = new Set();
  const kto = (raw) => {
    if (pamiec.has(raw)) return pamiec.get(raw);
    let k = personKey(raw);
    if (!osoby.has(k)) {
      const g = guessPerson(raw, planNames);
      if (g) k = personKey(g);
      else {
        osoby.set(k, { nazwa: nazwaZDziennika(raw), wPlanie: false });
        spoza.add(raw);
      }
    }
    pamiec.set(raw, k);
    return k;
  };

  // Numer lekcji z godziny rozpoczęcia (dzienniki zajęć innych).
  const nrZGodziny = (data, start, lekcja) => {
    if (lekcja) return lekcja;
    const g = planNa(data)?.godziny ?? plany.at(-1)?.godziny ?? [];
    return g.find((x) => x[1] === start)?.[0] ?? 0;
  };

  // Zdarzenia na dzień i osobę z wybranych plików.
  const nieob = new Map(); // klucz|data → [{...}]
  const zast = new Map();
  const oddz = new Map(); // data|nr|oddział → [{grupa, przedmiot}]
  const przen = new Map(); // klucz|data → {z: [...], na: [...]}
  const put = (m, k, v) => (m.has(k) ? m.get(k).push(v) : m.set(k, [v]));
  const dzienWybrany = (wyb, data, idx) => wyb.ktory(data) === idx;
  const zrodloDnia = (data) =>
    ov.obejmuje(data) ? ov : sb.obejmuje(data) ? sb : null;
  for (const wyb of [ov, sb])
    wyb.pliki.forEach((f, idx) => {
      for (const e of f.nieobecnosci) {
        if (!dzienWybrany(wyb, e.data, idx) || zrodloDnia(e.data) !== wyb)
          continue;
        put(nieob, `${kto(e.osoba)}|${e.data}`, {
          ...e,
          lekcja: nrZGodziny(e.data, e.start, e.lekcja),
        });
      }
      for (const e of f.zastepstwa) {
        if (!dzienWybrany(wyb, e.data, idx) || zrodloDnia(e.data) !== wyb)
          continue;
        put(zast, `${kto(e.osoba)}|${e.data}`, {
          ...e,
          lekcja: nrZGodziny(e.data, e.start, e.lekcja),
        });
      }
    });
  ov.pliki.forEach((f, idx) => {
    for (const e of f.oddzialy)
      if (dzienWybrany(ov, e.data, idx))
        put(oddz, `${e.data}|${e.lekcja}|${e.oddzial}`, e);
  });
  tr.pliki.forEach((f, idx) => {
    for (const t of f.przeniesienia) {
      if (!dzienWybrany(tr, t.z.data, idx)) continue;
      const z = { ...t.z, lekcja: nrZGodziny(t.z.data, t.z.start, t.z.lekcja) };
      const na = t.na && {
        ...t.na,
        lekcja: nrZGodziny(t.na.data, t.na.start, t.na.lekcja),
      };
      for (const o of t.osoby) {
        const k = kto(o);
        const wpis = {
          z,
          na,
          oddzial: t.oddzial,
          grupa: t.grupa,
          przedmiot: t.przedmiot,
        };
        (
          przen.get(`${k}|${z.data}`) ??
          przen.set(`${k}|${z.data}`, { z: [], na: [] }).get(`${k}|${z.data}`)
        ).z.push(wpis);
        if (na)
          (
            przen.get(`${k}|${na.data}`) ??
            przen
              .set(`${k}|${na.data}`, { z: [], na: [] })
              .get(`${k}|${na.data}`)
          ).na.push(wpis);
      }
    }
  });

  const oddzialNieobecny = (data, nr, units) =>
    units.length > 0 &&
    units.every((u) =>
      (oddz.get(`${data}|${nr}|${u.oddzial}`) ?? []).some(
        (e) => !e.grupa || (u.grupa && e.grupa === u.grupa),
      ),
    );

  const wynik = [];
  for (const [klucz, osoba] of [...osoby.entries()].sort((a, b) =>
    nazwaWyswietlana(a[1].nazwa).localeCompare(
      nazwaWyswietlana(b[1].nazwa),
      "pl",
    ),
  )) {
    const komorki = {};
    for (const data of dni) komorki[data] = dzien(klucz, osoba, data);
    const aktywny = Object.values(komorki).some(
      (c) =>
        c.plan ||
        c.doZliczenia ||
        c.dorazne ||
        c.zastepstwa.length ||
        c.lekcje.length,
    );
    if (!aktywny) continue;
    wynik.push({
      klucz,
      nazwa: osoba.nazwa,
      wyswietlana: nazwaWyswietlana(osoba.nazwa),
      wPlanie: osoba.wPlanie,
      komorki,
      suma: sumuj(Object.values(komorki)),
    });
  }

  function dzien(klucz, osoba, data) {
    const c = {
      data,
      plan: 0,
      lekcje: [],
      zastepstwa: [],
      uwagi: [],
      wolne: kalendarz.wolne?.[data] ?? null,
      brakPlanu: false,
      odbyte: 0,
      oddzial: 0,
      zadanie: 0,
      doskonalenie: 0,
      nieobecnosc: 0,
      praktyki: 0,
      doliczone: 0,
      doZliczenia: 0,
      dorazne: 0,
      bezplatne: 0,
      ind: 0,
      calyDzien: false,
      // Godziny liczone w podziale na pule (rozdziały) i doraźne z pulą — do rozliczenia miesiąca.
      pule: {},
      dorazneLekcje: [],
    };
    const zastDnia = zast.get(`${klucz}|${data}`) ?? [];
    if (c.wolne) {
      if (zastDnia.length)
        c.uwagi.push(`zastępstwa w dniu wolnym (${c.wolne}) — nie są liczone`);
      return c;
    }
    const plan = planNa(data);
    if (!plan) {
      c.brakPlanu = true;
      if (zastDnia.length)
        c.uwagi.push(
          "brak planu lekcji na ten dzień — zastępstwa bez oceny formy",
        );
    }
    const bazowe = (plan?.n[osoba.nazwa] ?? [])
      .filter((l) => l[0] === dzienTygodnia(data))
      .map((l) => ({
        nr: l[1],
        units: parseUnits(l[2]),
        przedmiot: l[3],
        zrodlo: "plan",
      }));
    const jestInd = (l) =>
      l.units.length > 0 && l.units.every((u) => u.oddzial === "IND");
    c.plan = new Set(bazowe.filter((l) => !jestInd(l)).map((l) => l.nr)).size;
    const lekcje = [...bazowe];
    const p = przen.get(`${klucz}|${data}`);
    // Przeniesienie liczy się nauczycielowi, gdy lekcja źródłowa jest w jego planie
    // (inaczej to np. lekcja nieobecnego nauczyciela przeniesiona do zastępcy).
    const zPlanu = (t) => {
      const pz = planNa(t.z.data);
      if (!pz) return true;
      return (pz.n[osoba.nazwa] ?? []).some(
        (l) =>
          l[0] === dzienTygodnia(t.z.data) &&
          l[1] === t.z.lekcja &&
          parseUnits(l[2]).some((u) => u.oddzial === t.oddzial),
      );
    };
    for (const t of p?.z ?? []) {
      const dokad = t.na
        ? `na ${t.na.data === data ? "" : `${pl(t.na.data)}, `}lekcję ${t.na.lekcja || t.na.start}`
        : "bez nowego terminu";
      const i = zPlanu(t)
        ? lekcje.findIndex(
            (l) =>
              l.nr === t.z.lekcja &&
              l.units.some((u) => u.oddzial === t.oddzial),
          )
        : -1;
      if (i >= 0) {
        const [l] = lekcje.splice(i, 1);
        c.lekcje.push({
          ...l,
          status: "przeniesiona",
          opis: `przeniesiona ${dokad}`,
        });
      } else if (plan && t.oddzial !== "IND")
        c.uwagi.push(
          `przeniesienie lekcji ${t.z.lekcja || t.z.start} (${t.oddzial}) ${dokad}, której nie ma w planie tej osoby — nie zmienia jej godzin`,
        );
    }
    for (const t of p?.na ?? [])
      if (zPlanu(t) && t.oddzial !== "IND")
        lekcje.push({
          nr: t.na.lekcja,
          units: [{ oddzial: t.oddzial, grupa: t.grupa }],
          przedmiot: t.przedmiot,
          zrodlo: "przeniesienie",
          opis: `przeniesiona z ${t.z.data === data ? "" : `${pl(t.z.data)}, `}lekcji ${t.z.lekcja || t.z.start}`,
        });
    const nieobDnia = nieob.get(`${klucz}|${data}`) ?? [];
    const znaneZestawienie = ov.obejmuje(data);
    const sloty = new Map(); // nr → status
    const slotLekcja = new Map(); // nr → lekcja, która ustaliła status
    for (const l of lekcje.sort((a, b) => a.nr - b.nr)) {
      if (jestInd(l)) {
        c.ind++;
        c.lekcje.push({ ...l, status: "ind", powod: "", opis: l.opis ?? "" });
        continue;
      }
      let status,
        powod = "";
      const pr = praktykiLekcji(data, l.units, praktyki);
      const n = nieobDnia.find((e) => e.lekcja === l.nr);
      if (pr) status = "praktyki";
      else if (n) {
        powod = n.powod;
        status = n.powod ? kategoriaPowodu(n.powod) : "nieobecnosc";
      } else if (oddzialNieobecny(data, l.nr, l.units)) status = "oddzial";
      else status = "odbyta";
      c.lekcje.push({
        ...l,
        status,
        powod,
        opis: [
          l.opis,
          pr ? pr.opis : "",
          n && /przeniesion/i.test(n.skutek)
            ? "w jej miejsce weszła lekcja przeniesiona (dziennik: „Przeniesiona”)"
            : "",
          n && !n.powod ? "powód nieznany — wgraj zbiorcze zestawienie" : "",
        ]
          .filter(Boolean)
          .join("; "),
      });
      const was = sloty.get(l.nr);
      if (
        !was ||
        (LICZONE.has(status) && !LICZONE.has(was)) ||
        (status === "odbyta" && was !== "odbyta")
      ) {
        sloty.set(l.nr, status);
        slotLekcja.set(l.nr, l);
      }
    }
    c.lekcje.sort((a, b) => a.nr - b.nr);
    for (const s of sloty.values()) c[s === "odbyta" ? "odbyte" : s]++;
    // Nieobecność na lekcji spoza planu (np. inny plan w dzienniku) — tylko uwaga.
    for (const n of nieobDnia)
      if (
        n.typ === "oddzial" &&
        n.lekcja &&
        !lekcje.some((l) => l.nr === n.lekcja) &&
        !(p?.z ?? []).some((t) => t.z.lekcja === n.lekcja) &&
        plan
      )
        c.uwagi.push(
          `nieobecność na lekcji ${n.lekcja} (${n.oddzial}), której nie ma w planie po przeniesieniach`,
        );
    const liczone = new Set(
      [...sloty].filter(([, s]) => LICZONE.has(s)).map(([nr]) => nr),
    );
    const nieobSloty = [...sloty.values()];
    c.calyDzien =
      nieobSloty.length > 0 && nieobSloty.every((s) => s === "nieobecnosc");

    // Zastępstwa według lekcji (kilka grup naraz = jedna godzina).
    // „Godzin do zliczenia” może być tyle, ile własnych lekcji odwołanych tego
    // dnia przez nieobecność oddziału (jak w module rozliczania godzin): najpierw
    // zastępstwo w czasie odwołanej lekcji, potem pozostałe — w miejsce kolejnej.
    const wgLekcji = new Map();
    for (const z of zastDnia) put(wgLekcji, z.lekcja, z);
    const pula = new Set(
      [...sloty].filter(([, s]) => s === "oddzial").map(([nr]) => nr),
    );
    const pozycje = [...wgLekcji]
      .sort((a, b) => a[0] - b[0])
      .map(([nr, wiersze]) => {
        const slot = sloty.get(nr) ?? null;
        const formy = wiersze.map((z) => z.forma);
        const ma = (f) => formy.includes(f);
        const zDziennika = ma(PLATNE)
          ? PLATNE
          : ma(DO_ZLICZENIA)
            ? DO_ZLICZENIA
            : ma(PENSUM)
              ? PENSUM
              : "Bezpłatne";
        let liczona = zDziennika,
          uwaga = "";
        if (wiersze.every((z) => z.oddzial === "IND")) liczona = "IND";
        else if (slot === "praktyki") {
          liczona = PLATNE;
          if (!ma(PLATNE))
            uwaga = `w tym czasie klasa zastępcy jest na praktykach — powinno być „${PLATNE}”`;
        } else if (slot === "oddzial") {
          liczona = DO_ZLICZENIA;
          pula.delete(nr);
          if (ma(PLATNE))
            uwaga = `oddział zastępcy jest nieobecny (wycieczka), godzina już się liczy — powinno być „${DO_ZLICZENIA}”`;
        } else if (slot === "odbyta" && znaneZestawienie) {
          liczona = "Bezpłatne";
          if (formy.some((f) => f !== "Bezpłatne"))
            uwaga =
              "zastępca ma w tym czasie własną lekcję — to złączenie grup, powinno być „Bezpłatne”";
        } else if (slot === "odbyta") {
          // Bez zestawienia nie widać wycieczek: forma z dziennika, godzina już liczona.
          if (liczona === PLATNE)
            uwaga =
              "zastępca ma w tym czasie własną lekcję — złączenie grup? (bez zbiorczego zestawienia nie widać wycieczek)";
        } else if (slot)
          uwaga = `zastępca jest w tym czasie nieobecny (${STATUSY[slot]}) — sprawdź`;
        if (formy.filter((f) => f === PLATNE).length > 1)
          uwaga = [
            uwaga,
            `kilka grup naraz „${PLATNE}” — płatna jest jedna godzina`,
          ]
            .filter(Boolean)
            .join("; ");
        return { nr, wiersze, slot, formy, liczona, uwaga };
      });
    const pulaZast = (z) =>
      pulaLekcji(
        z.wiersze.map((w) => w.oddzial).filter((o) => o && o !== "IND"),
        z.wiersze.find((w) => w.przedmiot)?.przedmiot ?? "",
      );
    for (const z of pozycje) {
      let skutek;
      if (z.liczona === "IND") {
        c.ind++;
        skutek =
          "zajęcia indywidualne — rozliczane osobno, nie liczą się tutaj";
      } else if (z.liczona === PLATNE) {
        c.dorazne++;
        skutek = "doraźne (+1)";
        c.dorazneLekcje.push({
          nr: z.nr,
          oddzial: [...new Set(z.wiersze.map((w) => w.oddzial))].join(", "),
          przedmiot: z.wiersze.find((w) => w.przedmiot)?.przedmiot ?? "",
          zaKogo: [
            ...new Set(z.wiersze.map((w) => w.zaKogo).filter(Boolean)),
          ].join(", "),
          pule: pulaZast(z),
        });
      } else if (z.liczona === DO_ZLICZENIA && z.slot === "oddzial")
        skutek = "w czasie odwołanej lekcji — godzina już liczona";
      else if (z.liczona === DO_ZLICZENIA && !z.slot && pula.size) {
        const [w] = pula;
        pula.delete(w);
        skutek = `w miejsce lekcji ${w} odwołanej przez nieobecność oddziału — godzina już liczona`;
      } else if (
        (z.liczona === DO_ZLICZENIA || z.liczona === PENSUM) &&
        !z.slot &&
        !liczone.has(z.nr)
      ) {
        c.doliczone++;
        liczone.add(z.nr);
        dodajPule(c.pule, pulaZast(z));
        skutek =
          z.liczona === PENSUM
            ? "w ramach pensum — do zliczenia (+1)"
            : "do zliczenia (+1)";
        if (z.liczona === DO_ZLICZENIA)
          z.uwaga = [
            z.uwaga,
            `„${DO_ZLICZENIA}” ponad odwołane własne lekcje tego dnia — sprawdź formę płatności`,
          ]
            .filter(Boolean)
            .join("; ");
      } else if (z.liczona === DO_ZLICZENIA || z.liczona === PENSUM)
        skutek = "godzina już liczona";
      else {
        c.bezplatne++;
        skutek = "bezpłatne";
      }
      c.zastepstwa.push({
        nr: z.nr,
        grupy: z.wiersze
          .map((w) => (w.grupa ? `${w.oddzial}|${w.grupa}` : w.oddzial))
          .join(", "),
        przedmiot: [
          ...new Set(z.wiersze.map((w) => w.przedmiot).filter(Boolean)),
        ].join(", "),
        zaKogo: [
          ...new Set(z.wiersze.map((w) => w.zaKogo).filter(Boolean)),
        ].join(", "),
        formy: [...new Set(z.formy)].join(" + "),
        liczona: z.liczona,
        skutek,
        uwaga: z.uwaga,
      });
      if (z.uwaga) c.uwagi.push(`lekcja ${z.nr}: ${z.uwaga}`);
    }
    c.doZliczenia = liczone.size;
    for (const [nr, s] of sloty)
      if (LICZONE.has(s)) {
        const l = slotLekcja.get(nr);
        dodajPule(
          c.pule,
          pulaLekcji(
            l.units.map((u) => u.oddzial),
            l.przedmiot,
          ),
        );
      }
    return c;
  }

  // Ostrzeżenia ogólne.
  const bezPlanu = dni.filter((d) => !kalendarz.wolne?.[d] && !planNa(d));
  if (bezPlanu.length)
    ostrzezenia.push(
      `Brak planu lekcji na ${zakresy(bezPlanu)} — wgraj plan XML obowiązujący w tych dniach.`,
    );
  const bezZmian = dni.filter(
    (d) => !kalendarz.wolne?.[d] && !ov.obejmuje(d) && !sb.obejmuje(d),
  );
  if (bezZmian.length)
    ostrzezenia.push(
      `Brak danych o zastępstwach i nieobecnościach za ${zakresy(bezZmian)} — wgraj zbiorcze zestawienie zmian albo informacje o zastępstwach.`,
    );
  const bezPowodow = dni.filter(
    (d) => !kalendarz.wolne?.[d] && !ov.obejmuje(d) && sb.obejmuje(d),
  );
  if (bezPowodow.length)
    ostrzezenia.push(
      `Za ${zakresy(bezPowodow)} nie ma zbiorczego zestawienia zmian — nie widać powodów nieobecności ani wycieczek oddziałów; nieobecności liczone są jako niepłatne.`,
    );
  const bezPrzen = dni.filter((d) => !kalendarz.wolne?.[d] && !tr.obejmuje(d));
  if (bezPrzen.length)
    ostrzezenia.push(
      `Brak informacji o przeniesieniach za ${zakresy(bezPrzen)}.`,
    );
  for (const d of dni)
    if (kalendarz.czesciowo?.[d])
      ostrzezenia.push(
        `${pl(d)}: ${kalendarz.czesciowo[d]} — dzień wolny tylko dla części oddziałów, sprawdź godziny ręcznie.`,
      );
  for (const pr of praktyki)
    if (pr.od <= doDnia && pr.do >= od)
      ostrzezenia.push(
        `Praktyki zawodowe ${pl(pr.od)}–${pl(pr.do)}: ${pr.oddzialy.join(", ")} — lekcje z tymi klasami nie liczą się, zastępstwa w tym czasie są „${PLATNE}”.`,
      );
  if (spoza.size)
    ostrzezenia.push(
      `Osoby z dziennika, których nie ma w planie lekcji (np. biblioteka, specjaliści) — mają w matrycy tylko zastępstwa: ${[...spoza].sort((a, b) => a.localeCompare(b, "pl")).join(", ")}.`,
    );
  if (
    zrodla.some((z) =>
      [...z.nieobecnosci, ...z.zastepstwa].some((e) => e.typ === "inne"),
    )
  )
    ostrzezenia.push(
      "Zajęcia indywidualne (IND) nie są liczone w matrycy ani w rozliczeniu — rozlicza je osobno kadra (także zastępstwa za IND).",
    );

  return {
    od,
    do: doDnia,
    dni,
    nauczyciele: wynik,
    ostrzezenia,
    suma: sumuj(wynik.map((n) => n.suma)),
  };
}

const POLA = [
  "plan",
  "odbyte",
  "oddzial",
  "zadanie",
  "doskonalenie",
  "nieobecnosc",
  "praktyki",
  "doliczone",
  "doZliczenia",
  "dorazne",
  "bezplatne",
  "ind",
];
function sumuj(list) {
  const s = Object.fromEntries(POLA.map((k) => [k, 0]));
  s.uwagi = 0;
  s.dniCale = 0;
  for (const c of list) {
    for (const k of POLA) s[k] += c[k] ?? 0;
    s.uwagi += typeof c.uwagi === "number" ? c.uwagi : (c.uwagi?.length ?? 0);
    s.dniCale +=
      typeof c.dniCale === "number" ? c.dniCale : c.calyDzien ? 1 : 0;
  }
  return s;
}

const pl = (d) => d.split("-").reverse().join(".");
function nazwaZDziennika(raw) {
  // „Nazwisko Imię” → „Imię Nazwisko” (wewnętrznie jak w planie).
  const t = String(raw)
    .replace(/\s*\[[^\]]*\]\s*$/, "")
    .trim()
    .split(/\s+/);
  return t.length > 1 ? [...t.slice(1), t[0]].join(" ") : t.join(" ");
}
/** Lista dat → „03.11–05.11.2026, 09.11.2026”. */
export function zakresy(daty) {
  const out = [];
  let start = null,
    prev = null;
  const flush = () =>
    start &&
    out.push(
      start === prev ? pl(start) : `${pl(start).slice(0, 5)}–${pl(prev)}`,
    );
  for (const d of daty) {
    if (prev && dniRobocze(dodajDni(prev, 1), d).length === 1) prev = d;
    else {
      flush();
      start = prev = d;
    }
  }
  flush();
  return out.join(", ");
}
