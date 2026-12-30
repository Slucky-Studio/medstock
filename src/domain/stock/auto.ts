/** Scarichi e carichi automatici: solo calcolo delle date. */
export function addDays(iso: string, days: number): string {
  const [y = 0, m = 1, d = 1] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Date scadute fino a oggi compreso (al massimo un anno di arretrati) e prossima data. */
export function dueDates(nextDate: string, everyWeeks: number, today: string): { due: string[]; next: string } {
  const step = Math.max(1, Math.floor(everyWeeks)) * 7;
  const due: string[] = [];
  let next = nextDate;
  while (next <= today) { due.push(next); next = addDays(next, step); }
  return { due: due.slice(-53), next };
}

/** Dopo una pausa si riparte dalla prima data da oggi in poi: i periodi in pausa non si recuperano. */
export function resumeDate(nextDate: string, everyWeeks: number, today: string): string {
  const step = Math.max(1, Math.floor(everyWeeks)) * 7;
  let next = nextDate;
  while (next < today) next = addDays(next, step);
  return next;
}
