import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { moveItem } from "../domain/index.ts";

const HOLD_MS = 280, GAP = 8;

interface Drag { id: string; el: HTMLElement; others: { el: HTMLElement; mid: number }[]; from: number; to: number; step: number; startX: number; startScroll: number; x: number; raf: number }

/**
 * Pillole di filtro: tocco = scegli; tieni premuto e trascina = sposta. "Tutti" resta sempre primo, "+" sempre a destra.
 * Durante il trascinamento si muovono solo con `transform`, senza ridisegnare la fila: così segue il dito senza scatti.
 */
export function ReorderChips({ items, active, onPick, onReorder, onAdd }: {
  items: string[]; active: string; onPick: (f: string) => void; onReorder: (order: string[]) => void; onAdd: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const press = useRef({ timer: 0, x: 0, y: 0, justDragged: false, off: () => {} });
  const [lifted, setLifted] = useState<string | null>(null);
  const latest = useRef({ items, onReorder }); latest.current = { items, onReorder };

  // Su iPhone, mentre si trascina, blocca lo scorrimento della fila.
  useEffect(() => {
    const el = box.current; if (!el) return;
    const block = (e: TouchEvent) => { if (drag.current) e.preventDefault(); };
    el.addEventListener("touchmove", block, { passive: false });
    return () => { el.removeEventListener("touchmove", block); press.current.off(); };
  }, []);

  // La fila nuova è disegnata: si tolgono gli spostamenti temporanei nello stesso istante, senza salti.
  useLayoutEffect(() => {
    box.current?.querySelectorAll<HTMLElement>("[data-chip]").forEach((c) => { c.style.transition = "none"; c.style.transform = ""; void c.offsetWidth; c.style.transition = ""; });
  }, [items]);

  function paint() {
    const d = drag.current, el = box.current; if (!d || !el) return;
    const dx = d.x - d.startX + (el.scrollLeft - d.startScroll);
    d.el.style.transform = `translate3d(${dx}px, 0, 0) scale(1.08)`;
    const center = d.el.offsetLeft + d.el.offsetWidth / 2 + dx;
    const to = d.others.filter((o) => o.mid < center).length;
    if (to === d.to) return;
    d.to = to;
    d.others.forEach((o, i) => {
      const shift = i >= to && i < d.from ? d.step : i < to && i >= d.from ? -d.step : 0;
      o.el.style.transform = shift ? `translate3d(${shift}px, 0, 0)` : "";
    });
  }

  /** Scorre la fila da sola quando il dito è vicino a un bordo. */
  function autoScroll() {
    const d = drag.current, el = box.current; if (!d || !el) return;
    const b = el.getBoundingClientRect(), before = el.scrollLeft;
    if (d.x < b.left + 40) el.scrollLeft -= 7; else if (d.x > b.right - 40) el.scrollLeft += 7;
    if (el.scrollLeft !== before) paint();
    d.raf = requestAnimationFrame(autoScroll);
  }

  function lift(id: string) {
    const el = box.current; if (!el) return;
    const chips = [...el.querySelectorAll<HTMLElement>("[data-chip]")];
    const from = chips.findIndex((c) => c.dataset.chip === id), me = chips[from]; if (!me) return;
    drag.current = { id, el: me, from, to: from, step: me.offsetWidth + GAP, startX: press.current.x, startScroll: el.scrollLeft, x: press.current.x, raf: 0,
      others: chips.filter((c) => c !== me).map((c) => ({ el: c, mid: c.offsetLeft + c.offsetWidth / 2 })) };
    me.classList.remove("pressed");
    setLifted(id);
    drag.current.raf = requestAnimationFrame(autoScroll);
  }

  function onDown(id: string, e: RPointerEvent) {
    const s = press.current;
    s.off(); s.x = e.clientX; s.y = e.clientY;
    const move = (ev: PointerEvent) => {
      const d = drag.current;
      if (d) { d.x = ev.clientX; paint(); return; }
      if (Math.abs(ev.clientX - s.x) > 8 || Math.abs(ev.clientY - s.y) > 8) s.off();
    };
    const up = () => {
      const d = drag.current;
      s.off();
      if (!d) return;
      drag.current = null; setLifted(null);
      s.justDragged = true; window.setTimeout(() => { s.justDragged = false; }, 300);
      if (d.to !== d.from) latest.current.onReorder(moveItem(latest.current.items, d.id, d.to));
      else { d.el.style.transform = ""; d.others.forEach((o) => { o.el.style.transform = ""; }); }
    };
    s.off = () => {
      clearTimeout(s.timer);
      if (drag.current) cancelAnimationFrame(drag.current.raf);
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
    };
    s.timer = window.setTimeout(() => lift(id), HOLD_MS);
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  }

  return (
    <div className="chips-row">
      <div className={`chips${lifted ? " reordering" : ""}`} ref={box}>
        <button className={`chip ${active === "" ? "on" : ""}`} onClick={() => onPick("")}>Tutti</button>
        {items.map((f) => (
          <button key={f} data-chip={f} className={`chip ${active === f ? "on" : ""}${lifted === f ? " dragging" : ""}`}
            onPointerDown={(e) => onDown(f, e)}
            onContextMenu={(e) => e.preventDefault()}
            onClick={() => { if (press.current.justDragged) return; onPick(active === f ? "" : f); }}>{f}</button>
        ))}
      </div>
      <button className="chip chip-add" aria-label="Aggiungi o togli scorciatoie" onClick={onAdd}>+</button>
    </div>
  );
}
