// Konfiguracja nauczycieli do rozliczenia (pensum, przydział godzin
// ponadwymiarowych, dni pracy, uśrednienie, podział na rozdziały) odtworzona
// z arkusza PLANOWE / ROZLICZONE szkoły — jak w aplikacji rozliczanie-godzin.
// Arkusz ma wiersze = dni i bloki tygodniowe, kolumny = nauczyciele (od G).
// Konfiguracja zostaje na komputerze użytkownika (plik JSON), nie na stronie.
import { personKey, guessPerson } from "../update/checks.mjs";
import {
  r2,
  rozliczMiesiac,
  pensumNaDzien,
  planyMiesiaca,
  planTygodnia,
  profilWPlanie,
  tygodnieMiesiaca,
} from "./rozliczenie.mjs";
import { dzienTygodnia } from "./silnik.mjs";

const liczba = (v) =>
  v === "" || v == null || isNaN(Number(String(v).replace(",", ".")))
    ? null
    : Number(String(v).replace(",", "."));
const DNI = ["poniedziałek", "wtorek", "środa", "czwartek", "piątek"];

function dataIso(v) {
  const s = String(v ?? "").trim();
  if (/^\d+(\.\d+)?$/.test(s))
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 864e5)
      .toISOString()
      .slice(0, 10);
  const m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
}

/** Nagłówek kolumny („Nazwisko Imię\nPLAN LEKCJI (zniżka)”) → „Nazwisko Imię”. */
export const nazwaZNaglowka = (h) =>
  String(h)
    .split("\n")[0]
    .replace(/\(.*?\)|\[.*?\]/g, "")
    .replace(/\s+(PLAN LEKCJI|UŚREDNIENIE)\s*$/i, "")
    .replace(/\s*-\s*/g, "-")
    .replace(/\s+/g, " ")
    .trim();

/** Arkusz z dniami i blokami tygodni → {osoby: [{naglowek, nazwa, tygodnie}], wolne}. */
export function czytajArkusz(wiersze, { miesiac }) {
  const naglowek = wiersze[0] ?? [];
  const kolumny = [];
  for (let c = 6; c < naglowek.length; c++)
    if (String(naglowek[c] ?? "").trim()) kolumny.push(c);
  const osoby = kolumny.map((c) => ({
    kol: c,
    naglowek: String(naglowek[c]),
    nazwa: nazwaZNaglowka(naglowek[c]),
    tygodnie: [],
  }));
  const wolne = {};
  let dni = [];
  let tydz = null;
  for (const w of wiersze.slice(1)) {
    const etykieta = String(w[2] ?? "").trim();
    const data = dataIso(w[1]);
    if (data && DNI.includes(etykieta.toLowerCase())) {
      if (!data.startsWith(miesiac)) break;
      if (String(w[4] ?? "").trim() === "nie")
        wolne[data] = String(w[5] || "wolne").trim();
      dni.push({ data, w });
      continue;
    }
    if (etykieta === "SUMA") {
      tydz = osoby.map((o) => ({
        dni: dni.map((d) => ({ data: d.data, wartosc: d.w[o.kol] ?? "" })),
        suma: liczba(w[o.kol]),
      }));
      tydz.forEach((t, i) => osoby[i].tygodnie.push(t));
      dni = [];
      continue;
    }
    if (!tydz) continue;
    const pole = {
      PENSUM: "pensum",
      "MAKS. PONADWYM.": "maks",
      UŚREDNIENIE: "usrednienie",
      "godziny wg pabs [wiersz kontrolny]": "plan",
    }[etykieta];
    if (pole) tydz.forEach((t, i) => (t[pole] = liczba(w[osoby[i].kol])));
    if (etykieta === "PONADWYMIAROWE DO WYPŁATY") break;
  }
  return { osoby, wolne };
}

const najczestsza = (xs) => {
  const c = new Map();
  for (const x of xs.filter((x) => typeof x === "number"))
    c.set(x, (c.get(x) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};

/** Dni pracy: 5 albo dni z lekcjami w planie — wariant zgodny z pensum tygodni w arkuszu. */
function wybierzDniPracy(o, n, { miesiac, kalendarz, dniZLekcjami, tygodnie }) {
  const zLekcjami = dniZLekcjami ?? [];
  const warianty = [[1, 2, 3, 4, 5]];
  if (zLekcjami.length && zLekcjami.length < 5) warianty.push(zLekcjami);
  const ocena = (dniPracy) => {
    const m = rozliczMiesiac({ ...n, dniPracy }, { miesiac, kalendarz });
    return m.tygodnie.filter((t, i) => {
      if (tygodnie && !tygodnie.has(i)) return false;
      const p = o.tygodnie[i]?.pensum;
      if (typeof p !== "number") return false;
      const k = (t.pensum - p) / pensumNaDzien({ ...n, dniPracy });
      return Math.abs(k - Math.round(k)) < 0.02 && k > -0.01;
    }).length;
  };
  return warianty.map((d) => [d, ocena(d)]).sort((a, b) => b[1] - a[1])[0][0];
}

/**
 * Skoroszyt PLANOWE (albo ROZLICZONE) → {konfiguracja: {klucz: konf}, nierozpoznane, miesiac}.
 *  nazwy     — nazwiska z planu lekcji („Imię Nazwisko”), do dopasowania kluczy,
 *  dniLekcji — (nazwa z planu) → dni tygodnia z lekcjami,
 *  plany     — plany lekcji: przy zmianie planu w miesiącu przydział (MAKS.
 *              PONADWYM.) i dni pracy osobno dla tygodni każdego planu (wgPlanu).
 */
export function konfiguracjaZArkusza(
  arkusze,
  { nazwy = [], dniLekcji, plany = [] } = {},
) {
  const wiersze = arkusze["godziny rozliczone"] ?? arkusze["godziny planowe"];
  if (!wiersze)
    throw Error(
      "to nie jest arkusz PLANOWE ani ROZLICZONE (brak zakładki „godziny planowe”).",
    );
  const pierwszaData = wiersze
    .slice(1)
    .map((w) => w[1])
    .find((v) => /^\d{5}$/.test(String(v ?? "").trim()) || dataIso(v));
  const miesiac = dataIso(pierwszaData)?.slice(0, 7);
  if (!miesiac) throw Error("nie znaleziono dat w kolumnie B arkusza.");
  const { osoby, wolne } = czytajArkusz(wiersze, { miesiac });
  const kalendarz = Object.fromEntries(
    Object.keys(wolne).map((d) => [d, "wolne"]),
  );
  const specjalisci = new Set(
    (arkusze["plan psycholog-pedagog"] ?? [])
      .flat()
      .map((v) => nazwaZNaglowka(v ?? ""))
      .filter(Boolean),
  );
  const dopasuj = (nazwa) => {
    const k = personKey(nazwa);
    const zPlanu =
      nazwy.find((x) => personKey(x) === k) ?? guessPerson(nazwa, nazwy);
    return zPlanu
      ? { klucz: personKey(zPlanu), zPlanu }
      : { klucz: k, zPlanu: null };
  };
  const konfiguracja = {};
  const nierozpoznane = [];
  for (const o of osoby) {
    if (/PLAN LEKCJI/i.test(o.naglowek)) continue;
    const maks = najczestsza(o.tygodnie.map((t) => t.maks)) ?? 0;
    const planGodz = najczestsza(o.tygodnie.map((t) => t.plan));
    const usr = najczestsza(o.tygodnie.map((t) => t.usrednienie));
    const srednia = /UŚREDNIENIE/i.test(o.naglowek);
    const pelnePensum = o.tygodnie
      .filter(
        (t) => t.dni.length === 5 && !t.dni.some((d) => kalendarz[d.data]),
      )
      .map((t) => t.pensum);
    const pensum =
      maks > 0 && (srednia ? usr : planGodz) != null
        ? r2((srednia ? usr : planGodz) - maks)
        : (najczestsza(pelnePensum) ?? 18);
    const tryb = srednia
      ? "srednia"
      : specjalisci.has(o.nazwa) || pensum >= 22
        ? "staly"
        : "tematy";
    const pelny = o.tygodnie.find(
      (t) =>
        t.dni.length === 5 && t.dni.every((d) => liczba(d.wartosc) != null),
    );
    const dzienne =
      tryb === "tematy" || !pelny
        ? undefined
        : Object.fromEntries(
            pelny.dni.map((d) => [dzienTygodnia(d.data), liczba(d.wartosc)]),
          );
    const od = o.tygodnie
      .flatMap((t) => t.dni)
      .find((d) => d.wartosc !== "x" && !kalendarz[d.data])?.data;
    const { klucz, zPlanu } = dopasuj(o.nazwa);
    if (!zPlanu) nierozpoznane.push(o.nazwa);
    const n = {
      nazwa: o.nazwa,
      tryb,
      pensum,
      maks,
      dniPracy: [1, 2, 3, 4, 5],
      ...(dzienne && { dzienne }),
      ...(od > `${miesiac}-02` && { od }),
    };
    if (tryb === "tematy")
      n.dniPracy = wybierzDniPracy(o, n, {
        miesiac,
        kalendarz,
        dniZLekcjami: zPlanu && dniLekcji ? dniLekcji(zPlanu) : null,
      });
    // Tygodnie arkusza według planu lekcji, który w nich obowiązywał.
    const pm = planyMiesiaca(plany, miesiac);
    if (pm.length && zPlanu) {
      const indeksy = new Map();
      tygodnieMiesiaca(miesiac).forEach((pn, i) => {
        const p = planTygodnia(pm, pn, miesiac).plan;
        if (p) indeksy.set(p, [...(indeksy.get(p) ?? []), i]);
      });
      n.wgPlanu = {};
      for (const [p, idx] of indeksy) {
        const e = {
          maks: najczestsza(idx.map((i) => o.tygodnie[i]?.maks)) ?? n.maks,
          dniPracy: n.dniPracy,
        };
        if (tryb === "tematy")
          e.dniPracy = wybierzDniPracy(
            o,
            { ...n, maks: e.maks },
            {
              miesiac,
              kalendarz,
              dniZLekcjami: profilWPlanie(p, zPlanu).dni,
              tygodnie: new Set(idx),
            },
          );
        n.wgPlanu[p.od] = e;
      }
    }
    if (/zniżka/i.test(o.naglowek)) n.uwagi = "zniżka — kadra kierownicza";
    konfiguracja[klucz] = n;
  }
  // Podział na rozdziały z „planowe rozl. wg rozdziałów” — dla osób bez lekcji w planie (specjaliści).
  const rozdz = arkusze["planowe rozl. wg rozdziałów"];
  if (rozdz) {
    const nag = (rozdz[0] ?? []).map((x) => String(x ?? "").trim());
    const kolumny = ["80115", "80117", "80118", "KKZ"]
      .map((r) => [r, nag.indexOf(r)])
      .filter(([, i]) => i >= 0);
    for (const w of rozdz.slice(1)) {
      if (!String(w[0] ?? "").trim()) continue;
      const { klucz } = dopasuj(nazwaZNaglowka(w[0]));
      const wagi = Object.fromEntries(
        kolumny
          .map(([r, i]) => [r, liczba(w[i]) ?? 0])
          .filter(([, v]) => v > 0),
      );
      if (konfiguracja[klucz] && Object.keys(wagi).length)
        konfiguracja[klucz].rozdzialy = wagi;
    }
  }
  return { konfiguracja, nierozpoznane, miesiac };
}

/** Plik konfiguracji (JSON na komputerze użytkownika). */
export const WERSJA_PLIKU = 1;
export function plikKonfiguracji(konfiguracja, decyzje, nieobecnosci = {}) {
  return JSON.stringify(
    {
      rodzaj: "rozliczenie-konfiguracja",
      wersja: WERSJA_PLIKU,
      konfiguracja,
      decyzje,
      // Okresy nieobecności: tylko daty i rodzaj (bez powodu, np. L4).
      nieobecnosci,
    },
    null,
    1,
  );
}
export function czytajPlikKonfiguracji(tekst) {
  const j = JSON.parse(tekst);
  if (j?.rodzaj !== "rozliczenie-konfiguracja")
    throw Error("to nie jest plik konfiguracji rozliczenia.");
  return {
    konfiguracja: j.konfiguracja ?? {},
    decyzje: j.decyzje ?? {},
    nieobecnosci: j.nieobecnosci ?? {},
  };
}
