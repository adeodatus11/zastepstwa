const page = document.getElementById("app")?.dataset.page;
if (["plan", "zastepstwa", "plan-lekcji-2026-09-07"].includes(page || ""))
  void import("./plan").then((m) => m.init());
else if (page === "tv") void import("./tv").then((m) => m.init());
else if (page === "calendar-2026-2027")
  void import("./calendar").then((m) => m.init());
else if (
  ![
    "aktualnosci",
    "materialy",
    "sale-sg-obiekty-zewnetrzne-2026-2027",
  ].includes(page || "")
)
  void import("./pages").then((m) => m.init(page || "index"));

// Bombka z grą na pulpicie: 20.12–6.01, potem znika sama.
// Podgląd poza tym okresem: /?swieta.
if (page === "index") {
  const day = new Date().toLocaleDateString("sv-SE", {
    timeZone: "Europe/Warsaw",
  });
  if (
    (day >= "2026-12-20" && day <= "2027-01-06") ||
    new URLSearchParams(location.search).has("swieta")
  )
    void import("./swieta").then((m) => m.init(day));
}

try {
  const saved = new URLSearchParams(
    sessionStorage.getItem("plan-context") || "",
  );
  if (saved.size)
    for (const a of document.querySelectorAll<HTMLAnchorElement>(
      'a[href^="/plan.html"]',
    )) {
      const url = new URL(a.href);
      for (const [key, value] of saved)
        if (!url.searchParams.has(key)) url.searchParams.set(key, value);
      a.href = url.pathname + url.search;
    }
} catch {}
