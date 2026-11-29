// Raporty /raport: rejestr (src/content/raporty.json) i kontrola plików w
// public/raport/. Serwis nigdy nie publikuje jawnych raportów — wyłącznie
// pliki zaszyfrowane przez generator (AES-GCM, klucz z hasła przez PBKDF2).
import fs from "node:fs";
import path from "node:path";
import { validDate } from "./schema.mjs";

export const REPORT_DIR = "public/raport";
export const REGISTRY = "src/content/raporty.json";
export const MIN_ITERATIONS = 600000;

// Ślady jawnych danych raportu (struktura generatora przed zaszyfrowaniem).
const PLAINTEXT_MARKERS = ['id="dane"', '"rows"', '"oc":', '"u":"'];
const B64 = /^[A-Za-z0-9+/_-]+={0,2}$/;

export function checkEncryptedReport(html, name = "raport") {
  const fail = (why) => {
    throw Error(`Raport ${name}: ${why}`);
  };
  if (typeof html !== "string" || !html) fail("pusty plik");
  if (!/<html\b[^>]*\bdata-szyfr="v1"/i.test(html))
    fail('brak znacznika <html data-szyfr="v1">');
  for (const marker of PLAINTEXT_MARKERS)
    if (html.includes(marker))
      fail(
        `jawne dane raportu (znaleziono ${marker}) — wolno tylko szyfrogram`,
      );
  const blocks = [
    ...html.matchAll(
      /<script\b[^>]*\btype="application\/json"[^>]*>([\s\S]*?)<\/script>/gi,
    ),
  ];
  const cipher = blocks.filter((b) => /\bid="szyfr"/i.test(b[0]));
  if (cipher.length !== 1 || blocks.length !== 1)
    fail(
      'wymagany dokładnie jeden blok <script type="application/json" id="szyfr">',
    );
  let data;
  try {
    data = JSON.parse(cipher[0][1]);
  } catch {
    fail("blok #szyfr nie jest poprawnym JSON-em");
  }
  if (data?.v !== 1) fail("pole v musi mieć wartość 1");
  if (!Number.isInteger(data.iter) || data.iter < MIN_ITERATIONS)
    fail(`pole iter musi wynosić co najmniej ${MIN_ITERATIONS}`);
  for (const key of ["salt", "iv", "data"])
    if (typeof data[key] !== "string" || !B64.test(data[key]))
      fail(`pole ${key} musi być niepustym tekstem base64`);
  return data;
}

export function validateRegistry(registry) {
  if (!Array.isArray(registry))
    throw Error("Rejestr raportów musi być listą obiektów");
  const files = new Set();
  for (const [i, r] of registry.entries()) {
    const at = `Rejestr raportów, pozycja ${i + 1}`;
    if (!r || typeof r !== "object") throw Error(`${at}: oczekiwano obiektu`);
    if (
      typeof r.plik !== "string" ||
      !/^[A-Za-z0-9._-]+\.html$/.test(r.plik) ||
      r.plik.startsWith(".")
    )
      throw Error(`${at}: pole plik musi być nazwą pliku .html bez ścieżki`);
    if (files.has(r.plik)) throw Error(`${at}: powtórzony plik ${r.plik}`);
    files.add(r.plik);
    if (typeof r.tytul !== "string" || !r.tytul.trim())
      throw Error(`${at}: pole tytul nie może być puste`);
    if (!validDate(r.stan))
      throw Error(`${at}: pole stan wymaga daty RRRR-MM-DD`);
    if (r.opis !== undefined && typeof r.opis !== "string")
      throw Error(`${at}: pole opis musi być tekstem`);
  }
  return registry;
}

// Rejestr + pliki: każdy wpis ma plik, każdy plik ma wpis i jest szyfrogramem.
export function validateReports(root = ".") {
  const registry = validateRegistry(
    JSON.parse(fs.readFileSync(path.join(root, REGISTRY), "utf8")),
  );
  const dir = path.join(root, REPORT_DIR);
  const present = fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
  const listed = new Set(registry.map((r) => r.plik));
  for (const name of present)
    if (!listed.has(name))
      throw Error(
        `public/raport/${name}: plik spoza rejestru ${REGISTRY} (w tym katalogu dozwolone są tylko zaszyfrowane raporty z rejestru)`,
      );
  for (const r of registry) {
    if (!present.includes(r.plik))
      throw Error(`Rejestr wskazuje brakujący plik public/raport/${r.plik}`);
    const file = path.join(dir, r.plik);
    if (!fs.statSync(file).isFile())
      throw Error(`public/raport/${r.plik} nie jest plikiem`);
    checkEncryptedReport(fs.readFileSync(file, "utf8"), r.plik);
  }
  return [...registry].sort(
    (a, b) => b.stan.localeCompare(a.stan) || a.tytul.localeCompare(b.tytul),
  );
}
