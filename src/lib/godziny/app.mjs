// Interfejs generatora godzin (public/raport/generator-godzin.html). Wszystko
// dzieje się w tej karcie przeglądarki: pliki z dziennika są czytane lokalnie,
// strona nie ma dostępu do sieci (CSP), wyniki nie są nigdzie zapisywane.
import { readWorkbook } from "../update/xlsx.mjs";
import { planZXml, xmlText } from "./plan.mjs";
import { czytajSkoroszyt, RODZAJE } from "./zrodla.mjs";
import { policz, poniedzialek, dodajDni, LICZONE, STATUSY } from "./silnik.mjs";
import { arkuszeRaportu, zapiszXlsx, WIDOKI } from "./eksport.mjs";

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
};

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
      const { sheets } = await readWorkbook(buf, DOMParser);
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
  rysuj();
}

function rysuj() {
  const r = stan.wynik;
  $("tytul").textContent = `Matryca godzin ${pl(r.od)}–${pl(r.do)}`;
  $("ostrzezenia").innerHTML = r.ostrzezenia.length
    ? `<div class="warn"><b>Do wiadomości</b><ul>${r.ostrzezenia.map((o) => `<li>${esc(o)}</li>`).join("")}</ul></div>`
    : "";
  const s = r.suma;
  const kpi = (v, t) => `<div class="kpi"><b>${v}</b><span>${t}</span></div>`;
  $("kpis").innerHTML = [
    kpi(r.nauczyciele.length, "nauczycieli"),
    kpi(s.plan, "godzin w planie"),
    kpi(s.doZliczenia, "godzin do zliczenia"),
    kpi(s.dorazne, "doraźnych zastępstw"),
    kpi(s.nieobecnosc, "godzin nieobecności (nie liczą się)"),
    kpi(s.praktyki, "lekcji odpadłych przez praktyki"),
    kpi(s.uwagi, "uwag do sprawdzenia"),
  ].join("");
  $("widoki").innerHTML = Object.entries(WIDOKI)
    .map(
      ([k, w]) =>
        `<button class="btn${k === stan.widok ? " on" : ""}" data-w="${k}">${esc(w.nazwa)}</button>`,
    )
    .join("");
  $("widok-opis").textContent =
    `Widok „${WIDOKI[stan.widok].nazwa}”: ${WIDOKI[stan.widok].opis}.`;
  rysujMatryce();
}
$("widoki").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  stan.widok = b.dataset.w;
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

function rysujMatryce() {
  const r = stan.wynik;
  if (!r) return;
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
$("dlg-x").addEventListener("click", () => $("dlg").close());
$("dlg").addEventListener(
  "click",
  (e) => e.target === $("dlg") && $("dlg").close(),
);

$("dl-xlsx").addEventListener("click", async () => {
  const r = stan.wynik;
  const bytes = await zapiszXlsx(arkuszeRaportu(r));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  a.download = `godziny-nauczycieli-${r.od}-${r.do}.xlsx`;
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
