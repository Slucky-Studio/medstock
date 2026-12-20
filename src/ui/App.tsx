import { useLayoutEffect, useRef, useState } from "react";
import { useEdgeSwipe } from "./useEdgeSwipe.ts";
import { usePwa } from "./usePwa.ts";
import { applyUpdate } from "./pwa.ts";
import { Home } from "./Home.tsx";
import { ScanTest } from "./ScanTest.tsx";
import { ScanFlow, type ScanMode, type ScanPrefill } from "./ScanFlow.tsx";
import { Products, type ProductsUi } from "./Products.tsx";
import { ProductDetail } from "./ProductDetail.tsx";
import { ImportCatalog } from "./ImportCatalog.tsx";
import { MovementForm, type MovementKind } from "./MovementForm.tsx";
import { History } from "./History.tsx";
import { Settings } from "./Settings.tsx";
import { MinStockList } from "./MinStockList.tsx";
import { Background } from "./Background.tsx";
import { Icon } from "./Icons.tsx";

/** Navigazione a stato interno: l'URL non cambia mai (evita i problemi della fotocamera nelle PWA iOS). */
export type Screen =
  | { name: "home" } | { name: "scan" } | { name: "products"; filter?: string } | { name: "import" }
  | { name: "history" } | { name: "settings" } | { name: "minstock" }
  | { name: "scanflow"; mode: ScanMode }
  | { name: "pick"; kind: "carico" | "scarico"; gs1?: { lot: string | null; expiry: string | null } | null }
  | { name: "product"; id: string; from: Screen }
  | { name: "move"; id: string; kind: MovementKind; from: Screen; prefill?: ScanPrefill };

const TITLES: Record<Screen["name"], string> = {
  home: "", scan: "Prova scansione", scanflow: "", products: "Prodotti", import: "Importa catalogo", product: "", history: "Storico",
  move: "", settings: "Impostazioni", minstock: "Scorte minime", pick: "",
};

export function App() {
  const [stack, setStack] = useState<Screen[]>([{ name: "home" }]);
  const screen = stack[stack.length - 1]!;
  const pwa = usePwa();
  // Per ogni livello della pila: posizione di scorrimento e stato della schermata (ricerca, filtro).
  const scrollAt = useRef<number[]>([]);
  const uiAt = useRef<Record<number, unknown>>({});
  const restoreTo = useRef<number | null>(null);
  const depth = stack.length - 1;

  const go = (s: Screen) => {
    scrollAt.current[depth] = window.scrollY;
    const nextDepth = s.name === "home" ? 0 : depth + 1;
    for (const k of Object.keys(uiAt.current)) if (Number(k) >= nextDepth) delete uiAt.current[Number(k)];
    setStack((st) => (s.name === "home" ? [s] : [...st, s]));
    restoreTo.current = 0;
  };
  const back = () => {
    if (stack.length <= 1) return;
    delete uiAt.current[depth];
    restoreTo.current = scrollAt.current[depth - 1] ?? 0;
    setStack((st) => (st.length > 1 ? st.slice(0, -1) : st));
  };
  const replace = (s: Screen) => { delete uiAt.current[depth]; setStack((st) => [...st.slice(0, -1), s]); restoreTo.current = 0; };

  // Dopo il cambio di schermata riporta lo scorrimento dov'era (aspetta che il contenuto sia caricato).
  useLayoutEffect(() => {
    const y = restoreTo.current;
    if (y === null) return;
    restoreTo.current = null;
    window.scrollTo(0, y);
    if (y === 0) return;
    // Su iPhone, dopo il gesto dal bordo, lo scorrimento "per inerzia" della pagina precedente può
    // continuare e riportare in cima: per circa mezzo secondo si reimposta la posizione a ogni fotogramma.
    let frames = 0, raf = 0, stop = false;
    const cancel = () => { stop = true; };
    window.addEventListener("touchstart", cancel, { once: true, passive: true });
    window.addEventListener("wheel", cancel, { once: true, passive: true });
    const tick = () => {
      if (stop) return;
      frames++;
      if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
      if (frames < 36 || (Math.abs(window.scrollY - y) > 1 && frames < 120)) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { stop = true; cancelAnimationFrame(raf); window.removeEventListener("touchstart", cancel); window.removeEventListener("wheel", cancel); };
  }, [stack]);
  const uiFor = <T,>() => ({ initial: uiAt.current[depth] as T | undefined, onUi: (v: T) => { uiAt.current[depth] = v; } });
  const pageRef = useRef<HTMLDivElement>(null);
  useEdgeSwipe(pageRef, stack.length > 1, back);
  const title = screen.name === "pick" ? (screen.kind === "carico" ? "Carica" : "Scarica")
    : screen.name === "scanflow" ? (screen.mode === "carico" ? "Carica" : screen.mode === "scarico" ? "Scarica" : "Scansiona")
    : TITLES[screen.name];

  return (
    <>
      <Background />
      <div className="app" ref={pageRef}>
        {screen.name !== "home" && (
          <header className="topbar">
            <button className="round-btn" onClick={back} aria-label="Indietro"><Icon name="back" size={20} stroke={2} /></button>
            {title && <h1>{title}</h1>}
          </header>
        )}
        {screen.name === "home" && <div style={{ height: "calc(env(safe-area-inset-top) + 18px)" }} />}

        {pwa.needRefresh && (
          <div className="banner update"><span>È disponibile una nuova versione.</span><button onClick={applyUpdate}>Aggiorna</button></div>
        )}

        <main className="content">
          {screen.name === "home" && <Home go={go} />}
          {screen.name === "scan" && <ScanTest onOpenProduct={(id) => go({ name: "product", id, from: screen })} />}
          {screen.name === "products" && <Products {...uiFor<ProductsUi>()} initial={(uiAt.current[depth] as ProductsUi | undefined) ?? (screen.filter ? { q: "", filter: screen.filter } : undefined)} onOpen={(id) => go({ name: "product", id, from: screen })} />}
          {screen.name === "scanflow" && <ScanFlow key={screen.mode} mode={screen.mode}
            onOpenProduct={(id) => replace({ name: "product", id, from: { name: "home" } })}
            onContinue={(id, prefill) => replace({ name: "move", id, kind: screen.mode === "scarico" ? "scarico" : "carico", from: { name: "home" }, prefill })}
            onPickList={(gs1) => screen.mode === "cerca" ? replace({ name: "products" }) : replace({ name: "pick", kind: screen.mode, gs1 })} />}
          {screen.name === "pick" && <Products {...uiFor<ProductsUi>()} pickFor={screen.kind} onOpen={(id) => replace({ name: "move", id, kind: screen.kind, from: { name: "home" },
            prefill: screen.gs1 ? { scans: [], lot: screen.gs1.lot, expiry: screen.gs1.expiry } : undefined })} />}
          {screen.name === "product" && <ProductDetail key={screen.id} id={screen.id} onMove={(kind) => go({ name: "move", id: screen.id, kind, from: screen })} />}
          {screen.name === "move" && <MovementForm key={screen.id + screen.kind} productId={screen.id} kind={screen.kind} prefill={screen.prefill} onDone={back} />}
          {screen.name === "history" && <History />}
          {screen.name === "settings" && <Settings go={go} />}
          {screen.name === "minstock" && <MinStockList />}
          {screen.name === "import" && <ImportCatalog onDone={() => replace({ name: "products" })} />}
        </main>
      </div>
    </>
  );
}
