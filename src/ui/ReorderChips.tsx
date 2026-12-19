import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { moveItem } from "../domain/index.ts";

const HOLD_MS = 400;

/** Pillole di filtro: tocco = scegli; tieni premuto e trascina = sposta a destra/sinistra. "Tutti" resta sempre primo. */
export function ReorderChips({ items, active, onPick, onReorder }: {
  items: string[]; active: string; onPick: (f: string) => void; onReorder: (order: string[]) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [list, setList] = useState(items);
  const listRef = useRef(items);
  const [drag, setDrag] = useState<string | null>(null);
  const st = useRef({ timer: 0, id: "", x: 0, y: 0, dragging: false, justDragged: false });

  useEffect(() => { if (!st.current.dragging) { setList(items); listRef.current = items; } }, [items]);

  // Su iPhone, mentre si trascina, blocca lo scorrimento orizzontale della fila.
  useEffect(() => {
    const el = box.current; if (!el) return;
    const block = (e: TouchEvent) => { if (st.current.dragging) e.preventDefault(); };
    el.addEventListener("touchmove", block, { passive: false });
    return () => el.removeEventListener("touchmove", block);
  }, []);

  const reorderRef = useRef(onReorder); reorderRef.current = onReorder;
  const h = useRef<{ onMove: (e: PointerEvent) => void; onUp: () => void; stop: () => void } | null>(null);
  if (!h.current) {
  function update(next: string[]) { listRef.current = next; setList(next); }

  function onMove(e: PointerEvent) {
    const s = st.current;
    if (!s.dragging) {
      if (Math.abs(e.clientX - s.x) > 8 || Math.abs(e.clientY - s.y) > 8) { clearTimeout(s.timer); stop(); }
      return;
    }
    const el = box.current; if (!el) return;
    const b = el.getBoundingClientRect();
    if (e.clientX < b.left + 36) el.scrollLeft -= 10; else if (e.clientX > b.right - 36) el.scrollLeft += 10;
    const others = [...el.querySelectorAll<HTMLElement>("[data-chip]")].filter((c) => c.dataset.chip !== s.id);
    const to = others.filter((c) => { const r = c.getBoundingClientRect(); return r.left + r.width / 2 < e.clientX; }).length;
    const next = moveItem(listRef.current, s.id, to);
    if (next.join("\u0000") !== listRef.current.join("\u0000")) update(next);
  }

  function onUp() {
    const s = st.current;
    clearTimeout(s.timer);
    if (s.dragging) {
      s.dragging = false; s.justDragged = true; setDrag(null);
      reorderRef.current(listRef.current);
      setTimeout(() => { s.justDragged = false; }, 300);
    }
    stop();
  }

  function stop() {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
  }
  h.current = { onMove, onUp, stop };
  }
  const { onMove, onUp, stop } = h.current;

  function onDown(id: string, e: RPointerEvent) {
    const s = st.current;
    s.id = id; s.x = e.clientX; s.y = e.clientY;
    clearTimeout(s.timer);
    s.timer = window.setTimeout(() => { s.dragging = true; setDrag(id); }, HOLD_MS);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  useEffect(() => () => { clearTimeout(st.current.timer); stop(); }, [stop]);

  return (
    <div className={`chips${drag ? " reordering" : ""}`} ref={box}>
      <button className={`chip ${active === "" ? "on" : ""}`} onClick={() => onPick("")}>Tutti</button>
      {list.map((f) => (
        <button key={f} data-chip={f} className={`chip ${active === f ? "on" : ""}${drag === f ? " dragging" : ""}`}
          onPointerDown={(e) => onDown(f, e)}
          onContextMenu={(e) => e.preventDefault()}
          onClick={() => { if (st.current.justDragged) return; onPick(active === f ? "" : f); }}>{f}</button>
      ))}
    </div>
  );
}
