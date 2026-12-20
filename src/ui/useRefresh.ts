import { useEffect, useRef } from "react";

const EVENT = "medstock-refresh";

/** Chiede alle schermate rimaste aperte sotto di ricaricare i dati (es. dopo un carico, tornando indietro). */
export function requestRefresh() { window.dispatchEvent(new Event(EVENT)); }

/** Esegue `fn` quando una schermata torna in primo piano. */
export function useRefresh(fn: () => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const h = () => ref.current();
    window.addEventListener(EVENT, h);
    return () => window.removeEventListener(EVENT, h);
  }, []);
}
