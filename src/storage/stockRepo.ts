/**
 * Giacenze e movimenti. I movimenti si possono solo AGGIUNGERE: non esistono funzioni
 * per modificarli o cancellarli. La tabella "stock" è una cache ricostruibile dai movimenti.
 */
import { db, newId, type LotRow, type MovementRow } from "./db.ts";
import { INCREASING, fefoOrder, signedQty, type MovementType } from "../domain/index.ts";

export interface LotBalance { lot: LotRow; qty: number }

export class StockError extends Error {
  constructor(message: string, readonly available: number) { super(message); }
}

/** Lotto con stesso numero e scadenza, oppure nuovo. Numero e scadenza vuoti = lotto "non specificato". */
export async function findOrCreateLot(productId: string, lotNumber: string | null, expiry: string | null): Promise<LotRow> {
  const ln = lotNumber?.trim() || null, ex = expiry || null;
  const lots = await db.lots.where("productId").equals(productId).toArray();
  const found = lots.find((l) => l.lotNumber === ln && l.expiry === ex);
  if (found) return found;
  const lot: LotRow = { id: newId(), productId, lotNumber: ln, expiry: ex, createdAt: new Date().toISOString() };
  await db.lots.add(lot);
  return lot;
}

export interface NewMovement {
  productId: string;
  lotId: string;
  type: MovementType;
  qty: number;
  source: MovementRow["source"];
  note?: string;
  detail?: string[];
  correctsMovementId?: string;
  groupId?: string;
  groupLabel?: string;
}

/** Registra un movimento in un'unica transazione: controllo giacenza, movimento, cache. */
export async function recordMovement(m: NewMovement): Promise<MovementRow> {
  if (!Number.isSafeInteger(m.qty) || m.qty <= 0) throw new StockError("La quantità deve essere un numero intero maggiore di zero.", 0);
  return db.transaction("rw", db.movements, db.stock, db.lots, async () => {
    const cur = (await db.stock.get([m.productId, m.lotId]))?.qty ?? 0;
    if (!INCREASING.has(m.type) && m.qty > cur) {
      throw new StockError(`Nel lotto risultano solo ${cur}. Scegli un altro lotto oppure fai una rettifica dopo aver contato.`, cur);
    }
    const last = await db.movements.orderBy("seq").last();
    const row: MovementRow = { id: newId(), seq: (last?.seq ?? 0) + 1, at: new Date().toISOString(), ...m };
    await db.movements.add(row);
    await db.stock.put({ productId: m.productId, lotId: m.lotId, qty: cur + signedQty(row) });
    return row;
  });
}

const fmtLot = (l: { lotNumber: string | null; expiry: string | null }) =>
  [l.lotNumber ? `lotto ${l.lotNumber}` : "lotto non specificato", l.expiry ? `scade ${new Date(`${l.expiry}T00:00:00`).toLocaleDateString("it-IT")}` : null].filter(Boolean).join(", ");

/**
 * Assegna lotto e scadenza a una parte dei pezzi di un lotto (es. "non specificato"), senza toccare i movimenti
 * già registrati: due correzioni nella stessa transazione, una in uscita dal lotto vecchio e una in entrata nel nuovo.
 */
export async function assignLot(productId: string, fromLotId: string, qty: number, lotNumber: string | null, expiry: string | null): Promise<LotRow> {
  if (!Number.isSafeInteger(qty) || qty <= 0) throw new StockError("La quantità deve essere un numero intero maggiore di zero.", 0);
  const ln = lotNumber?.trim() || null, ex = expiry || null;
  if (!ln && !ex) throw new StockError("Scrivi almeno il lotto o la scadenza.", 0);
  return db.transaction("rw", db.movements, db.stock, db.lots, async () => {
    const from = await db.lots.get(fromLotId);
    if (!from || from.productId !== productId) throw new StockError("Lotto di partenza non trovato.", 0);
    const to = await findOrCreateLot(productId, ln, ex);
    if (to.id === from.id) throw new StockError("Lotto e scadenza sono già questi.", 0);
    const detail = [`${qty} da ${fmtLot(from)} a ${fmtLot(to)}`];
    await recordMovement({ productId, lotId: from.id, type: "RETTIFICA_NEG", qty, source: "rettifica", note: "Lotto assegnato", detail });
    await recordMovement({ productId, lotId: to.id, type: "RETTIFICA_POS", qty, source: "rettifica", note: "Lotto assegnato", detail });
    return to;
  });
}

export async function productBalances(productId: string): Promise<{ total: number; lots: LotBalance[]; hasMovements: boolean }> {
  const [lots, stock, count] = await Promise.all([
    db.lots.where("productId").equals(productId).toArray(),
    db.stock.where("productId").equals(productId).toArray(),
    db.movements.where("productId").equals(productId).count(),
  ]);
  const bal = new Map(stock.map((s) => [s.lotId, s.qty]));
  const ordered = fefoOrder(lots, bal);
  return {
    total: stock.reduce((a, s) => a + s.qty, 0),
    lots: ordered.map((lot) => ({ lot, qty: bal.get(lot.id) ?? 0 })),
    hasMovements: count > 0,
  };
}

/** Giacenza totale per prodotto; i prodotti mai movimentati non compaiono. */
export async function allTotals(): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const s of await db.stock.toArray()) out.set(s.productId, (out.get(s.productId) ?? 0) + s.qty);
  return out;
}

export async function listMovements(productId?: string, limit = 200): Promise<MovementRow[]> {
  const rows = productId
    ? await db.movements.where("productId").equals(productId).toArray()
    : await db.movements.orderBy("seq").reverse().limit(limit).toArray();
  return rows.sort((a, b) => b.seq - a.seq).slice(0, limit);
}

export async function lotsById(): Promise<Map<string, LotRow>> {
  return new Map((await db.lots.toArray()).map((l) => [l.id, l]));
}

/** Ricostruisce la cache delle giacenze dai movimenti e segnala le differenze trovate. */
export async function rebuildStock(): Promise<number> {
  return db.transaction("rw", db.movements, db.stock, async () => {
    const movements = await db.movements.toArray();
    const fresh = new Map<string, { productId: string; lotId: string; qty: number }>();
    for (const m of movements) {
      const k = `${m.productId}|${m.lotId}`;
      const r = fresh.get(k) ?? { productId: m.productId, lotId: m.lotId, qty: 0 };
      r.qty += signedQty(m); fresh.set(k, r);
    }
    const old = await db.stock.toArray();
    let diffs = 0;
    for (const o of old) if ((fresh.get(`${o.productId}|${o.lotId}`)?.qty ?? 0) !== o.qty) diffs++;
    for (const k of fresh.keys()) if (!old.some((o) => `${o.productId}|${o.lotId}` === k)) diffs++;
    await db.stock.clear();
    await db.stock.bulkPut([...fresh.values()]);
    return diffs;
  });
}

/**
 * Azzeramento completo dei dati operativi (decisione dell'utente): cancella TUTTI i movimenti,
 * i lotti e le giacenze; il catalogo resta. Non esiste la cancellazione di singoli movimenti.
 */
export async function resetOperationalData(): Promise<void> {
  await db.transaction("rw", db.movements, db.lots, db.stock, async () => {
    await db.movements.clear(); await db.lots.clear(); await db.stock.clear();
  });
}

/** Azzera movimenti, lotti e giacenze di UN prodotto (decisione dell'utente); il catalogo resta. */
export async function resetProduct(productId: string): Promise<void> {
  await db.transaction("rw", db.movements, db.lots, db.stock, async () => {
    await db.movements.where("productId").equals(productId).delete();
    await db.lots.where("productId").equals(productId).delete();
    await db.stock.where("productId").equals(productId).delete();
  });
}
