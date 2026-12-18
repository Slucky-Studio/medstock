// Copia il file .wasm del lettore zxing nella cartella public/, così l'app lo serve da sé
// (funziona offline e non dipende da CDN esterne).
import { readdirSync, statSync, copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const root = "node_modules/zxing-wasm/dist";
function find(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { const r = find(p); if (r) return r; }
    else if (name === "zxing_reader.wasm") return p;
  }
  return null;
}
const src = find(root);
if (!src) { console.error("zxing_reader.wasm non trovato in", root); process.exit(1); }
mkdirSync("public/wasm", { recursive: true });
copyFileSync(src, "public/wasm/zxing_reader.wasm");
console.log("Copiato", src, "→ public/wasm/zxing_reader.wasm");
