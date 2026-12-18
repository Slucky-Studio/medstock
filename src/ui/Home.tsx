import { usePwa } from "./usePwa.ts";

const VERSION = "0.1.1 · fase 0–1";

export function Home({ onOpenScan }: { onOpenScan: () => void }) {
  const pwa = usePwa();
  return (
    <div className="stack">
      {!pwa.standalone && (
        <div className="banner warn">
          <strong>Apri MEDSTOCK dall'icona sulla schermata Home.</strong>
          <span>In Safari: tasto Condividi → "Aggiungi alla schermata Home". I dati salvati in Safari e quelli dell'icona sono separati.</span>
        </div>
      )}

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
        <p className="muted small">Versione {VERSION}</p>
      </section>

      <button className="primary big" onClick={onOpenScan}>Prova scansione codici</button>

      <section className="card">
        <h2>Cosa c'è in questa versione</h2>
        <p>Solo la base dell'app e la prova della fotocamera. Inventario, carichi e scarichi arriveranno nelle prossime fasi. Non vengono salvati dati.</p>
      </section>
    </div>
  );
}

function Row({ ok, label, neutral }: { ok: boolean; label: string; neutral?: boolean }) {
  return <li className={ok ? "ok" : neutral ? "neutral" : "ko"}>{label}</li>;
}
