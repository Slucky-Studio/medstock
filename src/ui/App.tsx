import { useState } from "react";
import { usePwa } from "./usePwa.ts";
import { applyUpdate } from "./pwa.ts";
import { Home } from "./Home.tsx";
import { ScanTest } from "./ScanTest.tsx";

/** Navigazione a stato interno: l'URL non cambia mai (evita i problemi della fotocamera nelle PWA iOS). */
type Screen = "home" | "scan";

export function App() {
  const [screen, setScreen] = useState<Screen>("home");
  const pwa = usePwa();

  return (
    <div className="app">
      <header className="topbar">
        {screen !== "home" && <button className="back" onClick={() => setScreen("home")} aria-label="Indietro">‹</button>}
        <h1>{screen === "home" ? "MEDSTOCK" : "Prova scansione"}</h1>
      </header>

      {pwa.needRefresh && (
        <div className="banner update">
          <span>È disponibile una nuova versione.</span>
          <button onClick={applyUpdate}>Aggiorna</button>
        </div>
      )}

      <main className="content">
        {screen === "home" && <Home onOpenScan={() => setScreen("scan")} />}
        {screen === "scan" && <ScanTest />}
      </main>
    </div>
  );
}
