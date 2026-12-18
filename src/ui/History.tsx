import { useEffect, useState } from "react";
import { listMovements, lotsById, resetOperationalData } from "../storage/stockRepo.ts";
import { listProducts } from "../storage/catalogRepo.ts";
import type { LotRow, MovementRow, ProductRow } from "../storage/db.ts";
import { MovementList } from "./MovementList.tsx";

export function History() {
  const [rows, setRows] = useState<MovementRow[] | null>(null);
  const [lots, setLots] = useState<Map<string, LotRow>>(new Map());
  const [products, setProducts] = useState<Map<string, ProductRow>>(new Map());
  const [asking, setAsking] = useState(false);
  const [word, setWord] = useState("");
  const load = () => {
    void listMovements(undefined, 100000).then(setRows);
    void lotsById().then(setLots);
    void listProducts(true).then((p) => setProducts(new Map(p.map((x) => [x.id, x]))));
  };
  useEffect(load, []);
  if (!rows) return <p className="muted">Caricamento…</p>;

  const reset = async () => { await resetOperationalData(); setAsking(false); setWord(""); load(); };

  return (
    <div className="stack">
      <section className="card"><h2>Movimenti ({rows.length})</h2><MovementList rows={rows} lots={lots} products={products} pageSize={30} /></section>

      {!asking
        ? <button className="danger" onClick={() => setAsking(true)} disabled={!rows.length}>Azzera storico e giacenze</button>
        : <section className="card danger-box">
            <h2>Azzerare tutto?</h2>
            <p>Verranno cancellati <b>tutti i {rows.length} movimenti</b>, i lotti e le giacenze di tutti i prodotti. Il catalogo resta. <b>Non si può annullare.</b></p>
            <p>Per confermare scrivi <b>AZZERA</b>:</p>
            <input className="text" value={word} onChange={(e) => setWord(e.target.value)} autoCapitalize="characters" />
            <div className="row">
              <button onClick={() => { setAsking(false); setWord(""); }}>Annulla</button>
              <button className="danger" disabled={word.trim().toUpperCase() !== "AZZERA"} onClick={reset}>Azzera</button>
            </div>
          </section>}
    </div>
  );
}
