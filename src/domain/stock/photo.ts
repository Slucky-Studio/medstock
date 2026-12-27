/** Scarico da foto: conta i materiali dai codici letti, sceglie i lotti e aggiunge ciò che "va insieme". */
import { fefoOrder } from "./stock.ts";
import type { Lot } from "./types.ts";
import type { KitItem, KitLinePlan } from "./kit.ts";

export interface PhotoRead { productId: string; unitsPerScan: number; text: string; lot: string | null; expiry?: string | null }
export interface PhotoCount { productId: string; units: number; lots: Array<{ lot: string; units: number }> }

/**
 * Ogni codice comparso nella foto è un pezzo. Lo stesso pezzo può avere due codici diversi:
 * per lotto vale il codice comparso più volte, non la somma.
 */
export function countPhoto(reads: readonly PhotoRead[]): PhotoCount[] {
  const byProduct = new Map<string, PhotoRead[]>();
  for (const r of reads) { const x = byProduct.get(r.productId); if (x) x.push(r); else byProduct.set(r.productId, [r]); }
  return [...byProduct].map(([productId, rs]) => {
    const texts = new Map<string, { lot: string; units: number }>();
    for (const r of rs) {
      const t = texts.get(r.text);
      if (t) t.units += r.unitsPerScan; else texts.set(r.text, { lot: r.lot?.toUpperCase() ?? "", units: r.unitsPerScan });
    }
    const lots = new Map<string, number>();
    let noLot = 0;
    for (const t of texts.values()) if (t.lot) lots.set(t.lot, Math.max(lots.get(t.lot) ?? 0, t.units)); else noLot = Math.max(noLot, t.units);
    const sum = [...lots.values()].reduce((a, n) => a + n, 0);
    return { productId, units: Math.max(sum, noLot), lots: [...lots].map(([lot, units]) => ({ lot, units })) };
  });
}

/** Prima i lotti letti nella foto (anche se scaduti: il pezzo è quello), poi gli altri non scaduti per scadenza. */
export function planPhotoLine(productId: string, qty: number, seen: PhotoCount["lots"], lots: readonly Lot[], balances: ReadonlyMap<string, number>, today: string): KitLinePlan {
  const own = fefoOrder(lots.filter((l) => l.productId === productId), balances);
  const isExpired = (l: Lot) => l.expiry !== null && l.expiry < today;
  const bal = (l: Lot) => balances.get(l.id) ?? 0;
  const matched = own.filter((l) => seen.some((s) => s.lot === l.lotNumber?.toUpperCase()));
  const usable = [...matched, ...own.filter((l) => !matched.includes(l) && !isExpired(l))];
  const available = usable.reduce((a, l) => a + bal(l), 0);
  const expired = own.filter((l) => !usable.includes(l)).reduce((a, l) => a + bal(l), 0);
  const missing = Math.max(0, qty - available);
  const take = new Map<string, number>();
  if (!missing) {
    let left = qty;
    const grab = (l: Lot, max: number) => {
      const n = Math.min(left, max, bal(l) - (take.get(l.id) ?? 0));
      if (n > 0) { take.set(l.id, (take.get(l.id) ?? 0) + n); left -= n; }
    };
    for (const s of seen) for (const l of matched.filter((m) => m.lotNumber?.toUpperCase() === s.lot)) grab(l, s.units);
    for (const l of usable) grab(l, left);
  }
  return { productId, qty, available, expired, missing, take: [...take].map(([lotId, n]) => ({ lotId, qty: n })) };
}

/** Materiali da aggiungere perché "vanno insieme" a quelli presenti. La quantità è quella della regola, una volta sola. */
export function companionsFor(present: readonly string[], rules: ReadonlyMap<string, readonly KitItem[]>): Array<KitItem & { becauseOf: string }> {
  const out = new Map<string, KitItem & { becauseOf: string }>();
  for (const id of present) for (const c of rules.get(id) ?? []) {
    if (present.includes(c.productId)) continue;
    if ((out.get(c.productId)?.qty ?? 0) < c.qty) out.set(c.productId, { ...c, becauseOf: id });
  }
  return [...out.values()];
}

/** Ogni foto riprende pezzi diversi: si conta foto per foto e poi si somma. */
export function countPhotos(shots: readonly (readonly PhotoRead[])[]): PhotoCount[] {
  const out = new Map<string, PhotoCount>();
  for (const c of shots.flatMap((s) => countPhoto(s))) {
    const t = out.get(c.productId) ?? { productId: c.productId, units: 0, lots: [] };
    t.units += c.units;
    for (const l of c.lots) { const x = t.lots.find((y) => y.lot === l.lot); if (x) x.units += l.units; else t.lots.push({ ...l }); }
    out.set(c.productId, t);
  }
  return [...out.values()];
}
