import { useRef, useState, type PointerEvent, type ReactNode } from "react";

const W = 92; // larghezza del tasto Elimina

/** Riga di elenco: scorrendo verso sinistra compare "Elimina". Verso destra, o con un tocco, si richiude. */
export function SwipeRow({ open, onOpen, onDelete, label, locked = false, children }: {
  open: boolean; onOpen: (open: boolean) => void; onDelete: () => void; label: string; /** true mentre la riga viene trascinata per spostarla. */ locked?: boolean; children: ReactNode;
}) {
  const [dx, setDx] = useState<number | null>(null);
  const g = useRef({ id: -1, x: 0, y: 0, base: 0, drag: false, moved: false });
  const x = dx ?? (open ? -W : 0);

  const down = (e: PointerEvent) => { g.current = { id: e.pointerId, x: e.clientX, y: e.clientY, base: open ? -W : 0, drag: false, moved: false }; };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const s = g.current;
    if (s.id !== e.pointerId || locked) return;
    const mx = e.clientX - s.x, my = e.clientY - s.y;
    if (!s.drag) {
      if (Math.abs(mx) < 8 || Math.abs(mx) <= Math.abs(my) || (!open && mx > 0)) return;
      s.drag = true; s.moved = true; e.currentTarget.setPointerCapture(e.pointerId);
    }
    setDx(Math.max(-W - 20, Math.min(0, s.base + mx)));
  };
  const end = (e: PointerEvent) => {
    const s = g.current;
    if (s.id !== e.pointerId) return;
    s.id = -1;
    if (s.drag) onOpen((dx ?? 0) < -W / 2);
    setDx(null);
  };

  return (
    <div className="swipe">
      <button className="swipe-del" aria-label={`Elimina ${label}`} onFocus={() => onOpen(true)} onClick={onDelete}>Elimina</button>
      <div className="swipe-body" style={{ transform: x ? `translateX(${x}px)` : undefined, transition: dx === null ? "transform .2s ease-out" : "none" }}
        onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
        onClickCapture={(e) => {
          // Dopo uno scorrimento, o a riga aperta, il tocco non deve cambiare la quantità.
          if (g.current.moved || open) { e.preventDefault(); e.stopPropagation(); if (!g.current.moved) onOpen(false); g.current.moved = false; }
        }}>{children}</div>
    </div>
  );
}
