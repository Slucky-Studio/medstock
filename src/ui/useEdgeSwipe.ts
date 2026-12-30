import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";

const EDGE = 28;          // px dal bordo sinistro in cui deve iniziare il gesto
const COMMIT = 0.33;      // frazione di larghezza oltre la quale si torna indietro
const FAST = 0.5;         // px/ms: un colpo veloce basta anche se corto
const PARALLAX = 0.3;     // la pagina sotto parte spostata a sinistra del 30%, come su iPhone
const MS = 220;

/**
 * Scorrendo dal bordo sinistro verso destra si torna alla schermata precedente (come nelle app iPhone).
 * Ogni schermata è un livello a tutto schermo, con il suo sfondo e il suo scorrimento, ed è già disegnata sotto
 * quella sopra: il gesto sposta soltanto i due livelli, niente va ridisegnato quando si torna indietro.
 */
export function useEdgeSwipe(
  top: () => HTMLElement | null,
  under: () => HTMLElement | null,
  enabled: boolean,
  onBack: () => void,
) {
  const r = useRef({ top, under, onBack });
  r.current = { top, under, onBack };

  useEffect(() => {
    if (!enabled) return;
    let startX = 0, startY = 0, startT = 0, dx = 0, active = false, decided = false, horizontal = false, busy = false, timer = 0;
    let topEl: HTMLElement | null = null, underEl: HTMLElement | null = null;

    const paint = (x: number, animate: boolean) => {
      const w = window.innerWidth;
      const tr = animate ? `transform ${MS}ms ease-out` : "none";
      if (topEl) { topEl.style.transition = tr; topEl.style.transform = `translateX(${x}px)`; }
      if (underEl) { underEl.style.transition = tr; underEl.style.transform = `translateX(${-w * PARALLAX * (1 - x / w)}px)`; }
    };
    const clear = () => {
      for (const el of [topEl, underEl]) if (el) { el.style.transition = ""; el.style.transform = ""; el.style.boxShadow = ""; }
      topEl = underEl = null; busy = false;
    };

    const onStart = (ev: TouchEvent) => {
      const t = ev.touches[0];
      if (busy || !t || ev.touches.length > 1 || t.clientX > EDGE) { active = false; return; }
      active = true; decided = false; horizontal = false; dx = 0;
      startX = t.clientX; startY = t.clientY; startT = Date.now();
    };

    const onMove = (ev: TouchEvent) => {
      if (!active) return;
      const t = ev.touches[0]; if (!t) return;
      const mx = t.clientX - startX, my = t.clientY - startY;
      // Va fermato già il primo movimento, altrimenti iOS comincia a scorrere la pagina e non si può più bloccare.
      if (!decided && Math.abs(mx) > Math.abs(my) && ev.cancelable) ev.preventDefault();
      if (!decided && (Math.abs(mx) > 8 || Math.abs(my) > 8)) {
        decided = true; horizontal = mx > 0 && Math.abs(mx) > Math.abs(my);
        if (!horizontal) { active = false; return; }
        topEl = r.current.top(); underEl = r.current.under();
        if (topEl) topEl.style.boxShadow = "-10px 0 24px rgba(0,0,0,.35)";
      }
      if (!horizontal) return;
      if (ev.cancelable) ev.preventDefault();
      dx = Math.max(0, mx);
      paint(dx, false);
    };

    const onEnd = () => {
      if (!active || !horizontal) { active = false; return; }
      active = false; busy = true;
      const w = window.innerWidth;
      const speed = dx / Math.max(1, Date.now() - startT);
      if (dx > w * COMMIT || (speed > FAST && dx > 40)) {
        paint(w, true);
        // La pagina sotto è già al suo posto: si toglie solo quella uscita di scena.
        timer = window.setTimeout(() => { flushSync(() => r.current.onBack()); clear(); }, MS);
      } else {
        paint(0, true);
        timer = window.setTimeout(clear, MS);
      }
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
      window.clearTimeout(timer);
      clear();
    };
  }, [enabled]);
}
