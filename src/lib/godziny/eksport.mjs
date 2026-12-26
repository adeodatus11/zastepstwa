// Zapis wyniku do XLSX bez bibliotek: arkusze z tablic (tekst albo liczba),
// pogrubiony i zamrożony pierwszy wiersz (i pierwsza kolumna w matrycach).
import { writeZip } from "../update/zip.mjs";
import { LICZONE, STATUSY, poniedzialek } from "./silnik.mjs";
import { POWODY_ODLICZENIA, RODZAJE_NIEOBECNOSCI } from "./rozliczenie.mjs";
import { PULE, NAZWY_PUL, NIEPRZYPISANE, etykietaPuli } from "./pule.mjs";

const esc = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    // Znaki sterujące są niedozwolone w XML.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const col = (i) => {
  let s = "";
  for (i++; i > 0; i = Math.floor((i - 1) / 26))
    s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
};

function sheetXml(wiersze, { zamrozKolumne = false, szerokosci = [] } = {}) {
  const body = wiersze
    .map((w, r) => {
      const cells = w
        .map((v, c) => {
          if (v === null || v === undefined || v === "") return "";
          const ref = `${col(c)}${r + 1}`;
          const s = r === 0 ? ' s="1"' : "";
          return typeof v === "number"
            ? `<c r="${ref}"${s}><v>${v}</v></c>`
            : `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
        })
        .join("");
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join("");
  const pane = zamrozKolumne
    ? '<pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/>'
    : '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>';
  const cols = szerokosci.length
    ? `<cols>${szerokosci.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>`
    : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews>${cols}<sheetData>${body}</sheetData></worksheet>`;
}

/** arkusze: [{nazwa, wiersze, opcje}] → bajty XLSX. */
export async function zapiszXlsx(arkusze) {
  const enc = (s) => new TextEncoder().encode(s);
  const ws = arkusze.map((a, i) => ({
    ...a,
    plik: `xl/worksheets/sheet${i + 1}.xml`,
  }));
  const files = [
    {
      name: "[Content_Types].xml",
      bytes: enc(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${ws.map((a) => `<Override PartName="/${a.plik}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
      ),
    },
    {
      name: "_rels/.rels",
      bytes: enc(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      ),
    },
    {
      name: "xl/workbook.xml",
      bytes: enc(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${ws.map((a, i) => `<sheet name="${esc(a.nazwa.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
      ),
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      bytes: enc(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${ws.map((a, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${ws.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
      ),
    },
    {
      name: "xl/styles.xml",
      bytes: enc(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0"/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>',
      ),
    },
    ...ws.map((a) => ({
      name: a.plik,
      bytes: enc(sheetXml(a.wiersze, a.opcje)),
    })),
  ];
  return writeZip(files);
}

const pl = (d) => d.split("-").reverse().join(".");
const DNI = ["nd", "pn", "wt", "śr", "cz", "pt", "sb"];
const dzienKr = (d) =>
  `${DNI[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${pl(d).slice(0, 5)}`;

export const WIDOKI = {
  doZliczenia: {
    nazwa: "Do zliczenia",
    opis: "godziny zrealizowane i zaliczone (odbyte + płatne mimo nieodbycia + godziny do zliczenia)",
    wartosc: (c) => c.doZliczenia,
  },
  plan: {
    nazwa: "Plan",
    opis: "godziny z planu lekcji (przed przeniesieniami i zmianami)",
    wartosc: (c) => c.plan,
  },
  dorazne: {
    nazwa: "Doraźne",
    opis: "doraźne zastępstwa „Dodatkowo płatne” (po regułach szkoły)",
    wartosc: (c) => c.dorazne,
  },
  razem: {
    nazwa: "Razem",
    opis: "do zliczenia + doraźne",
    wartosc: (c) => c.doZliczenia + c.dorazne,
  },
};

/** Arkusze raportu: matryce (z sumami tygodni), podsumowanie, szczegóły, uwagi. */
export function arkuszeRaportu(r) {
  const tygodnie = [];
  for (const d of r.dni) {
    const pn = poniedzialek(d);
    if (tygodnie.at(-1)?.pn !== pn) tygodnie.push({ pn, dni: [] });
    tygodnie.at(-1).dni.push(d);
  }
  const matryca = (w) => {
    const head = ["Nauczyciel"];
    for (const t of tygodnie)
      head.push(...t.dni.map(dzienKr), `tydz. ${pl(t.dni[0]).slice(0, 5)}`);
    head.push("Razem");
    const rows = [head];
    for (const n of r.nauczyciele) {
      const row = [n.wyswietlana];
      let all = 0;
      for (const t of tygodnie) {
        let s = 0;
        for (const d of t.dni) {
          const c = n.komorki[d];
          if (c.wolne) row.push("wolne");
          else {
            const v = w.wartosc(c);
            s += v;
            row.push(v);
          }
        }
        row.push(s);
        all += s;
      }
      row.push(all);
      rows.push(row);
    }
    return rows;
  };
  const podsumowanie = [
    [
      "Nauczyciel",
      "Plan",
      "Odbyte",
      "Oddział nieobecny (liczy się)",
      "Zadanie szkoły (liczy się)",
      "Godziny do zliczenia / w ramach pensum (+)",
      "Do zliczenia razem",
      "Doraźne zastępstwa",
      "Razem z doraźnymi",
      "Nieobecność (nie liczy się)",
      "Doskonalenie zawodowe",
      "Praktyki — lekcje odpadłe",
      "Zastępstwa bezpłatne",
      "Dni nieobecności całodziennej",
      "Uwagi",
    ],
    ...r.nauczyciele.map((n) => {
      const s = n.suma;
      return [
        n.wyswietlana,
        s.plan,
        s.odbyte,
        s.oddzial,
        s.zadanie,
        s.doliczone,
        s.doZliczenia,
        s.dorazne,
        s.doZliczenia + s.dorazne,
        s.nieobecnosc,
        s.doskonalenie,
        s.praktyki,
        s.bezplatne,
        s.dniCale,
        s.uwagi,
      ];
    }),
  ];
  const szczegoly = [
    [
      "Nauczyciel",
      "Data",
      "Lekcja",
      "Rodzaj",
      "Oddział / grupa",
      "Przedmiot",
      "Status / forma liczona",
      "Liczy się",
      "Powód nieobecności / za kogo",
      "Forma w dzienniku",
      "Opis / uwaga",
    ],
  ];
  const uwagi = [["Nauczyciel", "Data", "Uwaga"]];
  for (const n of r.nauczyciele)
    for (const d of r.dni) {
      const c = n.komorki[d];
      for (const l of c.lekcje)
        szczegoly.push([
          n.wyswietlana,
          pl(d),
          l.nr,
          l.zrodlo === "przeniesienie"
            ? "lekcja przeniesiona na ten termin"
            : "lekcja z planu",
          l.units
            .map((u) => (u.grupa ? `${u.oddzial}|${u.grupa}` : u.oddzial))
            .join(", "),
          l.przedmiot,
          STATUSY[l.status] ?? l.status,
          LICZONE.has(l.status) ? "tak" : "nie",
          l.powod ?? "",
          "",
          l.opis ?? "",
        ]);
      for (const z of c.zastepstwa)
        szczegoly.push([
          n.wyswietlana,
          pl(d),
          z.nr,
          "zastępstwo",
          z.grupy,
          z.przedmiot,
          z.liczona,
          z.skutek,
          z.zaKogo,
          z.formy,
          z.uwaga,
        ]);
      for (const u of c.uwagi) uwagi.push([n.wyswietlana, pl(d), u]);
    }
  const info = [
    ["Raport godzin nauczycieli"],
    [`Okres: ${pl(r.od)}–${pl(r.do)}`],
    ...Object.values(WIDOKI).map((w) => [`${w.nazwa}: ${w.opis}`]),
    [""],
    ["Ostrzeżenia"],
    ...r.ostrzezenia.map((o) => [o]),
  ];
  const opMatryca = { zamrozKolumne: true, szerokosci: [30] };
  return [
    {
      nazwa: "Do zliczenia",
      wiersze: matryca(WIDOKI.doZliczenia),
      opcje: opMatryca,
    },
    { nazwa: "Doraźne", wiersze: matryca(WIDOKI.dorazne), opcje: opMatryca },
    { nazwa: "Razem", wiersze: matryca(WIDOKI.razem), opcje: opMatryca },
    { nazwa: "Plan", wiersze: matryca(WIDOKI.plan), opcje: opMatryca },
    {
      nazwa: "Podsumowanie",
      wiersze: podsumowanie,
      opcje: { zamrozKolumne: true, szerokosci: [30] },
    },
    {
      nazwa: "Szczegóły",
      wiersze: szczegoly,
      opcje: { szerokosci: [30, 11, 7, 24, 18, 30, 40, 18, 30, 24, 60] },
    },
    { nazwa: "Uwagi", wiersze: uwagi, opcje: { szerokosci: [30, 11, 100] } },
    { nazwa: "Informacje", wiersze: info, opcje: { szerokosci: [120] } },
  ];
}

const DNI_TYG = ["", "pn", "wt", "śr", "cz", "pt"];
const MIESIACE = [
  "styczeń",
  "luty",
  "marzec",
  "kwiecień",
  "maj",
  "czerwiec",
  "lipiec",
  "sierpień",
  "wrzesień",
  "październik",
  "listopad",
  "grudzień",
];
export const nazwaMiesiaca = (m) =>
  `${MIESIACE[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;

/** Arkusze rozliczenia miesiąca: do wypłaty z pulami, tygodnie, doraźne, konfiguracja. */
export function arkuszeRozliczenia(rozl) {
  // Przy zmianie planu w miesiącu: „od 07.09: 4; od 14.12: 2”.
  const wgPlanow = (o, pole, f = (x) => x) => {
    const w = (o.okresy ?? []).map((x) => f(x[pole]));
    return w.length > 1 && new Set(w.map(String)).size > 1
      ? o.okresy
          .map((x, i) => `od ${pl(x.planOd).slice(0, 5)}: ${w[i]}`)
          .join("; ")
      : (w[0] ?? f(o.konf[pole]));
  };
  const dniTxt = (d) => d.map((x) => DNI_TYG[x]).join(", ");
  const pule = [...PULE, NIEPRZYPISANE].filter(
    (p) => p !== NIEPRZYPISANE || rozl.sumy.pule[p],
  );
  const wyplata = [
    [
      "Nauczyciel",
      "Pensum",
      "Przydział ponadwym. (tydz.)",
      "Suma tygodni (przed zaokr.)",
      "Ponadwymiarowe do wypłaty",
      "Doraźne zastępstwa",
      "Razem godzin do wypłaty",
      "Doskonalenie — dni (płatne jak urlop)",
      ...pule.flatMap((p) => [
        `${etykietaPuli(p)} — ponadwym.`,
        `${etykietaPuli(p)} — doraźne`,
        `${etykietaPuli(p)} — razem`,
      ]),
      "Podstawa podziału na pule",
      "Uwagi",
    ],
    ...rozl.osoby.map((o) => [
      o.wyswietlana,
      o.konf.pensum,
      wgPlanow(o, "maks"),
      o.suma,
      o.doWyplaty,
      o.dorazne,
      o.razem,
      o.doskonalenieDni,
      ...pule.flatMap((p) => {
        const x = o.pule[p] ?? { ponadwymiarowe: 0, dorazne: 0, razem: 0 };
        return [x.ponadwymiarowe, x.dorazne, x.razem];
      }),
      o.zrodloPul ?? "",
      [
        ...o.uwagi,
        o.doDecyzji.length ? `dni do decyzji: ${o.doDecyzji.length}` : "",
      ]
        .filter(Boolean)
        .join("; "),
    ]),
  ];
  const s = rozl.sumy;
  wyplata.push([
    "Razem",
    "",
    "",
    "",
    s.doWyplaty,
    s.dorazne,
    s.razem,
    "",
    ...pule.flatMap((p) => {
      const x = s.pule[p] ?? { ponadwymiarowe: 0, dorazne: 0, razem: 0 };
      return [x.ponadwymiarowe, x.dorazne, x.razem];
    }),
  ]);
  const zbiorczo = [
    ["Pula", "Rozdział", "Ponadwymiarowe", "Doraźne", "Razem"],
    ...pule.map((p) => {
      const x = s.pule[p] ?? { ponadwymiarowe: 0, dorazne: 0, razem: 0 };
      return [NAZWY_PUL[p], p, x.ponadwymiarowe, x.dorazne, x.razem];
    }),
    ["Razem", "", s.doWyplaty, s.dorazne, s.razem],
  ];
  const tygodnie = [
    [
      "Nauczyciel",
      "Tydzień od",
      "Plan lekcji od",
      "Dni pracy",
      "Dni odliczone (art. 35 ust. 3f)",
      "Pensum po odliczeniach",
      "Zrealizowane i zaliczone",
      "Ponad pensum",
      "Przydział",
      "Do rozliczenia",
    ],
  ];
  for (const o of rozl.osoby)
    for (const t of o.tygodnie)
      tygodnie.push([
        o.wyswietlana,
        pl(t.poniedzialek),
        t.planOd ? pl(t.planOd) : "",
        dniTxt(t.dniPracy ?? o.konf.dniPracy),
        t.dni
          .filter((d) => d.odliczenie)
          .map(
            (d) =>
              `${DNI_TYG[t.dni.indexOf(d) + 1]} ${pl(d.data).slice(0, 5)}: ${POWODY_ODLICZENIA[d.odliczenie] ?? d.odliczenie}${d.uwaga ? ` (${d.uwaga})` : ""}`,
          )
          .join("; "),
        t.pensum,
        t.suma,
        t.nadPensum,
        t.maks,
        t.doRozliczenia,
      ]);
  const dorazne = [
    ["Nauczyciel", "Data", "Lekcja", "Oddział", "Przedmiot", "Za kogo", "Pula"],
  ];
  for (const o of rozl.osoby)
    for (const z of o.dorazneLista)
      dorazne.push([
        o.wyswietlana,
        pl(z.data),
        z.nr,
        z.oddzial,
        z.przedmiot,
        z.zaKogo,
        Object.keys(z.pule)
          .map((p) => NAZWY_PUL[p])
          .join(" / "),
      ]);
  const konfiguracja = [
    [
      "Nauczyciel",
      "Pensum",
      "Przydział ponadwym.",
      "Dni pracy",
      "Tryb",
      "Godziny dzienne (pn–pt)",
      "Zatrudnienie od",
      "Zatrudnienie do",
      "Okresy nieobecności (wpisane)",
      "Uwagi",
    ],
    ...rozl.osoby.map((o) => [
      o.wyswietlana,
      o.konf.pensum,
      wgPlanow(o, "maks"),
      wgPlanow(o, "dniPracy", dniTxt),
      o.konf.tryb,
      o.konf.dzienne
        ? [1, 2, 3, 4, 5].map((d) => o.konf.dzienne[d] ?? 0).join(" / ")
        : "",
      o.konf.od ? pl(o.konf.od) : "",
      o.konf.do ? pl(o.konf.do) : "",
      (o.okresyNieobecnosci ?? [])
        .map(
          (x) =>
            `${pl(x.od)}–${pl(x.do)}: ${RODZAJE_NIEOBECNOSCI[x.rodzaj] ?? x.rodzaj}`,
        )
        .join("; "),
      o.konf.uwagi ?? "",
    ]),
  ];
  return [
    {
      nazwa: "Do wypłaty",
      wiersze: wyplata,
      opcje: { zamrozKolumne: true, szerokosci: [30] },
    },
    {
      nazwa: "Pule",
      wiersze: zbiorczo,
      opcje: { szerokosci: [26, 10, 16, 12, 12] },
    },
    {
      nazwa: "Tygodnie",
      wiersze: tygodnie,
      opcje: { szerokosci: [30, 12, 12, 18, 60, 14, 14, 12, 10, 14] },
    },
    {
      nazwa: "Doraźne — lista",
      wiersze: dorazne,
      opcje: { szerokosci: [30, 11, 7, 14, 30, 30, 20] },
    },
    {
      nazwa: "Konfiguracja",
      wiersze: konfiguracja,
      opcje: { szerokosci: [30, 8, 22, 30, 8, 20, 12, 12, 50, 40] },
    },
  ];
}
