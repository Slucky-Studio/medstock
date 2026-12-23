/** Dalla frase interpretata alla proposta modificabile: unità, lotto, totale e controlli. Tutto puro: non salva nulla. */
import { summarizeQuantity, type QuantitySummary } from "../stock/conversion.ts";
import { matchLot } from "../stock/scan.ts";
import { isContainerUnit, singularUnit, unitCount } from "../ui/units.ts";
import { planKitLine } from "../stock/kit.ts";
import { fold } from "../catalog/search.ts";
import { stem } from "./match.ts";
import type { Direction, VoiceKit, VoiceLine, VoiceProduct } from "./types.ts";

export const LOOSE = "loose";

/** Lotto con giacenza, in ordine di scadenza. */
export interface VoiceLot { id: string; lotNumber: string | null; expiry: string | null; qty: number }

export interface DraftLine {
  id: string;
  spoken: string;
  direction: Direction | null;
  productId: string | null;
  /** Prodotti tra cui scegliere (nome ambiguo o non riconosciuto). */
  candidates: string[];
  /** true se il nome detto non corrisponde a nessun prodotto: dopo la scelta si può ricordare. */
  unknownName: boolean;
  remember: boolean;
  count: number | null;
  /** LOOSE o la chiave di una confezione; null = da chiedere. */
  unitKey: string | null;
  unitSaid: string | null;
  lotId: string | null;
  lotNumber: string;
  expiry: string;
  expiredLot: boolean;
  packUnits: number | null;
  /** "tutte": quantità presa dal lotto, solo se il lotto è uno. */
  all: boolean;
}

export type ProblemCode = "product" | "direction" | "quantity" | "unit" | "lot" | "stock";
export interface DraftProblem { code: ProblemCode; text: string }

const GENERIC = new Set(["scatol", "confezion", "pacc", "pacchett"]);
const root = (w: string) => stem(fold(w));

/** Traduce l'unità detta in una di quelle dell'app. `key` null = non è chiara, va chiesta. */
export function resolveUnit(p: VoiceProduct, count: number | null, unit: string | null, packUnits: number | null = null): { key: string | null; count: number | null } {
  const container = isContainerUnit(p.unitLabel);
  if (packUnits !== null) {
    const of = p.packs.filter((o) => o.units === packUnits);
    return { key: of.length === 1 ? of[0]!.key : null, count };
  }
  // Prodotti contati a scatole: "due sacche" potrebbe voler dire il contenuto, quindi si chiede.
  if (unit === null || /^(pezz|unita|singol)/.test(unit)) return { key: container ? null : LOOSE, count };
  const own = p.unitLabel.split(/[^\p{L}]+/u).filter(Boolean).map(root), said = root(unit);
  if (own.includes(said)) return { key: LOOSE, count };
  if (/^(pai[oa]|coppi[ae])$/.test(unit)) return container ? { key: null, count } : { key: LOOSE, count: count === null ? 2 : count * 2 };
  const word = (label: string) => fold(label).split(/[^a-z]+/).filter(Boolean).map(stem);
  const exact = p.packs.filter((o) => word(o.label).includes(said));
  if (exact.length === 1) return { key: exact[0]!.key, count };
  if (exact.length > 1) return { key: null, count };
  if (GENERIC.has(said)) {
    if (container && own.some((w) => GENERIC.has(w))) return { key: LOOSE, count };
    const alike = p.packs.filter((o) => word(o.label).some((w) => GENERIC.has(w)));
    if (alike.length === 1 && p.packs.length === 1) return { key: alike[0]!.key, count };
  }
  return { key: null, count };
}

/** Lotto proposto: quello detto, altrimenti il primo in scadenza tra quelli non scaduti. */
export function proposeLot(lots: readonly VoiceLot[], today: string, said: { lotNumber: string | null; expiry: string | null; expiredLot: boolean }): string | null {
  if (said.lotNumber || said.expiry) return matchLot(lots.map((l) => ({ ...l })), said.lotNumber, said.expiry)?.id ?? null;
  const expired = (l: VoiceLot) => l.expiry !== null && l.expiry < today;
  if (said.expiredLot) return lots.find(expired)?.id ?? null;
  return (lots.find((l) => !expired(l)) ?? lots[0])?.id ?? null;
}

/** Applica (o cambia) il prodotto di una riga, ricalcolando unità e lotto. */
export function withProduct(d: DraftLine, p: VoiceProduct, lots: readonly VoiceLot[], today: string): DraftLine {
  if (d.all) {
    const one = lots.length === 1 ? lots[0]! : null;
    return { ...d, productId: p.id, unitKey: LOOSE, unitSaid: null, count: d.direction === "carico" ? null : one?.qty ?? null, lotId: one?.id ?? proposeLot(lots, today, { lotNumber: d.lotNumber || null, expiry: d.expiry || null, expiredLot: d.expiredLot }) };
  }
  const u = resolveUnit(p, d.count, d.unitSaid, d.packUnits);
  return { ...d, productId: p.id, unitKey: u.key, count: u.count, unitSaid: /^(pai[oa]|coppi[ae])$/.test(d.unitSaid ?? "") && u.key ? null : d.unitSaid,
    lotId: proposeLot(lots, today, { lotNumber: d.lotNumber || null, expiry: d.expiry || null, expiredLot: d.expiredLot }) };
}

export function toDraft(id: string, l: VoiceLine, products: ReadonlyMap<string, VoiceProduct>, lots: ReadonlyMap<string, readonly VoiceLot[]>, today: string): DraftLine {
  const d: DraftLine = {
    id, spoken: l.spoken, direction: l.direction, productId: null,
    candidates: l.match.status === "many" ? l.match.productIds : l.match.status === "none" ? l.match.suggestions : [],
    unknownName: l.match.status === "none" && l.spoken !== "", remember: false,
    count: l.count, unitKey: null, unitSaid: l.unit, lotId: null, lotNumber: l.lotNumber ?? "", expiry: l.expiry ?? "", expiredLot: l.expiredLot, packUnits: l.packUnits, all: l.all,
  };
  const p = l.match.status === "one" ? products.get(l.match.productId) : undefined;
  return p ? withProduct(d, p, lots.get(p.id) ?? [], today) : d;
}

/** Le righe di una consegna o di un kit, da rivedere come quelle dette una per una. Nel kit i lotti si scelgono con le stesse regole di Kit pronti. */
export function kitDraft(kit: VoiceKit, times: number, products: ReadonlyMap<string, VoiceProduct>, lots: ReadonlyMap<string, readonly VoiceLot[]>, today: string, except: ReadonlySet<string> = new Set()): DraftLine[] {
  const out: DraftLine[] = [];
  for (const item of kit.items) {
    const p = products.get(item.productId), qty = item.qty * times;
    if (!p || qty <= 0 || except.has(p.id)) continue;
    const mine = lots.get(p.id) ?? [];
    const base: DraftLine = { id: `${kit.id}:${p.id}`, spoken: p.name, direction: kit.type, productId: p.id, candidates: [], unknownName: false, remember: false,
      count: qty, unitKey: LOOSE, unitSaid: null, lotId: null, lotNumber: "", expiry: "", expiredLot: false, packUnits: null, all: false };
    if (kit.type === "carico") { out.push(base); continue; }
    const plan = planKitLine(p.id, qty, mine.map((l) => ({ id: l.id, productId: p.id, lotNumber: l.lotNumber, expiry: l.expiry })), new Map(mine.map((l) => [l.id, l.qty])), today);
    if (plan.missing || !plan.take.length) out.push({ ...base, lotId: proposeLot(mine, today, { lotNumber: null, expiry: null, expiredLot: false }) });
    else plan.take.forEach((x, i) => out.push({ ...base, id: `${base.id}:${i}`, count: x.qty, lotId: x.lotId }));
  }
  return out;
}

/** Totale in unità di gestione, con lo stesso calcolo dei moduli di carico e scarico. null se incompleto. */
export function draftQuantity(d: DraftLine, p: VoiceProduct | undefined): QuantitySummary | null {
  if (!p || !d.count || d.count <= 0 || !Number.isSafeInteger(d.count) || d.unitKey === null) return null;
  if (d.unitKey === LOOSE) return summarizeQuantity([{ kind: "loose", units: d.count }], p.unitLabel);
  const pack = p.packs.find((o) => o.key === d.unitKey);
  return pack ? summarizeQuantity([{ kind: "package", count: d.count, units: pack.units, label: pack.label }], p.unitLabel) : null;
}

/** Un problema per riga (null = a posto). Le righe che prendono dallo stesso lotto si sommano. */
export function draftProblems(drafts: readonly DraftLine[], products: ReadonlyMap<string, VoiceProduct>, lots: ReadonlyMap<string, readonly VoiceLot[]>): Array<DraftProblem | null> {
  const taken = new Map<string, number>();
  return drafts.map((d) => {
    const p = d.productId ? products.get(d.productId) : undefined;
    if (!p) return { code: "product", text: d.unknownName ? `Non conosco «${d.spoken}»: scegli il prodotto.` : "Quale prodotto?" };
    if (!d.direction) return { code: "direction", text: "È un carico o uno scarico?" };
    if (d.count === null) return { code: "quantity", text: "Quanti? Scrivi la quantità." };
    if (d.count <= 0) return { code: "quantity", text: "La quantità deve essere almeno 1." };
    if (d.unitKey === null) return { code: "unit", text: isContainerUnit(p.unitLabel) ? `Questo prodotto si conta a ${p.unitLabel}: scegli l'unità.` : "Quale unità? Scegli qui sotto." };
    const q = draftQuantity(d, p);
    if (!q) return { code: "unit", text: "Scegli l'unità." };
    if (d.direction === "carico") return null;
    const mine = lots.get(p.id) ?? [];
    if (!mine.length) return { code: "stock", text: "In armadio non ne risultano." };
    const lot = mine.find((l) => l.id === d.lotId);
    if (!lot) return { code: "lot", text: d.lotNumber || d.expiry || d.expiredLot ? "Il lotto detto non risulta in armadio: scegline uno." : "Scegli il lotto." };
    const free = lot.qty - (taken.get(lot.id) ?? 0);
    if (q.total > free) return { code: "stock", text: `In questo lotto ${free === 1 ? "ne resta solo 1" : free > 0 ? `ne restano solo ${free}` : "non ne restano"}. Scegli un altro lotto, cambia la quantità o correggi la giacenza.` };
    taken.set(lot.id, lot.qty - free + q.total);
    return null;
  });
}

/** Frase di riepilogo, es. "Scarico: 2 garze. Ne restano 18." */
export function draftSentence(d: DraftLine, p: VoiceProduct, before: number): { text: string; rest: string; after: number } | null {
  const q = draftQuantity(d, p);
  if (!q || !d.direction) return null;
  const after = d.direction === "scarico" ? before - q.total : before + q.total;
  const rest = d.direction === "scarico" ? (after === 1 ? "Ne resta 1." : `Ne restano ${after}.`) : `In tutto ${unitCount(after, p.unitLabel)}.`;
  return { rest: after < 0 ? "" : d.direction === "carico" ? `In tutto ${after}` : rest.replace(/\.$/, ""), text: `${d.direction === "scarico" ? "Scarico" : "Carico"}: ${unitCount(q.total, p.unitLabel)}. ${after < 0 ? "" : rest}`.trim(), after };
}

/** Nome di una scelta di unità, es. "garze" o "Scatola (20)". */
export const looseName = (p: VoiceProduct, count: number | null) => (count === 1 ? singularUnit(p.unitLabel) : p.unitLabel);
