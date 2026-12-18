// Interfejs generatora godzin (public/raport/generator-godzin.html). Wszystko
// dzieje się w tej karcie przeglądarki: pliki z dziennika są czytane lokalnie,
// strona nie ma dostępu do sieci (CSP), wyniki nie są nigdzie zapisywane.
import { readWorkbook } from "../update/xlsx.mjs";
import { planZXml, xmlText } from "./plan.mjs";
import { czytajSkoroszyt, RODZAJE } from "./zrodla.mjs";
import {
  policz,
  poniedzialek,
  dodajDni,
  LICZONE,
  STATUSY,
  nazwaWyswietlana,
} from "./silnik.mjs";
import { personKey } from "../update/checks.mjs";
import {
  arkuszeRaportu,
  arkuszeRozliczenia,
  nazwaMiesiaca,
  zapiszXlsx,
  WIDOKI,
} from "./eksport.mjs";
import {
  rozliczOkres,
  konfiguracjaDomyslna,
  konfiguracjaWPlanie,
  ostrzezenieZmianyPlanu,
  planyMiesiaca,
  profilWPlanie,
  opisTygodnia,
  POWODY_ODLICZENIA,
  RODZAJE_NIEOBECNOSCI,
  pelnyMiesiac,
  r2,
} from "./rozliczenie.mjs";
import {
  konfiguracjaZArkusza,
  plikKonfiguracji,
  czytajPlikKonfiguracji,
} from "./konfiguracja.mjs";
import { PULE, NAZWY_PUL, NIEPRZYPISANE, etykietaPuli } from "./pule.mjs";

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
const dzienKr = (d) => DNI[new Date(`${d}T12:00:00Z`).getUTCDay()];

const wbudowane = JSON.parse($("plany").textContent);
const kalendarz = JSON.parse($("kalendarz").textContent);
const stan = {
  pliki: [],
  plany: wbudowane.map((p) => ({ ...p, wbudowany: true })),
  wynik: null,
  widok: "doZliczenia",
  // Rozliczenie miesiąca: konfiguracja z PLANOWE / pliku JSON i decyzje dni.
  konfiguracja: {},
  decyzje: {},
  // Okresy nieobecności wpisane ręcznie: {klucz: [{od, do, rodzaj}]}.
  nieobecnosci: {},
  konfZrodla: [],
  rozl: null,
  pula: "",
  karta: null,
  // Plan lekcji, dla którego lista pokazuje dni pracy i przydział (od).
  planListy: null,
};
const WYPLATA = {
  nazwa: "Do wypłaty",
  opis: "rozliczenie miesiąca według art. 35 KN: godziny ponadwymiarowe (tydzień po tygodniu, pensum pomniejszone o 1/5 lub 1/4 za dni odliczane, najwyżej przydział; suma miesiąca zaokrąglona — do 0,5 w dół, powyżej w górę) i doraźne zastępstwa, w podziale na pule. Kliknij nazwisko — karta rozliczenia",
};
const fmt = (x) => String(r2(x)).replace(".", ",");

// Lista nauczycieli (pensum, przydział, dni pracy, rodzaj rozliczenia) i decyzje
// dni są zapamiętywane w tej przeglądarce, żeby nie ustawiać ich co miesiąc.
const PAMIEC = "generator-godzin:konfiguracja";
function zapamietaj() {
  try {
    localStorage.setItem(
      PAMIEC,
      plikKonfiguracji(stan.konfiguracja, stan.decyzje, stan.nieobecnosci),
    );
  } catch {}
}
try {
  const t = localStorage.getItem(PAMIEC);
  if (t) {
    const k = czytajPlikKonfiguracji(t);
    stan.konfiguracja = k.konfiguracja;
    stan.decyzje = k.decyzje;
    stan.nieobecnosci = k.nieobecnosci;
    if (Object.keys(k.konfiguracja).length)
      stan.konfZrodla.push("zapamiętana w tej przeglądarce");
  }
} catch {}

function planInfo() {
  $("plan-info").innerHTML =
    stan.plany
      .map(
        (p) =>
          `Plan lekcji ${esc(p.zrodlo)}: ${pl(p.od)}${p.do ? `–${pl(p.do)}` : " →"} (${Object.keys(p.n).length} nauczycieli)${p.wbudowany ? "" : " — wgrany"}`,
      )
      .join("<br>") +
    `<br>Dni wolne z kalendarza szkoły ${esc(kalendarz.rok ?? "")} (${Object.keys(kalendarz.wolne ?? {}).length} dni).`;
}

function komunikat(html, klasa = "err") {
  $("msg").insertAdjacentHTML(
    "beforeend",
    `<div class="${klasa}">${html}</div>`,
  );
}

async function wczytaj(files) {
  $("msg").innerHTML = "";
  for (const f of files) {
    try {
      const buf = await f.arrayBuffer();
      if (/\.xml$/i.test(f.name)) {
        dodajPlan(buf, f.name);
        continue;
      }
      if (/\.json$/i.test(f.name)) {
        const k = czytajPlikKonfiguracji(new TextDecoder().decode(buf));
        Object.assign(stan.konfiguracja, k.konfiguracja);
        for (const [kl, d] of Object.entries(k.decyzje))
          stan.decyzje[kl] = { ...stan.decyzje[kl], ...d };
        for (const [kl, lista] of Object.entries(k.nieobecnosci)) {
          const ma = stan.nieobecnosci[kl] ?? [];
          const id = (x) => `${x.od}|${x.do}|${x.rodzaj}`;
          stan.nieobecnosci[kl] = [
            ...ma,
            ...lista.filter((x) => !ma.some((y) => id(y) === id(x))),
          ];
        }
        stan.konfZrodla.push(`plik ${f.name}`);
        zapamietaj();
        continue;
      }
      const { sheets } = await readWorkbook(buf, DOMParser);
      if (sheets["godziny planowe"] || sheets["godziny rozliczone"]) {
        wczytajPlanowe(sheets, f.name);
        continue;
      }
      const dane = czytajSkoroszyt(sheets);
      stan.pliki.push({ nazwa: f.name, dane });
    } catch (e) {
      komunikat(`${esc(f.name)}: ${esc(e.message)}`);
    }
  }
  pokazPliki();
  ustawOkres();
  przelicz();
}

/** Arkusz PLANOWE → konfiguracja (pensum, przydział, dni pracy, rozdziały). */
function wczytajPlanowe(sheets, nazwa) {
  const nazwy = [...new Set(stan.plany.flatMap((p) => Object.keys(p.n)))];
  const plan = stan.plany.at(-1);
  const dniLekcji = (osoba) =>
    [...new Set((plan?.n[osoba] ?? []).map((l) => l[0]))]
      .filter((d) => d >= 1 && d <= 5)
      .sort();
  const k = konfiguracjaZArkusza(sheets, {
    nazwy,
    dniLekcji,
    plany: stan.plany,
  });
  for (const [kl, v] of Object.entries(k.konfiguracja))
    stan.konfiguracja[kl] = { ...v, zrodlo: "PLANOWE" };
  zapamietaj();
  stan.konfZrodla.push(
    `arkusz ${nazwa} (${nazwaMiesiaca(k.miesiac)}, ${Object.keys(k.konfiguracja).length} osób)`,
  );
  if (k.nierozpoznane.length)
    komunikat(
      `${esc(nazwa)}: tych osób nie dopasowano do planu lekcji — ich konfiguracja dotyczy tylko zastępstw: ${k.nierozpoznane.map(esc).join(", ")}`,
      "warn",
    );
}

function konfTekst() {
  const n = Object.keys(stan.konfiguracja).length;
  $("konf-info").innerHTML = n
    ? `Lista: ${n} sprawdzonych osób — ${[...new Set(stan.konfZrodla)].map(esc).join("; ") || "ustawiona w generatorze"}.`
    : "Lista jeszcze nie jest ustawiona — rozliczenie użyje wartości domyślnych z planu lekcji (pensum 18).";
}
function konfInfo() {
  konfTekst();
  rysujListe();
}

// --- Lista nauczycieli -------------------------------------------------------
const DNI_LISTY = ["", "pn", "wt", "śr", "cz", "pt"];
const RODZAJE_ROZL = {
  tematy: "normalne",
  srednia: "pensum uśrednione",
  staly: "stały plan (specjaliści)",
  pomin: "inne — pomiń w wypłacie",
};
const miesiacListy = () =>
  stan.rozl?.miesiac ?? ($("od").value || new Date().toISOString()).slice(0, 7);

/** Plany lekcji miesiąca listy i plan wybrany na liście. */
function planyListy() {
  const pm = planyMiesiaca(stan.plany, miesiacListy());
  return pm.length ? pm : stan.plany.slice(-1);
}
function planListy() {
  const pm = planyListy();
  return pm.find((p) => p.od === stan.planListy) ?? pm.at(-1) ?? null;
}

/** Osoby na liście: z planów obowiązujących w miesiącu, z wyniku i z zapamiętanej listy. */
function osobyListy() {
  const plan = planListy();
  const mapa = new Map();
  for (const p of planyListy())
    for (const nazwa of Object.keys(p.n))
      if (!mapa.has(personKey(nazwa)))
        mapa.set(personKey(nazwa), { nazwa, lekcje: [] });
  for (const nazwa of Object.keys(plan?.n ?? {}))
    mapa.set(personKey(nazwa), { nazwa, lekcje: plan.n[nazwa] });
  for (const n of stan.wynik?.nauczyciele ?? [])
    if (!mapa.has(n.klucz)) mapa.set(n.klucz, { nazwa: n.nazwa, lekcje: [] });
  for (const [k, v] of Object.entries(stan.konfiguracja))
    if (!mapa.has(k) && v.nazwa) mapa.set(k, { nazwa: v.nazwa, lekcje: [] });
  return [...mapa]
    .map(([klucz, o]) => ({
      klucz,
      ...o,
      wyswietlana: nazwaWyswietlana(o.nazwa),
    }))
    .sort((a, b) => a.wyswietlana.localeCompare(b.wyswietlana, "pl"));
}

function konfOsoby(o) {
  return (
    stan.konfiguracja[o.klucz] ??
    konfiguracjaDomyslna(o.nazwa, stan.plany, miesiacListy())
  );
}
/** Konfiguracja osoby w planie wybranym na liście (dni pracy i przydział tego planu). */
function konfListy(o) {
  return konfiguracjaWPlanie(konfOsoby(o), {
    nazwa: o.nazwa,
    plany: stan.plany,
    plan: planListy(),
  });
}
/** Powód, dla którego wiersz listy jest do sprawdzenia (null — sprawdzony). */
function niesprawdzona(o) {
  const z = stan.konfiguracja[o.klucz];
  if (!z) return "nie ustawiono";
  const k = konfListy(o);
  if (k.doSprawdzenia) return k.doSprawdzenia;
  return ostrzezenieZmianyPlanu(z, o.nazwa, planyListy());
}
const pd = (d) => d.split("-").reverse().join(".").slice(0, 5);
function rysujPlanyListy() {
  const pm = planyListy();
  const el = $("konf-plany");
  el.classList.toggle("hidden", pm.length < 2);
  if (pm.length < 2) return;
  const wyb = planListy();
  el.innerHTML = `<div class="hint">W tym miesiącu obowiązują ${pm.length} plany lekcji — dni pracy i przydział ustaw <b>dla każdego planu</b> (pensum i rodzaj rozliczenia są wspólne):</div><div class="seg" style="margin-top:4px">${pm
    .map(
      (p) =>
        `<button class="btn${p === wyb ? " pri" : ""}" data-plan="${esc(p.od)}">plan od ${pd(p.od)}${p.do ? ` do ${pd(p.do)}` : ""}</button>`,
    )
    .join(" ")}</div>`;
}
$("konf-plany").addEventListener("click", (e) => {
  const b = e.target.closest("[data-plan]");
  if (!b) return;
  stan.planListy = b.dataset.plan;
  rysujListe();
});

function wierszListy(o) {
  const k = konfListy(o);
  const powod = niesprawdzona(o);
  const spr = !powod;
  const ind = (l) =>
    String(l[2])
      .split(";")
      .every((u) => u.split("|")[0] === "IND");
  const wPlanie = o.lekcje.filter((l) => !ind(l));
  const dniPlanu = [1, 2, 3, 4, 5].filter((d) =>
    wPlanie.some((l) => l[0] === d),
  );
  const godz = new Set(wPlanie.map((l) => `${l[0]}|${l[1]}`)).size;
  const n = k.dniPracy.length;
  return `<tr data-k="${esc(o.klucz)}" class="${spr ? "" : "nies"}"${spr || powod === "nie ustawiono" ? "" : ` title="${esc(powod)}"`}>
    <td>${esc(o.wyswietlana)}${k.zrodlo === "PLANOWE" ? ' <span class="tag" title="z arkusza PLANOWE">P</span>' : ""}${spr || powod === "nie ustawiono" ? "" : ' <span class="tag" title="zmiana planu lekcji — sprawdź">!</span>'}</td>
    <td class="hint">${dniPlanu.length ? `${dniPlanu.map((d) => DNI_LISTY[d]).join(" ")} · ${godz} h` : "brak w planie"}</td>
    <td style="white-space:nowrap">${[1, 2, 3, 4, 5].map((d) => `<label title="${DNI_LISTY[d]}"><input type="checkbox" data-f="dzien" data-d="${d}"${k.dniPracy.includes(d) ? " checked" : ""}>${DNI_LISTY[d]}</label>`).join(" ")}<br><button class="btn mini" data-f="piec">5 dni</button> <button class="btn mini" data-f="zplanu"${dniPlanu.length ? "" : " disabled"}>jak w planie</button></td>
    <td class="dzielnik" title="pensum maleje o tyle za każdy dzień odliczany">1/${n}</td>
    <td><input class="s" type="number" step="0.01" min="0" data-f="pensum" value="${k.pensum}"></td>
    <td><input class="s" type="number" step="0.01" min="0" data-f="maks" value="${k.maks}"></td>
    <td><select data-f="tryb">${Object.entries(RODZAJE_ROZL)
      .map(
        ([v, t]) =>
          `<option value="${v}"${v === k.tryb ? " selected" : ""}>${t}</option>`,
      )
      .join("")}</select></td>
    <td style="text-align:center"><input type="checkbox" data-f="spr" title="sprawdzone — zapamiętaj"${spr ? " checked" : ""}></td>
  </tr>`;
}

function rysujListe() {
  rysujPlanyListy();
  const osoby = osobyListy();
  const nies = osoby.filter((o) => niesprawdzona(o));
  $("konf-brak").classList.toggle("hidden", !nies.length);
  $("konf-brak").innerHTML = nies.length
    ? `<b>Do sprawdzenia: ${nies.length} ${nies.length === 1 ? "osoba" : "osób"}</b> (wiersze na żółto${planyListy().length > 1 ? `, plan od ${pd(planListy().od)}` : ""}) — ustaw dni pracy, pensum i przydział albo zaznacz „sprawdzone”, jeśli wartości z planu są dobre.`
    : "";
  const lista = $("konf-tylko").checked ? nies : osoby;
  $("konf-lista").innerHTML =
    `<thead><tr><th>Nauczyciel</th><th>W planie</th><th>Dni pracy</th><th title="o ile maleje pensum za dzień odliczany">Dzień</th><th>Pensum</th><th>Przydział<br>ponadwym.</th><th>Rozliczenie</th><th>Spraw-<br>dzone</th></tr></thead><tbody>` +
    lista.map(wierszListy).join("") +
    "</tbody>";
}

function zmianaListy(tr, pole, el) {
  const klucz = tr.dataset.k;
  const o = osobyListy().find((x) => x.klucz === klucz);
  if (!o) return;
  const plan = planListy();
  if (pole === "spr" && !el.checked) {
    const z = stan.konfiguracja[klucz];
    if (z?.wgPlanu && plan) delete z.wgPlanu[plan.od];
    if (!z?.wgPlanu || !Object.keys(z.wgPlanu).length)
      delete stan.konfiguracja[klucz];
  } else {
    const baza = konfOsoby(o);
    const k = {
      ...konfListy(o),
      nazwa: o.nazwa,
      // Ustawienia innych planów: tylko te zapisane (domyślne liczą się na nowo).
      wgPlanu: stan.konfiguracja[klucz] ? { ...(baza.wgPlanu ?? {}) } : {},
    };
    delete k.domyslna;
    delete k.planOd;
    delete k.doSprawdzenia;
    if (k.uwagi?.startsWith("domyślne")) delete k.uwagi;
    const dniPlanu = [
      ...new Set(o.lekcje.map((l) => l[0]).filter((d) => d >= 1 && d <= 5)),
    ].sort();
    if (pole === "dzien") {
      const dni = [...tr.querySelectorAll('[data-f="dzien"]')]
        .filter((x) => x.checked)
        .map((x) => Number(x.dataset.d));
      if (!dni.length) {
        el.checked = true;
        return;
      }
      k.dniPracy = dni;
    }
    if (pole === "piec") k.dniPracy = [1, 2, 3, 4, 5];
    if (pole === "zplanu" && dniPlanu.length) k.dniPracy = dniPlanu;
    if (pole === "pensum" || pole === "maks")
      k[pole] = Number(String(el.value).replace(",", ".")) || 0;
    if (pole === "tryb") k.tryb = el.value;
    if (plan) k.wgPlanu[plan.od] = { dniPracy: k.dniPracy, maks: k.maks };
    else delete k.wgPlanu;
    stan.konfiguracja[klucz] = k;
  }
  stan.konfZrodla = [...new Set([...stan.konfZrodla, "ustawiona na liście"])];
  zapamietaj();
  const nowy = document.createElement("tbody");
  nowy.innerHTML = wierszListy(o);
  tr.replaceWith(nowy.firstElementChild);
  przeliczRozliczenie(false);
  konfTekst();
  if (stan.wynik) rysuj();
  // Licznik niesprawdzonych bez przerysowania tabeli (zachowuje miejsce kursora).
  const nies = osobyListy().filter((x) => niesprawdzona(x)).length;
  $("konf-brak").classList.toggle("hidden", !nies);
  if (nies)
    $("konf-brak").querySelector("b").textContent =
      `Do sprawdzenia: ${nies} ${nies === 1 ? "osoba" : "osób"}`;
}
$("konf-lista").addEventListener("change", (e) => {
  const el = e.target.closest("[data-f]");
  const tr = e.target.closest("tr[data-k]");
  if (el && tr) zmianaListy(tr, el.dataset.f, el);
});
$("konf-lista").addEventListener("click", (e) => {
  const el = e.target.closest("button[data-f]");
  const tr = e.target.closest("tr[data-k]");
  if (el && tr) zmianaListy(tr, el.dataset.f, el);
});
$("konf-tylko").addEventListener("change", rysujListe);
$("konf-wyczysc").addEventListener("click", () => {
  if (
    !confirm(
      "Usunąć zapamiętaną listę nauczycieli (pensum, przydział, dni pracy), decyzje dni i okresy nieobecności z tej przeglądarki?",
    )
  )
    return;
  stan.konfiguracja = {};
  stan.decyzje = {};
  stan.nieobecnosci = {};
  stan.konfZrodla = [];
  try {
    localStorage.removeItem(PAMIEC);
  } catch {}
  przeliczRozliczenie();
  if (stan.wynik) rysuj();
});
$("konf-zapisz").addEventListener("click", () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(
      [plikKonfiguracji(stan.konfiguracja, stan.decyzje, stan.nieobecnosci)],
      {
        type: "application/json",
      },
    ),
  );
  a.download = `rozliczenie-konfiguracja-${stan.rozl?.miesiac ?? new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});

function dodajPlan(buf, nazwa) {
  const od = $("plan-od").value || /(\d{4}-\d{2}-\d{2})/.exec(nazwa)?.[1];
  if (!od)
    throw Error(
      "podaj datę „obowiązuje od” dla planu XML (sekcja 2) i wgraj go jeszcze raz.",
    );
  const plan = {
    od,
    do: null,
    zrodlo: `z pliku ${nazwa}`,
    ...planZXml(xmlText(buf), DOMParser),
  };
  stan.plany = stan.plany.filter((p) => p.od !== od);
  stan.plany.push(plan);
  stan.plany.sort((a, b) => a.od.localeCompare(b.od));
  // Plan obowiązuje do dnia przed następnym planem.
  stan.plany.forEach((p, i) => {
    const next = stan.plany[i + 1];
    if (next && (!p.do || p.do >= next.od)) p.do = dodajDni(next.od, -1);
  });
  planInfo();
}

function pokazPliki() {
  $("files").innerHTML = stan.pliki
    .map(
      (p, i) =>
        `<li><span><b>${esc(RODZAJE[p.dane.rodzaj])}</b> ${pl(p.dane.okres.od)}–${pl(p.dane.okres.do)} <span class="hint">(${esc(p.nazwa)})</span></span><button data-i="${i}" title="Usuń">✕</button></li>`,
    )
    .join("");
}
$("files").addEventListener("click", (e) => {
  const i = e.target.closest("button")?.dataset.i;
  if (i === undefined) return;
  stan.pliki.splice(Number(i), 1);
  pokazPliki();
  ustawOkres();
  przelicz();
});

function ustawOkres() {
  const ok = stan.pliki.map((p) => p.dane.okres);
  if (!ok.length) return;
  const od = ok.map((o) => o.od).sort()[0];
  const doD = ok
    .map((o) => o.do)
    .sort()
    .at(-1);
  if (!$("od").value || !$("do").value) {
    $("od").value = od;
    $("do").value = doD;
  }
  const presety = [{ t: `okres plików (${pl(od)}–${pl(doD)})`, od, do: doD }];
  for (
    let m = od.slice(0, 7);
    m <= doD.slice(0, 7);
    m = dodajDni(`${m}-28`, 7).slice(0, 7)
  ) {
    const last = dodajDni(`${dodajDni(`${m}-28`, 7).slice(0, 7)}-01`, -1);
    presety.push({
      t: `${MIES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`,
      od: `${m}-01`,
      do: last,
    });
  }
  const pn = poniedzialek(doD);
  presety.push({
    t: `ostatni tydzień (${pl(pn).slice(0, 5)}–${pl(dodajDni(pn, 4)).slice(0, 5)})`,
    od: pn,
    do: dodajDni(pn, 4),
  });
  $("presety").innerHTML = presety
    .map(
      (p) =>
        `<button class="btn" data-od="${p.od}" data-do="${p.do}">${esc(p.t)}</button>`,
    )
    .join("");
}
$("presety").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  $("od").value = b.dataset.od;
  $("do").value = b.dataset.do;
  przelicz();
});
$("od").addEventListener("change", przelicz);
$("do").addEventListener("change", przelicz);

function przelicz() {
  const od = $("od").value,
    doD = $("do").value;
  if (!stan.pliki.length || !od || !doD || od > doD) {
    $("wynik").classList.add("hidden");
    // Lista nauczycieli i tak pokazuje plany wybranego miesiąca.
    konfInfo();
    return;
  }
  try {
    stan.wynik = policz({
      plany: stan.plany,
      kalendarz,
      zrodla: stan.pliki.map((p) => p.dane),
      od,
      do: doD,
    });
  } catch (e) {
    komunikat(`Błąd obliczeń: ${esc(e.message)}`);
    return;
  }
  $("wynik").classList.remove("hidden");
  przeliczRozliczenie();
  rysuj();
}

function przeliczRozliczenie(lista = true) {
  stan.rozl = stan.wynik
    ? rozliczOkres({
        wynik: stan.wynik,
        konfiguracja: stan.konfiguracja,
        decyzje: stan.decyzje,
        nieobecnosci: stan.nieobecnosci,
        kalendarz,
        plany: stan.plany,
      })
    : null;
  if (lista) konfInfo();
}

function rysuj() {
  const r = stan.wynik;
  $("tytul").textContent = `Matryca godzin ${pl(r.od)}–${pl(r.do)}`;
  $("ostrzezenia").innerHTML = r.ostrzezenia.length
    ? `<div class="warn"><b>Do wiadomości</b><ul>${r.ostrzezenia.map((o) => `<li>${esc(o)}</li>`).join("")}</ul></div>`
    : "";
  const s = r.suma;
  const kpi = (v, t) => `<div class="kpi"><b>${v}</b><span>${t}</span></div>`;
  const wyplata = stan.widok === "wyplata";
  $("legenda").classList.toggle("hidden", wyplata);
  $("pule-filtr").classList.toggle("hidden", !wyplata || !stan.rozl);
  if (wyplata && stan.rozl) {
    const dom = stan.rozl.osoby.filter((o) => o.konf.domyslna).length;
    const pom = stan.rozl.pominieci;
    const R = stan.rozl;
    const zmPl = R.osoby.filter((o) => o.planDoSprawdzenia).length;
    if (R.plany.length > 1)
      $("ostrzezenia").insertAdjacentHTML(
        "beforeend",
        `<div class="warn"><b>W miesiącu obowiązują ${R.plany.length} plany lekcji</b> (${R.plany.map((p) => `od ${pl(p.od)}`).join(", ")}) — każdy tydzień rozliczono z dniami pracy i przydziałem planu, który w nim obowiązywał (kolumna „Przydz.” pokazuje oba).${R.zmianyWTygodniu.length ? ` Plan zmienia się w środku tygodnia: ${R.zmianyWTygodniu.map((z) => `tydzień od ${pl(z.poniedzialek)} rozliczono według planu od ${pl(z.planOd)}`).join("; ")} — sprawdź te tygodnie.` : ""}${zmPl ? `<br><b>${zmPl} ${zmPl === 1 ? "osoba ma" : "osób ma"} niesprawdzone ustawienia dla jednego z planów</b> (znacznik „!”) — wybierz plan na liście w sekcji 4 i sprawdź dni pracy i przydział.` : ""}</div>`,
      );
    if (dom || pom.length)
      $("ostrzezenia").insertAdjacentHTML(
        "beforeend",
        `<div class="warn">${dom ? `<b>${dom} ${dom === 1 ? "osoba ma" : "osób ma"} niesprawdzone dni pracy i pensum</b> (znacznik „D”, wartości domyślne z planu) — uzupełnij listę nauczycieli w sekcji 4.` : ""}${dom && pom.length ? "<br>" : ""}${pom.length ? `Inne rozliczenie (pominięte tutaj): ${pom.map(esc).join(", ")}.` : ""}</div>`,
      );
  }
  if (wyplata) {
    $("tytul").textContent = stan.rozl
      ? `Do wypłaty — ${nazwaMiesiaca(stan.rozl.miesiac)}`
      : "Do wypłaty";
    const S = stan.rozl?.sumy;
    $("kpis").innerHTML = S
      ? [
          kpi(S.doWyplaty, "godzin ponadwymiarowych do wypłaty"),
          kpi(S.dorazne, "godzin doraźnych zastępstw"),
          kpi(fmt(S.razem), "razem godzin"),
          ...[...PULE, NIEPRZYPISANE]
            .filter((p) => S.pule[p])
            .map((p) => kpi(fmt(S.pule[p].razem), etykietaPuli(p))),
        ].join("")
      : "";
  } else
    $("kpis").innerHTML = [
      kpi(r.nauczyciele.length, "nauczycieli"),
      kpi(s.plan, "godzin w planie"),
      kpi(s.doZliczenia, "godzin do zliczenia"),
      kpi(s.dorazne, "doraźnych zastępstw"),
      kpi(s.nieobecnosc, "godzin nieobecności (nie liczą się)"),
      kpi(s.praktyki, "lekcji odpadłych przez praktyki"),
      kpi(s.uwagi, "uwag do sprawdzenia"),
    ].join("");
  const widoki = { ...WIDOKI, wyplata: WYPLATA };
  $("widoki").innerHTML = Object.entries(widoki)
    .map(
      ([k, w]) =>
        `<button class="btn${k === stan.widok ? " on" : ""}" data-w="${k}">${esc(w.nazwa)}</button>`,
    )
    .join("");
  $("widok-opis").textContent =
    wyplata && !stan.rozl
      ? "Rozliczenie liczy się za pełny miesiąc kalendarzowy — wybierz miesiąc w sekcji 3 (przyciski z nazwą miesiąca)."
      : `Widok „${widoki[stan.widok].nazwa}”: ${widoki[stan.widok].opis}.`;
  if (wyplata && stan.rozl) {
    const S = stan.rozl.sumy;
    $("pule-filtr").innerHTML =
      `<span class="hint">Pula:</span>` +
      [
        ["", "wszystkie"],
        ...[...PULE, NIEPRZYPISANE]
          .filter((p) => S.pule[p])
          .map((p) => [p, etykietaPuli(p)]),
      ]
        .map(
          ([k, t]) =>
            `<button class="btn${k === stan.pula ? " on" : ""}" data-p="${k}">${esc(t)}</button>`,
        )
        .join("") +
      `<button class="btn" id="karty-wszystkich" title="Karta rozliczenia każdej osoby (z filtra) na osobnej stronie">Drukuj karty</button>`;
  }
  rysujMatryce();
}
$("widoki").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  stan.widok = b.dataset.w;
  rysuj();
});
$("pule-filtr").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.id === "karty-wszystkich") return drukujKarty(listaWyplaty());
  stan.pula = b.dataset.p;
  rysuj();
});
$("szukaj").addEventListener("input", rysujMatryce);
$("tylko-uwagi").addEventListener("change", rysujMatryce);

function tygodnie(dni) {
  const out = [];
  for (const d of dni) {
    const pn = poniedzialek(d);
    if (out.at(-1)?.pn !== pn) out.push({ pn, dni: [] });
    out.at(-1).dni.push(d);
  }
  return out;
}

function listaWyplaty() {
  const q = $("szukaj").value.trim().toLocaleLowerCase("pl");
  return (stan.rozl?.osoby ?? []).filter(
    (o) =>
      (!q || o.wyswietlana.toLocaleLowerCase("pl").includes(q)) &&
      (!$("tylko-uwagi").checked || o.uwagi.length || o.doDecyzji.length) &&
      (!stan.pula || o.pule[stan.pula]?.razem),
  );
}

function rysujWyplate() {
  const R = stan.rozl;
  if (!R) {
    $("matryca").innerHTML = "";
    return;
  }
  const lista = listaWyplaty();
  const tyg = R.osoby[0]?.tygodnie.map((t) => t.poniedzialek) ?? [];
  const pule = stan.pula
    ? [stan.pula]
    : [...PULE, NIEPRZYPISANE].filter((p) => R.sumy.pule[p]);
  let h = `<thead><tr><th class="nm">Nauczyciel</th><th title="tygodniowy obowiązkowy wymiar">Pensum</th><th title="przydzielone godziny ponadwymiarowe w tygodniu">Przydz.</th>`;
  for (const pn of tyg)
    h += `<th class="wk" title="do rozliczenia w tygodniu od ${pl(pn)}">tydz.<br>${pl(pn).slice(0, 5)}</th>`;
  h += `<th title="suma tygodni przed zaokrągleniem">Suma</th><th class="tot" title="art. 35 ust. 3h: do 0,5 w dół, powyżej w górę">Ponadwym.<br>do wypłaty</th><th class="tot">Doraźne</th><th class="tot">Razem</th><th title="dni doskonalenia zawodowego — wynagrodzenie jak za urlop liczy księgowość">Dosk.<br>dni</th>`;
  for (const p of pule)
    h += stan.pula
      ? `<th class="pula">${esc(NAZWY_PUL[p])}<br>ponadwym.</th><th class="pula">${esc(NAZWY_PUL[p])}<br>doraźne</th><th class="pula tot">${esc(NAZWY_PUL[p])}<br>razem</th>`
      : `<th class="pula" title="${esc(etykietaPuli(p))} — ponadwymiarowe + doraźne">${esc(NAZWY_PUL[p])}${/^\d+$/.test(p) ? `<br>${p}` : ""}</th>`;
  h += "</tr></thead><tbody>";
  const sum = { doWyplaty: 0, dorazne: 0, razem: 0, pule: {} };
  for (const o of lista) {
    const znaczniki = [
      o.konf.domyslna
        ? '<span class="tag" title="konfiguracja domyślna — sprawdź pensum i przydział">D</span>'
        : "",
      o.planDoSprawdzenia
        ? '<span class="tag" title="zmiana planu lekcji — sprawdź dni pracy i przydział dla każdego planu">!</span>'
        : "",
      o.doDecyzji.length
        ? `<span class="tag" title="dni do decyzji">${o.doDecyzji.length}</span>`
        : "",
    ].join(" ");
    h += `<tr><td class="nm c" data-k="${esc(o.klucz)}" style="cursor:pointer" title="${esc(o.wyswietlana)}">${esc(o.wyswietlana)} ${znaczniki}</td><td>${fmt(o.konf.pensum)}</td><td${o.okresy.length > 1 ? ` title="${esc(o.okresy.map((x) => `plan od ${pl(x.planOd)}: przydział ${fmt(x.maks)}, dni ${x.dniPracy.map((d) => DNI_LISTY[d]).join(" ")}`).join("; "))}"` : ""}>${przydzialy(o)}</td>`;
    for (const t of o.tygodnie) {
      const odl = t.dni.filter(
        (d) => d.odliczenie && d.dzienPracy && d.data.startsWith(R.miesiac),
      ).length;
      h += `<td class="wk${odl ? " less" : ""}" title="${esc(`zrealizowane i zaliczone ${fmt(t.suma)}, pensum ${fmt(t.pensum)}${odl ? ` (odliczone dni: ${odl})` : ""}, ponad pensum ${fmt(t.nadPensum)}, przydział ${fmt(t.maks)}`)}">${fmt(t.doRozliczenia)}</td>`;
    }
    h += `<td>${fmt(o.suma)}</td><td class="tot">${o.doWyplaty}</td><td class="tot">${o.dorazne}</td><td class="tot">${fmt(o.razem)}</td><td>${o.doskonalenieDni || ""}</td>`;
    for (const p of pule) {
      const x = o.pule[p] ?? { ponadwymiarowe: 0, dorazne: 0, razem: 0 };
      h += stan.pula
        ? `<td class="pula">${fmt(x.ponadwymiarowe)}</td><td class="pula">${fmt(x.dorazne)}</td><td class="pula tot">${fmt(x.razem)}</td>`
        : `<td class="pula">${x.razem ? fmt(x.razem) : ""}</td>`;
      const s = (sum.pule[p] ??= { ponadwymiarowe: 0, dorazne: 0, razem: 0 });
      s.ponadwymiarowe += x.ponadwymiarowe;
      s.dorazne += x.dorazne;
      s.razem += x.razem;
    }
    sum.doWyplaty += o.doWyplaty;
    sum.dorazne += o.dorazne;
    sum.razem += o.razem;
    h += "</tr>";
  }
  h += `</tbody><tfoot><tr><td class="nm">Razem (${lista.length})</td><td></td><td></td>${tyg.map(() => "<td></td>").join("")}<td></td><td class="tot">${sum.doWyplaty}</td><td class="tot">${sum.dorazne}</td><td class="tot">${fmt(sum.razem)}</td><td></td>`;
  for (const p of pule) {
    const x = sum.pule[p] ?? { ponadwymiarowe: 0, dorazne: 0, razem: 0 };
    h += stan.pula
      ? `<td>${fmt(x.ponadwymiarowe)}</td><td>${fmt(x.dorazne)}</td><td>${fmt(x.razem)}</td>`
      : `<td>${fmt(x.razem)}</td>`;
  }
  h += "</tr></tfoot>";
  $("matryca").innerHTML = h;
  $("matryca").classList.add("w");
}

function rysujMatryce() {
  const r = stan.wynik;
  if (!r) return;
  if (stan.widok === "wyplata") return rysujWyplate();
  $("matryca").classList.remove("w");
  const w = WIDOKI[stan.widok];
  const q = $("szukaj").value.trim().toLocaleLowerCase("pl");
  const lista = r.nauczyciele.filter(
    (n) =>
      (!q || n.wyswietlana.toLocaleLowerCase("pl").includes(q)) &&
      (!$("tylko-uwagi").checked || n.suma.uwagi),
  );
  const tyg = tygodnie(r.dni);
  let h = '<thead><tr><th class="nm">Nauczyciel</th>';
  for (const t of tyg) {
    for (const d of t.dni)
      h += `<th title="${pl(d)}${r.dni && kalendarz.wolne?.[d] ? ` — ${esc(kalendarz.wolne[d])}` : ""}">${dzienKr(d)}<br>${pl(d).slice(0, 5)}</th>`;
    h += `<th class="wk">tydz.<br>${pl(t.dni[0]).slice(0, 5)}</th>`;
  }
  h +=
    '<th class="tot">Razem</th><th class="tot" title="godziny w planie w okresie">Plan</th></tr></thead><tbody>';
  const kol = {};
  for (const n of lista) {
    h += `<tr><td class="nm" data-n="${esc(n.klucz)}" style="cursor:pointer" title="${esc(n.wyswietlana)}">${esc(n.wyswietlana)}${n.suma.uwagi ? ` <span class="tag" title="uwagi">${n.suma.uwagi}</span>` : ""}</td>`;
    let all = 0;
    for (const t of tyg) {
      let sum = 0;
      for (const d of t.dni) {
        const c = n.komorki[d];
        if (c.wolne) {
          h += '<td class="off" title="dzień wolny">–</td>';
          continue;
        }
        const v = w.wartosc(c);
        sum += v;
        kol[d] = (kol[d] ?? 0) + v;
        const cls = ["c"];
        if (c.calyDzien) cls.push("abs");
        else if (
          stan.widok !== "plan" &&
          stan.widok !== "dorazne" &&
          v < c.plan
        )
          cls.push("less");
        else if (
          stan.widok !== "plan" &&
          stan.widok !== "dorazne" &&
          v > c.plan
        )
          cls.push("more");
        if (c.uwagi.length) cls.push("flag");
        const tip = `${pl(d)}: plan ${c.plan}, do zliczenia ${c.doZliczenia}, doraźne ${c.dorazne}${c.nieobecnosc ? `, nieobecność ${c.nieobecnosc}` : ""}${c.praktyki ? `, praktyki ${c.praktyki}` : ""}${c.uwagi.length ? `\nuwagi: ${c.uwagi.length}` : ""}`;
        h += `<td class="${cls.join(" ")}" data-n="${esc(n.klucz)}" data-d="${d}" title="${esc(tip)}">${c.brakPlanu && !v ? "?" : v || (c.plan && (stan.widok === "doZliczenia" || stan.widok === "razem") ? "0" : "")}</td>`;
      }
      h += `<td class="wk">${sum}</td>`;
      kol[`tydz ${t.pn}`] = (kol[`tydz ${t.pn}`] ?? 0) + sum;
      all += sum;
    }
    h += `<td class="tot">${all}</td><td class="tot lp">${n.suma.plan}</td></tr>`;
  }
  h += `</tbody><tfoot><tr><td class="nm">Razem (${lista.length})</td>`;
  let all = 0;
  for (const t of tyg) {
    for (const d of t.dni)
      h += `<td>${kalendarz.wolne?.[d] ? "–" : (kol[d] ?? 0)}</td>`;
    h += `<td class="wk">${kol[`tydz ${t.pn}`] ?? 0}</td>`;
    all += kol[`tydz ${t.pn}`] ?? 0;
  }
  h += `<td class="tot">${all}</td><td class="tot lp">${lista.reduce((s, n) => s + n.suma.plan, 0)}</td></tr></tfoot>`;
  $("matryca").innerHTML = h;
}

$("matryca").addEventListener("click", (e) => {
  const k = e.target.closest("td[data-k]")?.dataset.k;
  if (k) return kartaRozliczenia(k);
  const td = e.target.closest("td[data-n]");
  if (!td) return;
  const n = stan.wynik.nauczyciele.find((x) => x.klucz === td.dataset.n);
  if (!n) return;
  if (td.dataset.d) szczegolyDnia(n, td.dataset.d);
  else szczegolyOsoby(n);
});

const units = (l) =>
  l.units
    .map((u) => (u.grupa ? `${u.oddzial}|${u.grupa}` : u.oddzial))
    .join(", ");

function tabelaDnia(c) {
  let h = "";
  if (c.wolne) return `<p>Dzień wolny: ${esc(c.wolne)}</p>`;
  if (c.brakPlanu) h += '<p class="warn">Brak planu lekcji na ten dzień.</p>';
  h += `<div class="sum-grid"><div><b>${c.plan}</b>plan</div><div><b>${c.doZliczenia}</b>do zliczenia</div><div><b>${c.dorazne}</b>doraźne</div><div><b>${c.nieobecnosc}</b>nieobecność</div><div><b>${c.oddzial + c.zadanie}</b>płatne mimo nieodbycia</div><div><b>${c.praktyki}</b>praktyki</div></div>`;
  if (c.lekcje.length)
    h += `<h4>Lekcje</h4><table class="d"><tr><th>Lekcja</th><th>Oddział</th><th>Przedmiot</th><th>Status</th><th>Liczy się</th></tr>${c.lekcje
      .map(
        (l) =>
          `<tr><td>${l.nr}</td><td>${esc(units(l))}</td><td>${esc(l.przedmiot)}</td><td>${esc(l.status === "przeniesiona" ? "przeniesiona" : STATUSY[l.status])}${l.powod ? ` <span class="tag">${esc(l.powod)}</span>` : ""}${l.opis ? `<br><span class="hint">${esc(l.opis)}</span>` : ""}</td><td class="${LICZONE.has(l.status) ? "yes" : "no"}">${l.status === "przeniesiona" ? "—" : LICZONE.has(l.status) ? "tak" : "nie"}</td></tr>`,
      )
      .join("")}</table>`;
  if (c.zastepstwa.length)
    h += `<h4>Zastępstwa</h4><table class="d"><tr><th>Lekcja</th><th>Oddział</th><th>Za kogo</th><th>W dzienniku</th><th>Liczona</th><th>Skutek</th></tr>${c.zastepstwa
      .map(
        (z) =>
          `<tr><td>${z.nr}</td><td>${esc(z.grupy)}<br><span class="hint">${esc(z.przedmiot)}</span></td><td>${esc(z.zaKogo)}</td><td>${esc(z.formy)}</td><td>${esc(z.liczona)}</td><td>${esc(z.skutek)}${z.uwaga ? `<br><span class="hint" style="color:var(--nk)">${esc(z.uwaga)}</span>` : ""}</td></tr>`,
      )
      .join("")}</table>`;
  if (c.uwagi.length)
    h += `<h4>Uwagi</h4><ul>${c.uwagi.map((u) => `<li>${esc(u)}</li>`).join("")}</ul>`;
  return h;
}

function szczegolyDnia(n, d) {
  $("dlg-t").textContent = `${n.wyswietlana} — ${dzienKr(d)} ${pl(d)}`;
  $("dlg-b").innerHTML = tabelaDnia(n.komorki[d]);
  $("dlg").showModal();
}

function szczegolyOsoby(n) {
  const s = n.suma;
  $("dlg-t").textContent =
    `${n.wyswietlana} — ${pl(stan.wynik.od)}–${pl(stan.wynik.do)}`;
  let h = `<div class="sum-grid"><div><b>${s.plan}</b>plan</div><div><b>${s.odbyte}</b>odbyte</div><div><b>${s.oddzial}</b>oddział nieobecny (liczy się)</div><div><b>${s.zadanie}</b>zadanie szkoły (liczy się)</div><div><b>${s.doliczone}</b>godziny do zliczenia (+)</div><div><b>${s.doZliczenia}</b>do zliczenia razem</div><div><b>${s.dorazne}</b>doraźne</div><div><b>${s.nieobecnosc}</b>nieobecność</div><div><b>${s.doskonalenie}</b>doskonalenie</div><div><b>${s.praktyki}</b>praktyki</div><div><b>${s.bezplatne}</b>zastępstwa bezpłatne</div><div><b>${s.dniCale}</b>dni nieobecności całodziennej</div></div>`;
  if (!n.wPlanie)
    h +=
      '<p class="warn">Tej osoby nie ma w planie lekcji — w matrycy są tylko jej zastępstwa.</p>';
  if (stan.rozl)
    h += `<p><button class="btn pri" id="do-karty" data-k="${esc(n.klucz)}">Rozliczenie ${esc(nazwaMiesiaca(stan.rozl.miesiac))} — karta</button></p>`;
  const tyg = tygodnie(stan.wynik.dni);
  h += `<h4>Tygodnie</h4><table class="d"><tr><th>Tydzień</th><th>Plan</th><th>Do zliczenia</th><th>Doraźne</th><th>Nieobecność</th><th>Dni wolne</th></tr>${tyg
    .map((t) => {
      const cs = t.dni.map((d) => n.komorki[d]);
      const sm = (k) => cs.reduce((a, c) => a + c[k], 0);
      return `<tr><td>${pl(t.dni[0])}–${pl(t.dni.at(-1)).slice(0, 5)}</td><td>${sm("plan")}</td><td>${sm("doZliczenia")}</td><td>${sm("dorazne")}</td><td>${sm("nieobecnosc")}</td><td>${cs.filter((c) => c.wolne).length || ""}</td></tr>`;
    })
    .join("")}</table>`;
  const zUwagami = stan.wynik.dni.filter((d) => n.komorki[d].uwagi.length);
  if (zUwagami.length)
    h += `<h4>Uwagi</h4><table class="d">${zUwagami.map((d) => `<tr><td>${pl(d)}</td><td>${n.komorki[d].uwagi.map(esc).join("<br>")}</td></tr>`).join("")}</table>`;
  $("dlg-b").innerHTML = h;
  $("dlg").showModal();
}
const DNI_KR = ["", "pn", "wt", "śr", "cz", "pt"];
const WYBOR_ODLICZEN = ["nieobecnosc", "doskonalenie", "bezZajec", "wolne"];
const TRYBY = {
  tematy: "godziny z matrycy",
  srednia: "pensum uśrednione",
  staly: "stały plan tygodnia (specjaliści)",
};

/** Przydział w tabeli: „4” albo „4 → 2”, gdy plany miesiąca mają różne przydziały. */
function przydzialy(o) {
  const w = (o.okresy ?? []).map((x) => x.maks);
  return w.length > 1 && new Set(w).size > 1
    ? w.map(fmt).join(" → ")
    : fmt(w[0] ?? o.konf.maks);
}

/** Karta rozliczenia miesiąca nauczyciela (dialog i wydruk). */
function kartaHtml(o, { druk = false } = {}) {
  const R = stan.rozl;
  const k = o.konf;
  let h = druk
    ? `<h3>${esc(o.wyswietlana)} — rozliczenie godzin, ${esc(nazwaMiesiaca(R.miesiac))}</h3>`
    : "";
  h += `<div class="sum-grid"><div><b>${o.doWyplaty}</b>ponadwymiarowe do wypłaty</div><div><b>${o.dorazne}</b>doraźne zastępstwa</div><div><b>${fmt(o.razem)}</b>razem godzin</div><div><b>${fmt(k.pensum)} / ${przydzialy(o)}</b>pensum / przydział tyg.${o.okresy.length > 1 ? " (wg planów)" : ""}</div>${o.doskonalenieDni ? `<div><b>${o.doskonalenieDni}</b>dni doskonalenia (płatne jak urlop)</div>` : ""}</div>`;
  if (o.uwagi.length)
    h += `<div class="warn"><ul>${o.uwagi.map((u) => `<li>${esc(u)}</li>`).join("")}</ul></div>`;
  // Konfiguracja.
  h += `<h4>Pensum i przydział</h4>`;
  if (druk)
    h += `<p>Pensum ${fmt(k.pensum)}, ${(o.okresy.length ? o.okresy : [{ maks: k.maks, dniPracy: k.dniPracy }]).map((x) => `${o.okresy.length > 1 ? `plan lekcji od ${pl(x.planOd)}: ` : ""}przydział godzin ponadwymiarowych ${fmt(x.maks)} tygodniowo, dni pracy: ${x.dniPracy.map((d) => DNI_KR[d]).join(", ")} (pensum na dzień ${fmt(k.pensum / x.dniPracy.length)})`).join("; ")}, tryb: ${esc(TRYBY[k.tryb] ?? k.tryb)}${k.od ? `, zatrudnienie od ${pl(k.od)}` : ""}${k.do ? ` do ${pl(k.do)}` : ""}.${k.uwagi ? ` ${esc(k.uwagi)}.` : ""}</p>`;
  else
    h += `<div class="konf" id="konf-form">
      <label>Pensum<input class="s" type="number" step="0.01" min="0" id="kf-pensum" value="${k.pensum}"></label>
      ${(o.okresy.length
        ? o.okresy
        : [{ planOd: "", maks: k.maks, dniPracy: k.dniPracy }]
      )
        .map(
          (x) =>
            `<span class="okres" data-plan="${esc(x.planOd)}">${o.okresy.length > 1 ? `<b class="hint">plan od ${pl(x.planOd).slice(0, 5)}</b> ` : ""}<label>Przydział ponadwym.<input class="s" type="number" step="0.01" min="0" data-om value="${x.maks}"></label>
      <span class="dni-pracy"><span class="hint">Dni pracy (pensum ÷ liczba dni)</span><br>${[1, 2, 3, 4, 5].map((d) => `<label><input type="checkbox" data-dp="${d}"${x.dniPracy.includes(d) ? " checked" : ""}>${DNI_KR[d]}</label>`).join("")}</span></span>`,
        )
        .join("")}
      <label>Tryb<select id="kf-tryb">${Object.entries(TRYBY)
        .map(
          ([v, t]) =>
            `<option value="${v}"${v === k.tryb ? " selected" : ""}>${t}</option>`,
        )
        .join("")}</select></label>
      <span${k.tryb === "tematy" ? ' class="hidden"' : ""} id="kf-dzienne"><span class="hint">Godziny dzienne pn–pt</span><br>${[1, 2, 3, 4, 5].map((d) => `<input class="s" type="number" step="0.001" min="0" data-dz="${d}" value="${k.dzienne?.[d] ?? 0}" title="${DNI_KR[d]}">`).join(" ")}</span>
      <label>Zatrudnienie od<input type="date" id="kf-od" value="${k.od ?? ""}"></label>
      <label>do<input type="date" id="kf-do" value="${k.do ?? ""}"></label>
      <button class="btn pri" id="kf-ok">Zastosuj</button>
    </div><p class="hint">${k.domyslna ? "Wartości domyślne z planu lekcji (pensum 18) — sprawdź z arkuszem organizacyjnym." : esc(k.uwagi ?? "")}</p>`;
  // Tygodnie.
  h += `<h4>Tygodnie (art. 35 ust. 3f KN)</h4><table class="d"><tr><th>Tydzień</th><th>Dni odliczone</th><th>Pensum po odliczeniach</th><th>Zrealizowane i zaliczone</th><th>Ponad pensum</th><th>Do rozliczenia</th></tr>`;
  for (const t of o.tygodnie) {
    const op = opisTygodnia(t, k);
    const odl = t.dni.filter((d) => d.odliczenie);
    h += `<tr><td>${pl(t.poniedzialek).slice(0, 5)}–${pl(t.dni[4].data).slice(0, 5)}${o.okresy.length > 1 && t.planOd ? `<br><span class="hint">plan od ${pl(t.planOd).slice(0, 5)}</span>` : ""}</td><td>${
      odl
        .map(
          (d) =>
            `${DNI_KR[t.dni.indexOf(d) + 1]} ${pl(d.data).slice(0, 5)}: ${esc(POWODY_ODLICZENIA[d.odliczenie] ?? d.odliczenie)}${d.uwaga && d.odliczenie !== "innyMiesiac" && d.odliczenie !== "wolne" ? ` <span class="hint">(${esc(d.uwaga)})</span>` : ""}${d.dzienPracy ? "" : ' <span class="hint">(nie jest dniem pracy — pensum bez zmian)</span>'}`,
        )
        .join("<br>") || "—"
    }</td><td>${op.pensum}</td><td>${fmt(t.suma)}</td><td>${op.nadPensum}</td><td><b>${op.doRozliczenia}</b></td></tr>`;
  }
  h += `<tr><td colspan="5"><b>Suma tygodni</b> → po zaokrągleniu (art. 35 ust. 3h: do 0,5 w dół, powyżej 0,5 w górę)</td><td><b>${fmt(o.suma)} → ${o.doWyplaty}</b></td></tr></table>`;
  // Pule.
  h += `<h4>Podział na pule</h4><table class="d"><tr><th>Pula</th><th>Ponadwymiarowe</th><th>Doraźne</th><th>Razem</th></tr>${
    Object.entries(o.pule)
      .filter(([, x]) => x.razem)
      .map(
        ([p, x]) =>
          `<tr><td>${esc(etykietaPuli(p))}</td><td>${fmt(x.ponadwymiarowe)}</td><td>${fmt(x.dorazne)}</td><td><b>${fmt(x.razem)}</b></td></tr>`,
      )
      .join("") || '<tr><td colspan="4">—</td></tr>'
  }</table><p class="hint">Godziny ponadwymiarowe podzielone proporcjonalnie (metoda największych reszt) według: ${esc(o.zrodloPul ?? "brak podstawy")}${
    Object.keys(o.podstawaPul).length
      ? ` — ${Object.entries(o.podstawaPul)
          .map(([p, w]) => `${NAZWY_PUL[p]} ${fmt(w)}`)
          .join(", ")}`
      : ""
  }. Doraźne według oddziału, w którym odbyło się zastępstwo.</p>`;
  // Doraźne.
  if (o.dorazneLista.length)
    h += `<h4>Doraźne zastępstwa (art. 35 ust. 2a KN)</h4><table class="d"><tr><th>Data</th><th>Lekcja</th><th>Oddział</th><th>Przedmiot</th><th>Za kogo</th><th>Pula</th></tr>${o.dorazneLista
      .map(
        (z) =>
          `<tr><td>${pl(z.data)}</td><td>${z.nr}</td><td>${esc(z.oddzial)}</td><td>${esc(z.przedmiot)}</td><td>${esc(z.zaKogo)}</td><td>${Object.keys(
            z.pule,
          )
            .map((p) => esc(NAZWY_PUL[p]))
            .join(" / ")}</td></tr>`,
      )
      .join("")}</table>`;
  // Okresy nieobecności wpisane ręcznie.
  const wszystkie = (stan.nieobecnosci[o.klucz] ?? [])
    .map((x, i) => ({ ...x, i }))
    .sort((a, b) => a.od.localeCompare(b.od));
  if (druk) {
    if (o.okresyNieobecnosci.length)
      h += `<h4>Okresy nieobecności (wpisane)</h4><ul>${o.okresyNieobecnosci.map((x) => `<li>${pl(x.od)}–${pl(x.do)}: ${esc(RODZAJE_NIEOBECNOSCI[x.rodzaj])}</li>`).join("")}</ul>`;
  } else {
    const m = R.miesiac;
    h += `<h4>Okresy nieobecności</h4><p class="hint" style="margin-top:0">Wpisz zwolnienie lekarskie, urlop albo inną nieobecność, której nie widać w dzienniku. Każdy dzień roboczy okresu liczy się jak decyzja dnia: dzień odliczony (pensum maleje o 1/5 albo 1/4, godziny tego dnia 0) albo — przy nieobecności prywatnej — godziny 0 bez obniżenia pensum. Zapisywany jest tylko rodzaj, bez szczegółowego powodu.</p>`;
    if (wszystkie.length)
      h += `<table class="d"><tr><th>Od</th><th>Do</th><th>Rodzaj</th><th></th></tr>${wszystkie
        .map(
          (x) =>
            `<tr${x.do < `${m}-01` || x.od > `${m}-31` ? ' class="hint"' : ""}><td>${pl(x.od)}</td><td>${pl(x.do)}</td><td>${esc(RODZAJE_NIEOBECNOSCI[x.rodzaj] ?? x.rodzaj)}</td><td><button class="btn mini" data-usun-okres="${x.i}" title="Usuń okres">✕</button></td></tr>`,
        )
        .join("")}</table>`;
    h += `<div class="konf" id="okres-form" style="margin-top:6px">
      <label>Od<input type="date" id="okr-od" value="${m}-01"></label>
      <label>Do<input type="date" id="okr-do" value="${m}-01"></label>
      <label>Rodzaj<select id="okr-rodzaj">${Object.entries(
        RODZAJE_NIEOBECNOSCI,
      )
        .map(([v, t]) => `<option value="${v}">${esc(t)}</option>`)
        .join("")}</select></label>
      <button class="btn pri" id="okr-dodaj">Dodaj okres</button>
    </div>`;
  }
  // Dni odliczane z dziennika i do decyzji.
  const dni = [
    ...new Set([
      ...Object.keys(o.odliczeniaAuto),
      ...o.doDecyzji.map((x) => x.data),
      ...Object.keys(o.decyzje),
    ]),
  ].sort();
  if (dni.length) {
    h += `<h4>Dni odliczane i do decyzji</h4><table class="d"><tr><th>Dzień</th><th>Z dziennika</th><th>Rozstrzygnięcie</th></tr>`;
    for (const d of dni) {
      const a = o.odliczeniaAuto[d];
      const pyt = o.doDecyzji.find((x) => x.data === d);
      const rec = o.decyzje[d];
      const wart = rec ? rec.odliczenie : "auto";
      const opcje = [
        [
          "auto",
          a
            ? `jak z dziennika: odlicz (${POWODY_ODLICZENIA[a.odliczenie]})`
            : "jak z dziennika: bez odliczenia",
        ],
        ["", "nie odliczaj — pensum bez zmian"],
        ...WYBOR_ODLICZEN.map((v) => [v, `odlicz: ${POWODY_ODLICZENIA[v]}`]),
      ];
      const wybrana = opcje.find(([v]) => v === wart)?.[1] ?? "";
      h += `<tr><td>${dzienKr(d)} ${pl(d)}</td><td>${esc(a ? `cały dzień nieobecny: ${a.opis}` : (pyt?.opis ?? ""))}</td><td>${
        druk
          ? esc(wybrana)
          : `<select data-dec="${d}">${opcje
              .map(
                ([v, t]) =>
                  `<option value="${v}"${v === wart ? " selected" : ""}>${esc(t)}</option>`,
              )
              .join("")}</select>`
      }${pyt?.propozycja && wart === "auto" ? `<br><span class="hint">podpowiedź: ${esc(POWODY_ODLICZENIA[pyt.propozycja])}</span>` : ""}</td></tr>`;
    }
    h += "</table>";
  }
  h += `<p class="legal">Podstawa: art. 35 ust. 2, 2a, 3d–3f i 3h Karty Nauczyciela (Dz.U. 2026 poz. 515) w brzmieniu ustawy z 21.11.2025 (Dz.U. 2025 poz. 1849) oraz wyjaśnienia MEN z 29.12.2025. Liczą się godziny zrealizowane i te, które nie odbyły się z przyczyn niedotyczących nauczyciela (wycieczka oddziału, zadanie szkoły, praktyki) przy gotowości do pracy. Za dzień usprawiedliwionej nieobecności, dzień wolny i dzień tygodnia przypadający w innym miesiącu pensum maleje o 1/5 (przy czterodniowym tygodniu o 1/4). Doraźne zastępstwa płatne tylko zrealizowane. Kwoty wylicza księgowość według stawki osobistego zaszeregowania. Zajęcia indywidualne (IND) rozliczane osobno.</p>`;
  return h;
}

function kartaRozliczenia(klucz) {
  const o = stan.rozl?.osoby.find((x) => x.klucz === klucz);
  if (!o) return;
  stan.karta = klucz;
  $("dlg-t").textContent =
    `${o.wyswietlana} — rozliczenie ${nazwaMiesiaca(stan.rozl.miesiac)}`;
  $("dlg-b").innerHTML = kartaHtml(o);
  $("dlg-druk").classList.remove("hidden");
  if (!$("dlg").open) $("dlg").showModal();
}

function odswiezPoZmianie() {
  const k = stan.karta;
  przeliczRozliczenie();
  rysuj();
  if (k) kartaRozliczenia(k);
}

$("dlg-b").addEventListener("change", (e) => {
  const sel = e.target.closest("select[data-dec]");
  if (sel && stan.karta) {
    const d = sel.dataset.dec;
    const dec = (stan.decyzje[stan.karta] ??= {});
    if (sel.value === "auto") delete dec[d];
    else dec[d] = { odliczenie: sel.value, uwaga: "decyzja w generatorze" };
    zapamietaj();
    odswiezPoZmianie();
  }
  if (e.target.id === "kf-tryb")
    $("kf-dzienne").classList.toggle("hidden", e.target.value === "tematy");
  if (e.target.id === "okr-od" && $("okr-do").value < e.target.value)
    $("okr-do").value = e.target.value;
});
$("dlg-b").addEventListener("click", (e) => {
  if (e.target.id === "do-karty") return kartaRozliczenia(e.target.dataset.k);
  if (e.target.id === "okr-dodaj" && stan.karta) {
    const od = $("okr-od").value,
      doD = $("okr-do").value;
    if (!od || !doD) return alert("Wpisz datę początku i końca okresu.");
    if (od > doD) return alert("Data końca jest przed datą początku.");
    (stan.nieobecnosci[stan.karta] ??= []).push({
      od,
      do: doD,
      rodzaj: $("okr-rodzaj").value,
    });
    zapamietaj();
    return odswiezPoZmianie();
  }
  const usun = e.target.closest("[data-usun-okres]");
  if (usun && stan.karta) {
    const lista = stan.nieobecnosci[stan.karta] ?? [];
    lista.splice(Number(usun.dataset.usunOkres), 1);
    if (!lista.length) delete stan.nieobecnosci[stan.karta];
    zapamietaj();
    return odswiezPoZmianie();
  }
  if (e.target.id !== "kf-ok" || !stan.karta) return;
  const o = stan.rozl.osoby.find((x) => x.klucz === stan.karta);
  const num = (id) => Number(String($(id).value).replace(",", ".")) || 0;
  const okresy = [...$("dlg-b").querySelectorAll(".okres")].map((el) => ({
    planOd: el.dataset.plan,
    maks:
      Number(String(el.querySelector("[data-om]").value).replace(",", ".")) ||
      0,
    dniPracy: [...el.querySelectorAll("[data-dp]")]
      .filter((x) => x.checked)
      .map((x) => Number(x.dataset.dp)),
  }));
  if (okresy.some((x) => !x.dniPracy.length))
    return alert("Zaznacz co najmniej jeden dzień pracy.");
  const tryb = $("kf-tryb").value;
  const wgPlanu = {
    ...(stan.konfiguracja[stan.karta]?.wgPlanu ?? {}),
    ...Object.fromEntries(
      okresy
        .filter((x) => x.planOd)
        .map((x) => [x.planOd, { dniPracy: x.dniPracy, maks: x.maks }]),
    ),
  };
  stan.konfiguracja[stan.karta] = {
    nazwa: o.nazwa,
    pensum: num("kf-pensum"),
    maks: okresy.at(-1).maks,
    dniPracy: okresy.at(-1).dniPracy,
    ...(Object.keys(wgPlanu).length && { wgPlanu }),
    tryb,
    ...(tryb !== "tematy" && {
      dzienne: Object.fromEntries(
        [...$("dlg-b").querySelectorAll("[data-dz]")].map((x) => [
          Number(x.dataset.dz),
          Number(String(x.value).replace(",", ".")) || 0,
        ]),
      ),
    }),
    ...($("kf-od").value && { od: $("kf-od").value }),
    ...($("kf-do").value && { do: $("kf-do").value }),
    ...(o.konf.rozdzialy && { rozdzialy: o.konf.rozdzialy }),
    uwagi: "poprawione w generatorze",
  };
  stan.konfZrodla = [
    ...new Set([...stan.konfZrodla, "poprawki w generatorze"]),
  ];
  zapamietaj();
  odswiezPoZmianie();
});

function drukujKarty(osoby) {
  if (!osoby.length) return;
  $("karty").innerHTML = osoby
    .map(
      (o) => `<section class="karta">${kartaHtml(o, { druk: true })}</section>`,
    )
    .join("");
  document.body.classList.add("karty");
  window.print();
}
window.addEventListener("afterprint", () => {
  document.body.classList.remove("karty");
  $("karty").innerHTML = "";
});
$("dlg-druk").addEventListener("click", () => {
  const o = stan.rozl?.osoby.find((x) => x.klucz === stan.karta);
  if (o) drukujKarty([o]);
});

$("dlg-x").addEventListener("click", () => $("dlg").close());
$("dlg").addEventListener("close", () => {
  stan.karta = null;
  $("dlg-druk").classList.add("hidden");
});
$("dlg").addEventListener(
  "click",
  (e) => e.target === $("dlg") && $("dlg").close(),
);

$("dl-xlsx").addEventListener("click", async () => {
  const r = stan.wynik;
  const bytes = await zapiszXlsx([
    ...(stan.rozl ? arkuszeRozliczenia(stan.rozl) : []),
    ...arkuszeRaportu(r),
  ]);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  a.download = stan.rozl
    ? `rozliczenie-godzin-${stan.rozl.miesiac}.xlsx`
    : `godziny-nauczycieli-${r.od}-${r.do}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});
$("druk").addEventListener("click", () => window.print());

const drop = $("drop");
drop.addEventListener("click", () => $("inp").click());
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
$("inp-plan").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  $("msg").innerHTML = "";
  try {
    dodajPlan(await f.arrayBuffer(), f.name);
    przelicz();
  } catch (err) {
    komunikat(`${esc(f.name)}: ${esc(err.message)}`);
  }
  e.target.value = "";
});
planInfo();
konfInfo();
