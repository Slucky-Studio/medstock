import { useRef, useState, type PointerEvent } from "react";
import { moveItem } from "../domain/index.ts";
import { Sheet } from "./Sheet.tsx";

export const CARDS: Record<string, string> = { autonomia: "Per quanto sei a posto", lotti: "Lotti", movimenti: "Ultimi movimenti", fabbisogno: "Fabbisogno indicativo", soprannomi: "Soprannomi", dettagli: "Dettagli", codici: "Codici" };

/** L'ordine salvato, senza nomi sconosciuti e con in fondo le card nuove. */
export function cardOrder(saved: readonly string[] | undefined): string[] {
  const known = (saved ?? []).filter((id) => id in CARDS);
  return [...known, ...Object.keys(CARDS).filter((id) => !known.includes(id))];
}

/** Trascina le righe per decidere l'ordine delle card: vale per tutti i materiali. */
export function CardOrderSheet({ order, onChange, onClose }: { order: string[]; onChange: (order: string[]) => void; onClose: () => void }) {
  const [list, setList] = useState(order);
  const [held, setHeld] = useState<{ id: string; dy: number } | null>(null);
  const drag = useRef<{ id: string; from: number; y: number; step: number; to: number } | null>(null);

  const down = (id: string) => (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const from = list.indexOf(id);
    drag.current = { id, from, to: from, y: e.clientY, step: e.currentTarget.offsetHeight + 8 };
    setHeld({ id, dy: 0 });
  };
  const move = (e: PointerEvent) => {
    const d = drag.current; if (!d) return;
    const dy = e.clientY - d.y;
    d.to = Math.max(0, Math.min(list.length - 1, d.from + Math.round(dy / d.step)));
    setHeld({ id: d.id, dy });
  };
  const up = () => {
    const d = drag.current; if (!d) return;
    drag.current = null; setHeld(null);
    if (d.to === d.from) return;
    const next = moveItem(list, d.id, d.to);
    setList(next); onChange(next);
  };
  /** Le altre righe fanno spazio a quella trascinata. */
  const shift = (i: number) => {
    const d = drag.current; if (!d || !held) return 0;
    if (list[i] === d.id) return held.dy;
    return i >= d.to && i < d.from ? d.step : i <= d.to && i > d.from ? -d.step : 0;
  };

  return (
    <Sheet label="Sposta le card" onClose={onClose}>
      <h1 style={{ fontSize: 24, fontWeight: 700 }}>Sposta le card</h1>
      <span className="muted small">Trascina le righe. L'ordine vale per tutti i materiali.</span>
      <div className="stack" style={{ gap: 8 }} data-nodrag>
        {list.map((id, i) => (
          <div key={id} className={`order-row${held?.id === id ? " held" : ""}`} style={{ transform: shift(i) ? `translateY(${shift(i)}px)` : undefined, transition: held && held.id !== id ? "transform 150ms" : "none" }}
            onPointerDown={down(id)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
            <span>{CARDS[id]}</span><span aria-hidden="true">≡</span>
          </div>
        ))}
      </div>
      <button className="primary big" onClick={onClose}>Fatto</button>
    </Sheet>
  );
}
