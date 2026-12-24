/**
 * Nelle app della schermata Home l'iPhone a volte lascia un campo attivo senza aprire la tastiera, e un nuovo tocco non la apre
 * perché il campo risulta già attivo. Se succede, il tocco lo disattiva e lo riattiva: così la tastiera viene richiesta di nuovo.
 * Per lo stesso motivo l'app non attiva mai un campo da sola: lo fa sempre il tocco dell'utente.
 */
const FIELD = "textarea, input:not([type]), input[type=text], input[inputmode]";
const KEYBOARD_MIN = 120;

export function initKeyboard(): void {
  const vv = window.visualViewport;
  let tallest = vv?.height ?? 0, x = 0, y = 0, was: Element | null = null;
  vv?.addEventListener("resize", () => { tallest = Math.max(tallest, vv.height); });
  window.addEventListener("orientationchange", () => { tallest = 0; });
  const closed = () => !vv || vv.height > Math.max(tallest, vv.height) - KEYBOARD_MIN;
  document.addEventListener("touchstart", (e) => { const t = e.touches[0]; if (t) { x = t.clientX; y = t.clientY; } was = document.activeElement; }, { capture: true, passive: true });
  document.addEventListener("touchend", (e) => {
    const t = e.changedTouches[0], el = (e.target as Element | null)?.closest<HTMLInputElement | HTMLTextAreaElement>(FIELD);
    if (!t || !el || Math.hypot(t.clientX - x, t.clientY - y) > 10) return;
    // Solo se era già attivo prima del tocco e la tastiera non c'è.
    if (was === el && document.activeElement === el && closed()) { el.blur(); el.focus(); }
  }, { capture: true, passive: true });
}
