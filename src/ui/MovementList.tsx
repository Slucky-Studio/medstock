import { useState } from "react";
import type { MovementRow, LotRow, ProductRow } from "../storage/db.ts";
import { lotLabel } from "./MovementForm.tsx";

const LABEL: Record<MovementRow["type"], string> = {
  INIZIALE: "Inventario", CARICO: "Carico", SCARICO: "Scarico", RETTIFICA_POS: "Correzione +", RETTIFICA_NEG: "Correzione −",
};

export function MovementList({ rows, lots, products, pageSize = 30 }: { rows: MovementRow[]; lots: Map<string, LotRow>; products?: Map<string, ProductRow>; pageSize?: number }) {
  const [shown, setShown] = useState(pageSize);
  if (!rows.length) return <p className="muted">Nessun movimento.</p>;
  return (<>
    <ul className="results">
      {rows.slice(0, shown).map((m) => {
        const plus = m.type === "INIZIALE" || m.type === "CARICO" || m.type === "RETTIFICA_POS";
        const lot = lots.get(m.lotId);
        const prod = products?.get(m.productId);
        return (
          <li key={m.id}>
            <div className="row spread">
              <span><b>{LABEL[m.type]}</b>{prod && <> · {prod.name}</>}</span>
              <span className={plus ? "qty-plus" : "qty-minus"}>{plus ? "+" : "−"}{m.qty}</span>
            </div>
            <div className="muted small">{new Date(m.at).toLocaleString("it-IT")}{lot && ` · ${lotLabel(lot)}`}</div>
            {m.detail?.length ? <div className="small">{m.detail.join(" · ")}</div> : null}
            {m.note && <div className="small">Nota: {m.note}</div>}
          </li>
        );
      })}
    </ul>
    {rows.length > shown && <button className="more" onClick={() => setShown(shown + pageSize)}>Mostra altri ({rows.length - shown})</button>}
  </>);
}
