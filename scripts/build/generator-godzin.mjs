// Składa public/raport/generator-godzin.html: jeden plik HTML bez zależności
// w sieci, z planem lekcji z publication.json (sources.xml) i dniami wolnymi
// z kalendarza szkoły. Uruchamiany przy każdym `npm run build`, więc po zmianie
// planu albo kalendarza generator aktualizuje się sam; plik w repozytorium jest
// kopią do podglądu i dla kontroli /raport (src/lib/raporty.mjs).
//
// Moduły z src/lib łączy prosty bundler: każdy moduł dostaje własny zakres
// (funkcja), importy nazwane zamieniają się na destrukturyzację eksportów.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DOMParser } from "@xmldom/xmldom";
import { planZXml, xmlText } from "../../src/lib/godziny/plan.mjs";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
export const WYJSCIE = "public/raport/generator-godzin.html";
const WEJSCIE = "src/lib/godziny/app.mjs";
const SZABLON = "src/lib/godziny/szablon.html";

const IMPORT = /^import\s*\{([^}]*)\}\s*from\s*"([^"]+)";?[ \t]*$/gm;
const EXPORT =
  /^export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm;

export function bundle(entry, root = ROOT) {
  const order = [];
  const ids = new Map();
  const visit = (file) => {
    if (ids.has(file)) return;
    ids.set(file, null);
    const src = fs.readFileSync(path.join(root, file), "utf8");
    const deps = [];
    for (const m of src.matchAll(IMPORT)) {
      if (!m[2].startsWith("."))
        throw Error(
          `${file}: import spoza projektu (${m[2]}) — generator nie może mieć zależności`,
        );
      const dep = path.posix.join(path.posix.dirname(file), m[2]);
      visit(dep);
      deps.push({ names: m[1], dep });
    }
    const rest = src.replace(IMPORT, "");
    if (
      /^\s*(import|export)\b(?!\s+(?:async\s+)?(?:function|const|let|class)\b)/m.test(
        rest,
      )
    )
      throw Error(`${file}: nieobsługiwana składnia import/export`);
    ids.set(file, `__m${order.length}`);
    order.push({
      file,
      src: rest,
      deps,
      exports: [...rest.matchAll(EXPORT)].map((m) => m[1]),
    });
  };
  visit(entry);
  return order
    .map(({ file, src, deps, exports }) => {
      const imports = deps
        .map(({ names, dep }) => {
          const list = names
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean)
            .map((x) => x.replace(/\s+as\s+/, ": "));
          return `const { ${list.join(", ")} } = ${ids.get(dep)};`;
        })
        .join("\n");
      const body = src.replace(/^export\s+/gm, "");
      return `// ${file}\nconst ${ids.get(file)} = (() => {\n${imports}\n${body}\nreturn { ${exports.join(", ")} };\n})();`;
    })
    .join("\n");
}

const pl = (d) => d.split("-").reverse().join(".");
const json = (v) => JSON.stringify(v).replace(/</g, "\\u003c");

export function dane(root = ROOT) {
  const read = (f) => fs.readFileSync(path.join(root, f));
  const config = JSON.parse(read("publication.json"));
  // Poprzednie plany (publication.json → previousPlans) zostają w generatorze,
  // żeby rozliczenia z dni sprzed zmiany planu liczyły się według starego planu.
  const plany = [
    ...(config.previousPlans ?? []).map((p) => ({
      od: p.validFrom,
      do: p.validTo,
      xml: p.xml,
    })),
    { od: config.validFrom, do: config.validTo, xml: config.sources.xml },
  ]
    .sort((a, b) => a.od.localeCompare(b.od))
    .map(({ od, do: koniec, xml }) => ({
      od,
      do: koniec,
      zrodlo: `od ${pl(od)} (${xml})`,
      ...planZXml(xmlText(read(xml)), DOMParser),
    }));
  // Dni wolne: kalendarz szkoły (wpisy „wolne”) i dni wolne z publication.json.
  const cal = JSON.parse(
    read(`calendar-data-${config.schoolYear.replace("/", "-")}.json`),
  );
  const wolne = {};
  const czesciowo = {};
  for (const e of cal.events) {
    if (!e.tags?.includes("wolne")) continue;
    const koniec = e.end
      ? new Date(Date.parse(`${e.end}T12:00:00Z`) - 864e5)
          .toISOString()
          .slice(0, 10)
      : e.start;
    for (
      let d = e.start;
      d <= koniec;
      d = new Date(Date.parse(`${d}T12:00:00Z`) + 864e5)
        .toISOString()
        .slice(0, 10)
    ) {
      const dzien = new Date(`${d}T12:00:00Z`).getUTCDay();
      if (dzien === 0 || dzien === 6) continue;
      if (e.audience === "wszyscy") wolne[d] ??= e.title;
      else czesciowo[d] ??= e.title;
    }
  }
  for (const [d, s] of Object.entries(config.specialDays ?? {}))
    if (s.dayOff) wolne[d] ??= s.title;
  for (const d of Object.keys(wolne)) delete czesciowo[d];
  const sortuj = (o) => Object.fromEntries(Object.entries(o).sort());
  return {
    plany,
    kalendarz: {
      rok: config.schoolYear,
      wolne: sortuj(wolne),
      czesciowo: sortuj(czesciowo),
    },
  };
}

export function zbuduj(root = ROOT, wejscie = WEJSCIE, szablon = SZABLON) {
  const { plany, kalendarz } = dane(root);
  const skrypt = bundle(wejscie, root).replace(/<\/script/gi, "<\\/script");
  return fs
    .readFileSync(path.join(root, szablon), "utf8")
    .replace("__PLANY__", () => json(plany))
    .replace("__KALENDARZ__", () => json(kalendarz))
    .replace("__SKRYPT__", () => skrypt);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const html = zbuduj();
  const cel = path.join(ROOT, WYJSCIE);
  const stary = fs.existsSync(cel) ? fs.readFileSync(cel, "utf8") : null;
  if (stary !== html) fs.writeFileSync(cel, html);
  console.log(
    `${WYJSCIE}: ${stary === html ? "bez zmian" : "zapisano"} (${Math.round(Buffer.byteLength(html) / 1024)} KB)`,
  );
}
