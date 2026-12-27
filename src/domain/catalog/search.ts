/** Ricerca tollerante: ignora maiuscole e accenti, cerca in tutti i campi, accetta un piccolo errore di battitura. */

export const fold = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function withinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** Testo ricercabile di un prodotto (passare tutti i campi utili, codici compresi). */
export function searchText(fields: Array<string | null | undefined>): string {
  return fold(fields.filter(Boolean).join(" "));
}

/** true se ogni parola cercata compare nel testo (come parte di parola, o con un errore se lunga ≥ 5). */
export function matchesQuery(haystack: string, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const tokens = haystack.split(/[^a-z0-9]+/).filter(Boolean);
  return words.every((w) =>
    haystack.includes(w) ||
    (w.length >= 5 && tokens.some((t) => withinOneEdit(w, t) || (t.length > w.length && withinOneEdit(w, t.slice(0, w.length))))));
}

/**
 * Filtro avanzato: il materiale resta se il suo fornitore è acceso e almeno una delle sue categorie è accesa.
 * Chi non ha fornitore o categorie non viene nascosto.
 */
export function passesOff(supplier: string | null | undefined, categories: readonly string[], off: readonly string[]): boolean {
  if (supplier && off.includes(supplier)) return false;
  return !categories.length || categories.some((c) => !off.includes(c));
}
