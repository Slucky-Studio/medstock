import { useEffect, useMemo, useState } from "react";
import { listProducts } from "../storage/catalogRepo.ts";
import { allTotals } from "../storage/stockRepo.ts";
import { db, type ProductRow } from "../storage/db.ts";
import { matchesQuery, searchText } from "../domain/index.ts";

interface Row { p: ProductRow; hay: string; total: number | undefined }

export function Products({ onOpen }: { onOpen: (id: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<string>("");

  useEffect(() => {
    void (async () => {
      const [products, codes, totals] = await Promise.all([listProducts(), db.codes.toArray(), allTotals()]);
      const codesBy = new Map<string, string[]>();
      for (const c of codes) codesBy.set(c.productId, [...(codesBy.get(c.productId) ?? []), c.raw]);
      setRows(products.map((p) => ({ p, total: totals.get(p.id), hay: searchText([
        p.name, ...p.searchAliases, p.manufacturer, p.supplier, ...p.categories, p.ref, p.notes, p.unitLabel, ...(codesBy.get(p.id) ?? []),
      ]) })));
    })();
  }, []);

  const filters = useMemo(() => {
    const cats = [...new Set((rows ?? []).flatMap((r) => r.p.categories))].sort();
    const sups = [...new Set((rows ?? []).map((r) => r.p.supplier).filter((s): s is string => !!s))].sort();
    return [...cats, ...sups];
  }, [rows]);

  const filtered = useMemo(() => (rows ?? []).filter(({ p, hay }) =>
    (!filter || p.categories.includes(filter) || p.supplier === filter) && matchesQuery(hay, q)), [rows, q, filter]);

  if (rows === null) return <p className="muted">Caricamento…</p>;
  if (!rows.length) return <p>Nessun prodotto: importa prima il catalogo.</p>;

  return (
    <div className="stack">
      <input className="text search" type="search" placeholder="Cerca: nome, fornitore, produttore, REF, codice…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="chips">
        <button className={`chip ${filter === "" ? "on" : ""}`} onClick={() => setFilter("")}>Tutti</button>
        {filters.map((f) => <button key={f} className={`chip ${filter === f ? "on" : ""}`} onClick={() => setFilter(filter === f ? "" : f)}>{f}</button>)}
      </div>
      <p className="muted small">{filtered.length} prodotti</p>
      <ul className="list">
        {filtered.map(({ p, total }) => (
          <li key={p.id}>
            <button className="list-item" onClick={() => onOpen(p.id)}>
              <span className="li-main">{p.name}</span>
              <span className={`li-right ${total === undefined ? "muted small" : "li-qty"}`}>{total === undefined ? "da contare" : `${total} ${p.unitLabel}`} ›</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
