import { useEffect, useRef, type RefObject } from "react";

const EDGE = 28;          // px dal bordo sinistro in cui deve iniziare il gesto
const COMMIT = 0.33;      // frazione di larghezza oltre la quale si torna indietro
const FAST = 0.5;         // px/ms: un colpo veloce basta anche se corto

/** Scorrendo dal bordo sinistro verso destra si torna alla schermata precedente (come nelle app iPhone). */
export function useEdgeSwipe(target: RefObject<HTMLElement | null>, enabled: boolean, onBack: () => void) {
  const backRef = useRef(onBack);
  backRef.current = onBack;

  useEffect(() => {
    if (!enabled) return;
    let startX = 0, startY = 0, startT = 0, dx = 0, active = false, decided = false, horizontal = false, startScroll = 0;

    const el = () => target.current;
    const setX = (x: number, animate: boolean) => {
      const e = el(); if (!e) return;
      e.style.transition = animate ? "transform .22s ease-out" : "none";
      e.style.transform = x ? `translateX(${x}px)` : "";
    };

    const onStart = (ev: TouchEvent) => {
      const t = ev.touches[0];
      if (!t || ev.touches.length > 1 || t.clientX > EDGE) { active = false; return; }
      active = true; decided = false; horizontal = false; dx = 0;
      startX = t.clientX; startY = t.clientY; startT = Date.now(); startScroll = window.scrollY;
    };

    const onMove = (ev: TouchEvent) => {
      if (!active) return;
      const t = ev.touches[0]; if (!t) return;
      const mx = t.clientX - startX, my = t.clientY - startY;
      if (!decided && (Math.abs(mx) > 8 || Math.abs(my) > 8)) {
        decided = true; horizontal = mx > 0 && Math.abs(mx) > Math.abs(my);
        if (!horizontal) { active = false; return; }
      }
      if (!horizontal) return;
      ev.preventDefault();
      if (Math.abs(window.scrollY - startScroll) > 1) window.scrollTo(0, startScroll);
      dx = Math.max(0, mx);
      setX(dx, false);
    };

    const onEnd = () => {
      if (!active || !horizontal) { active = false; return; }
      active = false;
      const w = window.innerWidth;
      const speed = dx / Math.max(1, Date.now() - startT);
      if (dx > w * COMMIT || (speed > FAST && dx > 40)) {
        setX(w, true);
        window.setTimeout(() => { backRef.current(); setX(0, false); }, 200);
      } else setX(0, true);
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
      setX(0, false);
    };
  }, [enabled, target]);
}
