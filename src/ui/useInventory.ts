import { useRefresh } from "./useRefresh.ts";
import { useEffect, useState } from "react";
import { listProducts } from "../storage/catalogRepo.ts";
import { allTotals } from "../storage/stockRepo.ts";
import { getThresholds } from "../storage/settingsRepo.ts";
import { db, type ProductRow } from "../storage/db.ts";
import { isExpired, isExpiringSoon, productLevel, ringFill, autonomy, type Autonomy, type ProductLevel } from "../domain/index.ts";

export interface InvRow { p: ProductRow; total: number | undefined; min: number | null; level: ProductLevel; fill: number | null; expiring: number;
  /** Lotti presenti già scaduti (non contati in `expiring`). */
  expired: number;
  /** Scadenza più vicina tra i lotti presenti. */
  expiry: string | null;
  /** Quanto durano i pezzi non scaduti al ritmo del fabbisogno; null se non si può calcolare. */
  lasting: Autonomy | null }

export const LEVEL_LABEL: Record<ProductLevel, string> = {
  riordinare: "da ordinare", calo: "in calo", ok: "a posto", "da-contare": "da contare", "senza-soglia": "scorta minima da impostare",
};

export async function loadInventory(): Promise<InvRow[]> {
  const [products, totals, mins, lots, stock] = await Promise.all([listProducts(), allTotals(), getThresholds(), db.lots.toArray(), db.stock.toArray()]);
  const today = new Date().toISOString().slice(0, 10);
  const bal = new Map(stock.map((s) => [s.lotId, s.qty]));
  const expiring = new Map<string, number>();
  for (const l of lots) if ((bal.get(l.id) ?? 0) > 0 && !isExpired(l.expiry, today) && isExpiringSoon(l.expiry, today)) expiring.set(l.productId, (expiring.get(l.productId) ?? 0) + 1);
  const expired = new Map<string, number>();
  for (const l of lots) if ((bal.get(l.id) ?? 0) > 0 && isExpired(l.expiry, today)) expired.set(l.productId, (expired.get(l.productId) ?? 0) + 1);
  const next = new Map<string, string>();
  for (const l of lots) if (l.expiry && (bal.get(l.id) ?? 0) > 0 && l.expiry < (next.get(l.productId) ?? "9999")) next.set(l.productId, l.expiry);
  const valid = new Map<string, number>();
  for (const l of lots) if (!isExpired(l.expiry, today)) valid.set(l.productId, (valid.get(l.productId) ?? 0) + (bal.get(l.id) ?? 0));
  return products.map((p) => {
    const total = totals.get(p.id), min = mins.get(p.id) ?? null;
    return { p, total, min, level: productLevel(total, min), fill: ringFill(total, min), expiring: expiring.get(p.id) ?? 0, expiry: next.get(p.id) ?? null, expired: expired.get(p.id) ?? 0, lasting: total === undefined ? null : autonomy(valid.get(p.id) ?? 0, p.needPerWeek, p.needPerMonth, today) };
  });
}

export function useInventory(): InvRow[] | null {
  const [rows, setRows] = useState<InvRow[] | null>(null);
  useEffect(() => { void loadInventory().then(setRows); }, []);
  useRefresh(() => { void loadInventory().then(setRows); });
  return rows;
}
