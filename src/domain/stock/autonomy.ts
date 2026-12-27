/**
 * «Per quanto sono a posto» (richiesta dell'utente, 27/12/2026): quanto dura la giacenza al ritmo del fabbisogno indicativo.
 * Conta solo i pezzi non scaduti. Senza fabbisogno non si calcola nulla: niente numeri inventati.
 */
export const DEFAULT_WARN_DAYS = 14;

export interface Autonomy { days: number; /** ultimo giorno coperto, AAAA-MM-GG */ until: string }

export function autonomy(qty: number, needPerWeek: number | null | undefined, needPerMonth: number | null | undefined, today: string): Autonomy | null {
  const week = needPerWeek || (needPerMonth ? needPerMonth / 4 : 0);
  if (!(week > 0) || qty < 0) return null;
  const days = Math.floor((qty * 7) / week + 1e-9);
  const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days);
  return { days, until: d.toISOString().slice(0, 10) };
}

/** "5 giorni", "7 settimane", "3 mesi". */
export function lasts(days: number): string {
  if (days < 1) return "meno di un giorno";
  if (days < 14) return days === 1 ? "1 giorno" : `${days} giorni`;
  if (days < 70) return `${Math.floor(days / 7)} settimane`;
  return `${Math.floor(days / 30)} mesi`;
}

const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
/** "fino al 31 gennaio" (con l'anno se non è quello di oggi o il prossimo mese di gennaio non basta). */
export function untilText(until: string, today: string): string {
  const day = Number(until.slice(8)), month = MONTHS[Number(until.slice(5, 7)) - 1], year = until.slice(0, 4);
  const far = Number(year) - Number(today.slice(0, 4)) > 1 || (year !== today.slice(0, 4) && until.slice(5) >= today.slice(5));
  const art = day === 1 || day === 8 || day === 11 ? (day === 1 ? "al 1°" : `all'${day}`) : `al ${day}`;
  return `fino ${art} ${month}${far ? ` ${year}` : ""}`;
}

/** Rosso sotto la soglia scelta, giallo fino al doppio. */
export function autonomyTone(days: number, warnDays: number): "red" | "yellow" | "" {
  return days < warnDays ? "red" : days < warnDays * 2 ? "yellow" : "";
}
