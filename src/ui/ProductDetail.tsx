import { useEffect, useState } from "react";
import { getProduct } from "../storage/catalogRepo.ts";
import { listMovements, lotsById, productBalances, resetProduct } from "../storage/stockRepo.ts";
import type { MovementRow, LotRow } from "../storage/db.ts";
import type { MovementKind } from "./MovementForm.tsx";
import { lotLabel } from "./MovementForm.tsx";
import { MovementList } from "./MovementList.tsx";

type Data = Awaited<ReturnType<typeof getProduct>>;

type Bal = Awaited<ReturnType<typeof productBalances>>;

export function ProductDetail({ id, onMove }: { id: string; onMove: (kind: MovementKind) => void }) {
  const [data, setData] = useState<Data | undefined>(undefined);
  const [bal, setBal] = useState<Bal | null>(null);
  const [moves, setMoves] = useState<MovementRow[]>([]);
  const [lots, setLots] = useState<Map<string, LotRow>>(new Map());
  const [armed, setArmed] = useState(false);
  const reload = () => {
    void productBalances(id).then(setBal);
    void listMovements(id, 1000).then(setMoves);
  };
  const onReset = async () => {
    if (!armed) { setArmed(true); setTimeout(() => setArmed(false), 3000); return; }
    setArmed(false); await resetProduct(id); reload();
  };
  useEffect(() => {
    void getProduct(id).then(setData);
    void productBalances(id).then(setBal);
    void listMovements(id, 1000).then(setMoves);
    void lotsById().then(setLots);
  }, [id]);
  if (data === undefined) return <p className="muted">Caricamento…</p>;
  if (data === null) return <p>Prodotto non trovato.</p>;
  const { product: p, codes, packages } = data;

  return (
    <div className="stack">
      <section className="card">
        <h2 className="title">{p.name}</h2>
        {p.status === "archived" && <p className="banner warn">Prodotto archiviato: non è più nel catalogo Notion.</p>}
        <dl className="facts">
          {p.manufacturer && <><dt>Produttore</dt><dd>{p.manufacturer}</dd></>}
          {p.ref && <><dt>REF</dt><dd><code>{p.ref}</code></dd></>}
          {p.supplier && <><dt>Fornitore</dt><dd>{p.supplier}</dd></>}
          {p.categories.length > 0 && <><dt>Categorie</dt><dd>{p.categories.join(", ")}</dd></>}
          <dt>Si conta in</dt><dd>{p.unitLabel}</dd>
          {p.notes && <><dt>Note</dt><dd>{p.notes}</dd></>}
          <dt>ID interno</dt><dd className="muted">{p.id}</dd>
        </dl>
      </section>

      <section className="card">
        <h2>Giacenza</h2>
        {bal && !bal.hasMovements && <p className="nomatch">Non ancora contato: fai l'inventario iniziale.</p>}
        {bal && bal.hasMovements && <p className="stock-big">{bal.total} <span className="muted">{p.unitLabel}</span></p>}
        {bal && bal.lots.filter((l) => l.qty > 0).length > 0 && (
          <ul className="plain small">{bal.lots.filter((l) => l.qty > 0).map(({ lot, qty }) => <li key={lot.id}>{lotLabel(lot)}: <b>{qty}</b></li>)}</ul>
        )}
        {p.status === "active" && bal && (
          <div className="actions">
            {!bal.hasMovements
              ? <button className="primary" onClick={() => onMove("inventario")}>Inventario iniziale</button>
              : <>
                  <button className="primary" onClick={() => onMove("carico")}>Carica</button>
                  <button className="primary" onClick={() => onMove("scarico")} disabled={bal.total === 0}>Scarica</button>
                  <button onClick={() => onMove("rettifica")}>Correggi giacenza</button>
                </>}
          </div>
        )}
      </section>

      {(p.needPerWeek !== null || p.needPerMonth !== null) && (
        <section className="card">
          <h2>Fabbisogno indicativo</h2>
          <p>{p.needPerWeek ?? "–"} a settimana · {p.needPerMonth ?? "–"} al mese</p>
          <p className="muted small">Solo informativo: non influisce su giacenze e avvisi.</p>
        </section>
      )}

      {packages.length > 0 && (
        <section className="card">
          <h2>Confezioni senza codice</h2>
          <ul className="plain">{packages.map((m) => <li key={m.id}>{m.label} = <b>{m.units}</b> {p.unitLabel}</li>)}</ul>
        </section>
      )}

      {moves.length > 0 && (
        <section className="card"><h2>Storico ({moves.length})</h2><MovementList rows={moves} lots={lots} pageSize={10} />
          <button className="danger azzera" onClick={onReset}>{armed ? "Tocca di nuovo per azzerare" : "Azzera"}</button></section>
      )}

      <section className="card">
        <h2>Codici ({codes.length})</h2>
        {codes.length === 0 && <p className="muted">Nessun codice: si carica e scarica cercando il prodotto.</p>}
        <ul className="results">
          {codes.map((c) => (
            <li key={c.id}>
              <div><code className="res-text">{c.raw}</code>{c.verify === "da-riverificare" && <span className="badge-warn"> da riverificare</span>}{c.origin === "alias-aic-auto" && <span className="muted small"> (alias AIC)</span>}</div>
              <div className="muted small">{c.level} · una scansione = <b>{c.unitsPerScan}</b> {p.unitLabel}</div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
