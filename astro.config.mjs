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
export default defineConfig({
  output: "static",
  site: "https://nauczyciel.szkolamistrzow.info",
  build: { format: "file" },
  integrations: [raportIndex],
  vite: { build: { assetsInlineLimit: 0 } },
});
