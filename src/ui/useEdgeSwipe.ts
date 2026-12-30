import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";

const EDGE = 28;          // px dal bordo sinistro in cui deve iniziare il gesto
const COMMIT = 0.33;      // frazione di larghezza oltre la quale si torna indietro
const FAST = 0.5;         // px/ms: un colpo veloce basta anche se corto
const PARALLAX = 0.3;     // la pagina sotto parte spostata a sinistra del 30%, come su iPhone
const MS = 220;
const COVER_MS = 450;     // quanto resta la copia sopra la pagina vera, mentre l'iPhone la ridisegna

/** Copia dello sfondo decorativo, con l'animazione allo stesso punto. */
function cloneBackground() {
  const bg = document.querySelector<HTMLElement>("body .app-bg:not(.thumb .app-bg)");
  if (!bg) return null;
  return { node: bg.cloneNode(true) as HTMLElement, sync: (node: HTMLElement) => {
    const to = node.getAnimations?.({ subtree: true }) ?? [];
    (bg.getAnimations?.({ subtree: true }) ?? []).forEach((a, i) => { if (to[i]) to[i].currentTime = a.currentTime; });
  } };
}

/**
 * Copia opaca di una pagina (sfondo compreso), ferma alla posizione di scorrimento indicata.
 * Serve perché, quando una pagina "fissa" torna normale, l'iPhone la ridisegna a pezzi: per 3-4 fotogrammi
 * si vedeva mezza schermata vuota. La copia resta sopra finché quella vera non è pronta.
 */
function makeCover(el: HTMLElement, scroll: number) {
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true"); box.dataset.cover = "1";
  Object.assign(box.style, { position: "fixed", inset: "0", zIndex: "1", overflow: "hidden", pointerEvents: "none", background: "var(--bg)" });
  const page = el.cloneNode(true) as HTMLElement;
  for (const x of page.querySelectorAll("[data-swipe-bg]")) x.remove();
  page.hidden = false;
  // Senza nome: due gruppi di scelte uguali nella stessa pagina si toglierebbero la spunta a vicenda.
  for (const x of page.querySelectorAll("input[name]")) x.removeAttribute("name");
  page.removeAttribute("style");
  Object.assign(page.style, { position: "absolute", left: "0", right: "0", top: `${-scroll}px`, transform: "translateX(0)" });
  // La copia non porta con sé i testi scritti né gli scorrimenti laterali (filtri): si riportano a mano.
  const wasHidden = el.hidden && !el.dataset.peek;
  if (wasHidden) { el.dataset.peek = "1"; Object.assign(el.style, { position: "fixed", left: "0", right: "0", visibility: "hidden" }); }
  const src = [...el.querySelectorAll<HTMLElement>("*")].filter((x) => !x.closest("[data-swipe-bg]")), dst = [...page.querySelectorAll<HTMLElement>("*")];
  const side: [HTMLElement, number, number][] = [];
  src.forEach((a, i) => {
    const b = dst[i]; if (!b) return;
    if ((a instanceof HTMLInputElement && b instanceof HTMLInputElement && a.type !== "file") || (a instanceof HTMLTextAreaElement && b instanceof HTMLTextAreaElement) || (a instanceof HTMLSelectElement && b instanceof HTMLSelectElement)) b.value = a.value;
    if (a.scrollLeft || a.scrollTop) side.push([b, a.scrollLeft, a.scrollTop]);
  });
  if (wasHidden) { delete el.dataset.peek; for (const k of ["position", "left", "right", "visibility"] as const) el.style[k] = ""; }
  const bg = cloneBackground();
  if (bg) box.append(bg.node);
  box.append(page);
  document.body.append(box);
  bg?.sync(bg.node);
  for (const [b, x, y] of side) { b.scrollLeft = x; b.scrollTop = y; }
  return { box, page };
}

/** Porta la copia sopra tutto e la toglie appena la pagina vera è pronta (o se si tocca lo schermo). */
function holdCover(box: HTMLElement) {
  box.style.zIndex = "10";
  const off = () => { window.clearTimeout(t); window.removeEventListener("touchstart", off, true); box.remove(); };
  const t = window.setTimeout(off, COVER_MS);
  window.addEventListener("touchstart", off, { capture: true, passive: true });
}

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
    let topEl: HTMLElement | null = null, cover: { box: HTMLElement; page: HTMLElement } | null = null, topBg: HTMLElement | null = null;

    const pinned: HTMLElement[] = [];
    let unlock = 0;

    const paint = (x: number, animate: boolean) => {
      const w = window.innerWidth;
      const tr = animate ? `transform ${MS}ms ease-out` : "none";
      if (topEl) { topEl.style.transition = tr; topEl.style.transform = `translateX(${x}px)`; }
      if (cover) { cover.page.style.transition = tr; cover.page.style.transform = `translateX(${-w * PARALLAX * (1 - x / w)}px)`; }
    };

    const begin = () => {
      topEl = r.current.top();
      const underEl = r.current.under();
      // Sotto si mostra una copia della pagina precedente: quella vera resta nascosta fino alla fine.
      if (underEl) cover = makeCover(underEl, r.current.underScroll());
      if (topEl) {
        // Anche la pagina sopra resta ferma in verticale: se il dito sale o scende (o iOS scorre lo stesso) non deve ballare.
        const sticky = [...topEl.querySelectorAll<HTMLElement>("[data-sticky]")].map((el) => ({ el, y: el.getBoundingClientRect().top }));
        cancelAnimationFrame(unlock);
        document.body.style.minHeight = `${document.documentElement.scrollHeight}px`;
        Object.assign(topEl.style, { position: "fixed", top: `${-startScroll}px`, left: "0", right: "0", zIndex: "2", background: "var(--bg)", minHeight: "100vh", boxShadow: "-10px 0 24px rgba(0,0,0,.35)" });
        // I tasti agganciati al fondo dello schermo restano dove si vedevano.
        for (const { el, y } of sticky) { const dy = y - el.getBoundingClientRect().top; if (Math.abs(dy) > 0.5) { el.style.translate = `0 ${dy}px`; pinned.push(el); } }
      }
      if (topEl) {
        // La pagina che si trascina porta con sé lo sfondo, che altrimenti sparirebbe di colpo.
        const bg = cloneBackground();
        if (bg) {
          topBg = bg.node; topBg.dataset.swipeBg = "1";
          Object.assign(topBg.style, { position: "absolute", inset: "auto", left: "0", right: "0", top: `${startScroll}px`, height: `${window.innerHeight}px`, zIndex: "-1" });
          topEl.append(topBg); bg.sync(topBg);
        }
      }
    };

    const clear = () => {
      topBg?.remove(); topBg = null;
      cover?.box.remove(); cover = null;
      if (topEl) for (const k of ["position", "top", "left", "right", "transform", "transition", "zIndex", "pointerEvents", "display", "background", "boxShadow", "minHeight"] as const) topEl.style[k] = "";
      topEl = null;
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
        // Finita l'animazione la copia passa sopra tutto; sotto, senza che si veda, si cambia schermata e scorrimento.
        window.setTimeout(() => {
          const y = r.current.underScroll();
          if (cover) holdCover(cover.box);
          cover = null; topBg = null;
          document.body.style.minHeight = `${y + window.innerHeight}px`;
          flushSync(() => r.current.onBack());
          topEl = null;
          unlock = requestAnimationFrame(() => { unlock = requestAnimationFrame(release); });
        }, MS + 30);
      } else {
        paint(0, true);
        // Gesto annullato: stessa protezione per la pagina che torna al suo posto.
        const back = topEl ? makeCover(topEl, startScroll) : null;
        window.setTimeout(() => {
          if (!topEl) { back?.box.remove(); return; }
          if (back) holdCover(back.box);
          clear(); window.scrollTo(0, startScroll);
        }, MS);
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
