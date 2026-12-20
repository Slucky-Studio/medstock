/** Singolare dell'unità di gestione (es. "aghi" → "ago"), per scritte come "1 ago". */
const KNOWN: Record<string, string> = {
  aghi: "ago", cerotti: "cerotto", confezioni: "confezione", paia: "paio", deflussori: "deflussore", fiale: "fiala",
  flaconi: "flacone", garze: "garza", rotoli: "rotolo", rubinetti: "rubinetto", sacche: "sacca", salviette: "salvietta",
  scatole: "scatola", siringhe: "siringa", spray: "spray", tappi: "tappo", placche: "placca", buste: "busta", pezzi: "pezzo",
  bende: "benda", fasce: "fascia", unità: "unità",
};

function word(w: string): string {
  const lower = w.toLowerCase();
  if (KNOWN[lower]) return KNOWN[lower];
  if (/ghi$/.test(lower)) return lower.replace(/ghi$/, "go");
  if (/chi$/.test(lower)) return lower.replace(/chi$/, "co");
  if (/ghe$/.test(lower)) return lower.replace(/ghe$/, "ga");
  if (/che$/.test(lower)) return lower.replace(/che$/, "ca");
  if (/e$/.test(lower)) return lower.replace(/e$/, "a");
  if (/i$/.test(lower)) return lower.replace(/i$/, "o");
  return lower;
}

export function singularUnit(label: string): string {
  return label.replace(/\p{L}+/gu, (w) => word(w));
}

/** "Scatola da 50" → "Scatola": il numero è già scritto sotto. */
export function packName(label: string): string {
  const s = label.replace(/\s+da\s+\d+.*$/i, "").trim();
  return s || label;
}

/** "1 scatola", "2 scatole": numero con l'unità al singolare o al plurale. */
export function unitCount(n: number, unitLabel: string): string {
  return `${n} ${n === 1 ? singularUnit(unitLabel) : unitLabel}`;
}

/** true se l'unità di gestione è un contenitore (si conta la scatola, non il contenuto). */
export function isContainerUnit(unitLabel: string): boolean {
  return /^(scatol|confezion|kit\b|pacc|bust)/i.test(unitLabel.trim());
}

/**
 * Quante unità ci sono in una confezione, come testo (es. "6 sacche", "30 sacche" per un prodotto contato a scatole).
 * Fonti, in ordine: "Unità per confezione" di Notion, confezione senza codice, codice di confezione. null se non si sa.
 */
export function packContents(p: { name: string; unitLabel: string; packageInfo: number | null },
  packUnits: readonly number[] = [], codeUnits: readonly number[] = []): string | null {
  const container = isContainerUnit(p.unitLabel);
  if (p.packageInfo && p.packageInfo > 1) {
    const noun = container ? (p.name.trim().split(/\s+/)[0] ?? "").toLowerCase() : p.unitLabel;
    return noun ? `${p.packageInfo} ${noun}` : String(p.packageInfo);
  }
  if (container) return null;
  const n = Math.max(0, ...packUnits.filter((u) => u > 1), ...codeUnits.filter((u) => u > 1));
  return n > 1 ? `${n} ${p.unitLabel}` : null;
}

/** "2027-05" o "2027-05-12" → ultimo giorno di quel mese, "2027-05-31". Stringa vuota se non valida. */
export function endOfMonth(value: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(value);
  if (!m) return "";
  const y = Number(m[1]), mo = Number(m[2]);
  if (mo < 1 || mo > 12) return "";
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return `${m[1]}-${m[2]}-${String(last).padStart(2, "0")}`;
}
