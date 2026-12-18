import { useState } from "react";
import { usePwa } from "./usePwa.ts";
import { applyUpdate } from "./pwa.ts";
import { Home } from "./Home.tsx";
import { ScanTest } from "./ScanTest.tsx";
import { Products } from "./Products.tsx";
import { ProductDetail } from "./ProductDetail.tsx";
import { ImportCatalog } from "./ImportCatalog.tsx";
import { MovementForm, type MovementKind } from "./MovementForm.tsx";
import { History } from "./History.tsx";
import { Settings } from "./Settings.tsx";

/** Navigazione a stato interno: l'URL non cambia mai (evita i problemi della fotocamera nelle PWA iOS). */
export type Screen =
  | { name: "home" } | { name: "scan" } | { name: "products" } | { name: "import" }
  | { name: "history" } | { name: "settings" }
  | { name: "product"; id: string; from: Screen }
  | { name: "move"; id: string; kind: MovementKind; from: Screen };

const TITLES: Record<Screen["name"], string> = {
  home: "MEDSTOCK", scan: "Prova scansione", products: "Prodotti", import: "Importa catalogo", product: "Prodotto", history: "Storico", move: "Movimento", settings: "Impostazioni",
};

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: "home" });
  const pwa = usePwa();
  const back = () => setScreen(screen.name === "product" || screen.name === "move" ? screen.from : { name: "home" });
  const go = (s: Screen) => { setScreen(s); window.scrollTo(0, 0); };

  return (
    <div className="app">
      <header className="topbar">
        {screen.name !== "home" && <button className="back" onClick={back} aria-label="Indietro">‹</button>}
        <h1>{TITLES[screen.name]}</h1>
      </header>

      {pwa.needRefresh && (
        <div className="banner update">
          <span>È disponibile una nuova versione.</span>
          <button onClick={applyUpdate}>Aggiorna</button>
        </div>
      )}

      <main className="content">
        {screen.name === "home" && <Home go={go} />}
        {screen.name === "scan" && <ScanTest onOpenProduct={(id) => go({ name: "product", id, from: screen })} />}
        {screen.name === "products" && <Products onOpen={(id) => go({ name: "product", id, from: screen })} />}
        {screen.name === "product" && <ProductDetail id={screen.id} onMove={(kind) => go({ name: "move", id: screen.id, kind, from: screen })} />}
        {screen.name === "move" && <MovementForm productId={screen.id} kind={screen.kind} onDone={() => go(screen.from)} />}
        {screen.name === "history" && <History />}
        {screen.name === "settings" && <Settings go={go} />}
        {screen.name === "import" && <ImportCatalog onDone={() => go({ name: "products" })} />}
      </main>
    </div>
  );
}
