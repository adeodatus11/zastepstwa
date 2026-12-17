// Rozliczenie miesiąca: godziny ponadwymiarowe (art. 35 ust. 2, 3d–3f, 3h KN
// w brzmieniu ustawy z 21.11.2025, Dz.U. 2025 poz. 1849) i doraźne zastępstwa
// (art. 35 ust. 2a), w podziale na pule (rozdziały). Silnik tygodnia i miesiąca
// pochodzi z aplikacji rozliczanie-godzin (testy na przykładach z załączników
// MEN); wejściem są komórki matrycy z policz() i konfiguracja nauczycieli
// (pensum, przydział) z arkusza PLANOWE albo wpisana ręcznie.
import { dodajDni, dniRobocze, dzienTygodnia } from "./silnik.mjs";
import {
  PULE,
  NIEPRZYPISANE,
  podzielProporcjonalnie,
  dodajPule,
  pulaLekcji,
} from "./pule.mjs";

/** Usuwa szum zmiennoprzecinkowy (7.199999… → 7.2). */
export const r2 = (x) => Math.round(x * 100) / 100;

/** Godziny do wypłaty (art. 35 ust. 3h): do 0,5 w dół, powyżej 0,5 w górę. */
export function godzinyDoWyplaty(x) {
  const v = r2(x);
  const cale = Math.floor(v);
  return r2(v - cale) > 0.5 ? cale + 1 : cale;
}

/**
 * Powody, dla których dzień pomniejsza pensum o 1/5 (1/4) — art. 35 ust. 3f.
 * Prywatnego dnia wolnego tu nie ma: taki dzień się odpracowuje albo jest
 * urlopem bezpłatnym (decyzja dyrektora), pensum się nie zmienia.
 */
export const POWODY_ODLICZENIA = {
  nieobecnosc:
    "usprawiedliwiona nieobecność (L4, urlop, opieka nad dzieckiem…)",
  doskonalenie:
    "doskonalenie zawodowe z polecenia dyrektora (wynagrodzenie jak za urlop)",
  innyMiesiac: "dzień w tygodniu przypadający w innym miesiącu",
  wolne: "dzień ustawowo wolny albo wolny od zajęć dydaktycznych",
  bezZajec: "dzień, w którym nie zaplanowano zajęć z art. 42 ust. 2 pkt 1",
  przedZatrudnieniem: "przed zatrudnieniem albo po jego ustaniu",
};

/**
 * Konfiguracja nauczyciela:
 *  pensum   — tygodniowy obowiązkowy wymiar (u kadry kierowniczej po zniżce),
 *  dniPracy — dni tygodnia (1 = pn … 5 = pt), na które rozkłada się pensum:
 *             5 dni, 4 przy czterodniowym tygodniu, u dyrekcji dni z lekcjami,
 *  maks     — przydzielone godziny ponadwymiarowe w tygodniu (górny limit),
 *  tryb     — "tematy" (godziny z matrycy), "srednia" (pensum uśrednione),
 *             "staly" (stały tygodniowy plan, np. specjaliści) albo "pomin"
 *             (rozliczana inaczej — poza widokiem do wypłaty),
 *  dzienne  — przy trybie "srednia" i "staly": godziny w danym dniu tygodnia,
 *  od, do   — okres zatrudnienia (opcjonalnie).
 */
export const pensumNaDzien = (n) => n.pensum / n.dniPracy.length;

/**
 * Rozlicza jeden tydzień nauczyciela w obrębie miesiąca.
 *  realizacja — {data: godziny} zrealizowane i zaliczone (tryb "tematy"),
 *  kalendarz  — {data: opis} dni wolne od zajęć w szkole,
 *  decyzje    — {data: {odliczenie?, godziny?, uwaga?}} — nadpisują resztę.
 */
export function rozliczTydzien(
  n,
  { poniedzialekIso, miesiac, realizacja = {}, kalendarz = {}, decyzje = {} },
) {
  const naDzien = pensumNaDzien(n);
  const dni = [];
  let suma = 0;
  let pensum = 0;
  for (let i = 0; i < 5; i++) {
    const data = dodajDni(poniedzialekIso, i);
    const dt = i + 1;
    const decyzja = decyzje[data] ?? {};
    let odliczenie = decyzja.odliczenie || null;
    if (!odliczenie && !data.startsWith(miesiac)) odliczenie = "innyMiesiac";
    if (!odliczenie && kalendarz[data]) odliczenie = "wolne";
    if (!odliczenie && ((n.od && data < n.od) || (n.do && data > n.do)))
      odliczenie = "przedZatrudnieniem";
    const dzienPracy = n.dniPracy.includes(dt);
    let godziny = 0;
    if (!odliczenie) {
      if (decyzja.godziny != null) godziny = decyzja.godziny;
      else if (n.tryb === "tematy") godziny = realizacja[data] ?? 0;
      else godziny = n.dzienne?.[dt] ?? 0;
      if (dzienPracy) pensum += naDzien;
    }
    suma += godziny;
    dni.push({
      data,
      godziny,
      odliczenie,
      dzienPracy,
      uwaga: decyzja.uwaga ?? null,
    });
  }
  suma = r2(suma);
  pensum = r2(pensum);
  const nadPensum = r2(suma - pensum);
  const doRozliczenia = r2(Math.min(Math.max(0, nadPensum), n.maks));
  return {
    poniedzialek: poniedzialekIso,
    dni,
    suma,
    pensum,
    maks: n.maks,
    nadPensum,
    doRozliczenia,
  };
}

/** Poniedziałki tygodni, które mają choć jeden dzień roboczy w miesiącu "RRRR-MM". */
export function tygodnieMiesiaca(miesiac) {
  const out = [];
  for (const d of dniRobocze(`${miesiac}-01`, ostatniDzien(miesiac))) {
    const pn = dodajDni(d, 1 - dzienTygodnia(d));
    if (!out.includes(pn)) out.push(pn);
  }
  return out;
}

export const ostatniDzien = (miesiac) =>
  dodajDni(`${dodajDni(`${miesiac}-28`, 7).slice(0, 7)}-01`, -1);

/** Rozliczenie miesiąca: tygodnie, suma i godziny do wypłaty. */
export function rozliczMiesiac(n, { miesiac, ...dane }) {
  const tygodnie = tygodnieMiesiaca(miesiac).map((pn) =>
    rozliczTydzien(n, { poniedzialekIso: pn, miesiac, ...dane }),
  );
  const suma = r2(tygodnie.reduce((s, t) => s + t.doRozliczenia, 0));
  return { tygodnie, suma, doWyplaty: godzinyDoWyplaty(suma) };
}

/** Sam rachunek tygodnia z gotowych liczb. */
export function rachunekTygodnia({ suma, pensum, maks }) {
  const nadPensum = r2(suma - pensum);
  return {
    nadPensum,
    doRozliczenia: r2(Math.min(Math.max(0, nadPensum), maks)),
  };
}

/** "RRRR-MM", gdy okres to dokładnie jeden pełny miesiąc; inaczej null. */
export function pelnyMiesiac(od, doDnia) {
  if (!od || !doDnia || !od.endsWith("-01")) return null;
  const m = od.slice(0, 7);
  return doDnia === ostatniDzien(m) ? m : null;
}

/** Lekcje osoby z planu obowiązującego w miesiącu (bez IND): [[dzień, nr, "KL|gr;…", przedmiot]]. */
function lekcjePlanu(plany, nazwa, miesiac) {
  const p =
    plany
      .filter(
        (x) =>
          x.od <= ostatniDzien(miesiac) && (!x.do || x.do >= `${miesiac}-01`),
      )
      .at(-1) ?? null;
  return (p?.n[nazwa] ?? []).filter(
    (l) =>
      !String(l[2])
        .split(";")
        .every((u) => u.split("|")[0] === "IND"),
  );
}

/**
 * Konfiguracja domyślna z planu, gdy nie ma jej w pliku ani w arkuszu PLANOWE:
 * pensum 18, przydział = godziny tygodniowo w planie − 18; czterodniowy tydzień
 * pracy (1/4), gdy plan ma lekcje dokładnie w 4 dni, w innym razie 5 dni (1/5).
 * Do sprawdzenia przez kadry (niepełny etat, zniżki, pensum 22 lub 30).
 */
export function konfiguracjaDomyslna(nazwa, plany, miesiac) {
  const lekcje = lekcjePlanu(plany, nazwa, miesiac);
  const sloty = new Set(lekcje.map((l) => `${l[0]}|${l[1]}`));
  const dni = [...new Set(lekcje.map((l) => l[0]))]
    .filter((d) => d >= 1 && d <= 5)
    .sort();
  const pensum = 18;
  return {
    pensum,
    maks: Math.max(0, sloty.size - pensum),
    dniPracy: dni.length === 4 ? dni : [1, 2, 3, 4, 5],
    tryb: "tematy",
    domyslna: true,
    uwagi: "domyślne z planu — sprawdź pensum i przydział",
  };
}

/** Wagi pul z planu (gdy w miesiącu nie ma żadnej liczonej godziny). */
function pulePlanu(plany, nazwa, miesiac) {
  const w = {};
  for (const l of lekcjePlanu(plany, nazwa, miesiac))
    dodajPule(
      w,
      pulaLekcji(
        String(l[2])
          .split(";")
          .map((u) => u.split("|")[0]),
        l[3],
      ),
    );
  return w;
}

const NIEOBECNE = new Set(["nieobecnosc", "doskonalenie"]);
const sumaWag = (w) => Object.values(w).reduce((s, x) => s + x, 0);

/**
 * Odliczenie dnia z danych dziennika (art. 35 ust. 3f): nauczyciel był
 * nieobecny na wszystkich swoich lekcjach (L4, urlop, doskonalenie…) i tego
 * dnia nic nie realizował. Zadanie szkoły (wycieczka, delegacja) się liczy,
 * więc nie odlicza dnia. Zwraca {odliczenie, opis} albo null.
 */
export function odliczenieZDziennika(c) {
  const lekcje = c.lekcje.filter(
    (l) => l.status !== "przeniesiona" && l.status !== "ind",
  );
  if (!lekcje.length || c.doZliczenia || c.dorazne) return null;
  if (!lekcje.every((l) => NIEOBECNE.has(l.status))) return null;
  const powody = [...new Set(lekcje.map((l) => l.powod).filter(Boolean))];
  return {
    odliczenie: lekcje.some((l) => l.status === "doskonalenie")
      ? "doskonalenie"
      : "nieobecnosc",
    opis: powody.join(", ") || "nieobecność (powód nieznany)",
  };
}

/**
 * Rozliczenie miesiąca wszystkich osób z wyniku policz() za pełny miesiąc.
 *  konfiguracja — {klucz osoby: konfiguracja} (z PLANOWE albo pliku JSON),
 *  decyzje      — {klucz: {data: {odliczenie: klucz | "", uwaga?}}}: "" znosi
 *                 odliczenie wyliczone z dziennika,
 *  kalendarz    — {wolne: {data: opis}, czesciowo: {data: opis}},
 *  plany        — plany lekcji (konfiguracja domyślna i pule bez godzin).
 */
export function rozliczOkres({
  wynik,
  konfiguracja = {},
  decyzje = {},
  kalendarz = {},
  plany = [],
}) {
  const miesiac = pelnyMiesiac(wynik.od, wynik.do);
  if (!miesiac) return null;
  const wolne = kalendarz.wolne ?? {};
  const osoby = [];
  const pominieci = [];
  for (const n of wynik.nauczyciele) {
    const zapisana = konfiguracja[n.klucz];
    // „Inne rozliczenie” (np. dyrekcja, osoby rozliczane osobno) — poza widokiem do wypłaty.
    if (zapisana?.tryb === "pomin") {
      pominieci.push(n.wyswietlana);
      continue;
    }
    const konf = zapisana ?? konfiguracjaDomyslna(n.nazwa, plany, miesiac);
    const dec = decyzje[n.klucz] ?? {};
    const realizacja = {};
    const auto = {};
    const doDecyzji = [];
    const dni = wynik.dni.filter((d) => d.startsWith(miesiac));
    for (const d of dni) {
      const c = n.komorki[d];
      realizacja[d] = c.doZliczenia;
      if (c.wolne) continue;
      const a = odliczenieZDziennika(c);
      if (a) auto[d] = a;
      else if (kalendarz.czesciowo?.[d] && c.plan)
        doDecyzji.push({
          data: d,
          opis: `${kalendarz.czesciowo[d]} — jeśli tego dnia nauczyciel nie miał zajęć, odlicz dzień (bez zajęć); jeśli miał, zostaw`,
          propozycja: "bezZajec",
        });
      else if (c.lekcje.some((l) => l.status === "nieobecnosc")) {
        const powody = [
          ...new Set(
            c.lekcje
              .filter((l) => l.status === "nieobecnosc")
              .map((l) => l.powod || "powód nieznany"),
          ),
        ].join(", ");
        doDecyzji.push({
          data: d,
          opis: `nieobecność na części lekcji (${powody}) — pensum bez zmian, godziny się odpracowuje; odlicz dzień tylko, jeśli zwolnienie albo urlop obejmuje cały dzień`,
          propozycja: null,
        });
      } else if (
        !c.lekcje.length &&
        !c.doZliczenia &&
        konf.dniPracy.includes(dzienTygodnia(d))
      ) {
        // Dzień bez lekcji między dniami nieobecności całodziennej (np. L4 pn–śr przy wolnym wtorku).
        const sasiad = (krok) => {
          let x = dodajDni(d, krok);
          while (dzienTygodnia(x) % 6 === 0) x = dodajDni(x, krok);
          const cs = n.komorki[x];
          return cs && odliczenieZDziennika(cs);
        };
        const przed = sasiad(-1),
          po = sasiad(1);
        if (przed && po)
          doDecyzji.push({
            data: d,
            opis: `dzień bez lekcji między dniami nieobecności (${przed.opis}) — jeśli zwolnienie albo urlop obejmuje ten dzień, odlicz go`,
            propozycja: przed.odliczenie,
          });
      }
    }
    const decyzjeSilnika = {};
    for (const d of dni) {
      const reczna = dec[d];
      if (reczna && "odliczenie" in reczna)
        decyzjeSilnika[d] = {
          odliczenie: reczna.odliczenie || null,
          uwaga: reczna.uwaga ?? "decyzja w generatorze",
        };
      else if (auto[d])
        decyzjeSilnika[d] = {
          odliczenie: auto[d].odliczenie,
          uwaga: auto[d].opis,
        };
    }
    const m = rozliczMiesiac(konf, {
      miesiac,
      realizacja,
      kalendarz: wolne,
      decyzje: decyzjeSilnika,
    });
    const odliczone = new Set(
      m.tygodnie
        .flatMap((t) => t.dni)
        .filter((x) => x.odliczenie)
        .map((x) => x.data),
    );
    const liczone = dni.filter((d) => !odliczone.has(d));

    // Doraźne zastępstwa (art. 35 ust. 2a, 3d): tylko zrealizowane, z dni nieodliczonych, z pulą oddziału.
    const dorazneLista = liczone.flatMap((d) =>
      n.komorki[d].dorazneLekcje.map((z) => ({ data: d, ...z })),
    );
    const dorazne = dorazneLista.length;
    const dorazneWPulach = {};
    for (const z of dorazneLista) dodajPule(dorazneWPulach, z.pule);

    // Pule godzin ponadwymiarowych: proporcjonalnie do godzin liczonych w miesiącu.
    let podstawa = {};
    let zrodloPul = "godziny liczone w miesiącu";
    if (konf.tryb === "tematy")
      for (const d of liczone) dodajPule(podstawa, n.komorki[d].pule);
    if (!sumaWag(podstawa)) {
      podstawa = { ...(konf.rozdzialy ?? {}) };
      zrodloPul = "podział z arkusza PLANOWE";
    }
    if (!sumaWag(podstawa)) {
      podstawa = pulePlanu(plany, n.nazwa, miesiac);
      zrodloPul = "plan lekcji";
    }
    if (!sumaWag(podstawa)) zrodloPul = null;
    const ponad = sumaWag(podstawa)
      ? podzielProporcjonalnie(m.doWyplaty, podstawa)
      : m.doWyplaty
        ? { [NIEPRZYPISANE]: m.doWyplaty }
        : {};
    const pule = {};
    for (const p of [...PULE, NIEPRZYPISANE]) {
      const x = {
        ponadwymiarowe: ponad[p] ?? 0,
        dorazne: r2(dorazneWPulach[p] ?? 0),
      };
      x.razem = r2(x.ponadwymiarowe + x.dorazne);
      if (p !== NIEPRZYPISANE || x.razem) pule[p] = x;
    }

    const doskonalenieDni = m.tygodnie
      .flatMap((t) => t.dni)
      .filter((x) => x.odliczenie === "doskonalenie").length;
    const doskonalenieGodz = dni.reduce(
      (s, d) => s + n.komorki[d].doskonalenie,
      0,
    );
    const uwagi = [];
    if (konf.domyslna) uwagi.push(konf.uwagi);
    if (!n.wPlanie && !zapisana)
      uwagi.push("osoby nie ma w planie lekcji — tylko doraźne zastępstwa");
    const ponadPrzydzial = m.tygodnie.filter((t) => t.nadPensum > t.maks);
    if (ponadPrzydzial.length && konf.maks === 0 && n.wPlanie)
      uwagi.push(
        "godziny ponad pensum bez przydziału ponadwymiarowych — nie są płatne (sprawdź przydział)",
      );
    osoby.push({
      klucz: n.klucz,
      nazwa: n.nazwa,
      wyswietlana: n.wyswietlana,
      konf,
      ...m,
      dorazne,
      dorazneLista,
      doskonalenieDni,
      doskonalenieGodz,
      razem: r2(m.doWyplaty + dorazne),
      pule,
      podstawaPul: podstawa,
      zrodloPul,
      odliczeniaAuto: auto,
      doDecyzji: doDecyzji.filter((x) => !(x.data in dec)),
      decyzje: dec,
      uwagi,
    });
  }
  const sumy = { doWyplaty: 0, dorazne: 0, razem: 0, pule: {} };
  for (const o of osoby) {
    sumy.doWyplaty += o.doWyplaty;
    sumy.dorazne += o.dorazne;
    sumy.razem = r2(sumy.razem + o.razem);
    for (const [p, x] of Object.entries(o.pule)) {
      const s = (sumy.pule[p] ??= { ponadwymiarowe: 0, dorazne: 0, razem: 0 });
      s.ponadwymiarowe = r2(s.ponadwymiarowe + x.ponadwymiarowe);
      s.dorazne = r2(s.dorazne + x.dorazne);
      s.razem = r2(s.razem + x.razem);
    }
  }
  return { miesiac, osoby, sumy, pominieci };
}

/** Wiersz rachunku tygodnia do wyświetlenia: „18 − 1 × 18/5 = 14,4”. */
export function opisTygodnia(t, konf) {
  const f = (x) => String(r2(x)).replace(".", ",");
  const odl = t.dni.filter((d) => d.odliczenie && d.dzienPracy);
  const naDzien = `${f(konf.pensum)}/${konf.dniPracy.length}`;
  const pensum = odl.length
    ? `${f(konf.pensum)} − ${odl.length} × ${naDzien} = ${f(t.pensum)}`
    : f(t.pensum);
  return {
    pensum,
    odliczenia: odl.map((d) => ({
      data: d.data,
      powod: d.odliczenie,
      uwaga: d.uwaga,
    })),
    nadPensum: `${f(t.suma)} − ${f(t.pensum)} = ${f(t.nadPensum)}`,
    doRozliczenia:
      t.nadPensum > t.maks
        ? `${f(t.doRozliczenia)} (ograniczone do przydziału ${f(t.maks)})`
        : t.nadPensum < 0
          ? "0 (poniżej pensum)"
          : f(t.doRozliczenia),
  };
}
