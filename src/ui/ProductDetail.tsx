import { useEffect, useState } from "react";
import { getProduct } from "../storage/catalogRepo.ts";

type Data = Awaited<ReturnType<typeof getProduct>>;

export function ProductDetail({ id }: { id: string }) {
  const [data, setData] = useState<Data | undefined>(undefined);
  useEffect(() => { void getProduct(id).then(setData); }, [id]);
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
        <p className="muted">Arriverà nella prossima fase (inventario, carichi e scarichi).</p>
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
