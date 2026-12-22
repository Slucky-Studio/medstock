/** Kit pronti: definizione e scarico in un colpo solo. */
import { db, newId, type KitRow, type MovementRow } from "./db.ts";
import { recordMovement, StockError } from "./stockRepo.ts";
import { planKitLine, type KitFileKit, type KitItem, type KitLinePlan } from "../domain/index.ts";

const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export async function listKits(): Promise<KitRow[]> {
  return (await db.kits.toArray()).sort((a, b) => a.name.localeCompare(b.name, "it"));
}

export async function saveKit(k: { id?: string; name: string; defaultCount: number; items: KitItem[] }): Promise<KitRow> {
  const row: KitRow = { id: k.id ?? newId(), name: k.name.trim(), defaultCount: k.defaultCount, items: k.items.filter((i) => i.qty > 0), updatedAt: new Date().toISOString() };
  await db.kits.put(row);
  return row;
}

export async function deleteKit(id: string): Promise<void> { await db.kits.delete(id); }

/** Importa i kit da file: un kit con lo stesso nome viene aggiornato. I materiali si riconoscono dal catalogo. */
export async function importKits(kits: KitFileKit[]): Promise<{ saved: string[]; missing: string[] }> {
  return db.transaction("rw", db.kits, db.products, async () => {
    const byPage = new Map((await db.products.toArray()).map((p) => [p.notionPageId, p.id]));
    const missing = kits.flatMap((k) => k.items.filter((i) => !byPage.has(i.notionPageId)).map((i) => i.name));
    if (missing.length) return { saved: [], missing: [...new Set(missing)] };
    const old = await listKits();
    for (const k of kits) {
      await saveKit({ id: old.find((o) => o.name.toLowerCase() === k.name.trim().toLowerCase())?.id, name: k.name, defaultCount: k.defaultCount,
        items: k.items.map((i) => ({ productId: byPage.get(i.notionPageId)!, qty: i.qty })) });
    }
    return { saved: kits.map((k) => k.name), missing: [] };
  });
}

/** Cosa verrebbe tolto, e da quali lotti, senza modificare nulla. */
export async function planKit(lines: readonly KitItem[]): Promise<KitLinePlan[]> {
  const [lots, stock] = await Promise.all([db.lots.toArray(), db.stock.toArray()]);
  const bal = new Map(stock.map((s) => [s.lotId, s.qty]));
  const today = localToday();
  return lines.map((l) => planKitLine(l.productId, l.qty, lots, bal, today));
}

/** Scarica tutte le righe in un'unica transazione: se manca qualcosa non viene registrato niente. */
export async function unloadKit(label: string, lines: readonly KitItem[]): Promise<string> {
  const used = lines.filter((l) => l.qty > 0);
  if (!used.length) throw new StockError("Non c'è niente da togliere.", 0);
  return db.transaction("rw", db.movements, db.stock, db.lots, async () => {
    const plan = await planKit(used);
    if (plan.some((p) => p.missing > 0)) throw new StockError("Le quantità in armadio sono cambiate: ricontrolla le righe in rosso.", 0);
    const groupId = newId();
    for (const p of plan) for (const t of p.take) {
      await recordMovement({ productId: p.productId, lotId: t.lotId, type: "SCARICO", qty: t.qty, source: "kit", groupId, groupLabel: label, detail: [label] });
    }
    return groupId;
  });
}

/** Annulla uno scarico di kit con movimenti di correzione (quelli originali restano nello storico). */
export async function undoKit(groupId: string): Promise<void> {
  await db.transaction("rw", db.movements, db.stock, db.lots, async () => {
    const all: MovementRow[] = await db.movements.toArray();
    const corrected = new Set(all.map((m) => m.correctsMovementId).filter(Boolean));
    const todo = all.filter((m) => m.groupId === groupId && m.type === "SCARICO" && !corrected.has(m.id));
    if (!todo.length) throw new StockError("Questo kit è già stato annullato.", 0);
    const undoId = newId(), groupLabel = `Annullato: ${todo[0]!.groupLabel ?? "kit"}`;
    for (const m of todo) {
      await recordMovement({ productId: m.productId, lotId: m.lotId, type: "RETTIFICA_POS", qty: m.qty, source: "kit", groupId: undoId, groupLabel, detail: [groupLabel], correctsMovementId: m.id });
    }
  });
}
