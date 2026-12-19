import { assertPositiveInteger } from "./stock.ts";
import { unitCount } from "../ui/units.ts";

/** Una riga del riepilogo quantità: pezzi scansionati, confezioni manuali o pezzi liberi. */
export type QuantityPart =
  | { kind: "scan"; pieces: number; unitsPerScan: number; label: string }
  | { kind: "package"; count: number; units: number; label: string }
  | { kind: "loose"; units: number };

export interface QuantitySummary {
  total: number;
  /** Righe leggibili da mostrare prima della conferma, es. "2 × Scatola da 50 = 100". */
  lines: string[];
}

/** Calcola il totale in unità di gestione e il testo del riepilogo. */
export function summarizeQuantity(parts: readonly QuantityPart[], unitLabel: string): QuantitySummary {
  let total = 0;
  const lines: string[] = [];
  for (const p of parts) {
    if (p.kind === "scan") {
      assertPositiveInteger(p.pieces, "pezzi");
      assertPositiveInteger(p.unitsPerScan, "unità per scansione");
      const t = p.pieces * p.unitsPerScan;
      total += t;
      lines.push(p.unitsPerScan === 1 ? `${p.pieces} × ${p.label} = ${unitCount(t, unitLabel)}` : `${p.pieces} × ${p.label} (${p.unitsPerScan}) = ${unitCount(t, unitLabel)}`);
    } else if (p.kind === "package") {
      assertPositiveInteger(p.count, "confezioni");
      assertPositiveInteger(p.units, "unità per confezione");
      const t = p.count * p.units;
      total += t;
      lines.push(`${p.count} × ${p.label} = ${unitCount(t, unitLabel)}`);
    } else {
      assertPositiveInteger(p.units, "pezzi sfusi");
      total += p.units;
      lines.push(unitCount(p.units, unitLabel));
    }
  }
  if (!Number.isSafeInteger(total) || total <= 0) throw new RangeError("Il totale deve essere maggiore di zero");
  return { total, lines };
}
