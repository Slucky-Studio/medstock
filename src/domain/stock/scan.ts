/**
 * Sessione di scansione per carico/scarico: ogni scansione di una confezione dello stesso prodotto
 * si somma; lotto e scadenza arrivano dai codici GS1 (DataMatrix) quando ci sono.
 */

export interface ScanRead {
  productId: string;
  /** Quante unità di gestione muove questa scansione (Unità minime rappresentate). */
  unitsPerScan: number;
  lot: string | null;
  /** Scadenza ISO AAAA-MM-GG. */
  expiry: string | null;
}

export interface ScanSession {
  productId: string;
  lot: string | null;
  expiry: string | null;
  /** Una voce per confezione scansionata: le sue unità. */
  scans: number[];
}

export type ScanOutcome = "added" | "other-product" | "other-lot";

const norm = (s: string | null) => (s ? s.trim().toUpperCase() : null);

/** Aggiunge una scansione. Un altro prodotto, o un lotto/scadenza diversi da quelli già letti, non si sommano. */
export function addScan(session: ScanSession | null, read: ScanRead): { session: ScanSession; outcome: ScanOutcome } {
  if (!Number.isSafeInteger(read.unitsPerScan) || read.unitsPerScan < 1) throw new RangeError("unitsPerScan deve essere un intero ≥ 1");
  if (!session) return { session: { productId: read.productId, lot: norm(read.lot), expiry: read.expiry, scans: [read.unitsPerScan] }, outcome: "added" };
  if (session.productId !== read.productId) return { session, outcome: "other-product" };
  const lot = norm(read.lot);
  if ((lot && session.lot && lot !== session.lot) || (read.expiry && session.expiry && read.expiry !== session.expiry)) {
    return { session, outcome: "other-lot" };
  }
  return {
    session: { ...session, lot: session.lot ?? lot, expiry: session.expiry ?? read.expiry, scans: [...session.scans, read.unitsPerScan] },
    outcome: "added",
  };
}

/** Toglie l'ultima scansione (null se non ne resta nessuna). */
export function undoScan(session: ScanSession): ScanSession | null {
  const scans = session.scans.slice(0, -1);
  return scans.length ? { ...session, scans } : null;
}

export const sessionTotal = (s: ScanSession) => s.scans.reduce((a, b) => a + b, 0);

/**
 * Trasforma le scansioni in quantità del modulo: le scansioni da N unità diventano confezioni
 * se esiste una confezione da N, altrimenti pezzi singoli.
 */
export function groupScans(scans: readonly number[], packUnits: readonly number[]): { packs: Map<number, number>; loose: number } {
  const packs = new Map<number, number>();
  let loose = 0;
  for (const u of scans) {
    if (u > 1 && packUnits.includes(u)) packs.set(u, (packs.get(u) ?? 0) + 1);
    else loose += u;
  }
  return { packs, loose };
}

/** Trova il lotto corrispondente a lotto/scadenza letti. Il numero di lotto, se c'è, deve coincidere. */
export function matchLot<T extends { lotNumber: string | null; expiry: string | null }>(lots: readonly T[], lot: string | null, expiry: string | null): T | null {
  const l = norm(lot);
  if (!l && !expiry) return null;
  return lots.find((x) => (l ? norm(x.lotNumber) === l : true) && (expiry ? x.expiry === expiry || (l !== null && !x.expiry) : true)) ?? null;
}
