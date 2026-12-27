import { useEffect, useRef, type ReactNode } from "react";

const CLOSE_AT = 90;     // px verso il basso oltre i quali si chiude
const FAST = 0.4;        // px/ms: un colpo veloce basta anche se corto
const MS = 200;

/** Finestra dal basso. Si chiude tirandola giù con il dito (da qualsiasi punto) o toccando fuori. */
export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const veil = useRef<HTMLDivElement>(null), sheet = useRef<HTMLDivElement>(null);
  const close = useRef(onClose); close.current = onClose;

  useEffect(() => {
    const v = veil.current, s = sheet.current; if (!v || !s) return;
    let x = 0, y = 0, t = 0, dy = 0, speed = 0, lastY = 0, lastT = 0, state: "idle" | "wait" | "drag" | "closing" = "idle", timer = 0;
    const paint = (d: number, animate: boolean) => {
      s.style.transition = animate ? `transform ${MS}ms ease-out` : "none";
      v.style.transition = animate ? `background-color ${MS}ms ease-out` : "none";
      s.style.transform = d ? `translate3d(0, ${d}px, 0)` : "";
      v.style.backgroundColor = d ? `rgba(0, 0, 0, ${0.5 * Math.max(0, 1 - d / s.offsetHeight)})` : "";
    };
    const start = (e: TouchEvent) => {
      if (state === "closing") return;
      // Le zone da trascinare (riordino) non devono chiudere la finestra.
      if ((e.target as Element).closest("[data-nodrag]")) { state = "idle"; return; }
      const p = e.touches[0]; if (!p || e.touches.length > 1) { if (state === "drag") paint(0, true); state = "idle"; return; }
      x = p.clientX; y = p.clientY; t = Date.now(); dy = 0; speed = 0; lastY = y; lastT = t; state = "wait";
    };
    const move = (e: TouchEvent) => {
      const p = e.touches[0]; if (!p) return;
      const mx = p.clientX - x, my = p.clientY - y, now = Date.now();
      // Velocità del dito negli ultimi istanti: conta quella, non la media di tutto il gesto.
      if (now > lastT) { speed = 0.4 * speed + 0.6 * ((p.clientY - lastY) / (now - lastT)); lastY = p.clientY; lastT = now; }
      if (state === "wait") {
        // Dito fermo a lungo = selezione del testo o cursore: non si trascina.
        if (Date.now() - t > 400 && Math.abs(my) < 8) { state = "idle"; return; }
        if (Math.abs(mx) < 6 && Math.abs(my) < 6) return;
        if (my <= Math.abs(mx) || s.scrollTop > 0) { state = "idle"; return; }
        state = "drag"; y = p.clientY;
      }
      if (state !== "drag") return;
      if (e.cancelable) e.preventDefault();
      dy = Math.max(0, p.clientY - y);
      paint(dy, false);
    };
    const end = () => {
      if (state !== "drag") { if (state !== "closing") state = "idle"; return; }
      if (dy > CLOSE_AT || (dy > 16 && speed > FAST && Date.now() - lastT < 80)) {
        state = "closing";
        (document.activeElement as HTMLElement | null)?.blur?.();
        paint(s.offsetHeight, true);
        timer = window.setTimeout(() => close.current(), MS);
      } else { state = "idle"; paint(0, true); }
    };
    v.addEventListener("touchstart", start, { passive: true });
    v.addEventListener("touchmove", move, { passive: false });
    v.addEventListener("touchend", end); v.addEventListener("touchcancel", end);
    return () => { clearTimeout(timer); v.removeEventListener("touchstart", start); v.removeEventListener("touchmove", move); v.removeEventListener("touchend", end); v.removeEventListener("touchcancel", end); };
  }, []);

  return (
    <div ref={veil} className="sheet-veil" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={sheet} className="sheet" role="dialog" aria-label={label}>
        <span className="grab" />
        {children}
      </div>
    </div>
  );
}
