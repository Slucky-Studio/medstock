/**
 * Effetto di pressione su ogni tasto dell'app. Si usa una classe invece di :active perché su iPhone un tocco veloce
 * non lo mostrerebbe; durante lo scorrimento non parte.
 */
const TARGET = "button, .button, select";
const DELAY = 50, HOLD = 130;

export function initPress(): void {
  let el: HTMLElement | null = null, timer = 0, x = 0, y = 0;
  const cancel = () => { clearTimeout(timer); el?.classList.remove("pressed"); el = null; };
  document.addEventListener("pointerdown", (e) => {
    cancel();
    const t = (e.target as Element | null)?.closest<HTMLElement>(TARGET);
    if (!t || !e.isPrimary || (t as HTMLButtonElement).disabled) return;
    el = t; x = e.clientX; y = e.clientY;
    timer = window.setTimeout(() => t.classList.add("pressed"), DELAY);
  }, { passive: true });
  document.addEventListener("pointermove", (e) => { if (el && Math.hypot(e.clientX - x, e.clientY - y) > 10) cancel(); }, { passive: true });
  document.addEventListener("pointercancel", cancel, { passive: true });
  document.addEventListener("pointerup", () => {
    const t = el; if (!t) return;
    clearTimeout(timer); el = null;
    t.classList.add("pressed");
    window.setTimeout(() => t.classList.remove("pressed"), HOLD);
  }, { passive: true });
}
