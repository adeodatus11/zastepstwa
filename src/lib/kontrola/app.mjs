// Interfejs kontroli zastępstw (public/raport/generator-zastepstw.html).
// Pliki są czytane lokalnie, strona nie ma dostępu do sieci (CSP).
import { readWorkbook } from "../update/xlsx.mjs";
import { RODZAJE } from "../godziny/zrodla.mjs";
import { dodajDni } from "../godziny/silnik.mjs";
import { zapiszXlsx } from "../godziny/eksport.mjs";
import { czytajPlik, sprawdz } from "./kontrola.mjs";

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const pl = (d) => (d ? d.split("-").reverse().join(".") : "");
const DNI = ["nd", "pn", "wt", "śr", "cz", "pt", "sb"];
const dzien = (d) => `${DNI[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${pl(d)}`;
const MIES = [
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
const WAGI = { blad: "błąd", sprawdz: "do sprawdzenia" };

const plany = JSON.parse($("plany").textContent);
const kalendarz = JSON.parse($("kalendarz").textContent);
const stan = { pliki: [], wynik: null };

$("plan-info").textContent =
  `Wbudowane plany lekcji: ${plany.map((p) => `${pl(p.od)}–${pl(p.do)}`).join(", ")}.`;

async function wczytaj(files) {
  $("msg").innerHTML = "";
  for (const f of files) {
    try {
      const { sheets } = await readWorkbook(await f.arrayBuffer(), DOMParser);
      stan.pliki.push({ ...czytajPlik(sheets), nazwa: f.name });
    } catch (e) {
      $("msg").insertAdjacentHTML(
        "beforeend",
        `<div class="err">${esc(f.name)}: ${esc(e.message)}</div>`,
      );
    }
  }
  odswiez();
}

function odswiez() {
  $("files").innerHTML = stan.pliki
    .map(
      (p, i) =>
        `<li><span><b>${esc(RODZAJE[p.rodzaj])}</b> ${pl(p.okres.od)}–${pl(p.okres.do)} <span class="hint">(${esc(p.nazwa)})</span></span><button data-i="${i}" aria-label="Usuń plik">✕</button></li>`,
    )
    .join("");
  if (stan.pliki.length) {
    const od = stan.pliki.map((p) => p.okres.od).sort()[0];
    const doD = stan.pliki
      .map((p) => p.okres.do)
      .sort()
      .at(-1);
    const presety = [{ t: "cały okres plików", od, do: doD }];
    for (let m = od.slice(0, 7); m <= doD.slice(0, 7);) {
      const nast = dodajDni(`${m}-28`, 7).slice(0, 7);
      presety.push({
        t: `${MIES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`,
        od: `${m}-01`,
        do: dodajDni(`${nast}-01`, -1),
      });
      m = nast;
    }
    $("presety").innerHTML = presety
      .map(
        (p) =>
          `<button class="btn" data-od="${p.od}" data-do="${p.do}">${esc(p.t)}</button>`,
      )
      .join("");
    if (!stan.reczny) {
      $("od").value = od;
      $("do").value = doD;
    }
  } else $("presety").innerHTML = "";
  przelicz();
}

function przelicz() {
  const od = $("od").value,
    doD = $("do").value;
  const gotowe =
    stan.pliki.some((p) => p.rodzaj !== "transfers") && od && doD && od <= doD;
  $("wynik").classList.toggle("hidden", !gotowe);
  if (!gotowe) return;
  stan.wynik = sprawdz({ pliki: stan.pliki, plany, kalendarz, od, do: doD });
  rysuj();
}

const zakresDni = (d) =>
  d.length > 6
    ? `${d.length} dni (${pl(d[0])}–${pl(d.at(-1))})`
    : d.map((x) => pl(x).slice(0, 5)).join(", ");

function rysuj() {
  const r = stan.wynik;
  const roz = r.powody.filter((p) => p.rodzaj === "różne").length;
  const bledy = r.platnosci.filter((p) => p.waga === "blad").length;
  const bezPowodow = r.braki.powod && !r.licznik.nauczycieloDni;
  const bezForm = r.braki.forma && !r.licznik.zastepstwa;
  $("tytul").textContent = `Wynik ${pl(r.od)}–${pl(r.do)}`;
  const kpi = (v, t) => `<div class="kpi"><b>${v}</b><span>${t}</span></div>`;
  $("kpis").innerHTML = [
    kpi(bezPowodow ? "–" : roz, "dni z różnymi powodami u nauczyciela"),
    kpi(bezPowodow ? "–" : r.powody.length - roz, "dni z brakującym powodem"),
    kpi(bezForm ? "–" : bledy, "błędnych form płatności"),
    kpi(bezForm ? "–" : r.platnosci.length - bledy, "płatności do sprawdzenia"),
    kpi(r.licznik.zastepstwa, "sprawdzonych zastępstw"),
  ].join("");

  const b = [];
  if (!r.licznik.wiersze) b.push("W tym okresie nie ma żadnych wpisów.");
  if (r.braki.powod)
    b.push(
      `${r.licznik.nauczycieloDni ? `${r.braki.powod} wpisów` : "Pliki"} bez kolumny „Powód”: powodów nieobecności nie sprawdzono. Wyeksportuj zastępstwa z tą kolumną albo dorzuć zbiorcze zestawienie zmian.`,
    );
  if (r.braki.forma)
    b.push(
      `${r.licznik.zastepstwa ? `${r.braki.forma} zastępstw` : "Pliki"} bez kolumny „Forma płatności”: płatności nie sprawdzono. Wyeksportuj zastępstwa z tą kolumną albo dorzuć zbiorcze zestawienie zmian.`,
    );
  if (r.licznik.zastepstwa && r.braki.zestawienie.length)
    b.push(
      `Brak zbiorczego zestawienia za ${zakresDni(r.braki.zestawienie)}: nie widać wycieczek klas, więc część uwag o płatnościach może być nietrafiona.`,
    );
  if (r.licznik.zastepstwa && r.braki.przeniesienia.length)
    b.push(
      `Brak informacji o przeniesieniach za ${zakresDni(r.braki.przeniesienia)}: plan zastępców może być inny niż w rzeczywistości.`,
    );
  if (r.braki.plan.length)
    b.push(
      `Brak planu lekcji na ${zakresDni(r.braki.plan)}: płatności z tych dni sprawdzono tylko pod kątem brakującej formy.`,
    );
  if (r.licznik.nieprzypisane)
    b.push(
      `Zastępstwa bez przypisanej osoby: ${r.licznik.nieprzypisane}. Nie mają płatności do sprawdzenia.`,
    );
  $("braki").innerHTML = b.length
    ? `<div class="warn"><ul>${b.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`
    : "";

  $("powody").innerHTML = bezPowodow
    ? '<p class="warn">Nie sprawdzono: w plikach nie ma powodów nieobecności.</p>'
    : r.powody.length
      ? `<div class="tw"><table class="d"><thead><tr><th>Dzień</th><th>Nauczyciel</th><th>Powody i lekcje</th></tr></thead><tbody>${r.powody
          .map(
            (p) =>
              `<tr><td class="nw">${dzien(p.data)}</td><td><b>${esc(p.nauczyciel)}</b></td><td>${p.powody
                .map(
                  (x, i) =>
                    `<div><span class="pow${!x.powod || (i && x.lekcje.length < p.powody[0].lekcje.length) ? " inny" : ""}">${esc(x.powod || "brak powodu")}</span> <span class="les">${lekcje(x)}</span></div>`,
                )
                .join("")}</td></tr>`,
          )
          .join("")}</tbody></table></div>`
      : '<p class="ok">Każdy nauczyciel ma jednego dnia jeden powód nieobecności.</p>';

  const rodzaje = [...new Set(r.platnosci.map((p) => p.rodzaj))].sort((a, c) =>
    a.localeCompare(c, "pl"),
  );
  const byl = $("rodzaj").value;
  $("rodzaj").innerHTML = [
    ["", `wszystkie uwagi (${r.platnosci.length})`],
    ["!", `tylko błędy (${bledy})`],
    ...rodzaje.map((x) => [
      x,
      `${x} (${r.platnosci.filter((p) => p.rodzaj === x).length})`,
    ]),
  ]
    .map(
      ([v, t]) =>
        `<option value="${esc(v)}"${v === byl ? " selected" : ""}>${esc(t)}</option>`,
    )
    .join("");
  rysujPlatnosci();
}

const lekcje = (x) =>
  x.lekcje.map((l) => `${l.nr} (${esc(l.oddzial)})`).join(", ");

function rysujPlatnosci() {
  const r = stan.wynik;
  const q = $("szukaj").value.trim().toLocaleLowerCase("pl"),
    rodzaj = $("rodzaj").value;
  const lista = r.platnosci.filter(
    (p) =>
      (!rodzaj || (rodzaj === "!" ? p.waga === "blad" : p.rodzaj === rodzaj)) &&
      (!q ||
        `${p.zastepca} ${p.nauczyciel} ${p.oddzial}`
          .toLocaleLowerCase("pl")
          .includes(q)),
  );
  $("platnosci").innerHTML =
    r.braki.forma && !r.licznik.zastepstwa
      ? '<p class="warn">Nie sprawdzono: w plikach nie ma formy płatności.</p>'
      : !r.platnosci.length
        ? '<p class="ok">Formy płatności zgadzają się z zasadami.</p>'
        : !lista.length
          ? '<p class="hint">Brak uwag dla tego wyboru.</p>'
          : `<div class="tw"><table class="d"><thead><tr><th>Dzień</th><th>Lekcja</th><th>Zastępca</th><th>Oddział i przedmiot</th><th>Za kogo</th><th>Jest</th><th>Powinno być</th><th>Dlaczego</th></tr></thead><tbody>${lista
              .map(
                (p) =>
                  `<tr><td class="nw">${dzien(p.data)}</td><td>${p.lekcja}</td><td><b>${esc(p.zastepca)}</b></td><td>${esc(p.oddzial)}<br><span class="les">${esc(p.przedmiot)}</span></td><td>${esc(p.nauczyciel)}</td><td class="${p.waga === "blad" ? "jest" : ""}">${esc(p.jest)}</td><td><b>${esc(p.powinno || "–")}</b></td><td>${p.waga === "blad" ? "" : '<span class="tag">do sprawdzenia</span><br>'}${esc(p.opis)}</td></tr>`,
              )
              .join("")}</tbody></table></div>`;
}

$("files").addEventListener("click", (e) => {
  const i = e.target.closest("button")?.dataset.i;
  if (i === undefined) return;
  stan.pliki.splice(Number(i), 1);
  odswiez();
});
$("presety").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  $("od").value = b.dataset.od;
  $("do").value = b.dataset.do;
  stan.reczny = true;
  przelicz();
});
for (const id of ["od", "do"])
  $(id).addEventListener("change", () => {
    stan.reczny = true;
    przelicz();
  });
$("rodzaj").addEventListener("change", rysujPlatnosci);
$("szukaj").addEventListener("input", rysujPlatnosci);
$("druk").addEventListener("click", () => window.print());
$("dl-xlsx").addEventListener("click", async () => {
  const r = stan.wynik;
  const bytes = await zapiszXlsx([
    {
      nazwa: "Powody nieobecności",
      wiersze: [
        ["Dzień", "Nauczyciel", "Powód", "Lekcje", "Uwaga"],
        ...r.powody.flatMap((p) =>
          p.powody.map((x) => [
            pl(p.data),
            p.nauczyciel,
            x.powod || "(brak)",
            x.lekcje.map((l) => `${l.nr} (${l.oddzial})`).join(", "),
            p.rodzaj === "różne" ? "różne powody tego dnia" : "brak powodu",
          ]),
        ),
      ],
      opcje: { szerokosci: [12, 30, 34, 60, 26] },
    },
    {
      nazwa: "Formy płatności",
      wiersze: [
        [
          "Dzień",
          "Lekcja",
          "Zastępca",
          "Oddział",
          "Przedmiot",
          "Za kogo",
          "Jest",
          "Powinno być",
          "Rodzaj",
          "Ocena",
          "Dlaczego",
        ],
        ...r.platnosci.map((p) => [
          pl(p.data),
          p.lekcja,
          p.zastepca,
          p.oddzial,
          p.przedmiot,
          p.nauczyciel,
          p.jest,
          p.powinno,
          p.rodzaj,
          WAGI[p.waga],
          p.opis,
        ]),
      ],
      opcje: { szerokosci: [12, 7, 28, 16, 34, 28, 24, 34, 22, 15, 90] },
    },
  ]);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  a.download = `kontrola-zastepstw-${r.od}-${r.do}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});

const drop = $("drop");
drop.addEventListener("click", () => $("inp").click());
drop.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  e.preventDefault();
  $("inp").click();
});
$("inp").addEventListener("change", (e) => {
  wczytaj([...e.target.files]);
  e.target.value = "";
});
drop.addEventListener("dragover", (e) => {
  e.preventDefault();
  drop.classList.add("over");
});
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", (e) => {
  e.preventDefault();
  drop.classList.remove("over");
  wczytaj([...e.dataTransfer.files]);
});
