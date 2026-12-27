import { endOfMonth } from "../domain/index.ts";

/** Scadenza: si sceglie mese e anno, il giorno è sempre l'ultimo del mese. Valore ISO AAAA-MM-GG o "". */
export function ExpiryInput({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  const month = value ? value.slice(0, 7) : "";
  return (
    <span className="date-wrap">
      <input className={`text${month ? "" : " empty"}`} type="month" value={month}
        onChange={(e) => onChange(e.target.value ? endOfMonth(e.target.value) : "")} />
      {!month && <span className="date-ph" aria-hidden="true">es. 12/2027</span>}
      {month && <button type="button" className="date-clear" aria-label="Togli la scadenza" onClick={(e) => { e.preventDefault(); onChange(""); }}>✕</button>}
    </span>
  );
}
