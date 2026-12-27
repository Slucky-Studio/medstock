import { useEffect, useState } from "react";
import { normalizeCode, unitCount } from "../domain/index.ts";
import { addCode, getProduct, removeCode, setNeed } from "../storage/catalogRepo.ts";
import { isAppCode, type CodeRow, type ProductRow } from "../storage/db.ts";
import { CameraView } from "./CameraView.tsx";
import { QtyInput } from "./QtyInput.tsx";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const show = (n: number | null) => (n === null ? "" : String(n).replace(".", ","));
/** "" = non indicato. */
export const parseNeed = (t: string): number | null => { const n = Number(t.replace(",", ".")); return t.trim() && Number.isFinite(n) && n > 0 ? n : null; };

export function NeedInputs({ week, month, onChange }: { week: string; month: string; onChange: (week: string, month: string) => void }) {
  const clean = (v: string) => v.replace(/[^0-9.,]/g, "").slice(0, 6);
  return (
    <div className="duo">
      <label className="field"><span className="lab">A settimana</span><input className="text" inputMode="decimal" placeholder="–" value={week} onChange={(e) => onChange(clean(e.target.value), month)} /></label>
      <label className="field"><span className="lab">Al mese</span><input className="text" inputMode="decimal" placeholder="–" value={month} onChange={(e) => onChange(week, clean(e.target.value))} /></label>
    </div>
  );
}

export function NeedEditor({ p, onSaved }: { p: ProductRow; onSaved?: () => void }) {
  const [week, setWeek] = useState(show(p.needPerWeek));
  const [month, setMonth] = useState(show(p.needPerMonth));
  const [saved, setSaved] = useState({ week: show(p.needPerWeek), month: show(p.needPerMonth) });
  return (
    <div className="stack" style={{ gap: 8 }}>
      <b style={{ fontWeight: 500 }}>Fabbisogno indicativo</b>
      <NeedInputs week={week} month={month} onChange={(w, m) => { setWeek(w); setMonth(m); }} />
      {(week !== saved.week || month !== saved.month)
        ? <button className="primary" onClick={() => void setNeed(p.id, parseNeed(week), parseNeed(month)).then(() => { setSaved({ week, month }); onSaved?.(); })}>Salva fabbisogno</button>
        : <span className="muted small">Solo informativo: serve a suggerire la scorta minima.</span>}
    </div>
  );
}

export function CodesEditor({ id, unitLabel }: { id: string; unitLabel: string }) {
  const [codes, setCodes] = useState<CodeRow[]>([]);
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState("");
  const [per, setPer] = useState(1);
  const [scanning, setScanning] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = () => void getProduct(id).then((d) => setCodes(d?.codes ?? []));
  useEffect(load, [id]);
  const close = () => { setAdding(false); setScanning(false); setCode(""); setPer(1); setErr(null); };
  return (
    <div className="stack" style={{ gap: 8 }}>
      <b style={{ fontWeight: 500 }}>Codici</b>
      {!codes.length && <span className="muted small">Nessun codice.</span>}
      {codes.map((c) => (
        <div key={c.id} className="code-line">
          <span><code>{c.raw}</code><span className="muted small">vale {unitCount(c.unitsPerScan, unitLabel)}{isAppCode(c) ? "" : " · da Notion"}</span></span>
          {isAppCode(c) && <button aria-label={`Togli il codice ${c.raw}`} onClick={() => void removeCode(c.id).then(load)}>✕</button>}
        </div>
      ))}
      {!adding ? <button className="list-btn" onClick={() => setAdding(true)}>+ Aggiungi un codice</button> : <>
        <input className="text" aria-label="Codice" placeholder="Scrivilo o scansionalo" autoCapitalize="characters" autoCorrect="off" value={code} onChange={(e) => { setCode(e.target.value); setErr(null); }} />
        {scanning
          ? <CameraView onSymbols={(s) => { const best = s.find((x) => normalizeCode(x.text).gs1) ?? s[0]; if (best) { setCode(best.text); setErr(null); setScanning(false); } }} />
          : <button className="list-btn" onClick={() => setScanning(true)}>Scansiona il codice</button>}
        <span className="muted small">Un codice letto vale ({unitLabel})</span>
        <div className="big-stepper">
          <button onClick={() => setPer(Math.max(1, per - 1))} aria-label="Meno">−</button>
          <div className="val"><QtyInput value={per} onChange={setPer} label="Pezzi per codice" /></div>
          <button className="plus" onClick={() => setPer(per + 1)} aria-label="Più">+</button>
        </div>
        {err && <div className="banner warn">{err}</div>}
        <button className="primary" disabled={!code.trim() || per < 1} onClick={() => void addCode(id, code, per).then(() => { close(); load(); }, (e: unknown) => setErr(errText(e)))}>Salva codice</button>
        <button className="list-btn" onClick={close}>Annulla</button>
      </>}
    </div>
  );
}
