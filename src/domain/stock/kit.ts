/**
 * Kit pronti: elenchi di materiali che si scaricano insieme (es. 5 sacchetti uguali preparati in una volta).
 * Regole: FEFO automatico, lotti già scaduti esclusi, tutto o niente (nessun lotto va mai sotto zero).
 */
import { fefoOrder } from "./stock.ts";
import type { Lot } from "./types.ts";

export interface KitItem { productId: string; qty: number }

export interface KitLinePlan {
  productId: string;
  qty: number;
  /** Pezzi utilizzabili (senza i lotti scaduti). */
  available: number;
  /** Pezzi presenti ma scaduti, non usati. */
  expired: number;
  missing: number;
  /** Lotti da cui prendere, in ordine di scadenza. Vuoto se manca qualcosa. */
  take: Array<{ lotId: string; qty: number }>;
}

/** Quantità di una riga: per kit × numero di kit, più il ritocco fatto a mano per questa volta (mai sotto zero). */
export function kitLineQty(perKit: number, count: number, extra = 0): number {
  return Math.max(0, perKit * count + extra);
}

export function planKitLine(productId: string, qty: number, lots: readonly Lot[], balances: ReadonlyMap<string, number>, today: string): KitLinePlan {
  const own = fefoOrder(lots.filter((l) => l.productId === productId), balances);
  const isExpired = (l: Lot) => l.expiry !== null && l.expiry < today;
  const sum = (ls: readonly Lot[]) => ls.reduce((a, l) => a + (balances.get(l.id) ?? 0), 0);
  const good = own.filter((l) => !isExpired(l));
  const available = sum(good), expired = sum(own.filter(isExpired));
  const missing = Math.max(0, qty - available);
  const take: KitLinePlan["take"] = [];
  if (!missing) {
    let left = qty;
    for (const l of good) {
      if (left <= 0) break;
      const n = Math.min(left, balances.get(l.id) ?? 0);
      take.push({ lotId: l.id, qty: n }); left -= n;
    }
  }
  return { productId, qty, available, expired, missing, take };
}

/** Quanti kit completi si possono fare con i pezzi disponibili. */
export function maxKits(items: readonly KitItem[], available: ReadonlyMap<string, number>): number {
  const used = items.filter((i) => i.qty > 0);
  if (!used.length) return 0;
  return Math.min(...used.map((i) => Math.floor((available.get(i.productId) ?? 0) / i.qty)));
}

export const KIT_FORMAT = "medstock-kits";
/** scarico = kit da preparare; carico = consegna abituale di un fornitore. */
export type KitType = "scarico" | "carico";
export interface KitFileKit { type?: KitType; name: string; defaultCount: number; items: Array<{ notionPageId: string; name: string; qty: number }> }
export type KitFileCheck = { ok: true; kits: KitFileKit[] } | { ok: false; error: string };

const posInt = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) > 0;

export function validateKitFile(input: unknown): KitFileCheck {
  const f = input as { format?: unknown; version?: unknown; kits?: unknown } | null;
  if (!f || typeof f !== "object" || f.format !== KIT_FORMAT) return { ok: false, error: "Questo non è un file di kit. Scegli il file che inizia con \"medstock-kit\"." };
  if (f.version !== 1) return { ok: false, error: "Versione del file non supportata." };
  if (!Array.isArray(f.kits) || !f.kits.length) return { ok: false, error: "Nel file non c'è nessun kit." };
  for (const k of f.kits as KitFileKit[]) {
    if (!k || typeof k.name !== "string" || !k.name.trim() || !posInt(k.defaultCount) || (k.type !== undefined && k.type !== "scarico" && k.type !== "carico") || !Array.isArray(k.items) || !k.items.length
      || k.items.some((i) => !i || typeof i.notionPageId !== "string" || typeof i.name !== "string" || !posInt(i.qty))) {
      return { ok: false, error: "Il file contiene un kit incompleto." };
    }
  }
  return { ok: true, kits: f.kits as KitFileKit[] };
}

/** Quantità abituale di un prodotto nelle consegne (la prima in cui compare), oppure null. */
export function usualDelivery(kits: ReadonlyArray<{ type?: KitType; items: readonly KitItem[] }>, productId: string): number | null {
  for (const k of kits) {
    if (k.type !== "carico") continue;
    const i = k.items.find((x) => x.productId === productId && x.qty > 0);
    if (i) return i.qty;
  }
  return null;
}
