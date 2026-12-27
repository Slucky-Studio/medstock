/** Filtro avanzato e ordinamento dell'elenco materiali. */

export type SortBy = "" | "quantita" | "scadenza";
export type Only = "finiti" | "senza-minima" | "senza-codice";
export interface ListFilter { sort: SortBy; only: Only[]; months: number }
export const NO_FILTER: ListFilter = { sort: "", only: [], months: 0 };

export interface ListRow { name: string; total: number | undefined; min: number | null; hasCode: boolean; expiry: string | null }

/** Data ISO tra `months` mesi da `today`; se il giorno non esiste si usa l'ultimo del mese. */
export function addMonths(today: string, months: number): string {
  const [y = 0, m = 1, d = 1] = today.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

/** Le scelte "solo…" si sommano: ognuna restringe l'elenco. "Scadono entro" comprende gli scaduti. */
export function passesList(r: ListRow, f: ListFilter, today: string): boolean {
  if (f.only.includes("finiti") && r.total !== 0) return false;
  if (f.only.includes("senza-minima") && r.min !== null) return false;
  if (f.only.includes("senza-codice") && r.hasCode) return false;
  return !f.months || (r.expiry !== null && r.expiry <= addMonths(today, f.months));
}

/** Quantità: prima i più scarsi. Scadenza: prima la più vicina. Chi non ha il dato va in fondo. */
export function compareList(a: ListRow, b: ListRow, sort: SortBy): number {
  const byName = a.name.localeCompare(b.name, "it");
  if (sort === "quantita") return (a.total ?? Infinity) - (b.total ?? Infinity) || byName;
  if (sort === "scadenza") return (a.expiry ?? "9999").localeCompare(b.expiry ?? "9999") || byName;
  return byName;
}
