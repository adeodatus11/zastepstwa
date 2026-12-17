// Składa public/raport/generator-zastepstw.html (kontrola powodów nieobecności
// i form płatności). Ten sam bundler, plany i kalendarz, co w generatorze godzin.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zbuduj as zloz } from "./generator-godzin.mjs";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
export const WYJSCIE = "public/raport/generator-zastepstw.html";
export const zbuduj = (root = ROOT) =>
  zloz(root, "src/lib/kontrola/app.mjs", "src/lib/kontrola/szablon.html");

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const html = zbuduj();
  const cel = path.join(ROOT, WYJSCIE);
  const stary = fs.existsSync(cel) ? fs.readFileSync(cel, "utf8") : null;
  if (stary !== html) fs.writeFileSync(cel, html);
  console.log(`${WYJSCIE}: ${stary === html ? "bez zmian" : "zapisano"}`);
}
