import { useState } from "react";
import { endOfMonth } from "../domain/index.ts";

const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));

/**
 * Scadenza: si sceglie mese e anno, il giorno è sempre l'ultimo del mese. Valore ISO AAAA-MM-GG o "".
 * Due liste proprie (e non il campo "month" di iPhone) per mostrare i mesi col numero.
 */
export function ExpiryInput({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  // scelta a metà: solo il mese o solo l'anno, finché manca l'altro la scadenza resta vuota
  const [half, setHalf] = useState({ y: "", m: "" });
  const y = value ? value.slice(0, 4) : half.y;
  const m = value ? value.slice(5, 7) : half.m;
  const now = new Date().getFullYear();
  const years = Array.from({ length: 13 }, (_, i) => String(now - 2 + i));
  if (y && !years.includes(y)) years.push(y);
  years.sort();

  const pick = (ny: string, nm: string) => {
    const done = ny !== "" && nm !== "";
    setHalf(done ? { y: "", m: "" } : { y: ny, m: nm });
    onChange(done ? endOfMonth(`${ny}-${nm}`) : "");
  };
  const missing = !value && (y !== "" || m !== "");

  return (
    <span className="exp-pick">
      <select aria-label="Mese di scadenza" className={m ? "" : missing ? "empty missing" : "empty"} value={m} onChange={(e) => pick(y, e.target.value)}>
        <option value="">MM</option>
        {MONTHS.map((v) => <option key={v} value={v}>{v}</option>)}
      </select>
      <span className="exp-sep" aria-hidden="true">/</span>
      <select aria-label="Anno di scadenza" className={y ? "" : missing ? "empty missing" : "empty"} value={y} onChange={(e) => pick(e.target.value, m)}>
        <option value="">AAAA</option>
        {years.map((v) => <option key={v} value={v}>{v}</option>)}
      </select>
      {(y || m) && <button type="button" className="date-clear" aria-label="Togli la scadenza" onClick={(e) => { e.preventDefault(); pick("", ""); }}>✕</button>}
    </span>
  );
}
