import { packName, singularUnit, type QuantityPart } from "../domain/index.ts";

export interface PackOption { key: string; label: string; units: number }

export interface QtyState { loose: number; packs: Record<string, number> }
export const emptyQty: QtyState = { loose: 0, packs: {} };

export function toParts(q: QtyState, options: PackOption[]): QuantityPart[] {
  const parts: QuantityPart[] = [];
  for (const o of options) { const n = q.packs[o.key] ?? 0; if (n > 0) parts.push({ kind: "package", count: n, units: o.units, label: o.label }); }
  if (q.loose > 0) parts.push({ kind: "loose", units: q.loose });
  return parts;
}

/** Quantità come somma di confezioni (pulsanti rapidi) + pezzi singoli (numero libero). */
export function QuantityPicker({ value, onChange, options, unitLabel, loose }: {
  value: QtyState; onChange: (v: QtyState) => void; options: PackOption[]; unitLabel: string;
  /** Scritte della riga dei pezzi; di base "Pezzo singolo" e "1 ago". */
  loose?: { label: string; sub: string };
}) {
  const setPack = (k: string, n: number) => onChange({ ...value, packs: { ...value.packs, [k]: Math.max(0, n) } });
  return (
    <div className="stack">
      {options.map((o) => (
        <div key={o.key} className="stepper">
          <span className="st-label">{packName(o.label)}<br /><span className="muted small">{o.units} {unitLabel}</span></span>
          <button onClick={() => setPack(o.key, (value.packs[o.key] ?? 0) - 1)} aria-label="meno">−</button>
          <span className="st-val">{value.packs[o.key] ?? 0}</span>
          <button className="plus" onClick={() => setPack(o.key, (value.packs[o.key] ?? 0) + 1)} aria-label="più">+</button>
        </div>
      ))}
      <div className="stepper">
        <span className="st-label">{loose?.label ?? "Pezzo singolo"}<br /><span className="muted small">{loose?.sub ?? `1 ${singularUnit(unitLabel)}`}</span></span>
        <button onClick={() => onChange({ ...value, loose: Math.max(0, value.loose - 1) })} aria-label="meno">−</button>
        <input className="st-input" inputMode="numeric" pattern="[0-9]*" value={value.loose || ""} placeholder="0"
               onChange={(e) => { const n = parseInt(e.target.value.replace(/\D/g, ""), 10); onChange({ ...value, loose: Number.isFinite(n) ? Math.min(n, 99999) : 0 }); }} />
        <button className="plus" onClick={() => onChange({ ...value, loose: value.loose + 1 })} aria-label="più">+</button>
      </div>
    </div>
  );
}
