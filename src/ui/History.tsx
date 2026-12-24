import { useRefresh } from "./useRefresh.ts";
import { useEffect, useMemo, useState } from "react";
import { listMovements, lotsById, resetOperationalData } from "../storage/stockRepo.ts";
import { undoKit, undoMovement } from "../storage/kitRepo.ts";
import { listProducts } from "../storage/catalogRepo.ts";
import type { LotRow, MovementRow, ProductRow } from "../storage/db.ts";
import { matchesQuery, searchText } from "../domain/index.ts";
import { MovementList } from "./MovementList.tsx";
import { Icon } from "./Icons.tsx";

type F = "tutti" | "carichi" | "scarichi" | "correzioni" | "mese";

export function History() {
  const [rows, setRows] = useState<MovementRow[] | null>(null);
  const [lots, setLots] = useState<Map<string, LotRow>>(new Map());
  const [products, setProducts] = useState<Map<string, ProductRow>>(new Map());
  const [f, setF] = useState<F>("tutti");
  const [q, setQ] = useState("");
  const [undoErr, setUndoErr] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [word, setWord] = useState("");
  const load = () => {
    void listMovements(undefined, 100000).then(setRows);
    void lotsById().then(setLots);
    void listProducts(true).then((p) => setProducts(new Map(p.map((x) => [x.id, x]))));
  };
  useEffect(load, []);
  useRefresh(load);
  const filtered = useMemo(() => {
    const monthAgo = Date.now() - 31 * 86_400_000;
    return (rows ?? []).filter((m) => {
      const okF = f === "tutti" || (f === "carichi" && (m.type === "CARICO" || m.type === "INIZIALE")) || (f === "scarichi" && m.type === "SCARICO")
        || (f === "correzioni" && m.type.startsWith("RETTIFICA")) || (f === "mese" && new Date(m.at).getTime() >= monthAgo);
      const p = products.get(m.productId);
      return okF && (!q || matchesQuery(searchText([p?.name, p?.catalogName, ...(p?.searchAliases ?? [])]), q));
    });
  }, [rows, f, q, products]);
  const undoneIds = useMemo(() => new Set((rows ?? []).map((m) => m.correctsMovementId).filter((x): x is string => !!x)), [rows]);
  const undoGroup = (id: string) => void undoKit(id).then(() => setUndoErr(null), (e: unknown) => setUndoErr(e instanceof Error ? e.message : String(e))).then(load);
  const undoOne = (id: string) => void undoMovement(id).then(() => setUndoErr(null), (e: unknown) => setUndoErr(e instanceof Error ? e.message : String(e))).then(load);
  if (!rows) return <p className="muted">Caricamento…</p>;
  const reset = async () => { await resetOperationalData(); setAsking(false); setWord(""); load(); };
  const chip = (id: F, label: string) => <button className={`chip ${f === id ? "on" : ""}`} onClick={() => setF(id)}>{label}</button>;

  return (
    <div className="stack">
      <label className="searchbox"><Icon name="cerca" size={20} stroke={2} /><input type="search" placeholder="Cerca prodotto" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <div className="chips">{chip("tutti", "Tutti")}{chip("carichi", "Carichi")}{chip("scarichi", "Scarichi")}{chip("correzioni", "Correzioni")}{chip("mese", "Ultimo mese")}</div>
      {undoErr && <div className="banner warn">{undoErr}</div>}
      {filtered.length > 0 && <p className="muted small" style={{ margin: 0 }}>Tocca un carico o uno scarico per annullarlo.</p>}
      <MovementList rows={filtered} lots={lots} products={products} pageSize={30} groupByDay undoneIds={undoneIds} onUndoGroup={undoGroup} onUndoOne={undoOne} />

      {!asking
        ? <button className="danger" onClick={() => setAsking(true)} disabled={!rows.length}>Azzera storico e giacenze</button>
        : <section className="card danger-box">
            <h2>Azzerare tutto?</h2>
            <p>Verranno cancellati <b>tutti i {rows.length} movimenti</b>, i lotti e le giacenze di tutti i prodotti. Il catalogo e le scorte minime restano. <b>Non si può annullare.</b></p>
            <p>Per confermare scrivi <b>AZZERA</b>:</p>
            <input className="text" value={word} onChange={(e) => setWord(e.target.value)} autoCapitalize="characters" />
            <div className="row" style={{ marginTop: 12 }}>
              <button onClick={() => { setAsking(false); setWord(""); }}>Annulla</button>
              <button className="danger solid" disabled={word.trim().toUpperCase() !== "AZZERA"} onClick={reset}>Azzera</button>
            </div>
          </section>}
    </div>
  );
}
