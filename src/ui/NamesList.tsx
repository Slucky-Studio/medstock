import { useEffect, useState } from "react";
import { NAME_MAX, normalizeCode, unitCount } from "../domain/index.ts";
import { allTotals } from "../storage/stockRepo.ts";
import { CodesEditor, NeedEditor, NeedInputs, parseNeed, UNITS } from "./MaterialExtras.tsx";
import { getRules, setRule } from "../storage/photoRepo.ts";
import type { KitItem } from "../domain/index.ts";
import { addProduct, deleteProduct, listProducts, renameProduct, restoreProduct, setIcon } from "../storage/catalogRepo.ts";
import type { ProductRow } from "../storage/db.ts";
import { Icon, MATERIAL_ICONS } from "./Icons.tsx";
import { CameraView } from "./CameraView.tsx";
import { QtyInput } from "./QtyInput.tsx";
import { Sheet } from "./Sheet.tsx";
import { requestRefresh } from "./useRefresh.ts";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Impostazioni → Materiali: aggiungi, rinomina, elimina e recupera. */
export function NamesList() {
  const [rows, setRows] = useState<ProductRow[] | null>(null);
  const [totals, setTotals] = useState(new Map<string, number>());
  const [open, setOpen] = useState<ProductRow | null>(null);
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = () => void Promise.all([listProducts(true), allTotals()]).then(([p, t]) => { setRows(p); setTotals(t); });
  useEffect(load, []);
  if (!rows) return <p className="muted">Caricamento…</p>;
  const active = rows.filter((p) => p.status === "active"), deleted = rows.filter((p) => p.status === "deleted");
  return (
    <div className="stack">
      <button className="list-btn primary" onClick={() => setAdding(true)}>+ Nuovo materiale</button>
      {active.map((p) => (
        <button key={p.id} className="list-row card" onClick={() => setOpen(p)} style={{ minHeight: 60, gap: 14 }}>
          <Icon name={p.icon ?? "scatola"} />
          <span style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2, textAlign: "left" }}><b style={{ fontWeight: 500 }}>{p.name}</b>
            {p.catalogName && <span className="muted small">nel catalogo: {p.catalogName}</span>}
            {p.notionPageId.startsWith("app:") && <span className="muted small">solo nell'app</span>}</span>
          <span className="muted"><Icon name="matita" size={17} /></span>
        </button>
      ))}
      {deleted.length > 0 && <>
        <h2 style={{ marginTop: 12 }}>Eliminati</h2>
        {err && <div className="banner warn">{err}</div>}
        {deleted.map((p) => (
          <div key={p.id} className="list-row card" style={{ minHeight: 60 }}>
            <span className="muted">{p.name}</span>
            <button className="link" onClick={() => { setErr(null); void restoreProduct(p.id).then(load, (e: unknown) => setErr(errText(e))); }}>Recupera</button>
          </div>
        ))}
      </>}
      {open && <NameSheet p={open} inStock={totals.get(open.id) ?? 0} others={active.filter((x) => x.id !== open.id)} onClose={() => { setOpen(null); load(); }} />}
      {adding && <NewSheet onClose={(changed) => { setAdding(false); if (changed) load(); }} />}
    </div>
  );
}

function NameSheet({ p, inStock, others, onClose }: { p: ProductRow; inStock: number; others: ProductRow[]; onClose: (changed: boolean) => void }) {
  const [text, setText] = useState(p.name);
  const [icon, setIconShown] = useState(p.icon ?? "scatola");
  const pickIcon = (i: string) => void setIcon(p.id, i).then(() => { setIconShown(i); requestRefresh(); }, (e: unknown) => setErr(errText(e)));
  const [err, setErr] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const save = (name: string | null) => void renameProduct(p.id, name).then(() => onClose(true), (e: unknown) => setErr(errText(e)));
  return (
    <Sheet label="Modifica materiale" onClose={() => onClose(false)}>
      <div><h1 style={{ fontSize: 24, fontWeight: 700 }}>Modifica materiale</h1>
        <span className="muted small">{p.catalogName ? `Nel catalogo: ${p.catalogName}` : "Medi e la ricerca riconosceranno anche il nome di prima."}</span></div>
      <input className="text" aria-label="Nome del materiale" maxLength={NAME_MAX} value={text} onChange={(e) => { setText(e.target.value); setErr(null); }}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); save(text); } }} />
      {err && <div className="banner warn">{err}</div>}
      <button className="primary big" disabled={!text.trim() || text.trim() === p.name} onClick={() => save(text)}>Salva</button>
      {p.catalogName && <button className="list-btn" onClick={() => save(null)}>Rimetti «{p.catalogName}»</button>}
      <span className="muted small">Icona (si salva subito)</span>
      <div className="icon-grid">{MATERIAL_ICONS.map((i) => <button key={i} className={i === icon ? "on" : ""} aria-label={i} aria-pressed={i === icon} onClick={() => pickIcon(i)}><Icon name={i} /></button>)}</div>
      <NeedEditor p={p} />
      <CodesEditor id={p.id} unitLabel={p.unitLabel} />
      <Together id={p.id} name={p.name} others={others} />
      {!asking
        ? <button className="danger big" onClick={() => setAsking(true)}>Elimina materiale</button>
        : <>
          <div className="banner err">{inStock > 0 ? `Nell'armadio ci sono ancora ${unitCount(inStock, p.unitLabel)}. ` : ""}Eliminare «{p.name}»? Lo storico resta e puoi recuperarlo.</div>
          <button className="danger solid big" onClick={() => void deleteProduct(p.id).then(() => onClose(true), (e: unknown) => setErr(errText(e)))}>Sì, elimina</button>
          <button className="list-btn" onClick={() => setAsking(false)}>Annulla</button>
        </>}
    </Sheet>
  );
}

/** "Va insieme a…": materiali che lo scarico da foto aggiunge da solo. Si salva subito. */
function Together({ id, name, others }: { id: string; name: string; others: ProductRow[] }) {
  const [items, setItems] = useState<KitItem[] | null>(null);
  useEffect(() => { void getRules().then((r) => setItems(r.get(id) ?? [])); }, [id]);
  if (!items) return null;
  const save = (next: KitItem[]) => { setItems(next); void setRule(id, next); };
  const free = others.filter((o) => !items.some((i) => i.productId === o.id));
  return (
    <div className="stack" style={{ gap: 8 }}>
      <b style={{ fontWeight: 500 }}>Va insieme a…</b>
      <span className="muted small">Quando scarichi «{name}» da foto, aggiungo anche:</span>
      {items.map((i) => {
        const other = others.find((o) => o.id === i.productId);
        return (
          <div key={i.productId} className="rule-line">
            <span>{other?.name}</span>
            <QtyInput value={i.qty} label={`Quantità di ${other?.name ?? ""}`} onChange={(n) => save(items.map((x) => (x.productId === i.productId ? { ...x, qty: n } : x)))} />
            <button aria-label={`Togli ${other?.name ?? ""}`} onClick={() => save(items.filter((x) => x.productId !== i.productId))}>✕</button>
          </div>
        );
      })}
      <select className="text" aria-label="Aggiungi un materiale che va insieme" value="" onChange={(e) => { if (e.target.value) save([...items, { productId: e.target.value, qty: 1 }]); }}>
        <option value="">Scegli cosa aggiungere…</option>
        {free.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </div>
  );
}

function NewSheet({ onClose }: { onClose: (changed: boolean) => void }) {
  const [name, setName] = useState("");
  const [unitLabel, setUnit] = useState("pezzi");
  const [icon, setIcon] = useState("scatola");
  const [code, setCode] = useState("");
  const [per, setPer] = useState(1);
  const [week, setWeek] = useState("");
  const [month, setMonth] = useState("");
  const [scanning, setScanning] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = () => void addProduct({ name, unitLabel, icon, code, unitsPerScan: per, needPerWeek: parseNeed(week), needPerMonth: parseNeed(month) }).then(() => onClose(true), (e: unknown) => setErr(errText(e)));
  return (
    <Sheet label="Nuovo materiale" onClose={() => onClose(false)}>
      <h1 style={{ fontSize: 24, fontWeight: 700 }}>Nuovo materiale</h1>
      <input className="text" aria-label="Nome del materiale" placeholder="Nome" maxLength={NAME_MAX} value={name} onChange={(e) => { setName(e.target.value); setErr(null); }} />
      <label className="muted small" htmlFor="new-unit">Si conta in</label>
      <select id="new-unit" className="text" value={unitLabel} onChange={(e) => setUnit(e.target.value)}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select>
      <span className="muted small">Icona</span>
      <div className="icon-grid">{MATERIAL_ICONS.map((i) => <button key={i} className={i === icon ? "on" : ""} aria-label={i} aria-pressed={i === icon} onClick={() => setIcon(i)}><Icon name={i} /></button>)}</div>
      <span className="muted small">Fabbisogno indicativo (puoi lasciarlo vuoto)</span>
      <NeedInputs week={week} month={month} onChange={(w, m) => { setWeek(w); setMonth(m); }} />
      <span className="muted small">Codice (puoi lasciarlo vuoto)</span>
      <input className="text" aria-label="Codice" placeholder="Scrivilo o scansionalo" autoCapitalize="characters" autoCorrect="off" value={code} onChange={(e) => { setCode(e.target.value); setErr(null); }} />
      {scanning
        ? <CameraView onSymbols={(s) => { const best = s.find((x) => normalizeCode(x.text).gs1) ?? s[0]; if (best) { setCode(best.text); setErr(null); setScanning(false); } }} />
        : <button className="list-btn" onClick={() => setScanning(true)}>Scansiona il codice</button>}
      {code.trim() !== "" && <>
        <span className="muted small">Un codice letto vale ({unitLabel})</span>
        <div className="big-stepper">
          <button onClick={() => setPer(Math.max(1, per - 1))} aria-label="Meno">−</button>
          <div className="val"><QtyInput value={per} onChange={setPer} label="Pezzi per codice" /></div>
          <button className="plus" onClick={() => setPer(per + 1)} aria-label="Più">+</button>
        </div>
      </>}
      {err && <div className="banner warn">{err}</div>}
      <button className="primary big" disabled={!name.trim() || (code.trim() !== "" && per < 1)} onClick={save}>Aggiungi</button>
    </Sheet>
  );
}
