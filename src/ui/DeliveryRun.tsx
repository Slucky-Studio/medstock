import { useEffect, useRef, useState } from "react";
import { scrollToTop } from "./scroll.ts";
import { singularUnit, unitCount } from "../domain/index.ts";
import { listKits, loadDelivery, undoKit, type DeliveryLine } from "../storage/kitRepo.ts";
import { listProducts } from "../storage/catalogRepo.ts";
import { allTotals, StockError } from "../storage/stockRepo.ts";
import type { KitRow, ProductRow } from "../storage/db.ts";
import { ExpiryInput } from "./ExpiryInput.tsx";
import { Icon } from "./Icons.tsx";
import { LotSuggestions } from "./LotSuggestions.tsx";
import { QtyInput } from "./QtyInput.tsx";
import { useRefresh } from "./useRefresh.ts";

type Done = { groupId: string; label: string; lines: Array<{ name: string; text: string }>; undone: boolean };
const fmtExp = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("it-IT");

/** Carica → consegna abituale: aggiunge tutti i materiali arrivati in una volta sola. */
export function DeliveryRun({ id, onManage, onDone }: { id: string; onManage: () => void; onDone: () => void }) {
  const [kit, setKit] = useState<KitRow | null | undefined>(undefined);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [totals, setTotals] = useState<Map<string, number>>(new Map());
  const [lines, setLines] = useState<DeliveryLine[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  /** true dopo una modifica a mano: un aggiornamento non deve cancellarla. */
  const touched = useRef(false);

  const load = () => void Promise.all([listKits("carico"), listProducts(true), allTotals()]).then(([ks, ps, t]) => {
    const k = ks.find((x) => x.id === id) ?? null;
    setKit(k); setProducts(ps); setTotals(t);
    if (k && !touched.current) setLines(k.items.map((i) => ({ ...i, lotNumber: null, expiry: null })));
  });
  useEffect(load, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useRefresh(load);

  if (kit === undefined) return <p className="muted">Caricamento…</p>;
  if (kit === null) return <section className="card stack"><p style={{ margin: 0 }}>Questo carico rapido non esiste più.</p><button className="primary big" onClick={onManage}>Vai ai carichi rapidi</button></section>;
  const byId = new Map(products.map((p) => [p.id, p]));

  if (done) {
    const undo = async () => {
      setBusy(true); setErr(null);
      try { await undoKit(done.groupId); setDone({ ...done, undone: true }); }
      catch (e) { setErr(e instanceof StockError ? e.message : String(e)); }
      finally { setBusy(false); }
    };
    return (
      <div className="stack">
        <div className={`banner ${done.undone ? "warn" : "ok"}`}><strong>{done.undone ? "Annullato: il carico è stato tolto dall'inventario." : `Fatto, caricato: ${done.label}`}</strong></div>
        <section className="card"><h2>{done.undone ? "Tolti dall'inventario" : "Aggiunti all'inventario"}</h2>
          {done.lines.map((l) => <div key={l.name} className="kv"><span>{l.name}</span><b>{l.text}</b></div>)}
        </section>
        {err && <div className="banner warn">{err}</div>}
        <button className="primary big" onClick={onDone}>Torna alla Home</button>
        {!done.undone && <button className="list-btn" disabled={busy} onClick={() => void undo()}>Ho sbagliato: annulla tutto</button>}
      </div>
    );
  }

  const edit = (next: DeliveryLine[]) => { touched.current = true; setLines(next); };
  const patch = (pid: string, p: Partial<DeliveryLine>) => edit(lines.map((l) => (l.productId === pid ? { ...l, ...p } : l)));
  const free = products.filter((p) => p.status === "active" && !lines.some((l) => l.productId === p.id));
  const used = lines.filter((l) => l.qty > 0);
  const never = used.filter((l) => !totals.has(l.productId)).length;

  const confirm = async () => {
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      const groupId = await loadDelivery(kit.name, used);
      setDone({ groupId, label: kit.name, undone: false, lines: used.map((l) => { const p = byId.get(l.productId); return { name: p?.name ?? l.productId, text: `+${unitCount(l.qty, p?.unitLabel ?? "")}` }; }) });
      scrollToTop();
    } catch (e) { setErr(e instanceof StockError ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="stack k-carico">
      <p className="muted" style={{ margin: 0 }}>Controlla cosa è arrivato: cambia le quantità, togli quello che manca, poi conferma.</p>
      <section className="card">
        <h2>{kit.name}</h2>
        {lines.map((l) => {
          const p = byId.get(l.productId), name = p?.name ?? "Prodotto non trovato", isOpen = open === l.productId;
          const lot = [l.lotNumber && `lotto ${l.lotNumber}`, l.expiry && `scade ${fmtExp(l.expiry)}`].filter(Boolean).join(" · ");
          return (
            <div key={l.productId} className="dl">
              <div className={`kit-line wide ${l.qty === 0 ? "off" : ""}`}>
                <button className="kit-name" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : l.productId)}>
                  <span>{name}</span>
                  <span className="muted small">{isOpen ? "▴" : "▾"} {l.qty === 1 ? singularUnit(p?.unitLabel ?? "") : p?.unitLabel}{lot ? ` · ${lot}` : ""}</span>
                </button>
                <button className="kit-b" aria-label={`Meno ${name}`} disabled={l.qty <= 0} onClick={() => patch(l.productId, { qty: l.qty - 1 })}>−</button>
                <QtyInput label={`Quantità ${name}`} value={l.qty} onChange={(qty) => patch(l.productId, { qty })} />
                <button className="kit-b" aria-label={`Più ${name}`} onClick={() => patch(l.productId, { qty: l.qty + 1 })}>+</button>
              </div>
              {isOpen && <div className="dl-more">
                <div className="duo">
                  <label className="field"><span className="lab"><Icon name="calendario" size={16} />Scadenza</span><ExpiryInput value={l.expiry ?? ""} onChange={(v) => patch(l.productId, { expiry: v || null })} /></label>
                  <label className="field"><span className="lab"><Icon name="etichetta" size={16} />Lotto</span><input className="text" placeholder="es. 26D15-T" value={l.lotNumber ?? ""} onChange={(e) => patch(l.productId, { lotNumber: e.target.value || null })} /></label>
                </div>
                <LotSuggestions productId={l.productId} lotNumber={l.lotNumber ?? ""} expiry={l.expiry ?? ""} onPick={(n, e) => patch(l.productId, { lotNumber: n || null, expiry: e || null })} />
                <button className="danger" onClick={() => { edit(lines.filter((x) => x.productId !== l.productId)); setOpen(null); }}>Non è arrivato: togli</button>
              </div>}
            </div>
          );
        })}
        <select className="text" style={{ marginTop: 12 }} aria-label="Aggiungi un materiale" value="" onChange={(e) => { if (e.target.value) edit([...lines, { productId: e.target.value, qty: 1, lotNumber: null, expiry: null }]); }}>
          <option value="">+ Aggiungi un materiale</option>
          {free.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <p className="muted small" style={{ margin: "10px 0 0" }}>Tocca il nome per aggiungere lotto e scadenza o per toglierlo. Le modifiche valgono solo per questa volta.</p>
      </section>

      {never > 0 && <div className="banner warn"><strong>{never === 1 ? "1 materiale è ancora da contare." : `${never} materiali sono ancora da contare.`}</strong><span>Se in armadio ne hai già, fai prima l'inventario: altrimenti risulteranno solo quelli di questo carico.</span></div>}
      {err && <div className="banner warn">{err}</div>}
      <button className="confirm-in big" disabled={busy || !used.length} onClick={() => void confirm()}>Carica {used.length === 1 ? "1 materiale" : `${used.length} materiali`}</button>
      <button className="list-btn" onClick={onManage}><Icon name="gear" size={18} />Modifica il carico rapido</button>
    </div>
  );
}
