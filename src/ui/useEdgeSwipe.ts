import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";

const EDGE = 28;          // px dal bordo sinistro in cui deve iniziare il gesto
const COMMIT = 0.33;      // frazione di larghezza oltre la quale si torna indietro
const FAST = 0.5;         // px/ms: un colpo veloce basta anche se corto
const PARALLAX = 0.3;     // la pagina sotto parte spostata a sinistra del 30%, come su iPhone
const MS = 220;

/**
 * Scorrendo dal bordo sinistro verso destra si torna alla schermata precedente (come nelle app iPhone).
 * Mentre si trascina, sotto si vede già la pagina precedente, ferma dove era stata lasciata.
 */
export function useEdgeSwipe(
  top: () => HTMLElement | null,
  under: () => HTMLElement | null,
  underScroll: () => number,
  enabled: boolean,
  onBack: () => void,
) {
  const r = useRef({ top, under, underScroll, onBack });
  r.current = { top, under, underScroll, onBack };

  useEffect(() => {
    if (!enabled) return;
    let startX = 0, startY = 0, startT = 0, dx = 0, active = false, decided = false, horizontal = false, startScroll = 0;
    let topEl: HTMLElement | null = null, underEl: HTMLElement | null = null;

    const pinned: HTMLElement[] = [];
    let unlock = 0;

    const paint = (x: number, animate: boolean) => {
      const w = window.innerWidth;
      const tr = animate ? `transform ${MS}ms ease-out` : "none";
      if (topEl) { topEl.style.transition = tr; topEl.style.transform = `translateX(${x}px)`; }
      if (underEl) { underEl.style.transition = tr; underEl.style.transform = `translateX(${-w * PARALLAX * (1 - x / w)}px)`; }
    };

    const begin = () => {
      topEl = r.current.top(); underEl = r.current.under();
      if (topEl) {
        // Anche la pagina sopra resta ferma in verticale: se il dito sale o scende (o iOS scorre lo stesso) non deve ballare.
        const sticky = [...topEl.querySelectorAll<HTMLElement>("[data-sticky]")].map((el) => ({ el, y: el.getBoundingClientRect().top }));
        cancelAnimationFrame(unlock);
        document.body.style.minHeight = `${document.documentElement.scrollHeight}px`;
        Object.assign(topEl.style, { position: "fixed", top: `${-startScroll}px`, left: "0", right: "0", zIndex: "2", background: "var(--bg)", minHeight: "100vh", boxShadow: "-10px 0 24px rgba(0,0,0,.35)" });
        // I tasti agganciati al fondo dello schermo restano dove si vedevano.
        for (const { el, y } of sticky) { const dy = y - el.getBoundingClientRect().top; if (Math.abs(dy) > 0.5) { el.style.translate = `0 ${dy}px`; pinned.push(el); } }
      }
      if (underEl) {
        // La pagina sotto è "fotografata" alla posizione di scorrimento in cui era stata lasciata.
        underEl.dataset.peek = "1";
        Object.assign(underEl.style, { position: "fixed", left: "0", right: "0", top: `${-r.current.underScroll()}px`, zIndex: "1", pointerEvents: "none" });
      }
    };

    const clear = () => {
      if (underEl) delete underEl.dataset.peek;
      for (const el of [topEl, underEl]) if (el) for (const k of ["position", "top", "left", "right", "transform", "transition", "zIndex", "pointerEvents", "display", "background", "boxShadow", "minHeight"] as const) el.style[k] = "";
      topEl = underEl = null;
      release();
    };
    const release = () => { for (const el of pinned.splice(0)) el.style.translate = ""; document.body.style.minHeight = ""; };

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
      // Va fermato già il primo movimento, altrimenti iOS comincia a scorrere la pagina e non si può più bloccare.
      if (!decided && Math.abs(mx) > Math.abs(my) && ev.cancelable) ev.preventDefault();
      if (!decided && (Math.abs(mx) > 8 || Math.abs(my) > 8)) {
        decided = true; horizontal = mx > 0 && Math.abs(mx) > Math.abs(my);
        if (!horizontal) { active = false; return; }
        begin();
      }
      if (!horizontal) return;
      if (ev.cancelable) ev.preventDefault();
      dx = Math.max(0, mx);
      paint(dx, false);
    };

    const onEnd = () => {
      if (!active || !horizontal) { active = false; return; }
      active = false;
      const w = window.innerWidth;
      const speed = dx / Math.max(1, Date.now() - startT);
      if (dx > w * COMMIT || (speed > FAST && dx > 40)) {
        paint(w, true);
        // Finita l'animazione, prima si sposta lo scorrimento mentre le due pagine sono ancora fisse (non si vede),
        // e solo dopo due fotogrammi si cambia schermata: su iPhone, fatto insieme, si vedeva un lampo.
        window.setTimeout(() => {
          const y = r.current.underScroll();
          document.body.style.minHeight = `${y + window.innerHeight}px`;
          window.scrollTo(0, y);
          unlock = requestAnimationFrame(() => { unlock = requestAnimationFrame(() => {
            flushSync(() => r.current.onBack());
            topEl = underEl = null;
            unlock = requestAnimationFrame(() => { unlock = requestAnimationFrame(release); });
          }); });
        }, MS + 30);
      } else {
        paint(0, true);
        window.setTimeout(() => { if (!topEl) return; clear(); window.scrollTo(0, startScroll); }, MS);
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
      clear();
    };
  }, [enabled]);
}
