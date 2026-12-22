// Blocca la pubblicazione se nel repository finiscono file di dati privati.
import { execSync } from "node:child_process";
const files = execSync("git ls-files", { encoding: "utf8" }).split("\n").filter(Boolean);
const bad = files.filter((f) => /^private\//.test(f) || /medstock-(catalogo|backup|kit)s?-.*\.json$/i.test(f) || /\.backup\.json$/i.test(f));
if (bad.length) { console.error("File privati nel repository:", bad); process.exit(1); }
console.log(`Controllo dati privati: ok (${files.length} file)`);
