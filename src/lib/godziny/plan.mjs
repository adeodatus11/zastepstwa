// Plan lekcji aSc (XML) → zwarta matryca planu nauczycieli dla generatora godzin.
// Parser XML jest wstrzykiwany: w przeglądarce natywny DOMParser, w Node
// @xmldom/xmldom. Do matrycy trafiają tylko: nauczyciel, dzień, numer lekcji,
// oddział (skrót) z grupą i przedmiot. Zajęcia indywidualne (IND) dostają sam
// znacznik „IND”, bez nazwy oddziału, która w aSc bywa nazwiskiem ucznia.

const csv = (s) =>
  String(s ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
const pad = (t) =>
  String(t)
    .split(":")
    .map((x) => x.padStart(2, "0"))
    .join(":");
const IND_GROUP = /indywidual/i;

/** Tekst pliku XML w kodowaniu z deklaracji (aSc zapisuje windows-1250). */
export function xmlText(bytes) {
  const b = new Uint8Array(bytes);
  const head = new TextDecoder("latin1").decode(b.subarray(0, 200));
  const enc = /encoding="([^"]+)"/i.exec(head)?.[1] ?? "utf-8";
  return new TextDecoder(enc).decode(b);
}

/**
 * {godziny: [[nr, "08:00", "08:45"]], n: {"Imię Nazwisko": [[dzień 1–5, nr,
 * "3TFA|gr1;3TFB", "Przedmiot"]]}}
 */
export function planZXml(text, DOMParser) {
  const xml = new DOMParser().parseFromString(text, "text/xml");
  const nodes = (tag) => Array.from(xml.getElementsByTagName(tag));
  const a = (n, k) => n.getAttribute(k) || "";
  if (!nodes("timetable").length || !nodes("card").length)
    throw Error("To nie jest plan lekcji aSc (brak <timetable> albo <card>).");
  const byId = (tag, fn) =>
    Object.fromEntries(nodes(tag).map((n) => [a(n, "id"), fn(n)]));
  const teachers = byId("teacher", (n) =>
    `${a(n, "firstname")} ${a(n, "lastname") || a(n, "name")}`
      .replace(/\s+/g, " ")
      .trim(),
  );
  // Oddział, którego pełna nazwa wygląda na imię i nazwisko (aSc tak zapisuje
  // nauczanie indywidualne), nie trafia do matrycy z nazwy.
  const classes = byId("class", (n) => {
    const name = a(n, "name").trim();
    const short = a(n, "short").trim() || name;
    return /\s/.test(name) && name !== short ? "IND" : short;
  });
  const groups = byId("group", (n) => ({
    name: a(n, "name").trim(),
    classId: a(n, "classid"),
    whole: a(n, "entireclass") === "1",
  }));
  const subjects = byId("subject", (n) => a(n, "name").trim());
  const godziny = nodes("period")
    .map((n) => [+a(n, "period"), pad(a(n, "starttime")), pad(a(n, "endtime"))])
    .filter((p) => p[0])
    .sort((x, y) => x[0] - y[0]);
  const lessons = byId("lesson", (n) => {
    const gs = csv(a(n, "groupids"))
      .map((id) => groups[id])
      .filter(Boolean);
    const ind = gs.some((g) => IND_GROUP.test(g.name));
    const units = csv(a(n, "classids")).map((cid) => {
      const code = classes[cid] ?? "?";
      if (ind || code === "IND") return "IND";
      const own = gs.filter((g) => g.classId === cid && !g.whole);
      return own.length ? own.map((g) => `${code}|${g.name}`).join(";") : code;
    });
    return {
      teachers: csv(a(n, "teacherids"))
        .map((id) => teachers[id])
        .filter(Boolean),
      units: [...new Set(units.join(";").split(";").filter(Boolean))].join(";"),
      subject: subjects[a(n, "subjectid")] ?? "",
    };
  });
  const n = {};
  for (const card of nodes("card")) {
    const l = lessons[a(card, "lessonid")];
    const nr = +a(card, "period");
    if (!l || !nr) continue;
    [...a(card, "days")].forEach((bit, i) => {
      if (bit !== "1" || i > 4) return;
      for (const t of l.teachers)
        (n[t] ??= []).push([i + 1, nr, l.units, l.subject]);
    });
  }
  for (const list of Object.values(n))
    list.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2]));
  return { godziny, n };
}
