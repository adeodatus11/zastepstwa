import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "astro/config";
// Przy build.format "file" strona /raport powstaje jako raport.html, a katalog
// raport/ zawiera wyłącznie pliki z public/raport/. Kopia strony jako
// raport/index.html sprawia, że działa zarówno /raport, jak i /raport/
// (GitHub Pages nie podmienia adresu z ukośnikiem na raport.html).
const raportIndex = {
  name: "raport-index",
  hooks: {
    "astro:build:done": ({ dir }) => {
      const root = fileURLToPath(dir);
      fs.mkdirSync(path.join(root, "raport"), { recursive: true });
      fs.copyFileSync(
        path.join(root, "raport.html"),
        path.join(root, "raport", "index.html"),
      );
    },
  },
};
// Krótkie adresy: /dyzur i /dyzur/ przekierowują na pełną stronę (z
// zachowaniem parametrów i kotwicy). Pliki powstają przy buildzie jako
// dyzur.html i dyzur/index.html, bo GitHub Pages obsługuje oba warianty.
const shortLinks = { dyzur: "/dyzury-nadzoru.html" };
const redirectPage = (target) => `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0; url=${target}">
<link rel="canonical" href="https://nauczyciel.szkolamistrzow.info${target}">
<title>Przekierowanie</title>
<script>location.replace(${JSON.stringify(target)} + location.search + location.hash);</script>
</head>
<body><p><a href="${target}">Przejdź do strony</a></p></body>
</html>
`;
const shortLinkPages = {
  name: "short-links",
  hooks: {
    "astro:build:done": ({ dir }) => {
      const root = fileURLToPath(dir);
      for (const [name, target] of Object.entries(shortLinks)) {
        fs.mkdirSync(path.join(root, name), { recursive: true });
        fs.writeFileSync(path.join(root, `${name}.html`), redirectPage(target));
        fs.writeFileSync(
          path.join(root, name, "index.html"),
          redirectPage(target),
        );
      }
    },
  },
};
export default defineConfig({
  output: "static",
  site: "https://nauczyciel.szkolamistrzow.info",
  build: { format: "file" },
  integrations: [raportIndex, shortLinkPages],
  vite: { build: { assetsInlineLimit: 0 } },
});
