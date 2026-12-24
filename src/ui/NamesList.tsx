import { useEffect, useState } from "react";
import { NAME_MAX } from "../domain/index.ts";
import { listProducts, renameProduct } from "../storage/catalogRepo.ts";
import type { ProductRow } from "../storage/db.ts";
import { Icon } from "./Icons.tsx";
import { Sheet } from "./Sheet.tsx";

/** Impostazioni → Nomi dei materiali. */
export function NamesList() {
  const [rows, setRows] = useState<ProductRow[] | null>(null);
  const [open, setOpen] = useState<ProductRow | null>(null);
  const load = () => void listProducts().then(setRows);
  useEffect(load, []);
  if (!rows) return <p className="muted">Caricamento…</p>;
  if (!rows.length) return <p className="muted">Non ci sono ancora materiali: importa il catalogo.</p>;
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>Tocca un materiale per cambiargli nome. Quantità, lotti e storico non cambiano.</p>
      {rows.map((p) => (
        <button key={p.id} className="list-row card" onClick={() => setOpen(p)} style={{ minHeight: 60 }}>
          <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2, textAlign: "left" }}><b style={{ fontWeight: 500 }}>{p.name}</b>
            {p.catalogName && <span className="muted small">nel catalogo: {p.catalogName}</span>}</span>
          <span className="muted"><Icon name="matita" size={17} /></span>
        </button>
      ))}
      {open && <NameSheet p={open} onClose={(changed) => { setOpen(null); if (changed) load(); }} />}
    </div>
  );
}

function NameSheet({ p, onClose }: { p: ProductRow; onClose: (changed: boolean) => void }) {
  const [text, setText] = useState(p.name);
  const [err, setErr] = useState<string | null>(null);
  const save = (name: string | null) => void renameProduct(p.id, name).then(() => onClose(true), (e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
  return (
    <Sheet label="Cambia nome" onClose={() => onClose(false)}>
      <div><h1 style={{ fontSize: 24, fontWeight: 700 }}>Cambia nome</h1>
        <span className="muted small">{p.catalogName ? `Nel catalogo: ${p.catalogName}` : "Medi e la ricerca riconosceranno anche il nome di prima."}</span></div>
      <input className="text" aria-label="Nome del materiale" maxLength={NAME_MAX} value={text} onChange={(e) => { setText(e.target.value); setErr(null); }}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); save(text); } }} />
      {err && <div className="banner warn">{err}</div>}
      <button className="primary big" disabled={!text.trim() || text.trim() === p.name} onClick={() => save(text)}>Salva</button>
      {p.catalogName && <button className="list-btn" onClick={() => save(null)}>Rimetti «{p.catalogName}»</button>}
    </Sheet>
  );
}
