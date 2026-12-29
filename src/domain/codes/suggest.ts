/** Proposte per un codice sconosciuto: niente rete, solo quello che c'è nel codice e nel catalogo. */
import { normalizeCode } from "./normalize.ts";

const gtins = (text: string) => normalizeCode(text).keys.filter((k) => k.startsWith("GTIN:")).map((k) => k.slice(5));

/**
 * Materiale proposto quando il GTIN è quello di un codice già noto con un diverso livello di confezione
 * (stesse 12 cifre dopo l'indicatore). Se i materiali possibili sono più d'uno, non propone nulla.
 * Quantità solo se scritta nel codice (GS1 AI 30 o 37).
 */
export function suggestForCode(text: string, known: readonly { productId: string; raw: string }[]): { productId: string | null; units: number | null } {
  const mine = new Set(gtins(text).map((g) => g.slice(1, 13)));
  const owners = new Set(known.filter((c) => gtins(c.raw).some((g) => mine.has(g.slice(1, 13)))).map((c) => c.productId));
  const q = normalizeCode(text).gs1?.elements.find((e) => (e.ai === "30" || e.ai === "37") && /^\d+$/.test(e.value));
  const units = q && Number(q.value) > 0 ? Number(q.value) : null;
  return { productId: owners.size === 1 ? [...owners][0]! : null, units };
}
