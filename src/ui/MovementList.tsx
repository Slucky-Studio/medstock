import { useState } from "react";
import type { MovementRow, LotRow, ProductRow } from "../storage/db.ts";
import { lotLabel } from "./MovementForm.tsx";

const LABEL: Record<MovementRow["type"], string> = {
  INIZIALE: "Inventario", CARICO: "Carico", SCARICO: "Scarico", RETTIFICA_POS: "Correzione +", RETTIFICA_NEG: "Correzione −",
};

function dayLabel(iso: string): string {
  const d = new Date(iso), t = new Date();
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const y = new Date(t); y.setDate(t.getDate() - 1);
  if (same(d, t)) return "Oggi";
  if (same(d, y)) return "Ieri";
  return d.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
}

export function MovementList({ rows, lots, products, pageSize = 30, groupByDay = false }: {
  rows: MovementRow[]; lots: Map<string, LotRow>; products?: Map<string, ProductRow>; pageSize?: number; groupByDay?: boolean;
}) {
  const [shown, setShown] = useState(pageSize);
  if (!rows.length) return <p className="muted" style={{ margin: 0 }}>Nessun movimento.</p>;
  let lastDay = "";
  return (<>
    <div className="stack" style={{ gap: 10 }}>
      {rows.slice(0, shown).map((m) => {
        const plus = m.type === "INIZIALE" || m.type === "CARICO" || m.type === "RETTIFICA_POS";
        const fix = m.type === "RETTIFICA_POS" || m.type === "RETTIFICA_NEG";
        const lot = lots.get(m.lotId);
        const prod = products?.get(m.productId);
        const time = new Date(m.at).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
        const day = dayLabel(m.at);
        const header = groupByDay && day !== lastDay ? <div className="day">{day}</div> : null;
        lastDay = day;
        return (
          <div key={m.id} className="stack" style={{ gap: 6 }}>
            {header}
            <div className="mv">
              <div className="mv-head"><span>{prod ? prod.name : LABEL[m.type]}</span>
                <span className={fix ? "qty-fix" : plus ? "qty-plus" : "qty-minus"}>{plus ? "+" : "−"}{m.qty}</span></div>
              <span className="muted small">{[prod ? LABEL[m.type] : null, groupByDay ? time : new Date(m.at).toLocaleString("it-IT"),
                m.detail?.join(" · "), lot && (lot.lotNumber || lot.expiry) ? lotLabel(lot) : null].filter(Boolean).join(" · ")}</span>
              {m.note && <span className="small">Nota: {m.note}</span>}
            </div>
          </div>
        );
      })}
    </div>
    {rows.length > shown && <button className="more" onClick={() => setShown(shown + pageSize)}>Mostra altri ({rows.length - shown})</button>}
  </>);
}
