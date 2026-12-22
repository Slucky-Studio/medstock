import { useCallback, useEffect, useState } from "react";
import { kitLineQty, maxKits, unitCount, type KitLinePlan } from "../domain/index.ts";
import { listKits, planKit, undoKit, unloadKit } from "../storage/kitRepo.ts";
import { listProducts } from "../storage/catalogRepo.ts";
import { StockError } from "../storage/stockRepo.ts";
import type { KitRow, ProductRow } from "../storage/db.ts";
import { Icon } from "./Icons.tsx";
import { useRefresh } from "./useRefresh.ts";

type Done = { groupId: string; label: string; lines: Array<{ name: string; text: string }>; undone: boolean };

/** Scarica → Kit pronti: toglie dall'inventario tutti i materiali di N kit in una volta sola. */
export function KitRun({ onManage, onDone, onOpenProduct }: { onManage: () => void; onDone: () => void; onOpenProduct: (id: string) => void }) {
  const [kits, setKits] = useState<KitRow[] | null>(null);
  const [products, setProducts] = useState<Map<string, ProductRow>>(new Map());
  const [kitId, setKitId] = useState<string | null>(null);
  const [count, setCount] = useState(1);
  /** Ritocchi solo per questa volta, per prodotto. */
  const [extra, setExtra] = useState<Record<string, number>>({});
  const [plan, setPlan] = useState<KitLinePlan[] | null>(null);
  const [tick, setTick] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);

  const choose = (k: KitRow) => { setKitId(k.id); setCount(k.defaultCount); setExtra({}); setPlan(null); setErr(null); };
  const load = useCallback((first: boolean) => {
    void Promise.all([listKits("scarico"), listProducts(true)]).then(([ks, ps]) => {
      setProducts(new Map(ps.map((p) => [p.id, p])));
      setKits(ks);
      setTick((t) => t + 1);
      if (first && ks[0]) choose(ks[0]);
    });
  }, []);
  useEffect(() => load(true), [load]);
  useRefresh(() => load(!kitId));

  const kit = kits?.find((k) => k.id === kitId) ?? kits?.[0] ?? null;

  useEffect(() => {
    if (!kit || done) return;
    let live = true;
    void planKit(kit.items.map((i) => ({ productId: i.productId, qty: kitLineQty(i.qty, count, extra[i.productId]) }))).then((p) => { if (live) setPlan(p); });
    return () => { live = false; };
  }, [kit, count, extra, done, tick]);

  if (!kits) return <p className="muted">Caricamento…</p>;

  if (!kit) return (
    <section className="card stack">
      <h2>Nessun kit</h2>
      <p style={{ margin: 0 }}>Un kit è un elenco di materiali che togli sempre insieme. Creane uno, oppure importane uno da file.</p>
      <button className="primary big" onClick={onManage}>Vai ai kit pronti</button>
    </section>
  );

  if (done) {
    const undo = async () => {
      setBusy(true); setErr(null);
      try { await undoKit(done.groupId); setDone({ ...done, undone: true }); }
      catch (e) { setErr(e instanceof StockError ? e.message : String(e)); }
      finally { setBusy(false); }
    };
    return (
      <div className="stack">
        <div className={`banner ${done.undone ? "warn" : "ok"}`}><strong>{done.undone ? "Annullato: i materiali sono tornati nell'armadio." : `Fatto: ${done.label}`}</strong></div>
        <section className="card"><h2>{done.undone ? "Rimessi nell'armadio" : "Tolti dall'inventario"}</h2>
          {done.lines.map((l) => <div key={l.name} className="kv"><span>{l.name}</span><b>{l.text}</b></div>)}
        </section>
        {err && <div className="banner warn">{err}</div>}
        <button className="primary big" onClick={onDone}>Torna alla Home</button>
        {!done.undone && <button className="list-btn" disabled={busy} onClick={() => void undo()}>Ho sbagliato: annulla tutto</button>}
      </div>
    );
  }

  const byId = new Map((plan ?? []).map((l) => [l.productId, l]));
  const short = (plan ?? []).some((l) => l.missing > 0);
  const most = plan ? maxKits(kit.items, new Map(plan.map((l) => [l.productId, l.available]))) : null;
  const total = (plan ?? []).reduce((a, l) => a + l.qty, 0);
  const label = `${count} × ${kit.name}`;

  const confirm = async () => {
    if (!plan || busy) return;
    setBusy(true); setErr(null);
    const lines = plan.filter((l) => l.qty > 0);
    try {
      const groupId = await unloadKit(label, lines);
      setDone({ groupId, label, undone: false, lines: lines.map((l) => { const p = products.get(l.productId); return { name: p?.name ?? l.productId, text: unitCount(l.qty, p?.unitLabel ?? "") }; }) });
      window.scrollTo(0, 0);
    } catch (e) { setErr(e instanceof StockError ? e.message : String(e)); setTick((t) => t + 1); }
    finally { setBusy(false); }
  };

  return (
    <div className="stack k-scarico">
      {kits.length > 1 && <div className="chips" style={{ flexWrap: "wrap" }}>{kits.map((k) => <button key={k.id} className={`chip ${k.id === kit.id ? "on" : ""}`} onClick={() => choose(k)}>{k.name}</button>)}</div>}

      <section className="card stack">
        <h2 style={{ margin: 0 }}>{kit.name}</h2>
        <div className="big-stepper">
          <button aria-label="Un kit in meno" disabled={count <= 1} onClick={() => setCount(count - 1)}>−</button>
          <div className="val"><b>{count}</b><span className="muted small">kit da preparare</span></div>
          <button className="plus" aria-label="Un kit in più" onClick={() => setCount(count + 1)}>+</button>
        </div>
      </section>

      {short && <div className="banner warn"><strong>Manca del materiale: non tolgo niente.</strong>
        <span>{most ? `Con quello che risulta in armadio puoi preparare al massimo ${most} kit.` : "Per le righe in rosso fai prima un carico o l'inventario, oppure porta la quantità a 0 per saltarle."}</span></div>}

      <section className="card">
        <h2>Verranno tolti</h2>
        {kit.items.map((i) => {
          const p = products.get(i.productId), l = byId.get(i.productId);
          const qty = kitLineQty(i.qty, count, extra[i.productId]);
          const tune = (d: number) => setExtra({ ...extra, [i.productId]: (extra[i.productId] ?? 0) + d });
          return (
            <div key={i.productId} className={`kit-line ${l && l.missing > 0 ? "bad" : ""}`}>
              <button className="kit-name" onClick={() => onOpenProduct(i.productId)}>
                <span>{p?.name ?? "Prodotto non trovato"}</span>
                <span className="muted small">{l ? `in armadio ${l.available}` : " "}{l && l.expired > 0 ? ` · ${l.expired} scaduti, esclusi` : ""}{l && l.missing > 0 ? ` · ne mancano ${l.missing}` : ""}</span>
              </button>
              <button className="kit-b" aria-label={`Meno ${p?.name ?? ""}`} disabled={qty <= 0} onClick={() => tune(-1)}>−</button>
              <b className="kit-q">{qty}</b>
              <button className="kit-b" aria-label={`Più ${p?.name ?? ""}`} onClick={() => tune(1)}>+</button>
            </div>
          );
        })}
        <p className="muted small" style={{ margin: "10px 0 0" }}>I − e + delle righe valgono solo per questa volta. Prendo prima i lotti che scadono prima.</p>
      </section>

      {err && <div className="banner warn">{err}</div>}
      <button className="confirm-out big" disabled={!plan || short || busy || total === 0} onClick={() => void confirm()}>Prepara {count} kit</button>
      <button className="list-btn" onClick={onManage}><Icon name="gear" size={18} />Modifica i kit</button>
    </div>
  );
}
