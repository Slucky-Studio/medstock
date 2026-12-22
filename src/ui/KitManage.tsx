import { useEffect, useState } from "react";
import { singularUnit, validateKitFile, type KitItem } from "../domain/index.ts";
import { deleteKit, importKits, listKits, saveKit } from "../storage/kitRepo.ts";
import { listProducts } from "../storage/catalogRepo.ts";
import type { KitRow, ProductRow } from "../storage/db.ts";
import { useRefresh } from "./useRefresh.ts";

/** Impostazioni → Kit pronti: elenco dei kit e importazione da file. */
export function KitList({ onEdit }: { onEdit: (id: string | null) => void }) {
  const [kits, setKits] = useState<KitRow[] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = () => { void listKits().then(setKits); };
  useEffect(load, []);
  useRefresh(load);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      let json: unknown;
      try { json = JSON.parse(await file.text()); } catch { setMsg({ ok: false, text: "Il file non è leggibile." }); return; }
      const v = validateKitFile(json);
      if (!v.ok) { setMsg({ ok: false, text: v.error }); return; }
      const r = await importKits(v.kits);
      setMsg(r.missing.length ? { ok: false, text: `Kit non importato: nel catalogo mancano ${r.missing.join(", ")}.` } : { ok: true, text: `Importato: ${r.saved.join(", ")}.` });
      load();
    } catch (e) { setMsg({ ok: false, text: `Importazione non riuscita: ${e instanceof Error ? e.message : String(e)}` }); }
  };

  if (!kits) return <p className="muted">Caricamento…</p>;
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>Un kit è un elenco di materiali che togli dall'armadio tutti insieme. Lo usi da Scarica → Kit pronti.</p>
      {msg && <div className={`banner ${msg.ok ? "ok" : "warn"}`}>{msg.text}</div>}
      {kits.map((k) => (
        <button key={k.id} className="list-row card" onClick={() => onEdit(k.id)}>
          <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2 }}><b style={{ fontWeight: 500 }}>{k.name}</b>
            <span className="muted small">{k.items.length} materiali · di solito {k.defaultCount}</span></span><span className="muted">›</span>
        </button>))}
      <button className="primary big" onClick={() => onEdit(null)}>Nuovo kit</button>
      <label className="button big">Importa da file
        <input type="file" accept="application/json,.json" hidden onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
    </div>
  );
}

/** Crea o modifica un kit. Le quantità sono per UN kit. */
export function KitEdit({ id, onDone }: { id: string | null; onDone: () => void }) {
  const [products, setProducts] = useState<ProductRow[] | null>(null);
  const [name, setName] = useState("");
  const [count, setCount] = useState(5);
  const [items, setItems] = useState<KitItem[]>([]);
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
  const byId = new Map(products.map((p) => [p.id, p]));
  const free = products.filter((p) => p.status === "active" && !items.some((i) => i.productId === p.id));
  const setQty = (pid: string, qty: number) => setItems(qty > 0 ? items.map((i) => (i.productId === pid ? { ...i, qty } : i)) : items.filter((i) => i.productId !== pid));
  const save = async () => {
    setErr(null);
    try { await saveKit({ id: id ?? undefined, name, defaultCount: count, items }); onDone(); }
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
        <h2>Nome del kit</h2>
        <input className="text" placeholder="es. Medicazione" value={name} onChange={(e) => setName(e.target.value)} />
        <h2 style={{ marginTop: 16 }}>Quanti ne prepari di solito</h2>
        <div className="big-stepper">
          <button aria-label="meno" disabled={count <= 1} onClick={() => setCount(count - 1)}>−</button>
          <div className="val"><b>{count}</b></div>
          <button className="plus" aria-label="più" onClick={() => setCount(count + 1)}>+</button>
        </div>
      </section>
      <section className="card">
        <h2>Materiali in un kit</h2>
        {!items.length && <p className="muted" style={{ margin: 0 }}>Ancora nessun materiale.</p>}
        {items.map((i) => {
          const p = byId.get(i.productId);
          return (
            <div key={i.productId} className="kit-line">
              <span className="kit-name"><span>{p?.name ?? "Prodotto non trovato"}</span><span className="muted small">{p ? (i.qty === 1 ? singularUnit(p.unitLabel) : p.unitLabel) : ""}</span></span>
              <button className="kit-b" aria-label={`Meno ${p?.name ?? ""}`} onClick={() => setQty(i.productId, i.qty - 1)}>−</button>
              <b className="kit-q">{i.qty}</b>
              <button className="kit-b" aria-label={`Più ${p?.name ?? ""}`} onClick={() => setQty(i.productId, i.qty + 1)}>+</button>
            </div>);
        })}
        <select className="text" style={{ marginTop: 12 }} aria-label="Aggiungi un materiale" value="" onChange={(e) => { if (e.target.value) setItems([...items, { productId: e.target.value, qty: 1 }]); }}>
          <option value="">+ Aggiungi un materiale</option>
          {free.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <p className="muted small" style={{ margin: "10px 0 0" }}>Con − fino a zero il materiale esce dal kit.</p>
      </section>
      {err && <div className="banner warn">{err}</div>}
      <button className="primary big" disabled={!name.trim() || !items.length} onClick={() => void save()}>Salva kit</button>
      {id && <button className={`danger ${armed ? "solid" : ""}`} onClick={() => void remove()}>{armed ? "Tocca di nuovo per eliminare" : "Elimina kit"}</button>}
    </div>
  );
}
