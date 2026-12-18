import { INCREASING, type Lot, type Movement } from "./types.ts";

export function assertPositiveInteger(n: number, what = "quantità"): void {
  if (!Number.isSafeInteger(n) || n <= 0) throw new RangeError(`${what} deve essere un intero maggiore di zero (ricevuto ${n})`);
}

export function signedQty(m: Movement): number {
  return INCREASING.has(m.type) ? m.qty : -m.qty;
}

/** Giacenza per lotto (lotId → quantità) di un prodotto, ricostruita dai movimenti. */
export function stockByLot(movements: readonly Movement[], productId: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of movements) {
    if (m.productId !== productId) continue;
    out.set(m.lotId, (out.get(m.lotId) ?? 0) + signedQty(m));
  }
  return out;
}

/** Giacenza totale di un prodotto. */
export function stockOfProduct(movements: readonly Movement[], productId: string): number {
  let total = 0;
  for (const q of stockByLot(movements, productId).values()) total += q;
  return total;
}

export type UnloadCheck =
  | { ok: true }
  | { ok: false; reason: "QUANTITA_NON_VALIDA" | "SUPERA_GIACENZA_LOTTO"; available: number };

/**
 * Decisione dell'utente (v1.5): uno scarico non può portare un lotto sotto zero.
 * In quel caso l'app propone un altro lotto o una rettifica.
 */
export function checkUnload(movements: readonly Movement[], productId: string, lotId: string, qty: number): UnloadCheck {
  const available = stockByLot(movements, productId).get(lotId) ?? 0;
  if (!Number.isSafeInteger(qty) || qty <= 0) return { ok: false, reason: "QUANTITA_NON_VALIDA", available };
  if (qty > available) return { ok: false, reason: "SUPERA_GIACENZA_LOTTO", available };
  return { ok: true };
}

/**
 * Rettifica da conteggio fisico: restituisce tipo e quantità del movimento da creare,
 * oppure null se il conteggio coincide con la giacenza del lotto.
 */
export function adjustmentFor(currentQty: number, countedQty: number): { type: "RETTIFICA_POS" | "RETTIFICA_NEG"; qty: number } | null {
  if (!Number.isSafeInteger(countedQty) || countedQty < 0) throw new RangeError("Il conteggio deve essere un intero ≥ 0");
  const diff = countedQty - currentQty;
  if (diff === 0) return null;
  return diff > 0 ? { type: "RETTIFICA_POS", qty: diff } : { type: "RETTIFICA_NEG", qty: -diff };
}

/**
 * Ordine FEFO suggerito dei lotti con giacenza > 0:
 * prima i lotti con scadenza (dalla più vicina), poi quelli senza scadenza.
 * È solo un suggerimento: l'utente può scegliere un altro lotto.
 */
export function fefoOrder<T extends Lot>(lots: readonly T[], balances: ReadonlyMap<string, number>): T[] {
  return lots
    .filter((l) => (balances.get(l.id) ?? 0) > 0)
    .sort((a, b) => {
      if (a.expiry && b.expiry) return a.expiry < b.expiry ? -1 : a.expiry > b.expiry ? 1 : 0;
      if (a.expiry) return -1;
      if (b.expiry) return 1;
      return 0;
    });
}

/** Lotti con scadenza entro `days` giorni da `today` (ISO), compresi quelli già scaduti. */
export function lotsExpiringWithin<T extends Lot>(lots: readonly T[], balances: ReadonlyMap<string, number>, today: string, days: number): T[] {
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + days);
  const limitIso = limit.toISOString().slice(0, 10);
  return fefoOrder(lots, balances).filter((l) => l.expiry !== null && l.expiry <= limitIso);
}
