import { useRef, useState } from "react";
import { useEdgeSwipe } from "./useEdgeSwipe.ts";
import { usePwa } from "./usePwa.ts";
import { applyUpdate } from "./pwa.ts";
import { Home } from "./Home.tsx";
import { ScanTest } from "./ScanTest.tsx";
import { ScanFlow, type ScanMode, type ScanPrefill } from "./ScanFlow.tsx";
import { Products } from "./Products.tsx";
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
  | { name: "home" } | { name: "scan" } | { name: "products" } | { name: "import" }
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
  const go = (s: Screen) => { setStack((st) => (s.name === "home" ? [s] : [...st, s])); window.scrollTo(0, 0); };
  const back = () => { setStack((st) => (st.length > 1 ? st.slice(0, -1) : st)); window.scrollTo(0, 0); };
  const replace = (s: Screen) => { setStack((st) => [...st.slice(0, -1), s]); window.scrollTo(0, 0); };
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
          {screen.name === "products" && <Products onOpen={(id) => go({ name: "product", id, from: screen })} />}
          {screen.name === "scanflow" && <ScanFlow key={screen.mode} mode={screen.mode}
            onOpenProduct={(id) => replace({ name: "product", id, from: { name: "home" } })}
            onContinue={(id, prefill) => replace({ name: "move", id, kind: screen.mode === "scarico" ? "scarico" : "carico", from: { name: "home" }, prefill })}
            onPickList={(gs1) => screen.mode === "cerca" ? replace({ name: "products" }) : replace({ name: "pick", kind: screen.mode, gs1 })} />}
          {screen.name === "pick" && <Products pickFor={screen.kind} onOpen={(id) => replace({ name: "move", id, kind: screen.kind, from: { name: "home" },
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
