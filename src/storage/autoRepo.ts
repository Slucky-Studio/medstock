/**
 * Automatismi (scarichi e carichi ricorrenti). Stanno in `meta`, quindi entrano nel backup.
 * L'app non lavora da chiusa: il dovuto si registra alla riapertura, con la data prevista nella nota.
 */
import { db, newId, type ProductRow } from "./db.ts";
import { localToday, undoKit } from "./kitRepo.ts";
import { findOrCreateLot, recordMovement, StockError } from "./stockRepo.ts";
import { dueDates, planKitLine, resumeDate, type KitItem } from "../domain/index.ts";

export interface Auto { id: string; type: "carico" | "scarico"; items: KitItem[]; everyWeeks: number; nextDate: string; paused: boolean }
export interface AutoEvent {
  id: string; autoId: string; type: "carico" | "scarico"; date: string;
  /** done: registrato; pending: carico da confermare; failed: niente da togliere. */
  status: "done" | "pending" | "failed" | "skipped" | "undone";
  groupId: string | null; items: KitItem[];
  /** Materiali non tolti perché in armadio non ce n'erano abbastanza. */
  missing: string[];
  seen: boolean;
}

const A = "auto:", E = "autolog:";
const KEEP = 60;

const values = async <T,>(prefix: string) => (await db.meta.where("key").startsWith(prefix).toArray()).map((r) => r.value as T);
const putAuto = (a: Auto) => db.meta.put({ key: A + a.id, value: a });
const putEvent = (e: AutoEvent) => db.meta.put({ key: E + e.id, value: e });
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
export const autoLabel = (type: Auto["type"]) => (type === "scarico" ? "Scarico automatico" : "Carico automatico");

export const listAutos = async () => (await values<Auto>(A)).sort((a, b) => a.nextDate.localeCompare(b.nextDate));
export const listEvents = async () => (await values<AutoEvent>(E)).sort((a, b) => b.date.localeCompare(a.date));

export async function saveAuto(a: Omit<Auto, "id"> & { id?: string }): Promise<void> {
  const items = a.items.filter((i) => i.productId && i.qty > 0);
  if (!items.length) throw new StockError("Scegli almeno un materiale.", 0);
  await putAuto({ ...a, items, id: a.id ?? newId() });
}
export const deleteAuto = async (id: string): Promise<void> => {
  await db.transaction("rw", db.meta, async () => {
    await db.meta.delete(A + id);
    for (const e of await values<AutoEvent>(E)) if (e.autoId === id && e.status === "pending") await putEvent({ ...e, status: "skipped" });
  });
};
export const pauseAuto = (a: Auto, paused: boolean) =>
  putAuto({ ...a, paused, nextDate: paused ? a.nextDate : resumeDate(a.nextDate, a.everyWeeks, localToday()) });

/** Registra tutto il dovuto. Si può richiamare quante volte si vuole: la data avanza nella stessa transazione. */
export async function runAutos(): Promise<number> {
  return db.transaction("rw", [db.meta, db.movements, db.stock, db.lots, db.products], async () => {
    const today = localToday();
    const names = new Map((await db.products.toArray()).filter((p: ProductRow) => p.status === "active").map((p) => [p.id, p.name]));
    let count = 0;
    for (const a of await listAutos()) {
      if (a.paused) continue;
      const { due, next } = dueDates(a.nextDate, a.everyWeeks, today);
      if (!due.length) continue;
      const items = a.items.filter((i) => names.has(i.productId));
      for (const date of due) {
        if (!items.length) continue;
        count++;
        const base = { id: newId(), autoId: a.id, type: a.type, date, missing: [] as string[], seen: false };
        if (a.type === "carico") { await putEvent({ ...base, status: "pending", groupId: null, items }); continue; }
        const groupId = newId(), label = autoLabel(a.type), done: KitItem[] = [];
        for (const item of items) {
          const [lots, stock] = await Promise.all([db.lots.where("productId").equals(item.productId).toArray(), db.stock.where("productId").equals(item.productId).toArray()]);
          const plan = planKitLine(item.productId, item.qty, lots, new Map(stock.map((s) => [s.lotId, s.qty])), today);
          if (plan.missing > 0) { base.missing.push(names.get(item.productId)!); continue; }
          for (const t of plan.take) await recordMovement({ productId: item.productId, lotId: t.lotId, type: "SCARICO", qty: t.qty, source: "kit", groupId, groupLabel: label, detail: [`${label} del ${ddmm(date)}`] });
          done.push(item);
        }
        await putEvent({ ...base, status: done.length ? "done" : "failed", groupId: done.length ? groupId : null, items: done });
      }
      await putAuto({ ...a, nextDate: next });
    }
    const old = (await listEvents()).filter((e) => e.status !== "pending").slice(KEEP);
    await db.meta.bulkDelete(old.map((e) => E + e.id));
    return count;
  });
}

async function pending(id: string): Promise<AutoEvent> {
  const e = (await db.meta.get(E + id))?.value as AutoEvent | undefined;
  if (!e || e.status !== "pending") throw new StockError("Questo carico è già stato gestito.", 0);
  return e;
}

/** Conferma un carico con le quantità davvero arrivate. */
export async function confirmEvent(id: string, items: readonly KitItem[]): Promise<void> {
  await db.transaction("rw", [db.meta, db.movements, db.stock, db.lots], async () => {
    const e = await pending(id), used = items.filter((i) => i.qty > 0);
    if (!used.length) throw new StockError("Non c'è niente da caricare.", 0);
    const groupId = newId(), label = autoLabel("carico");
    for (const i of used) {
      const lot = await findOrCreateLot(i.productId, null, null);
      await recordMovement({ productId: i.productId, lotId: lot.id, type: "CARICO", qty: i.qty, source: "kit", groupId, groupLabel: label, detail: [`${label} del ${ddmm(e.date)}`] });
    }
    await putEvent({ ...e, status: "done", groupId, items: [...used], seen: true });
  });
}
export async function skipEvent(id: string): Promise<void> {
  await db.transaction("rw", db.meta, async () => putEvent({ ...(await pending(id)), status: "skipped", seen: true }));
}
/** Annulla con movimenti di correzione, come per gli altri gruppi. */
export async function undoEvent(e: AutoEvent): Promise<void> {
  if (!e.groupId) return;
  await undoKit(e.groupId);
  await putEvent({ ...e, status: "undone", seen: true });
}
export async function markSeen(): Promise<void> {
  await db.transaction("rw", db.meta, async () => { for (const e of await values<AutoEvent>(E)) if (!e.seen && e.status !== "pending") await putEvent({ ...e, seen: true }); });
}
/** Per la Home: cosa c'è da guardare. */
export async function autoNotice(): Promise<{ pending: number; done: number; failed: number }> {
  const ev = await values<AutoEvent>(E);
  return { pending: ev.filter((e) => e.status === "pending").length, done: ev.filter((e) => !e.seen && e.status === "done").length, failed: ev.filter((e) => !e.seen && (e.status === "failed" || e.missing.length > 0)).length };
}
