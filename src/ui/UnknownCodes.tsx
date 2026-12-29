import { useEffect, useState } from "react";
import { normalizeCode, suggestForCode } from "../domain/index.ts";
import { addCode, addProduct, listProducts } from "../storage/catalogRepo.ts";
import { db, type ProductRow } from "../storage/db.ts";
import { Icon } from "./Icons.tsx";
import { UNITS } from "./MaterialExtras.tsx";
import { QtyInput } from "./QtyInput.tsx";
import { Sheet } from "./Sheet.tsx";

const NEW = "+new";
/** Di un codice GS1 si tiene il GTIN: lotto e scadenza sono del singolo carico. */
const codeOf = (text: string) => normalizeCode(text).gs1?.gtin ?? text.trim();

/** Codici letti ma non nel catalogo: si collegano a un materiale, esistente o nuovo. */
export function UnknownCodes({ texts, onAdded, onOpenChange }: {
  texts: readonly string[];
  onAdded: (text: string, productId: string) => void;
  onOpenChange?: (open: boolean) => void;
}) {
  const [active, setActive] = useState<string | null>(null);
  const toggle = (t: string | null) => { setActive(t); onOpenChange?.(t !== null); };
  const list = [...new Map(texts.map((t) => [codeOf(t), t])).entries()];
  if (!list.length) return null;
  return (
    <section className="card">
      <h2>{list.length === 1 ? "Codice sconosciuto" : "Codici sconosciuti"}</h2>
      <div className="stack" style={{ gap: 8 }}>
        {list.map(([code, t]) => <div key={code} className="stack" style={{ gap: 4 }}>
          <code style={{ overflowWrap: "anywhere" }}>{code}</code>
          <button className="list-btn" onClick={() => toggle(t)}>Aggiungi a un materiale</button>
        </div>)}
      </div>
      {active && <AddSheet text={active} onClose={() => toggle(null)} onSaved={(id) => { toggle(null); onAdded(active, id); }} />}
    </section>
  );
}

function AddSheet({ text, onClose, onSaved }: { text: string; onClose: () => void; onSaved: (productId: string) => void }) {
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [target, setTarget] = useState("");
  const [similar, setSimilar] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [unit, setUnit] = useState(UNITS[0]!);
  const [per, setPer] = useState(1);
  const [fromCode, setFromCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const code = codeOf(text);

  useEffect(() => {
    void Promise.all([listProducts(), db.codes.toArray()]).then(([p, codes]) => {
      const ids = new Set(p.map((x) => x.id));
      const s = suggestForCode(text, codes.filter((c) => ids.has(c.productId)));
      setProducts(p);
      if (s.productId) { setTarget(s.productId); setSimilar(s.productId); }
      if (s.units) { setPer(s.units); setFromCode(true); }
    });
  }, [text]);

  const chosen = products.find((p) => p.id === target);
  const save = () => {
    setBusy(true); setErr(null);
    const job = target === NEW
      ? addProduct({ name, unitLabel: unit, icon: "scatola", code, unitsPerScan: per, needPerWeek: null, needPerMonth: null })
      : addCode(target, code, per).then(() => target);
    void job.then(onSaved, (e: unknown) => { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); });
  };

  return (
    <Sheet label="Aggiungi il codice" onClose={onClose}>
      <div className="stack">
        <h2 style={{ margin: 0 }}>A quale materiale?</h2>
        <code style={{ overflowWrap: "anywhere" }}>{code}</code>
        <select className="text" aria-label="Materiale" value={target} onChange={(e) => { setTarget(e.target.value); setErr(null); }}>
          <option value="">Scegli il materiale…</option>
          <option value={NEW}>+ Nuovo materiale</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {similar && target === similar && <span className="muted small"><Icon name="etichetta" size={14} /> Proposto: somiglia a un suo codice. Controlla.</span>}
        {target === NEW && <>
          <input className="text" aria-label="Nome del materiale" placeholder="Nome del materiale" value={name} onChange={(e) => { setName(e.target.value); setErr(null); }} />
          <label className="field"><span className="lab">Si conta in</span><select className="text" value={unit} onChange={(e) => setUnit(e.target.value)}>{UNITS.map((u) => <option key={u} value={u}>{u}</option>)}</select></label>
        </>}
        <span className="muted small">Una lettura vale ({target === NEW ? unit : chosen?.unitLabel ?? "pezzi"}){fromCode ? " · scritto nel codice" : ""}</span>
        <div className="big-stepper">
          <button onClick={() => setPer(Math.max(1, per - 1))} aria-label="Meno">−</button>
          <div className="val"><QtyInput value={per} onChange={setPer} label="Pezzi per codice" /></div>
          <button className="plus" onClick={() => setPer(per + 1)} aria-label="Più">+</button>
        </div>
        {err && <div className="banner warn">{err}</div>}
        <button className="primary big" disabled={busy || !target || per < 1 || (target === NEW && !name.trim())} onClick={save}>Salva</button>
      </div>
    </Sheet>
  );
}
