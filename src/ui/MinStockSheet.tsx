import { useState } from "react";
import { levelBands, suggestedMin } from "../domain/index.ts";
import { setThreshold } from "../storage/settingsRepo.ts";
import type { ProductRow } from "../storage/db.ts";
import { Sheet } from "./Sheet.tsx";
import { QtyInput } from "./QtyInput.tsx";

/** Pannello dal basso per impostare la scorta minima di un prodotto. */
export function MinStockSheet({ p, current, onClose }: { p: ProductRow; current: number | null; onClose: (changed: boolean) => void }) {
  const sug = suggestedMin(p.needPerWeek, p.needPerMonth);
  const [v, setV] = useState<number>(current ?? sug ?? 1);
  const b = levelBands(Math.max(1, v));
  const save = async (min: number | null) => { await setThreshold(p.id, min); onClose(true); };
  return (
    <Sheet label="Scorta minima" onClose={() => onClose(false)}>
        <div><h1 style={{ fontSize: 24, fontWeight: 700 }}>Scorta minima</h1>
          <span className="muted small">{p.name} · sotto questa quantità la card diventa rossa</span></div>
        <div className="big-stepper">
          <button aria-label="meno" onClick={() => setV(Math.max(1, v - 1))}>−</button>
          <div className="val"><QtyInput value={v} onChange={setV} label="Scorta minima" /><span className="muted small">{p.unitLabel}</span></div>
          <button className="plus" aria-label="più" onClick={() => setV(v + 1)}>+</button>
        </div>
        {sug !== null && <button className="suggest" onClick={() => setV(sug)}><span>Suggerita: <b>{sug}</b> · 2 settimane di fabbisogno</span><b>Usa</b></button>}
        <div className="legend">
          <span><i style={{ background: "var(--red)" }} />meno di {b.redBelow}: da ordinare</span>
          <span><i style={{ background: "var(--yellow)" }} />da {b.yellowFrom} a {b.yellowTo}: in calo</span>
          <span><i style={{ background: "var(--green)" }} />da {b.greenFrom} in su: a posto</span>
        </div>
        <button className="primary big" disabled={v < 1} onClick={() => void save(v)}>Salva</button>
        {current !== null && <button className="link" onClick={() => void save(null)} style={{ alignSelf: "center" }}>Togli la scorta minima</button>}
    </Sheet>
  );
}
