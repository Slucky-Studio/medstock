import { useEffect, useRef, useState } from "react";
import { scrollToTop } from "./scroll.ts";
import { companionsFor, countPhotos, unitCount, type KitItem, type KitLinePlan, type PhotoRead } from "../domain/index.ts";
import { imageFileToImageData } from "../scanner/camera.ts";
import { decode, warmUpDecoder } from "../scanner/decoder.ts";
import { listProducts } from "../storage/catalogRepo.ts";
import { undoKit } from "../storage/kitRepo.ts";
import { getRules, planPhoto, readPhoto, unloadPhoto, type PhotoLine } from "../storage/photoRepo.ts";
import { db, type ProductRow } from "../storage/db.ts";
import { StockError } from "../storage/stockRepo.ts";
import { Icon } from "./Icons.tsx";
import { QtyInput } from "./QtyInput.tsx";
import { UnknownCodes } from "./UnknownCodes.tsx";
import { ManualCode } from "./ManualCode.tsx";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function PhotoUnload({ onDone }: { onDone: () => void }) {
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [noCode, setNoCode] = useState<ProductRow[]>([]);
  const [rules, setRules] = useState(new Map<string, KitItem[]>());
  const [reads, setReads] = useState<PhotoRead[][]>([]);
  const [manual, setManual] = useState<string[]>([]);
  /** Quantità corrette a mano: vincono su quelle contate. */
  const [fixed, setFixed] = useState<Record<string, number>>({});
  const [plan, setPlan] = useState<KitLinePlan[]>([]);
  const [shots, setShots] = useState(0);
  const [unknown, setUnknown] = useState<string[]>([]);
  const lastTexts = useRef<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [noRead, setNoRead] = useState(false);
  const [typing, setTyping] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ groupId: string; undone: boolean; lines: { name: string; text: string }[] } | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    warmUpDecoder();
    void Promise.all([listProducts(), db.codes.toArray(), getRules()]).then(([p, codes, r]) => {
      const coded = new Set(codes.map((c) => c.productId));
      setProducts(p); setNoCode(p.filter((x) => !coded.has(x.id))); setRules(r);
    });
  }, []);

  const counted = countPhotos(reads);
  const own = [...counted.map((c) => c.productId), ...manual.filter((id) => !counted.some((c) => c.productId === id))];
  const ownQty = (id: string) => fixed[id] ?? counted.find((c) => c.productId === id)?.units ?? 1;
  const auto = companionsFor(own.filter((id) => ownQty(id) > 0), rules).filter((a) => !own.includes(a.productId));
  const lines: (PhotoLine & { note: string })[] = [
    ...own.map((id) => ({ productId: id, qty: ownQty(id), lots: counted.find((c) => c.productId === id)?.lots ?? [], note: counted.some((c) => c.productId === id) ? "" : "aggiunto a mano" })),
    ...auto.map((a) => ({ productId: a.productId, qty: fixed[a.productId] ?? a.qty, lots: [], note: `va insieme a ${products.find((p) => p.id === a.becauseOf)?.name ?? ""}` })),
  ];
  const key = JSON.stringify(lines);
  useEffect(() => { let live = true; void planPhoto(lines).then((p) => { if (live) setPlan(p); }); return () => { live = false; }; }, [key, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Codici letti da una foto o scritti a mano. */
  const take = async (texts: string[]) => {
    const r = await readPhoto(texts);
    lastTexts.current = texts;
    setReads((prev) => [...prev, r.reads]);
    setShots((n) => n + 1); setUnknown(r.unknown);
    // Si ricontano solo i materiali presenti in questa foto: le altre correzioni restano.
    setFixed((f) => Object.fromEntries(Object.entries(f).filter(([id]) => !r.reads.some((x) => x.productId === id))));
    if (!r.reads.length) setErr("Nessun materiale riconosciuto nella foto. Riprova più vicino e con più luce, oppure aggiungi a mano.");
  };

  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setErr(null);
    try {
      const res = await decode(await imageFileToImageData(file), true);
      if (!res.ok) throw new Error(`Errore di lettura: ${res.error}`);
      setNoRead(!res.symbols.length);
      await take(res.symbols.map((s) => s.text));
    } catch (e) { setErr(errText(e)); }
    finally { setBusy(false); }
  };

  /** Dopo aver collegato un codice si rilegge l'ultima foto: la confezione entra subito nella lista. */
  const onAdded = async (_text: string, productId: string) => {
    const r = await readPhoto(lastTexts.current);
    setReads((prev) => [...prev.slice(0, -1), r.reads]);
    setUnknown(r.unknown); setErr(null);
    setFixed((f) => Object.fromEntries(Object.entries(f).filter(([id]) => id !== productId)));
    const [p, codes] = await Promise.all([listProducts(), db.codes.toArray()]);
    const coded = new Set(codes.map((c) => c.productId));
    setProducts(p); setNoCode(p.filter((x) => !coded.has(x.id)));
  };

  const photoButton = (text: string, cls: string) => (
    <label className={`button ${cls} ${busy ? "disabled" : ""}`}>
      <Icon name="foto" size={20} />{busy ? "Leggo la foto…" : text}
      <input type="file" accept="image/*" hidden disabled={busy} onChange={(e) => { void onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
    </label>
  );

  if (done) {
    return (
      <div className="stack">
        <div className={`banner ${done.undone ? "warn" : "ok"}`}><strong>{done.undone ? "Annullato: i materiali sono tornati nell'armadio." : "Fatto: scaricato dall'armadio."}</strong></div>
        <section className="card">{done.lines.map((l) => <div key={l.name} className="kv"><span>{l.name}</span><b>{l.text}</b></div>)}</section>
        {err && <div className="banner warn">{err}</div>}
        <button className="primary big" onClick={onDone}>Torna alla Home</button>
        {!done.undone && <button className="list-btn" disabled={busy} onClick={() => { setBusy(true); void undoKit(done.groupId).then(() => setDone({ ...done, undone: true }), (e: unknown) => setErr(errText(e))).finally(() => setBusy(false)); }}>Ho sbagliato: annulla tutto</button>}
      </div>
    );
  }

  const nameOf = (id: string) => products.find((p) => p.id === id);
  const planOf = new Map(plan.map((p) => [p.productId, p]));
  const short = plan.some((p) => p.missing > 0);
  const total = lines.reduce((a, l) => a + l.qty, 0);
  const add = (id: string) => { setManual((m) => [...m, id]); setErr(null); };
  const free = products.filter((p) => !lines.some((l) => l.productId === p.id));

  const confirm = () => {
    setBusy(true); setErr(null);
    void unloadPhoto(lines).then((groupId) => {
      setDone({ groupId, undone: false, lines: lines.filter((l) => l.qty > 0).map((l) => ({ name: nameOf(l.productId)?.name ?? l.productId, text: unitCount(l.qty, nameOf(l.productId)?.unitLabel ?? "") })) });
      scrollToTop();
    }, (e: unknown) => { setErr(e instanceof StockError ? e.message : errText(e)); setTick((t) => t + 1); }).finally(() => setBusy(false));
  };

  return (
    <div className="stack k-scarico">
      {!lines.length && <p className="muted" style={{ margin: 0 }}>Appoggia i materiali con le etichette in vista e scatta una foto. Poi controlli la lista.</p>}
      {shots === 0 && photoButton("Scatta o Scegli foto", "primary big")}
      {noRead && <button className="list-btn" onClick={() => setTyping(true)}><Icon name="matita" size={18} />Non lo legge? Inserisci manualmente</button>}
      {typing && <ManualCode onClose={() => setTyping(false)} onCode={(code) => { setTyping(false); setNoRead(false); setErr(null); void take([code]).then(() => setErr(null), (e: unknown) => setErr(errText(e))); }} />}
      <UnknownCodes texts={unknown} onAdded={(t, id) => void onAdded(t, id)} />
      {short && <div className="banner warn"><strong>Manca del materiale: non tolgo niente.</strong><span>Correggi le righe in rosso, oppure porta la quantità a 0 per saltarle.</span></div>}
      {lines.length > 0 && <section className="card">
        <h2>Verranno tolti</h2>
        {lines.map((l) => {
          const p = nameOf(l.productId), x = planOf.get(l.productId);
          const set = (n: number) => setFixed((f) => ({ ...f, [l.productId]: Math.max(0, n) }));
          return (
            <div key={l.productId} className={`kit-line wide ${x && x.missing > 0 ? "bad" : ""}`}>
              <div className="kit-name">
                <span>{p?.name ?? "Prodotto non trovato"}</span>
                <span className="muted small">{[l.note, x ? `in armadio ${x.available}` : "", x && x.missing > 0 ? `ne mancano ${x.missing}` : ""].filter(Boolean).join(" · ")}</span>
              </div>
              <button className="kit-b" aria-label={`Meno ${p?.name ?? ""}`} disabled={l.qty <= 0} onClick={() => set(l.qty - 1)}>−</button>
              <QtyInput value={l.qty} onChange={set} label={`Quantità di ${p?.name ?? ""}`} />
              <button className="kit-b" aria-label={`Più ${p?.name ?? ""}`} onClick={() => set(l.qty + 1)}>+</button>
            </div>
          );
        })}
      </section>}

      {noCode.some((p) => !lines.some((l) => l.productId === p.id)) && <>
        <span className="muted small">Senza codice (tocca per aggiungere)</span>
        <div className="photo-chips">{noCode.filter((p) => !lines.some((l) => l.productId === p.id)).map((p) => <button key={p.id} className="chip" onClick={() => add(p.id)}>+ {p.name}</button>)}</div>
      </>}
      <select className="text" aria-label="Aggiungi un altro materiale" value="" onChange={(e) => { if (e.target.value) add(e.target.value); }}>
        <option value="">Aggiungi un altro materiale…</option>
        {free.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      {shots > 0 && photoButton("Aggiungi un'altra foto", "list-btn")}
      {err && <div className="banner warn">{err}</div>}
      {lines.length > 0 && <button className="confirm-out big" disabled={busy || short || total === 0 || plan.length !== lines.length} onClick={confirm}>Scarica</button>}
    </div>
  );
}
