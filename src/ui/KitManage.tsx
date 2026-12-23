import { useEffect, useState } from "react";
import { singularUnit, validateKitFile, type KitItem, type KitType } from "../domain/index.ts";
import { deleteKit, importKits, listKits, saveKit } from "../storage/kitRepo.ts";
import { listProducts } from "../storage/catalogRepo.ts";
import type { KitRow, ProductRow } from "../storage/db.ts";
import { countLabel } from "./KitPick.tsx";
import { QtyInput } from "./QtyInput.tsx";
import { SwipeRow } from "./SwipeRow.tsx";
import { useRefresh } from "./useRefresh.ts";

/** Impostazioni → Kit pronti / Consegne: elenco e importazione da file. */
export function KitList({ type, onEdit }: { type: KitType; onEdit: (id: string | null) => void }) {
  const [kits, setKits] = useState<KitRow[] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = () => { void listKits(type).then(setKits); };
  useEffect(load, [type]); // eslint-disable-line react-hooks/exhaustive-deps
  useRefresh(load);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      let json: unknown;
      try { json = JSON.parse(await file.text()); } catch { setMsg({ ok: false, text: "Il file non è leggibile." }); return; }
      const v = validateKitFile(json);
      if (!v.ok) { setMsg({ ok: false, text: v.error }); return; }
      const r = await importKits(v.kits);
      setMsg(r.missing.length ? { ok: false, text: `Non importato: nel catalogo mancano ${r.missing.join(", ")}.` } : { ok: true, text: `Importato: ${r.saved.join(", ")}.` });
      load();
    } catch (e) { setMsg({ ok: false, text: `Importazione non riuscita: ${e instanceof Error ? e.message : String(e)}` }); }
  };

  if (!kits) return <p className="muted">Caricamento…</p>;
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>{type === "carico" ? "Una consegna è l'elenco dei materiali che ti arrivano insieme, con le quantità abituali. La usi da Carica → Consegne." : "Un kit è un elenco di materiali che togli dall'armadio tutti insieme. Lo usi da Scarica → Kit pronti."}</p>
      {msg && <div className={`banner ${msg.ok ? "ok" : "warn"}`}>{msg.text}</div>}
      {kits.map((k) => (
        <button key={k.id} className="list-row card" onClick={() => onEdit(k.id)}>
          <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2 }}><b style={{ fontWeight: 500 }}>{k.name}</b>
            <span className="muted small">{countLabel(k)}{type === "scarico" ? ` · di solito ${k.defaultCount}` : ""}</span></span><span className="muted">›</span>
        </button>))}
      <button className="primary big" onClick={() => onEdit(null)}>{type === "carico" ? "Nuova consegna" : "Nuovo kit"}</button>
      <label className="button big">Importa da file
        <input type="file" accept="application/json,.json" hidden onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
    </div>
  );
}

/** Crea o modifica un kit (quantità per UN kit) o una consegna abituale. */
export function KitEdit({ id, type, onDone, onOpenProduct }: { onOpenProduct: (id: string) => void; id: string | null; type: KitType; onDone: () => void }) {
  const [products, setProducts] = useState<ProductRow[] | null>(null);
  const [name, setName] = useState("");
  const [count, setCount] = useState(type === "carico" ? 1 : 5);
  const [items, setItems] = useState<KitItem[]>([]);
  const [swiped, setSwiped] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    void Promise.all([listProducts(true), listKits()]).then(([p, ks]) => {
      const k = ks.find((x) => x.id === id);
      if (k) { setName(k.name); setCount(k.defaultCount); setItems(k.items); }
      setProducts(p);
    });
  }, [id]);
  if (!products) return <p className="muted">Caricamento…</p>;
  const del = type === "carico";
  const byId = new Map(products.map((p) => [p.id, p]));
  const free = products.filter((p) => p.status === "active" && !items.some((i) => i.productId === p.id));
  const setQty = (pid: string, qty: number) => setItems(items.map((i) => (i.productId === pid ? { ...i, qty } : i)));
  const save = async () => {
    setErr(null);
    try { await saveKit({ id: id ?? undefined, type, name, defaultCount: count, items }); onDone(); }
    catch (e) { setErr(`Non salvato: ${e instanceof Error ? e.message : String(e)}`); }
  };
  const remove = async () => {
    if (!armed) { setArmed(true); setTimeout(() => setArmed(false), 3000); return; }
    if (id) await deleteKit(id);
    onDone();
  };

  return (
    <div className="stack">
      <section className="card">
        <h2>{del ? "Nome della consegna" : "Nome del kit"}</h2>
        <input className="text" placeholder={del ? "es. Consegna fornitore" : "es. Medicazione"} value={name} onChange={(e) => setName(e.target.value)} />
        {!del && <><h2 style={{ marginTop: 16 }}>Quanti ne prepari di solito</h2>
        <div className="big-stepper">
          <button aria-label="meno" disabled={count <= 1} onClick={() => setCount(count - 1)}>−</button>
          <div className="val"><b>{count}</b></div>
          <button className="plus" aria-label="più" onClick={() => setCount(count + 1)}>+</button>
        </div></>}
      </section>
      <section className="card">
        <h2>{del ? "Quantità di ogni consegna" : "Materiali in un kit"}</h2>
        {!items.length && <p className="muted" style={{ margin: 0 }}>Ancora nessun materiale.</p>}
        {items.map((i) => {
          const p = byId.get(i.productId);
          return (
            <SwipeRow key={i.productId} label={p?.name ?? "materiale"} open={swiped === i.productId} onOpen={(o) => setSwiped(o ? i.productId : null)}
              onDelete={() => { setItems(items.filter((x) => x.productId !== i.productId)); setSwiped(null); }}>
            <div className={`kit-line wide ${i.qty === 0 ? "off" : ""}`}>
              <button className="kit-name" disabled={!p} onClick={() => onOpenProduct(i.productId)}><span>{p?.name ?? "Prodotto non trovato"}</span><span className="muted small">{p ? `${i.qty === 1 ? singularUnit(p.unitLabel) : p.unitLabel} ›` : ""}</span></button>
              <button className="kit-b" aria-label={`Meno ${p?.name ?? ""}`} disabled={i.qty <= 0} onClick={() => setQty(i.productId, i.qty - 1)}>−</button>
              <QtyInput label={`Quantità ${p?.name ?? ""}`} value={i.qty} onChange={(n) => setQty(i.productId, n)} />
              <button className="kit-b" aria-label={`Più ${p?.name ?? ""}`} onClick={() => setQty(i.productId, i.qty + 1)}>+</button>
            </div></SwipeRow>);
        })}
        <select className="text" style={{ marginTop: 12 }} aria-label="Aggiungi un materiale" value="" onChange={(e) => { if (e.target.value) setItems([...items, { productId: e.target.value, qty: 1 }]); }}>
          <option value="">+ Aggiungi un materiale</option>
          {free.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <p className="muted small" style={{ margin: "10px 0 0" }}>Scorri una riga verso sinistra per eliminarla. I materiali a 0 restano nell'elenco ma non vengono contati.</p>
      </section>
      {err && <div className="banner warn">{err}</div>}
      <button className="primary big" disabled={!name.trim() || !items.length} onClick={() => void save()}>{del ? "Salva consegna" : "Salva kit"}</button>
      {id && <button className={`danger ${armed ? "solid" : ""}`} onClick={() => void remove()}>{armed ? "Tocca di nuovo per eliminare" : del ? "Elimina consegna" : "Elimina kit"}</button>}
    </div>
  );
}
