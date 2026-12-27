import { useEffect, useMemo, useState } from "react";
import { db } from "../storage/db.ts";
import { applyOrder, matchesQuery, passesOff, searchText } from "../domain/index.ts";
import { getSettings, saveSettings } from "../storage/settingsRepo.ts";
import { ReorderChips } from "./ReorderChips.tsx";
import { Icon } from "./Icons.tsx";
import { Ring } from "./Ring.tsx";
import { Sheet } from "./Sheet.tsx";
import { LEVEL_LABEL, useInventory, type InvRow } from "./useInventory.ts";

/** Elenco a mattonelle. In modalità "pick" serve a scegliere il prodotto per un carico/scarico. */
/** `off`: fornitori e categorie spenti nel filtro avanzato. */
export interface ProductsUi { q: string; filter: string; off?: string[] }

export function Products({ onOpen, pickFor, initial, onUi }: {
  onOpen: (id: string) => void; pickFor?: "carico" | "scarico";
  /** Ricerca e filtro da ripristinare tornando indietro. */
  initial?: ProductsUi; onUi?: (ui: ProductsUi) => void;
}) {
  const rows = useInventory();
  const [codes, setCodes] = useState<Map<string, string[]>>(new Map());
  const [q, setQ] = useState(initial?.q ?? "");
  const [filter, setFilter] = useState<string>(initial?.filter ?? "");
  const [off, setOff] = useState<string[]>(initial?.off ?? []);
  const [advanced, setAdvanced] = useState(false);
  useEffect(() => { onUi?.({ q, filter, off }); }, [q, filter, off]); // eslint-disable-line react-hooks/exhaustive-deps
  const [chipOrder, setChipOrder] = useState<string[]>([]);
  useEffect(() => { void getSettings().then((st) => setChipOrder(st.chipOrder)); }, []);
  useEffect(() => {
    void db.codes.toArray().then((cs) => {
      const m = new Map<string, string[]>();
      for (const c of cs) m.set(c.productId, [...(m.get(c.productId) ?? []), c.raw]);
      setCodes(m);
    });
  }, []);

  const hay = useMemo(() => new Map((rows ?? []).map(({ p }) => [p.id, searchText([
    p.name, p.catalogName, ...p.searchAliases, p.manufacturer, p.supplier, ...p.categories, p.ref, p.notes, p.unitLabel, ...(codes.get(p.id) ?? []),
  ])])), [rows, codes]);

  const filters = useMemo(() => {
    const cats = [...new Set((rows ?? []).flatMap((r) => r.p.categories))].sort();
    const sups = [...new Set((rows ?? []).map((r) => r.p.supplier).filter((s): s is string => !!s))].sort();
    const any = (fn: (r: InvRow) => boolean) => (rows ?? []).some(fn);
    // "In calo" e "In scadenza" compaiono solo quando c'è qualcosa (o se sono il filtro attivo).
    const status = ["Da ordinare", ...(any((r) => r.level === "calo") || filter === "In calo" ? ["In calo"] : []),
      ...(any((r) => r.expiring > 0) || filter === "In scadenza" ? ["In scadenza"] : []), "Da contare"];
    return applyOrder([...status, ...cats, ...sups], chipOrder.map((c) => c === "Da riordinare" ? "Da ordinare" : c));
  }, [rows, chipOrder, filter]);

  const groups = useMemo(() => [
    ["Fornitore", [...new Set((rows ?? []).map((r) => r.p.supplier).filter((s): s is string => !!s))].sort()],
    ["Categoria", [...new Set((rows ?? []).flatMap((r) => r.p.categories))].sort()],
  ] as const, [rows]);

  const filtered = useMemo(() => (rows ?? []).filter((r) => {
    if (pickFor === "scarico" && !(r.total && r.total > 0)) return false;
    const f = filter;
    const okF = !f || (f === "Da ordinare" ? r.level === "riordinare" : f === "In calo" ? r.level === "calo"
      : f === "In scadenza" ? r.expiring > 0 : f === "Da contare" ? r.level === "da-contare"
      : r.p.categories.includes(f) || r.p.supplier === f);
    return okF && passesOff(r.p.supplier, r.p.categories, off) && matchesQuery(hay.get(r.p.id) ?? "", q);
  }), [rows, q, filter, off, hay, pickFor]);

  if (rows === null) return <p className="muted">Caricamento…</p>;
  if (!rows.length) return <p>Nessun materiale: importa prima il catalogo.</p>;

  return (
    <div className="stack">
      {pickFor && <p className="muted" style={{ margin: 0 }}>Scegli il materiale da {pickFor === "carico" ? "caricare" : "scaricare"}{pickFor === "scarico" ? " (solo quelli presenti nell'armadio)" : ""}.</p>}
      <label className="searchbox"><Icon name="cerca" size={20} stroke={2} />
        <input type="search" placeholder="Cerca nome, REF…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="button" className={`adv-btn${off.length ? " on" : ""}`} aria-label={off.length ? "Filtro avanzato attivo" : "Filtro avanzato"}
          onClick={(e) => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur?.(); setAdvanced(true); }}><Icon name="filtro" size={20} stroke={2} /></button></label>
      <ReorderChips items={filters} active={filter} onPick={setFilter}
        onReorder={(o) => { setChipOrder(o); void saveSettings({ chipOrder: o }); }} />
      <div className="tiles">
        {filtered.map((r) => (
          <button key={r.p.id} className={`tile lv-${r.level}`} onClick={() => onOpen(r.p.id)}>
            <div className="tile-top"><Icon name={r.p.icon ?? "scatola"} /><Ring value={r.total === undefined ? "—" : String(r.total)} fill={r.fill} /></div>
            <span className="tile-name">{r.p.name}</span>
            <span className="tile-state">{r.expiring > 0 && r.level !== "riordinare" ? "lotto in scadenza" : LEVEL_LABEL[r.level]}</span>
          </button>
        ))}
      </div>
      {advanced && <Sheet label="Filtro avanzato" onClose={() => setAdvanced(false)}>
        <h2>Cosa vuoi vedere?</h2>
        <p className="muted small" style={{ margin: 0 }}>Tocca per togliere quello che non ti serve.</p>
        {groups.map(([title, items]) => <div key={title} className="adv-group">
          <span className="muted small">{title}</span>
          <div className="adv-chips">{items.map((it) => { const on = !off.includes(it); return (
            <button key={it} className={`chip${on ? " on" : ""}`} aria-pressed={on} onClick={() => setOff(on ? [...off, it] : off.filter((x) => x !== it))}>{on ? "✓ " : ""}{it}</button>
          ); })}</div>
        </div>)}
        <button className="primary big" onClick={() => setAdvanced(false)}>Mostra {filtered.length} {filtered.length === 1 ? "materiale" : "materiali"}</button>
        {off.length > 0 && <button className="link" onClick={() => setOff([])}>Rimetti tutti</button>}
      </Sheet>}
      {filtered.length === 0 && <p className="muted">Nessun materiale trovato.</p>}
    </div>
  );
}
