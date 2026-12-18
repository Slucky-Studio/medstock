import { useEffect, useState } from "react";
import { usePwa } from "./usePwa.ts";
import type { Screen } from "./App.tsx";
import { lastCatalogImport, listProducts } from "../storage/catalogRepo.ts";
import { allTotals } from "../storage/stockRepo.ts";

const VERSION = "0.3.1 · fase 4 (movimenti)";

export function Home({ go }: { go: (s: Screen) => void }) {
  const pwa = usePwa();
  const [count, setCount] = useState<number | null>(null);
  const [imported, setImported] = useState<string | null>(null);
  const [toCount, setToCount] = useState(0);
  useEffect(() => {
    void Promise.all([listProducts(), allTotals()]).then(([p, t]) => { setCount(p.length); setToCount(p.filter((x) => !t.has(x.id)).length); });
    void lastCatalogImport().then((i) => setImported(i ? new Date(i.at).toLocaleString("it-IT") : null));
  }, []);

  return (
    <div className="stack">
      {!pwa.standalone && (
        <div className="banner warn">
          <strong>Apri MEDSTOCK dall'icona sulla schermata Home.</strong>
          <span>In Safari: tasto Condividi → "Aggiungi alla schermata Home". I dati salvati in Safari e quelli dell'icona sono separati.</span>
        </div>
      )}

      <section className="card">
        <h2>Catalogo</h2>
        {count === 0 || count === null
          ? <p>Nessun prodotto. Importa il file del catalogo per iniziare.</p>
          : <p><b>{count}</b> prodotti attivi{toCount > 0 && <><br /><span className="nomatch">{toCount} ancora da contare (inventario iniziale)</span></>}{imported && <span className="muted small"><br />Ultimo import: {imported}</span>}</p>}
      </section>

      <button className="primary big" onClick={() => go({ name: "products" })} disabled={!count}>Prodotti</button>
      <div className="row">
        <button onClick={() => go({ name: "scan" })}>Scansiona</button>
        <button onClick={() => go({ name: "history" })}>Storico</button>
      </div>
      <button onClick={() => go({ name: "import" })}>Importa catalogo</button>

      <section className="card">
        <h2>Stato dell'app</h2>
        <ul className="status">
          <Row ok={pwa.standalone} label="Avviata dalla schermata Home" />
          <Row ok={pwa.offlineReady} label={pwa.offlineReady ? "Pronta per funzionare offline" : "Preparazione offline in corso…"} />
          <Row ok={pwa.online} neutral label={pwa.online ? "Connessione presente" : "Offline"} />
          <Row ok={pwa.persisted === true} neutral={pwa.persisted === null} label={
            pwa.persisted === true ? "Archivio protetto dalla pulizia automatica" :
            pwa.persisted === false ? "Archivio non protetto: i backup saranno importanti" : "Protezione archivio: non disponibile"} />
        </ul>
        <p className="muted small">Versione {VERSION}. Il backup arriverà nella prossima fase: fino ad allora considera i dati di prova.</p>
      </section>
    </div>
  );
}

function Row({ ok, label, neutral }: { ok: boolean; label: string; neutral?: boolean }) {
  return <li className={ok ? "ok" : neutral ? "neutral" : "ko"}>{label}</li>;
}
