/** Kit pronti (scarico) e consegne abituali (carico): definizione e registrazione in un colpo solo. */
import { db, newId, type KitRow, type MovementRow } from "./db.ts";
import { findOrCreateLot, recordMovement, StockError } from "./stockRepo.ts";
import { planKitLine, type KitFileKit, type KitItem, type KitLinePlan, type KitType } from "../domain/index.ts";

export const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export async function listKits(type?: KitType): Promise<KitRow[]> {
  const gone = new Set((await db.products.toArray()).filter((p) => p.status === "deleted").map((p) => p.id));
  return (await db.kits.toArray()).map((k) => ({ ...k, items: k.items.filter((i) => !gone.has(i.productId)) })).filter((k) => !type || (k.type ?? "scarico") === type).sort((a, b) => a.name.localeCompare(b.name, "it"));
}

export async function saveKit(k: { id?: string; type: KitType; name: string; defaultCount: number; items: KitItem[] }): Promise<KitRow> {
  const row: KitRow = { id: k.id ?? newId(), type: k.type, name: k.name.trim(), defaultCount: k.defaultCount, items: k.items, updatedAt: new Date().toISOString() };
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
      const type = k.type ?? "scarico";
      await saveKit({ type, id: old.find((o) => (o.type ?? "scarico") === type && o.name.toLowerCase() === k.name.trim().toLowerCase())?.id, name: k.name, defaultCount: k.defaultCount,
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

export interface DeliveryLine extends KitItem { lotNumber: string | null; expiry: string | null }

/** Carica tutti i materiali di una consegna in un'unica transazione. */
export async function loadDelivery(label: string, lines: readonly DeliveryLine[], source: "kit" | "scansione" = "kit"): Promise<string> {
  const used = lines.filter((l) => l.qty > 0);
  if (!used.length) throw new StockError("Non c'è niente da caricare.", 0);
  return db.transaction("rw", db.movements, db.stock, db.lots, async () => {
    const groupId = newId();
    for (const l of used) {
      const lot = await findOrCreateLot(l.productId, l.lotNumber, l.expiry);
      await recordMovement({ productId: l.productId, lotId: lot.id, type: "CARICO", qty: l.qty, source, groupId, groupLabel: label, detail: [label] });
    }
    return groupId;
  });
}

/** Annulla con movimenti di correzione: quelli originali restano nello storico. Tutto o niente. */
async function undoWhere(pick: (m: MovementRow) => boolean): Promise<void> {
  await db.transaction("rw", db.movements, db.stock, db.lots, db.products, async () => {
    const all: MovementRow[] = await db.movements.toArray();
    const corrected = new Set(all.map((m) => m.correctsMovementId).filter(Boolean));
    const todo = all.filter((m) => pick(m) && (m.type === "SCARICO" || m.type === "CARICO") && !corrected.has(m.id));
    if (!todo.length) throw new StockError("È già stato annullato.", 0);
    const first = todo[0]!, grouped = first.groupId !== undefined, undoId = newId();
    const label = `Annullato: ${first.groupLabel ?? (first.type === "SCARICO" ? "scarico" : "carico")}`;
    for (const m of todo) {
      if (m.type === "CARICO" && ((await db.stock.get([m.productId, m.lotId]))?.qty ?? 0) < m.qty) {
        const name = (await db.products.get(m.productId))?.name ?? "un materiale";
        throw new StockError(`Non posso annullare: hai già usato una parte di ${name}. Usa "Correggi giacenza" nella sua scheda.`, 0);
      }
      await recordMovement({ productId: m.productId, lotId: m.lotId, type: m.type === "SCARICO" ? "RETTIFICA_POS" : "RETTIFICA_NEG", qty: m.qty, detail: [label], correctsMovementId: m.id,
        ...(grouped ? { source: m.source, groupId: undoId, groupLabel: label } : { source: "rettifica" as const }) });
    }
  });
}

/** Annulla un gruppo di movimenti (scarico o carico rapido, comando a voce). */
export const undoKit = (groupId: string): Promise<void> => undoWhere((m) => m.groupId === groupId);
/** Annulla un carico o uno scarico singolo, fatto a mano o con la scansione. */
export const undoMovement = (id: string): Promise<void> => undoWhere((m) => m.id === id && m.groupId === undefined);
