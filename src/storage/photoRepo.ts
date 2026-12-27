/** Scarico da foto: riconoscimento dei codici, regole "va insieme a" e registrazione. */
import { db, newId, type ProductRow } from "./db.ts";
import { lookupCode } from "./catalogRepo.ts";
import { localToday } from "./kitRepo.ts";
import { recordMovement, StockError } from "./stockRepo.ts";
import { normalizeCode, planPhotoLine, type KitItem, type KitLinePlan, type PhotoCount, type PhotoRead } from "../domain/index.ts";

export async function readPhoto(texts: readonly string[]): Promise<{ reads: PhotoRead[]; unknown: string[] }> {
  const reads: PhotoRead[] = [], unknown: string[] = [];
  for (const text of texts) {
    const m = (await lookupCode(text))[0];
    if (m) {
      const gs1 = normalizeCode(text).gs1;
      reads.push({ productId: m.product.id, unitsPerScan: m.code.unitsPerScan, text, lot: gs1?.lot ?? null, expiry: gs1?.expiry?.iso ?? null });
    }
    else unknown.push(text);
  }
  return { reads, unknown };
}

/** Le regole stanno in `meta`, quindi entrano già nel backup. */
const KEY = "with:";
export async function getRules(): Promise<Map<string, KitItem[]>> {
  const rows = await db.meta.where("key").startsWith(KEY).toArray();
  const gone = new Set((await db.products.toArray()).filter((p: ProductRow) => p.status !== "active").map((p) => p.id));
  return new Map(rows.map((r) => [r.key.slice(KEY.length), (r.value as KitItem[]).filter((i) => !gone.has(i.productId))]));
}
export async function setRule(productId: string, items: readonly KitItem[]): Promise<void> {
  if (items.length) await db.meta.put({ key: KEY + productId, value: [...items] }); else await db.meta.delete(KEY + productId);
}

export interface PhotoLine extends KitItem { lots: PhotoCount["lots"] }

export async function planPhoto(lines: readonly PhotoLine[]): Promise<KitLinePlan[]> {
  const [lots, stock] = await Promise.all([db.lots.toArray(), db.stock.toArray()]);
  const bal = new Map(stock.map((s) => [s.lotId, s.qty])), today = localToday();
  return lines.map((l) => planPhotoLine(l.productId, l.qty, l.lots, lots, bal, today));
}

/** Tutto o niente, come i kit: se manca qualcosa non viene registrato nulla. */
export async function unloadPhoto(lines: readonly PhotoLine[]): Promise<string> {
  const used = lines.filter((l) => l.qty > 0);
  if (!used.length) throw new StockError("Non c'è niente da togliere.", 0);
  return db.transaction("rw", db.movements, db.stock, db.lots, async () => {
    const plan = await planPhoto(used);
    if (plan.some((p) => p.missing > 0)) throw new StockError("Le quantità in armadio sono cambiate: ricontrolla le righe in rosso.", 0);
    const groupId = newId();
    for (const p of plan) for (const t of p.take) {
      await recordMovement({ productId: p.productId, lotId: t.lotId, type: "SCARICO", qty: t.qty, source: "scansione", groupId, groupLabel: "Scarico da foto", detail: ["Da foto"] });
    }
    return groupId;
  });
}
