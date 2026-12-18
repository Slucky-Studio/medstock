/** Registrazione del service worker, aggiornamenti su conferma, stato di installazione e storage. */
import { registerSW } from "virtual:pwa-register";

export interface PwaState {
  /** true se l'app è avviata dall'icona sulla schermata Home. */
  standalone: boolean;
  /** Il service worker ha messo l'app in cache: funziona offline. */
  offlineReady: boolean;
  /** È disponibile una nuova versione: si applica solo su conferma. */
  needRefresh: boolean;
  /** Esito della richiesta di storage persistente (null = non supportata o non ancora nota). */
  persisted: boolean | null;
  online: boolean;
}

let state: PwaState = {
  standalone: isStandalone(),
  offlineReady: false,
  needRefresh: false,
  persisted: null,
  online: navigator.onLine,
};
const listeners = new Set<() => void>();
let updateSW: ((reload?: boolean) => Promise<void>) | undefined;

function set(patch: Partial<PwaState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
}

export function initPwa(): void {
  updateSW = registerSW({
    immediate: true,
    onNeedRefresh: () => set({ needRefresh: true }),
    onOfflineReady: () => set({ offlineReady: true }),
    onRegisteredSW: (_url, reg) => {
      if (reg?.active) set({ offlineReady: true });
      // Controlla aggiornamenti quando l'app torna in primo piano.
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") void reg?.update();
      });
    },
  });
  window.addEventListener("online", () => set({ online: true }));
  window.addEventListener("offline", () => set({ online: false }));
  void requestPersistence();
}

async function requestPersistence(): Promise<void> {
  try {
    if (!navigator.storage?.persist) return;
    const already = await navigator.storage.persisted();
    set({ persisted: already ? true : await navigator.storage.persist() });
  } catch {
    set({ persisted: null });
  }
}

export function applyUpdate(): void {
  void updateSW?.(true);
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getPwaState(): PwaState {
  return state;
}
