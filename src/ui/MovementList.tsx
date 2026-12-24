import { useState } from "react";
import type { MovementRow, LotRow, ProductRow } from "../storage/db.ts";
import { signedQty, unitCount } from "../domain/index.ts";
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

/** Righe consecutive dello stesso kit diventano una voce sola (solo dove si vedono più prodotti insieme). */
function toEntries(rows: MovementRow[], group: boolean): MovementRow[][] {
  const out: MovementRow[][] = [];
  for (const m of rows) {
    const prev = out[out.length - 1];
    if (group && m.groupId && prev?.[0]?.groupId === m.groupId) prev.push(m); else out.push([m]);
  }
  return out;
}

export function MovementList({ rows, lots, products, pageSize = 30, groupByDay = false, undoneIds, onUndoGroup, onUndoOne }: {
  rows: MovementRow[]; lots: Map<string, LotRow>; products?: Map<string, ProductRow>; pageSize?: number; groupByDay?: boolean;
  /** Movimenti già annullati da una correzione. */
  undoneIds?: ReadonlySet<string>; onUndoGroup?: (groupId: string) => void;
  /** Per i carichi e gli scarichi singoli: toccandoli compare "Annulla". */
  onUndoOne?: (id: string) => void;
}) {
  const [shown, setShown] = useState(pageSize);
  const [open, setOpen] = useState<string | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  if (!rows.length) return <p className="muted" style={{ margin: 0 }}>Nessun movimento.</p>;
  const entries = toEntries(rows, !!products);
  let lastDay = "";
  const single = (m: MovementRow) => {
    const plus = m.type === "INIZIALE" || m.type === "CARICO" || m.type === "RETTIFICA_POS";
    const fix = m.type === "RETTIFICA_POS" || m.type === "RETTIFICA_NEG";
    const lot = lots.get(m.lotId);
    const prod = products?.get(m.productId);
    const time = new Date(m.at).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
    const canUndo = !!onUndoOne && !m.groupId && (m.type === "CARICO" || m.type === "SCARICO"), undone = !!undoneIds?.has(m.id), isOpen = canUndo && open === m.id;
    const body = <>
        <span className="mv-head"><span>{prod ? prod.name : LABEL[m.type]}</span>
          <span className={fix ? "qty-fix" : plus ? "qty-plus" : "qty-minus"}>{plus ? "+" : "−"}{m.qty}</span></span>
        <span className="muted small">{[prod ? LABEL[m.type] : null, groupByDay ? time : new Date(m.at).toLocaleString("it-IT"),
          m.detail?.join(" · "), m.source === "voce" && !fix ? "a voce" : null, lot && (lot.lotNumber || lot.expiry) ? lotLabel(lot) : null, canUndo && undone ? "annullato" : null].filter(Boolean).join(" · ")}</span></>;
    const undo = () => {
      if (armed !== m.id) { setArmed(m.id); setTimeout(() => setArmed((a) => (a === m.id ? null : a)), 3000); return; }
      setArmed(null); setOpen(null); onUndoOne?.(m.id);
    };
    return (
      <div className="mv">
        {canUndo && !undone ? <button className="mv-group" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : m.id)}>{body}</button> : body}
        {m.note && <span className="small">Nota: {m.note}</span>}
        {isOpen && !undone && <button className={`danger ${armed === m.id ? "solid" : ""}`} onClick={undo}>{armed === m.id ? "Tocca di nuovo per annullare" : m.type === "SCARICO" ? "Annulla questo scarico" : "Annulla questo carico"}</button>}
      </div>
    );
  };
  const grouped = (g: MovementRow[]) => {
    const m = g[0]!, id = m.groupId!, isOpen = open === id, voice = m.source === "voce";
    const fix = m.type === "RETTIFICA_POS" || m.type === "RETTIFICA_NEG", out = !fix && g.every((x) => x.type === "SCARICO"), inn = !fix && g.every((x) => x.type === "CARICO");
    const undone = !fix && g.every((x) => undoneIds?.has(x.id));
    // Un comando a voce può contenere sia carichi sia scarichi: il segno si calcola riga per riga.
    const perProduct = new Map<string, number>();
    for (const x of g) perProduct.set(x.productId, (perProduct.get(x.productId) ?? 0) + signedQty(x));
    const only = voice && perProduct.size === 1 ? products?.get(m.productId)?.name : undefined;
    const what = fix ? "Correzione" : voice ? (out ? "Scarico a voce" : inn ? "Carico a voce" : "Carico e scarico a voce") : out ? "Scarico rapido" : "Carico rapido";
    const undo = () => {
      if (armed !== id) { setArmed(id); setTimeout(() => setArmed((a) => (a === id ? null : a)), 3000); return; }
      setArmed(null); onUndoGroup?.(id);
    };
    return (
      <div className="mv">
        <button className="mv-group" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : id)}>
          <span className="mv-head"><span>{only ?? m.groupLabel}</span><span className="muted">{isOpen ? "▴" : "▾"}</span></span>
          <span className="muted small">{[what, new Date(m.at).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }), only ? unitCount(Math.abs([...perProduct.values()][0]!), products?.get(m.productId)?.unitLabel ?? "") : `${perProduct.size} materiali`, undone ? "annullato" : null].filter(Boolean).join(" · ")}</span>
        </button>
        {isOpen && <>
          {[...perProduct].map(([pid, q]) => <div key={pid} className="kv"><span>{products?.get(pid)?.name ?? pid}</span><b className={fix ? "qty-fix" : q < 0 ? "qty-minus" : "qty-plus"}>{q < 0 ? "−" : "+"}{Math.abs(q)}</b></div>)}
          {!fix && !undone && onUndoGroup && <button className={`danger ${armed === id ? "solid" : ""}`} onClick={undo}>{armed === id ? "Tocca di nuovo per annullare" : voice ? "Annulla questo comando" : inn ? "Annulla questo carico" : "Annulla questo scarico"}</button>}
        </>}
      </div>
    );
  };
  return (<>
    <div className="stack" style={{ gap: 10 }}>
      {entries.slice(0, shown).map((g) => {
        const m = g[0]!;
        const day = dayLabel(m.at);
        const header = groupByDay && day !== lastDay ? <div className="day">{day}</div> : null;
        lastDay = day;
        return <div key={m.id} className="stack" style={{ gap: 6 }}>{header}{products && m.groupId && m.groupLabel ? grouped(g) : single(m)}</div>;
      })}
    </div>
    {entries.length > shown && <button className="more" onClick={() => setShown(shown + pageSize)}>Mostra altri ({entries.length - shown})</button>}
  </>);
}
