/**
 * Stato di un prodotto e della Home (decisioni dell'utente, 19/12/2026):
 * - rosso: sotto la scorta minima; giallo: fino a 1,5 × la minima; verde: oltre;
 * - grigio: mai contato; neutro: contato ma senza scorta minima impostata;
 * - lotto "in scadenza": entro 30 giorni (scaduti compresi).
 */

export type ProductLevel = "da-contare" | "senza-soglia" | "riordinare" | "calo" | "ok";

export const WATCH_FACTOR = 1.5;
export const EXPIRY_WARNING_DAYS = 30;

export function productLevel(total: number | undefined, min: number | null | undefined): ProductLevel {
  if (total === undefined) return "da-contare";
  if (min === null || min === undefined) return "senza-soglia";
  if (total < min) return "riordinare";
  if (total <= Math.floor(min * WATCH_FACTOR)) return "calo";
  return "ok";
}

/** Riempimento dell'anello (0–1): pieno al doppio della scorta minima. Senza soglia: null. */
export function ringFill(total: number | undefined, min: number | null | undefined): number | null {
  if (total === undefined || min === null || min === undefined || min <= 0) return null;
  return Math.max(0, Math.min(1, total / (min * 2)));
}

/** Scorta minima suggerita: 2 settimane di fabbisogno indicativo (arrotondato per eccesso). Solo una proposta. */
export function suggestedMin(needPerWeek: number | null | undefined, needPerMonth: number | null | undefined): number | null {
  const week = needPerWeek ?? (needPerMonth ? needPerMonth / 4 : null);
  if (!week || week <= 0) return null;
  return Math.max(1, Math.ceil(week * 2));
}

/** Soglie leggibili per l'utente, es. per minima 4: rosso < 4, giallo 4–6, verde ≥ 7. */
export function levelBands(min: number): { redBelow: number; yellowFrom: number; yellowTo: number; greenFrom: number } {
  const yellowTo = Math.floor(min * WATCH_FACTOR);
  return { redBelow: min, yellowFrom: min, yellowTo, greenFrom: yellowTo + 1 };
}

export interface HomeCounts { scaduti?: number; riordinare: number; calo: number; daContare: number; scadenza: number; ok: number; senzaSoglia: number }
export type HomeTone = "red" | "yellow" | "green" | "grey";

export function homeStatus(c: HomeCounts): { tone: HomeTone; title: string; subtitle: string } {
  if (c.riordinare > 0) return { tone: "red", title: c.riordinare === 1 ? "1 da ordinare" : `${c.riordinare} da ordinare`, subtitle: c.riordinare === 1 ? "è sotto la scorta minima" : "sono sotto la scorta minima" };
  if (c.scaduti) return { tone: "red", title: c.scaduti === 1 ? "1 materiale scaduto" : `${c.scaduti} materiali scaduti`, subtitle: "controlla i lotti nell'armadio" };
  if (c.calo > 0 || c.scadenza > 0) return { tone: "yellow", title: "Da tenere d'occhio", subtitle: "niente di urgente, ma qualcosa cala o scade" };
  if (c.daContare > 0) return { tone: "grey", title: "Inventario da finire", subtitle: `${c.daContare} ${c.daContare === 1 ? "materiale" : "materiali"} ancora da contare` };
  return { tone: "green", title: "Tutto in ordine", subtitle: c.senzaSoglia ? "imposta le scorte minime per avvisi più precisi" : "nessun materiale sotto scorta" };
}

/** true se la scadenza (ISO) cade entro `days` giorni da oggi (ISO), scaduti compresi. */
export function isExpiringSoon(expiry: string | null, today: string, days = EXPIRY_WARNING_DAYS): boolean {
  if (!expiry) return false;
  const limit = new Date(`${today}T00:00:00Z`); limit.setUTCDate(limit.getUTCDate() + days);
  return expiry <= limit.toISOString().slice(0, 10);
}

/** Scaduto: la scadenza è l'ultimo giorno valido, quindi dal giorno dopo. */
export function isExpired(expiry: string | null, today: string): boolean {
  return !!expiry && expiry < today;
}

/** Saluto in base all'ora. */
export function greeting(hour: number): string {
  if (hour >= 5 && hour < 13) return "Buongiorno";
  if (hour >= 13 && hour < 18) return "Buon pomeriggio";
  return "Buonasera";
}
