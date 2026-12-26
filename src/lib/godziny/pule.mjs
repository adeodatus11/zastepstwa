// Pule wypłat (rozdziały klasyfikacji budżetowej), tak jak w arkuszu PLANOWE
// („planowe rozl. wg rozdziałów”) i w aplikacji rozliczanie-godzin:
//   80115 — technikum (oddziały „1TFA”, „2TH”…),
//   80117 — branżowa szkoła I stopnia (oddziały „1FA”, „2K”, „1WA”…),
//   80118 — branżowa szkoła II stopnia (oddziały „1B”, „3B”), przedmioty ogólnokształcące,
//   KKZ   — branżowa szkoła II stopnia, przedmioty zawodowe; także kursy KKZ.

export const PULE = ["80115", "80117", "80118", "KKZ"];
export const NIEPRZYPISANE = "?";
export const NAZWY_PUL = {
  80115: "Technikum",
  80117: "BS I",
  80118: "BS II – ogólne",
  KKZ: "BS II – zawodowe (KKZ)",
  [NIEPRZYPISANE]: "nieprzypisane",
};

/** Nazwa puli z numerem rozdziału: „Technikum (80115)”, „BS II – zawodowe (KKZ)”. */
export const etykietaPuli = (p) =>
  /^\d+$/.test(p) ? `${NAZWY_PUL[p]} (${p})` : NAZWY_PUL[p];

const OGOLNE =
  /^(język (?!.*zawodow)|matematyka|biologia|chemia|fizyka|geografia|historia|informatyka|wychowanie|edukacja|biznes|wiedza o|podstawy przedsiębiorczości|filozofia|plastyka|muzyka|etyka|religia|zajęcia z wychowawcą)/i;

/** Przedmiot ogólnokształcący (nie zawodowy). */
export const przedmiotOgolny = (przedmiot) =>
  OGOLNE.test(String(przedmiot ?? "").trim());

/** Pula lekcji z kodu oddziału (skrót z planu) i przedmiotu; null — nie da się ustalić (np. IND). */
export function pulaOddzialu(oddzial, przedmiot = "") {
  const o = String(oddzial ?? "").trim();
  if (!o || /^IND$/i.test(o)) return null;
  if (/KKZ/i.test(o)) return "KKZ";
  if (/^\d+\s*T/i.test(o)) return "80115";
  if (/^\d+\s*B/i.test(o)) return przedmiotOgolny(przedmiot) ? "80118" : "KKZ";
  if (/^\d+\s*[A-ZĄĆĘŁŃÓŚŹŻ]/i.test(o)) return "80117";
  return null;
}

/**
 * Wagi pul jednej godziny lekcyjnej: lekcja kilku oddziałów z różnych pul
 * dzieli się po równo (np. 1FA + 1TFA → po 0,5). Bez pul — „?”.
 */
export function pulaLekcji(oddzialy, przedmiot = "") {
  const pule = [
    ...new Set(oddzialy.map((o) => pulaOddzialu(o, przedmiot)).filter(Boolean)),
  ];
  if (!pule.length) return { [NIEPRZYPISANE]: 1 };
  return Object.fromEntries(pule.map((p) => [p, 1 / pule.length]));
}

/** Dodaje wagi do licznika pul. */
export function dodajPule(cel, wagi, ile = 1) {
  for (const [p, w] of Object.entries(wagi)) cel[p] = (cel[p] ?? 0) + w * ile;
  return cel;
}

/** Dzieli godziny proporcjonalnie do wag metodą największych reszt (części sumują się do całości). */
export function podzielProporcjonalnie(godziny, wagi) {
  const klucze = Object.keys(wagi).filter((k) => wagi[k] > 0);
  const suma = klucze.reduce((s, k) => s + wagi[k], 0);
  if (!suma || !godziny) return {};
  const calkowite = Number.isInteger(godziny);
  const surowe = klucze.map((k) => [k, (godziny * wagi[k]) / suma]);
  if (!calkowite)
    return Object.fromEntries(
      surowe.map(([k, v]) => [k, Math.round(v * 100) / 100]),
    );
  const wynik = Object.fromEntries(surowe.map(([k, v]) => [k, Math.floor(v)]));
  let reszta = godziny - Object.values(wynik).reduce((s, v) => s + v, 0);
  for (const [k] of surowe
    .slice()
    .sort((a, b) => (b[1] % 1) - (a[1] % 1) || wagi[b[0]] - wagi[a[0]])) {
    if (reszta <= 0) break;
    wynik[k]++;
    reszta--;
  }
  return wynik;
}
