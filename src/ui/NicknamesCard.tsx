import { useEffect, useState } from "react";
import { addNickname, getNicknames, removeNickname } from "../storage/voiceRepo.ts";
import { useRefresh } from "./useRefresh.ts";

/** Scheda prodotto: soprannomi usati dai comandi a voce. */
export function NicknamesCard({ productId, productName }: { productId: string; productName: string }) {
  const [names, setNames] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const load = () => void getNicknames(productId).then(setNames);
  useEffect(load, [productId]);
  useRefresh(load);
  const add = async () => {
    setErr(null);
    try { await addNickname(productId, text); setText(""); load(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <section className="card">
      <h2>Soprannomi <span className="muted small" style={{ fontWeight: 400 }}>per i comandi a voce</span></h2>
      <div className="stack" style={{ gap: 10 }}>
        {names.length > 0 && <div className="nick-list">
          {names.map((n) => <button key={n} className="chip" aria-label={`Togli il soprannome ${n}`} onClick={() => void removeNickname(productId, n).then(load)}>{n}<span className="muted"> ✕</span></button>)}
        </div>}
        <form className="nick-add" onSubmit={(e) => { e.preventDefault(); void add(); }}>
          <input className="text" aria-label={`Nuovo soprannome per ${productName}`} placeholder="es. come lo chiami tu" value={text} onChange={(e) => setText(e.target.value)} />
          <button type="submit" className="primary" disabled={!text.trim()}>Aggiungi</button>
        </form>
        {err && <div className="banner warn">{err}</div>}
      </div>
    </section>
  );
}
