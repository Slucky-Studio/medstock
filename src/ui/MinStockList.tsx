import { useState } from "react";
import { LEVEL_LABEL, useInventory, loadInventory, type InvRow } from "./useInventory.ts";
import { MinStockSheet } from "./MinStockSheet.tsx";
import { suggestedMin } from "../domain/index.ts";

/** Tutte le scorte minime in un elenco, per impostarle di seguito. */
export function MinStockList() {
  const initial = useInventory();
  const [rows, setRows] = useState<InvRow[] | null>(null);
  const [open, setOpen] = useState<InvRow | null>(null);
  const list = rows ?? initial;
  if (!list) return <p className="muted">Caricamento…</p>;
  const sorted = [...list].sort((a, b) => Number(a.min !== null) - Number(b.min !== null) || a.p.name.localeCompare(b.p.name, "it"));
  const set = list.filter((r) => r.min !== null).length;
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>{set} su {list.length} impostate. Tocca un materiale per scegliere la sua scorta minima: ti propongo 2 settimane di fabbisogno, ma decidi tu.</p>
      {sorted.map((r) => {
        const sug = suggestedMin(r.p.needPerWeek, r.p.needPerMonth);
        // Da ordinare in rosso, in calo in giallo: scritta e riquadro del minimo.
        const tone = r.min === null ? null : r.level === "riordinare" ? "red" : r.level === "calo" ? "yellow" : null;
        return (
          <button key={r.p.id} className="list-row card" onClick={() => setOpen(r)} style={{ minHeight: 64 }}>
            <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2 }}><b style={{ fontWeight: 500 }}>{r.p.name}</b>
              <span className={tone ? "small" : "muted small"} style={tone ? { color: `var(--${tone}-text)`, fontWeight: 700 } : undefined}>{r.min !== null ? LEVEL_LABEL[r.level] : sug !== null ? `suggerita ${sug} ${r.p.unitLabel}` : "nessun suggerimento"}</span></span>
            <span className={`pill ${r.min === null ? "t-grey" : `t-${tone ?? "azure"}`}`}>{r.min !== null ? `min ${r.min}` : "da impostare"}</span>
          </button>
        );
      })}
      {open && <MinStockSheet p={open.p} current={open.min} onClose={(ch) => { setOpen(null); if (ch) void loadInventory().then(setRows); }} />}
    </div>
  );
}
