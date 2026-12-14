// Praktyki zawodowe (miesiąc u pracodawcy): lekcje z tymi klasami nie odbywają
// się i nie liczą się nauczycielom, a zastępstwo w tym czasie jest
// „Dodatkowo płatne” (nie „Godzina do zliczenia”, jak przy wycieczce) —
// decyzja użytkownika z 02.12.2026. Jedno źródło okresów i klas: PRACTICE
// w src/lib/update/checks.mjs (kontrola strony aktualizacji). Kolejne praktyki
// (np. klasy 4 technikum od 22.02.2027) dopisz tam z listą klas.
import { PRACTICE } from "../update/checks.mjs";

const pl = (d) => d.split("-").reverse().join(".");
export const PRAKTYKI = PRACTICE.map((p) => ({
  od: p.from,
  do: p.to,
  oddzialy: [...p.classes],
  opis: `praktyki zawodowe ${p.classes.join(", ")} (${pl(p.from).slice(0, 5)}–${pl(p.to)})`,
}));
