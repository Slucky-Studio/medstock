import { useEffect, useRef, useState } from "react";
import { scrollToTop } from "./scroll.ts";
import { countPhotos, singularUnit, unitCount, type PhotoRead } from "../domain/index.ts";
import { imageFileToImageData } from "../scanner/camera.ts";
import { decode, warmUpDecoder } from "../scanner/decoder.ts";
import { listProducts } from "../storage/catalogRepo.ts";
import { loadDelivery, undoKit, type DeliveryLine } from "../storage/kitRepo.ts";
import { readPhoto } from "../storage/photoRepo.ts";
import { allTotals } from "../storage/stockRepo.ts";
import { db, type ProductRow } from "../storage/db.ts";
import { ExpiryInput } from "./ExpiryInput.tsx";
import { Icon } from "./Icons.tsx";
import { LotSuggestions } from "./LotSuggestions.tsx";
import { QtyInput } from "./QtyInput.tsx";
import { UnknownCodes } from "./UnknownCodes.tsx";
import { ManualCode } from "./ManualCode.tsx";

interface Line extends DeliveryLine { key: string; manual: boolean }

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const fmtExp = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("it-IT");

/** Carico da una foto: i codici danno materiale, quantità, lotto e scadenza; tutto si può correggere. */
export function PhotoLoad({ onDone }: { onDone: () => void }) {
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [noCode, setNoCode] = useState<ProductRow[]>([]);
  const [counted, setCounted] = useState(new Set<string>());
  const [lines, setLines] = useState<Line[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [shots, setShots] = useState(0);
  const [unknown, setUnknown] = useState<string[]>([]);
  const last = useRef<{ texts: string[]; reads: PhotoRead[] }>({ texts: [], reads: [] });
  const [busy, setBusy] = useState(false);
  const [noRead, setNoRead] = useState(false);
  const [typing, setTyping] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ groupId: string; undone: boolean; lines: { key: string; name: string; text: string }[] } | null>(null);

  useEffect(() => {
    warmUpDecoder();
    void Promise.all([listProducts(), db.codes.toArray(), allTotals()]).then(([p, codes, t]) => {
      const coded = new Set(codes.map((c) => c.productId));
      setProducts(p); setNoCode(p.filter((x) => !coded.has(x.id))); setCounted(new Set(t.keys()));
    });
  }, []);

  const patch = (key: string, x: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...x } : l)));
  const add = (productId: string) => { setErr(null); setLines((ls) => [...ls, { key: `${productId}|m${Date.now()}`, productId, qty: 1, lotNumber: null, expiry: null, manual: true }]); };

  /** Codici letti da una foto o scritti a mano. */
  const take = async (texts: string[]) => {
    const r = await readPhoto(texts);
    last.current = { texts, reads: r.reads };
    setShots((n) => n + 1); setUnknown(r.unknown);
    if (!r.reads.length) setErr("Nessun materiale riconosciuto nella foto. Riprova più vicino e con più luce, oppure aggiungi a mano.");
    setLines((prev) => addShot(prev, r.reads));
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

  /** Dopo aver collegato un codice si rilegge l'ultima foto e si aggiunge solo la differenza. */
  const onAdded = async () => {
    const before = last.current.reads, r = await readPhoto(last.current.texts);
    last.current = { ...last.current, reads: r.reads };
    setUnknown(r.unknown); setErr(null);
    const was = new Map(addShot([], before).map((l) => [l.key, l.qty]));
    setLines((ls) => {
      const out = ls.map((l) => ({ ...l }));
      for (const n of addShot([], r.reads)) {
        const diff = n.qty - (was.get(n.key) ?? 0);
        if (diff <= 0) continue;
        const same = out.find((l) => l.key === n.key);
        if (same) same.qty += diff; else out.push({ ...n, qty: diff });
      }
      return out;
    });
    const [p, codes, t] = await Promise.all([listProducts(), db.codes.toArray(), allTotals()]);
    const coded = new Set(codes.map((c) => c.productId));
    setProducts(p); setNoCode(p.filter((x) => !coded.has(x.id))); setCounted(new Set(t.keys()));
  };

  const photoButton = (text: string, cls: string) => (
    <label className={`button ${cls} ${busy ? "disabled" : ""}`}>
      <Icon name="foto" size={20} />{busy ? "Leggo la foto…" : text}
      <input type="file" accept="image/*" hidden disabled={busy} onChange={(e) => { void onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
    </label>
  );

  const byId = new Map(products.map((p) => [p.id, p]));
  const nameOf = (id: string) => byId.get(id)?.name ?? "Prodotto non trovato";

  if (done) {
    return (
      <div className="stack">
        <div className={`banner ${done.undone ? "warn" : "ok"}`}><strong>{done.undone ? "Annullato: il carico è stato tolto." : "Fatto: caricato nell'armadio."}</strong></div>
        <section className="card">{done.lines.map((l) => <div key={l.key} className="kv"><span>{l.name}</span><b>{l.text}</b></div>)}</section>
        {err && <div className="banner warn">{err}</div>}
        <button className="primary big" onClick={onDone}>Torna alla Home</button>
        {!done.undone && <button className="list-btn" disabled={busy} onClick={() => { setBusy(true); setErr(null); void undoKit(done.groupId).then(() => setDone({ ...done, undone: true }), (e: unknown) => setErr(errText(e))).finally(() => setBusy(false)); }}>Ho sbagliato: annulla tutto</button>}
      </div>
    );
  }

  const used = lines.filter((l) => l.qty > 0);
  const never = new Set(used.filter((l) => !counted.has(l.productId)).map((l) => l.productId)).size;
  const chips = noCode.filter((p) => !lines.some((l) => l.productId === p.id));

  const confirm = () => {
    setBusy(true); setErr(null);
    void loadDelivery("Carico da foto", used, "scansione").then((groupId) => {
      setDone({ groupId, undone: false, lines: used.map((l) => ({ key: l.key, name: nameOf(l.productId), text: `+${unitCount(l.qty, byId.get(l.productId)?.unitLabel ?? "")}` })) });
      scrollToTop();
    }, (e: unknown) => setErr(errText(e))).finally(() => setBusy(false));
  };

  return (
    <div className="stack k-carico">
      {!lines.length && <p className="muted" style={{ margin: 0 }}>Appoggia il materiale arrivato con le etichette in vista e scatta una foto, o scegline una dalla libreria. Poi controlli la lista.</p>}
      {shots === 0 && photoButton("Scatta o Scegli foto", "primary big")}
      {noRead && <button className="list-btn" onClick={() => setTyping(true)}><Icon name="matita" size={18} />Non lo legge? Inserisci manualmente</button>}
      {typing && <ManualCode onClose={() => setTyping(false)} onCode={(code) => { setTyping(false); setNoRead(false); setErr(null); void take([code]).then(() => setErr(null), (e: unknown) => setErr(errText(e))); }} />}
      <UnknownCodes texts={unknown} onAdded={() => void onAdded()} />
      {lines.length > 0 && <section className="card">
        <h2>Verranno aggiunti</h2>
        {lines.map((l) => {
          const p = byId.get(l.productId), name = nameOf(l.productId), isOpen = open === l.key;
          const info = [l.manual && "aggiunto a mano", l.lotNumber && `lotto ${l.lotNumber}`, l.expiry && `scade ${fmtExp(l.expiry)}`].filter(Boolean).join(" · ");
          return (
            <div key={l.key} className="dl">
              <div className={`kit-line wide ${l.qty === 0 ? "off" : ""}`}>
                <button className="kit-name" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : l.key)}>
                  <span>{name}</span>
                  <span className="muted small">{isOpen ? "▴" : "▾"} {l.qty === 1 ? singularUnit(p?.unitLabel ?? "") : p?.unitLabel}{info ? ` · ${info}` : ""}</span>
                </button>
                <button className="kit-b" aria-label={`Meno ${name}`} disabled={l.qty <= 0} onClick={() => patch(l.key, { qty: l.qty - 1 })}>−</button>
                <QtyInput label={`Quantità ${name}`} value={l.qty} onChange={(qty) => patch(l.key, { qty })} />
                <button className="kit-b" aria-label={`Più ${name}`} onClick={() => patch(l.key, { qty: l.qty + 1 })}>+</button>
              </div>
              {isOpen && <div className="dl-more">
                <div className="duo">
                  <label className="field"><span className="lab"><Icon name="calendario" size={16} />Scadenza</span><ExpiryInput value={l.expiry ?? ""} onChange={(v) => patch(l.key, { expiry: v || null })} /></label>
                  <label className="field"><span className="lab"><Icon name="etichetta" size={16} />Lotto</span><input className="text" placeholder="es. 26D15-T" value={l.lotNumber ?? ""} onChange={(e) => patch(l.key, { lotNumber: e.target.value || null })} /></label>
                </div>
                <LotSuggestions productId={l.productId} lotNumber={l.lotNumber ?? ""} expiry={l.expiry ?? ""} onPick={(n, e) => patch(l.key, { lotNumber: n || null, expiry: e || null })} />
                <button className="danger" onClick={() => { setLines((ls) => ls.filter((x) => x.key !== l.key)); setOpen(null); }}>Togli dalla lista</button>
              </div>}
            </div>
          );
        })}
        <p className="muted small" style={{ margin: "10px 0 0" }}>Tocca il nome per lotto e scadenza.</p>
      </section>}

      {chips.length > 0 && <>
        <span className="muted small">Senza codice (tocca per aggiungere)</span>
        <div className="photo-chips">{chips.map((p) => <button key={p.id} className="chip" onClick={() => add(p.id)}>+ {p.name}</button>)}</div>
      </>}
      <select className="text" aria-label="Aggiungi un altro materiale" value="" onChange={(e) => { if (e.target.value) add(e.target.value); }}>
        <option value="">Aggiungi un altro materiale…</option>
        {products.filter((p) => !lines.some((l) => l.productId === p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      {shots > 0 && photoButton("Aggiungi un'altra foto", "list-btn")}
      {never > 0 && <div className="banner warn"><strong>{never === 1 ? "1 materiale è ancora da contare." : `${never} materiali sono ancora da contare.`}</strong><span>Se in armadio ne hai già, fai prima l'inventario.</span></div>}
      {err && <div className="banner warn">{err}</div>}
      {lines.length > 0 && <button className="confirm-in big" disabled={busy || !used.length} onClick={confirm}>Carica</button>}
    </div>
  );
}

/** Aggiunge alla lista quanto letto in una foto: una riga per materiale e lotto. */
function addShot(prev: Line[], reads: PhotoRead[]): Line[] {
  const out = prev.map((l) => ({ ...l }));
  const push = (productId: string, lotNumber: string | null, expiry: string | null, qty: number) => {
    const same = out.find((l) => !l.manual && l.productId === productId && (l.lotNumber ?? "") === (lotNumber ?? "") && l.expiry === expiry);
    if (same) same.qty += qty; else out.push({ key: `${productId}|${lotNumber ?? ""}|${expiry ?? ""}`, productId, qty, lotNumber, expiry, manual: false });
  };
  for (const c of countPhotos([reads])) {
    const own = reads.filter((r) => r.productId === c.productId);
    for (const l of c.lots) {
      const r = own.find((x) => x.lot?.toUpperCase() === l.lot);
      push(c.productId, l.lot, r?.expiry ?? null, l.units);
    }
    const rest = c.units - c.lots.reduce((a, l) => a + l.units, 0);
    if (rest > 0) push(c.productId, null, own.find((x) => !x.lot)?.expiry ?? null, rest);
  }
  return out;
}
