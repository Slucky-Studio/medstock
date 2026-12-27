import { useEffect, useState } from "react";

/** Numero scrivibile a mano tra i tasti − e +. Vuoto vale 0. */
export function QtyInput({ value, onChange, label, max }: { value: number; onChange: (n: number) => void; label: string; max?: number }) {
  const [t, setT] = useState(String(value));
  useEffect(() => { setT((cur) => ((Number(cur) || 0) === value ? cur : String(value))); }, [value]);
  return <input className="kit-in" inputMode="numeric" aria-label={label} value={t} onFocus={(e) => e.target.select()}
    onChange={(e) => { let v = e.target.value.replace(/\D/g, "").slice(0, 5); if (max !== undefined && Number(v) > max) v = String(max); setT(v); onChange(Number(v) || 0); }}
    onBlur={() => setT(String(value))} />;
}
