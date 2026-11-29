// Raporty /raport: rejestry (src/content/raporty.json, generatory.json) i
// kontrola plików w public/raport/. Serwis nigdy nie publikuje jawnych
// raportów. Do public/raport/ trafiają wyłącznie:
//  - raporty zaszyfrowane przez generator (AES-GCM, klucz z hasła przez PBKDF2),
//  - generatory: pojedyncze pliki HTML z programem, który liczy raport lokalnie
//    w przeglądarce nauczyciela (bez danych, z CSP blokującym sieć).
import fs from "node:fs";
import path from "node:path";
import { validDate } from "./schema.mjs";

export const REPORT_DIR = "public/raport";
export const REGISTRY = "src/content/raporty.json";
export const GENERATOR_REGISTRY = "src/content/generatory.json";
export const MIN_ITERATIONS = 600000;
export const GENERATOR_MAX_BYTES = 2 * 1024 * 1024;
export const GENERATOR_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:";

// Ślady jawnych danych raportu (struktura generatora przed zaszyfrowaniem).
const PLAINTEXT_MARKERS = ['id="dane"', '"rows"', '"oc":', '"u":"'];
const B64 = /^[A-Za-z0-9+/_-]+={0,2}$/;
const FILE_NAME = /^[A-Za-z0-9._-]+\.html$/;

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

// Generator nie zawiera danych — tylko kod, szablony i ewentualnie plan lekcji.
// Kontrola pilnuje, żeby nikt nie podmienił go na plik z danymi (np. gotowym
// raportem): CSP bez sieci, brak śladów danych, tylko jawnie dozwolone bloki
// JSON (`bloki` z rejestru) i limit rozmiaru.
export function checkGenerator(html, name = "generator", bloki = []) {
  const fail = (why) => {
    throw Error(`Generator ${name}: ${why}`);
  };
  if (typeof html !== "string" || !html) fail("pusty plik");
  if (Buffer.byteLength(html) > GENERATOR_MAX_BYTES)
    fail(`plik większy niż ${GENERATOR_MAX_BYTES / 1024 / 1024} MB`);
  const csp = html.match(
    /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"/i,
  );
  if (csp?.[1] !== GENERATOR_CSP)
    fail(`wymagany CSP blokujący sieć: ${GENERATOR_CSP}`);
  for (const marker of PLAINTEXT_MARKERS)
    if (html.includes(marker))
      fail(`jawne dane raportu (znaleziono ${marker})`);
  const allowed = new Set(bloki);
  for (const b of html.matchAll(
    /<script\b[^>]*\btype="application\/json"[^>]*>/gi,
  )) {
    const id = /\bid="([^"]*)"/i.exec(b[0])?.[1];
    if (!allowed.has(id))
      fail(
        `niedozwolony blok JSON ${id ? `#${id}` : "bez id"} (dozwolone bloki wpisuje się w ${GENERATOR_REGISTRY}, pole bloki)`,
      );
  }
  return true;
}

function checkEntries(list, label, extra) {
  if (!Array.isArray(list)) throw Error(`${label} musi być listą obiektów`);
  const files = new Set();
  for (const [i, r] of list.entries()) {
    const at = `${label}, pozycja ${i + 1}`;
    if (!r || typeof r !== "object") throw Error(`${at}: oczekiwano obiektu`);
    if (
      typeof r.plik !== "string" ||
      !FILE_NAME.test(r.plik) ||
      r.plik.startsWith(".")
    )
      throw Error(`${at}: pole plik musi być nazwą pliku .html bez ścieżki`);
    if (files.has(r.plik)) throw Error(`${at}: powtórzony plik ${r.plik}`);
    files.add(r.plik);
    if (typeof r.tytul !== "string" || !r.tytul.trim())
      throw Error(`${at}: pole tytul nie może być puste`);
    if (r.opis !== undefined && typeof r.opis !== "string")
      throw Error(`${at}: pole opis musi być tekstem`);
    extra(r, at);
  }
  return list;
}

export function validateRegistry(registry) {
  return checkEntries(registry, "Rejestr raportów", (r, at) => {
    if (!validDate(r.stan))
      throw Error(`${at}: pole stan wymaga daty RRRR-MM-DD`);
  });
}

export function validateGeneratorRegistry(registry) {
  return checkEntries(registry, "Rejestr generatorów", (r, at) => {
    if (
      r.bloki !== undefined &&
      !(
        Array.isArray(r.bloki) &&
        r.bloki.every((b) => typeof b === "string" && b)
      )
    )
      throw Error(`${at}: pole bloki musi być listą identyfikatorów`);
  });
}

const readJson = (root, file) =>
  JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));

// Rejestry + pliki: każdy wpis ma plik, każdy plik ma wpis; raporty są
// szyfrogramami, generatory — programami bez danych.
export function validateReports(root = ".") {
  const registry = validateRegistry(readJson(root, REGISTRY));
  const generators = validateGeneratorRegistry(
    readJson(root, GENERATOR_REGISTRY),
  );
  const dir = path.join(root, REPORT_DIR);
  const present = fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
  const reportFiles = new Set(registry.map((r) => r.plik));
  const generatorFiles = new Set(generators.map((g) => g.plik));
  for (const name of reportFiles)
    if (generatorFiles.has(name))
      throw Error(`Plik ${name} jest jednocześnie raportem i generatorem`);
  for (const name of present)
    if (!reportFiles.has(name) && !generatorFiles.has(name))
      throw Error(
        `public/raport/${name}: plik spoza rejestrów ${REGISTRY} i ${GENERATOR_REGISTRY} (w tym katalogu dozwolone są tylko zaszyfrowane raporty i generatory z rejestrów)`,
      );
  const read = (r) => {
    if (!present.includes(r.plik))
      throw Error(`Rejestr wskazuje brakujący plik public/raport/${r.plik}`);
    const file = path.join(dir, r.plik);
    if (!fs.statSync(file).isFile())
      throw Error(`public/raport/${r.plik} nie jest plikiem`);
    return fs.readFileSync(file, "utf8");
  };
  for (const r of registry) checkEncryptedReport(read(r), r.plik);
  for (const g of generators) checkGenerator(read(g), g.plik, g.bloki ?? []);
  return {
    reports: [...registry].sort(
      (a, b) => b.stan.localeCompare(a.stan) || a.tytul.localeCompare(b.tytul),
    ),
    generators,
  };
}
