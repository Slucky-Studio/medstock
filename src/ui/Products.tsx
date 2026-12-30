import { useWarnDays } from "./Autonomy.tsx";
import { autonomyTone, lasts } from "../domain/index.ts";
import { useEffect, useMemo, useState } from "react";
import { db } from "../storage/db.ts";
import { applyOrder, compareList, isExpired, matchesQuery, NO_FILTER, passesList, passesOff, searchText, type ListFilter } from "../domain/index.ts";
import { getSettings, saveSettings } from "../storage/settingsRepo.ts";
import { ReorderChips } from "./ReorderChips.tsx";
import { Icon } from "./Icons.tsx";
import { Ring } from "./Ring.tsx";
import { Sheet } from "./Sheet.tsx";
import { LEVEL_LABEL, useInventory, type InvRow } from "./useInventory.ts";

/** Elenco a mattonelle. In modalità "pick" serve a scegliere il prodotto per un carico/scarico. */
/** `off`: fornitori e categorie spenti nel filtro avanzato. */
/** Scorciatoie che si possono aggiungere con "+". */
const EXTRA: Record<string, ListFilter> = {
  "Finiti": { ...NO_FILTER, only: ["finiti"] }, "Senza scorta minima": { ...NO_FILTER, only: ["senza-minima"] }, "Senza codice": { ...NO_FILTER, only: ["senza-codice"] },
  "Scadono in 1 mese": { ...NO_FILTER, months: 1 }, "Scadono in 3 mesi": { ...NO_FILTER, months: 3 }, "Scadono in 6 mesi": { ...NO_FILTER, months: 6 },
};

export interface ProductsUi { q: string; filter: string; off?: string[]; list?: ListFilter }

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
  const [list, setList] = useState<ListFilter>(initial?.list ?? NO_FILTER);
  const today = new Date().toISOString().slice(0, 10);
  const [advanced, setAdvanced] = useState(false);
  useEffect(() => { onUi?.({ q, filter, off, list }); }, [q, filter, off, list]); // eslint-disable-line react-hooks/exhaustive-deps
  const [chipOrder, setChipOrder] = useState<string[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [extra, setExtra] = useState<string[]>([]);
  const [editChips, setEditChips] = useState(false);
  useEffect(() => { void getSettings().then((st) => { setChipOrder(st.chipOrder); setHidden(st.chipHidden ?? []); setExtra(st.chipExtra ?? []); }); }, []);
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
      ...(any((r) => r.expired > 0) || filter === "Scaduti" ? ["Scaduti"] : []),
      ...(any((r) => r.expiring > 0) || filter === "In scadenza" ? ["In scadenza"] : []), "Da contare"];
    const shown = [...[...status, ...cats, ...sups].filter((c) => !hidden.includes(c)), ...extra.filter((c) => c in EXTRA)];
    return applyOrder(shown, chipOrder.map((c) => c === "Da riordinare" ? "Da ordinare" : c));
  }, [rows, chipOrder, filter, hidden, extra]);

  /** Tutte le scorciatoie possibili, per la finestra del "+". */
  const choices = useMemo(() => ["Da ordinare", "In calo", "Scaduti", "In scadenza", "Da contare",
    ...new Set((rows ?? []).flatMap((r) => r.p.categories)), ...new Set((rows ?? []).map((r) => r.p.supplier).filter((s): s is string => !!s)), ...Object.keys(EXTRA)], [rows]);
  const isOn = (c: string) => c in EXTRA ? extra.includes(c) : !hidden.includes(c);
  const toggleChip = (c: string) => {
    if (isOn(c) && filter === c) setFilter("");
    const flip = (l: string[]) => l.includes(c) ? l.filter((x) => x !== c) : [...l, c];
    if (c in EXTRA) { const next = flip(extra); setExtra(next); void saveSettings({ chipExtra: next }); }
    else { const next = flip(hidden); setHidden(next); void saveSettings({ chipHidden: next }); }
  };

  const groups = useMemo(() => [
    ["Fornitore", [...new Set((rows ?? []).map((r) => r.p.supplier).filter((s): s is string => !!s))].sort()],
    ["Categoria", [...new Set((rows ?? []).flatMap((r) => r.p.categories))].sort()],
  ] as const, [rows]);

  const asRow = (r: InvRow) => ({ name: r.p.name, total: r.total, min: r.min, hasCode: codes.has(r.p.id), expiry: r.expiry, level: r.level });
  const filtered = useMemo(() => (rows ?? []).filter((r) => {
    if (pickFor === "scarico" && !(r.total && r.total > 0)) return false;
    const f = filter;
    const extraF = EXTRA[f];
    const okF = !f || (extraF ? passesList(asRow(r), extraF, today) : f === "Da ordinare" ? r.level === "riordinare" : f === "In calo" ? r.level === "calo"
      : f === "Scaduti" ? r.expired > 0 : f === "In scadenza" ? r.expiring > 0 : f === "Da contare" ? r.level === "da-contare"
      : r.p.categories.includes(f) || r.p.supplier === f);
    return okF && passesList(asRow(r), list, today) && passesOff(r.p.supplier, r.p.categories, off) && matchesQuery(hay.get(r.p.id) ?? "", q);
  }).sort((a, b) => compareList(asRow(a), asRow(b), list.sort)), [rows, q, filter, off, list, codes, today, hay, pickFor]); // eslint-disable-line react-hooks/exhaustive-deps
  const active = off.length + list.only.length + (list.months ? 1 : 0) + (list.sort ? 1 : 0);

  const warnDays = useWarnDays();

  if (rows === null) return <p className="muted">Caricamento…</p>;
  if (!rows.length) return <p>Nessun materiale: importa prima il catalogo.</p>;

  return (
    <div className="stack">
      {pickFor && <p className="muted" style={{ margin: 0 }}>Scegli il materiale da {pickFor === "carico" ? "caricare" : "scaricare"}{pickFor === "scarico" ? " (solo quelli presenti nell'armadio)" : ""}.</p>}
      <label className="searchbox"><Icon name="cerca" size={20} stroke={2} />
        <input type="search" placeholder="Cerca nome, REF…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="button" className={`adv-btn${active ? " on" : ""}`} aria-label={active ? "Filtro avanzato attivo" : "Filtro avanzato"}
          onClick={(e) => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur?.(); setAdvanced(true); }}><Icon name="filtro" size={20} stroke={2} /></button></label>
      <ReorderChips items={filters} active={filter} onPick={setFilter}
        onReorder={(o) => { setChipOrder(o); void saveSettings({ chipOrder: o }); }} onAdd={() => setEditChips(true)} />
      {editChips && <Sheet label="Scorciatoie" onClose={() => setEditChips(false)}>
        <h2>Scorciatoie</h2>
        <p className="muted small" style={{ margin: 0 }}>Tocca per aggiungerle o toglierle dalla fila.</p>
        <div className="adv-chips">{choices.map((c) => <button key={c} className={`chip${isOn(c) ? " on" : ""}`} aria-pressed={isOn(c)} onClick={() => toggleChip(c)}>{isOn(c) ? "✓ " : "+ "}{c}</button>)}</div>
        <button className="primary big" onClick={() => setEditChips(false)}>Fatto</button>
      </Sheet>}
      <div className="tiles">
        {filtered.map((r) => (
          <button key={r.p.id} className={`tile lv-${r.level}`} onClick={() => onOpen(r.p.id)}>
            <div className="tile-top"><Icon name={r.p.icon ?? "scatola"} /><Ring value={r.total === undefined ? "—" : String(r.total)} fill={r.fill} /></div>
            <span className="tile-name">{r.p.name}</span>
            <TileState r={r} byExpiry={list.sort === "scadenza" || list.months > 0} today={today} warnDays={warnDays} />
          </button>
        ))}
      </div>
      {advanced && <Sheet label="Filtro avanzato" onClose={() => setAdvanced(false)}>
        <h2>Cosa vuoi vedere?</h2>
        <div className="adv-group"><span className="muted small">Ordina per</span><div className="adv-chips">
          {([["", "Nome"], ["urgenza", "Urgenza"], ["scadenza", "Scadenza"]] as const).map(([v, l]) =>
            <button key={l} className={`chip${list.sort === v ? " on" : ""}`} aria-pressed={list.sort === v} onClick={() => setList({ ...list, sort: v })}>{l}</button>)}
        </div></div>
        <div className="adv-group"><span className="muted small">Mostra solo</span><div className="adv-chips">
          {([["finiti", "Finiti"], ["senza-minima", "Senza scorta minima"], ["senza-codice", "Senza codice"]] as const).map(([v, l]) => { const on = list.only.includes(v); return (
            <button key={v} className={`chip${on ? " on" : ""}`} aria-pressed={on} onClick={() => setList({ ...list, only: on ? list.only.filter((x) => x !== v) : [...list.only, v] })}>{on ? "✓ " : ""}{l}</button>
          ); })}
        </div></div>
        <div className="adv-group"><span className="muted small">Scadono entro</span><div className="adv-chips">
          {[1, 3, 6].map((m) => <button key={m} className={`chip${list.months === m ? " on" : ""}`} aria-pressed={list.months === m} onClick={() => setList({ ...list, months: list.months === m ? 0 : m })}>{m === 1 ? "1 mese" : `${m} mesi`}</button>)}
        </div></div>
        <p className="muted small" style={{ margin: 0 }}>Qui sotto tocca per togliere quello che non ti serve.</p>
        {groups.map(([title, items]) => <div key={title} className="adv-group">
          <span className="muted small">{title}</span>
          <div className="adv-chips">{items.map((it) => { const on = !off.includes(it); return (
            <button key={it} className={`chip${on ? " on" : ""}`} aria-pressed={on} onClick={() => setOff(on ? [...off, it] : off.filter((x) => x !== it))}>{on ? "✓ " : ""}{it}</button>
          ); })}</div>
        </div>)}
        <button className="primary big" onClick={() => setAdvanced(false)}>Mostra {filtered.length} {filtered.length === 1 ? "materiale" : "materiali"}</button>
        {active > 0 && <button className="link" onClick={() => { setOff([]); setList(NO_FILTER); }}>Azzera filtri</button>}
      </Sheet>}
      {filtered.length === 0 && <p className="muted">Nessun materiale trovato.</p>}
    </div>
  );
}

/** Stato scritto sulla card: «a posto per 2 mesi», oppure l'avviso e sotto quanto dura. */
function TileState({ r, byExpiry, today, warnDays }: { r: InvRow; byExpiry: boolean; today: string; warnDays: number }) {
  const state = byExpiry && r.expiry ? `${isExpired(r.expiry, today) ? "scaduto" : "scade"} ${r.expiry.slice(5, 7)}/${r.expiry.slice(0, 4)}`
    : r.expired > 0 ? "lotto scaduto" : r.expiring > 0 && r.level !== "riordinare" ? "lotto in scadenza" : null;
  const a = r.lasting;
  if (!a) return <span className="tile-state">{state ?? LEVEL_LABEL[r.level]}</span>;
  const tone = autonomyTone(a.days, warnDays);
  if (!state && (r.level === "ok" || r.level === "senza-soglia")) return <span className="tile-state">{a.days < 1 ? <b className={tone}>finisce oggi</b> : <>a posto <b className={tone}>per {lasts(a.days)}</b></>}</span>;
  return <span className="tile-state">{state ?? LEVEL_LABEL[r.level]}<br />{a.days < 1 ? <b className={tone}>finisce oggi</b> : <>a posto <b className={tone}>per {lasts(a.days)}</b></>}</span>;
}
