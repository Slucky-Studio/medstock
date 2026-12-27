/** Comandi a voce: catalogo per l'interprete, soprannomi e salvataggio. Le regole di magazzino restano in stockRepo. */
import { db, newId, type LotRow, type ProductRow } from "./db.ts";
import { findOrCreateLot, recordMovement, StockError } from "./stockRepo.ts";
import { fefoOrder, nameTokens, packOptions, productLevel, type Direction, type ProductLevel, type VoiceKit, type VoiceLot, type VoiceProduct } from "../domain/index.ts";

export interface VoiceData {
  catalog: VoiceProduct[];
  /** Lotti con giacenza, in ordine di scadenza. */
  lots: Map<string, VoiceLot[]>;
  /** Prodotti mai contati né caricati. */
  neverCounted: Set<string>;
  /** Consegne abituali e kit pronti. */
  kits: Array<VoiceKit & { defaultCount: number }>;
  /** Stato rispetto alla scorta minima. */
  levels: Map<string, ProductLevel>;
  /** Fabbisogno indicativo, per sapere quanto dura la giacenza. */
  needs: Map<string, { week: number | null; month: number | null }>;
}

export async function loadVoiceData(): Promise<VoiceData> {
  const [products, packages, codes, nicks, mins, kits] = await Promise.all([db.products.toArray(), db.manualPackages.toArray(), db.codes.toArray(), db.nicknames.toArray(), db.thresholds.toArray(), db.kits.toArray()]);
  const active = products.filter((p) => p.status === "active").sort((a, b) => a.name.localeCompare(b.name, "it"));
  const byId = new Map(nicks.map((n) => [n.productId, n.names]));
  const toVoice = (p: ProductRow): VoiceProduct => ({
    id: p.id, name: p.name, aliases: p.catalogName ? [...p.searchAliases, p.catalogName] : p.searchAliases, nicknames: byId.get(p.id) ?? [], unitLabel: p.unitLabel, packageInfo: p.packageInfo,
    packs: packOptions(packages.filter((m) => m.productId === p.id), codes.filter((c) => c.productId === p.id)),
  });
  const lots = new Map<string, VoiceLot[]>(), neverCounted = new Set<string>(), levels = new Map<string, ProductLevel>(), minOf = new Map(mins.map((m) => [m.productId, m.min]));
  const [allLots, stock, moved] = await Promise.all([db.lots.toArray(), db.stock.toArray(), db.movements.orderBy("productId").uniqueKeys()]);
  const bal = new Map(stock.map((s) => [s.lotId, s.qty])), known = new Set(moved.map(String));
  const lotsOf = new Map<string, LotRow[]>();
  for (const l of allLots) { const x = lotsOf.get(l.productId); if (x) x.push(l); else lotsOf.set(l.productId, [l]); }
  for (const p of active) {
    const rows = fefoOrder(lotsOf.get(p.id) ?? [], bal).map((lot) => ({ lot, qty: bal.get(lot.id) ?? 0 }));
    const b = { lots: rows, total: rows.reduce((n, r) => n + r.qty, 0), hasMovements: known.has(p.id) };
    lots.set(p.id, b.lots.filter((l) => l.qty > 0).map(({ lot, qty }) => ({ id: lot.id, lotNumber: lot.lotNumber, expiry: lot.expiry, qty })));
    if (!b.hasMovements) neverCounted.add(p.id);
    levels.set(p.id, productLevel(b.hasMovements ? b.total : undefined, minOf.get(p.id) ?? null));
  }
  return {
    needs: new Map(products.map((p) => [p.id, { week: p.needPerWeek, month: p.needPerMonth }])), catalog: active.map(toVoice), lots, neverCounted, levels,
    kits: kits.map((k) => ({ id: k.id, name: k.name, type: k.type ?? "scarico", items: k.items.filter((i) => products.find((p) => p.id === i.productId)?.status !== "deleted"), defaultCount: k.defaultCount })) };
}

/** Quanto è uscito o entrato in un periodo (date locali comprese). I movimenti annullati non contano. */
export async function movedBetween(productId: string, direction: Direction, from: string | null, to: string | null): Promise<number> {
  const rows = await db.movements.where("productId").equals(productId).toArray();
  const undone = new Set(rows.map((m) => m.correctsMovementId).filter(Boolean));
  const day = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  return rows.filter((m) => m.type === (direction === "scarico" ? "SCARICO" : "CARICO") && !undone.has(m.id) && (!from || day(m.at) >= from) && (!to || day(m.at) <= to)).reduce((n, m) => n + m.qty, 0);
}

export async function getNicknames(productId: string): Promise<string[]> { return (await db.nicknames.get(productId))?.names ?? []; }

const nickKey = (s: string) => nameTokens(s).join(" ");

/** Aggiunge un soprannome. Lo stesso soprannome non può indicare due prodotti. */
export async function addNickname(productId: string, name: string): Promise<void> {
  const clean = name.trim().replace(/\s+/g, " "), key = nickKey(clean);
  if (!key) throw new StockError("Scrivi un soprannome.", 0);
  await db.transaction("rw", db.nicknames, db.products, async () => {
    for (const r of await db.nicknames.toArray()) if (r.names.some((n) => nickKey(n) === key)) {
      if (r.productId === productId) return;
      if ((await db.products.get(r.productId))?.status === "deleted") continue;
      throw new StockError(`«${clean}» è già il soprannome di ${(await db.products.get(r.productId))?.name ?? "un altro prodotto"}.`, 0);
    }
    await db.nicknames.put({ productId, names: [...(await getNicknames(productId)), clean], updatedAt: new Date().toISOString() });
  });
}

export async function removeNickname(productId: string, name: string): Promise<void> {
  await db.transaction("rw", db.nicknames, async () => {
    const names = (await getNicknames(productId)).filter((n) => n !== name);
    if (names.length) await db.nicknames.put({ productId, names, updatedAt: new Date().toISOString() }); else await db.nicknames.delete(productId);
  });
}

export interface VoiceSaveLine {
  productId: string; direction: Direction; qty: number; detail: string[];
  /** Scarico: lotto scelto. */
  lotId: string | null;
  /** Carico: facoltativi. */
  lotNumber: string | null; expiry: string | null;
  /** Nome detto da ricordare come soprannome. */
  remember: string | null;
}

/** Registra tutte le righe in un'unica transazione: se una non va bene non viene salvato niente. */
export async function saveVoice(lines: readonly VoiceSaveLine[], label = "Comando a voce"): Promise<string> {
  if (!lines.length) throw new StockError("Non c'è niente da salvare.", 0);
  return db.transaction("rw", db.movements, db.stock, db.lots, db.nicknames, db.products, async () => {
    const groupId = newId();
    for (const l of lines) {
      const out = l.direction === "scarico";
      const lotId = out ? l.lotId : (await findOrCreateLot(l.productId, l.lotNumber, l.expiry)).id;
      if (!lotId) throw new StockError("Scegli il lotto da cui prendere.", 0);
      await recordMovement({ productId: l.productId, lotId, type: out ? "SCARICO" : "CARICO", qty: l.qty, source: "voce", groupId, groupLabel: label, detail: l.detail });
      if (l.remember) await addNickname(l.productId, l.remember);
    }
    return groupId;
  });
}
