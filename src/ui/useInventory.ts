import { useRefresh } from "./useRefresh.ts";
import { useEffect, useState } from "react";
import { listProducts } from "../storage/catalogRepo.ts";
import { allTotals } from "../storage/stockRepo.ts";
import { getThresholds } from "../storage/settingsRepo.ts";
import { db, type ProductRow } from "../storage/db.ts";
import { isExpiringSoon, productLevel, ringFill, type ProductLevel } from "../domain/index.ts";

export interface InvRow { p: ProductRow; total: number | undefined; min: number | null; level: ProductLevel; fill: number | null; expiring: number }

export const LEVEL_LABEL: Record<ProductLevel, string> = {
  riordinare: "da ordinare", calo: "in calo", ok: "a posto", "da-contare": "da contare", "senza-soglia": "scorta minima da impostare",
};

export async function loadInventory(): Promise<InvRow[]> {
  const [products, totals, mins, lots, stock] = await Promise.all([listProducts(), allTotals(), getThresholds(), db.lots.toArray(), db.stock.toArray()]);
  const today = new Date().toISOString().slice(0, 10);
  const bal = new Map(stock.map((s) => [s.lotId, s.qty]));
  const expiring = new Map<string, number>();
  for (const l of lots) if ((bal.get(l.id) ?? 0) > 0 && isExpiringSoon(l.expiry, today)) expiring.set(l.productId, (expiring.get(l.productId) ?? 0) + 1);
  return products.map((p) => {
    const total = totals.get(p.id), min = mins.get(p.id) ?? null;
    return { p, total, min, level: productLevel(total, min), fill: ringFill(total, min), expiring: expiring.get(p.id) ?? 0 };
  });
}

export function useInventory(): InvRow[] | null {
  const [rows, setRows] = useState<InvRow[] | null>(null);
  useEffect(() => { void loadInventory().then(setRows); }, []);
  useRefresh(() => { void loadInventory().then(setRows); });
  return rows;
}
