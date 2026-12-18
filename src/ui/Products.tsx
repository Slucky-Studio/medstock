import { useEffect, useMemo, useState } from "react";
import { listProducts } from "../storage/catalogRepo.ts";
import type { ProductRow } from "../storage/db.ts";

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function Products({ onOpen }: { onOpen: (id: string) => void }) {
  const [rows, setRows] = useState<ProductRow[] | null>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("");
  useEffect(() => { void listProducts().then(setRows); }, []);

  const categories = useMemo(() => [...new Set((rows ?? []).flatMap((r) => r.categories))].sort(), [rows]);
  const filtered = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    return (rows ?? []).filter((r) => {
      if (cat && !r.categories.includes(cat)) return false;
      const hay = fold([r.name, ...r.searchAliases, r.manufacturer ?? "", r.ref ?? "", r.notes ?? ""].join(" "));
      return words.every((w) => hay.includes(w));
    });
  }, [rows, q, cat]);

  if (rows === null) return <p className="muted">Caricamento…</p>;
  if (!rows.length) return <p>Nessun prodotto: importa prima il catalogo.</p>;

  return (
    <div className="stack">
      <input className="text search" type="search" placeholder="Cerca per nome, produttore, REF…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="chips">
        <button className={`chip ${cat === "" ? "on" : ""}`} onClick={() => setCat("")}>Tutti</button>
        {categories.map((c) => <button key={c} className={`chip ${cat === c ? "on" : ""}`} onClick={() => setCat(c)}>{c}</button>)}
      </div>
      <p className="muted small">{filtered.length} prodotti</p>
      <ul className="list">
        {filtered.map((r) => (
          <li key={r.id}>
            <button className="list-item" onClick={() => onOpen(r.id)}>
              <span className="li-main">{r.name}</span>
              <span className="li-sub muted small">{[r.manufacturer, r.categories.join(", ")].filter(Boolean).join(" · ")}</span>
              <span className="li-right muted">›</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
