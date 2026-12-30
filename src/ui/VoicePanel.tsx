import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  LOOSE, autonomy, lasts, untilText, draftProblems, draftQuantity, draftSentence, interpret, kitDraft, looseName, packName, toDraft, unitCount, withProduct,
  type Direction, type DraftLine, type VoiceLot, type VoiceProduct, type VoiceResult,
} from "../domain/index.ts";
import { addNickname, loadVoiceData, movedBetween, saveVoice, type VoiceData } from "../storage/voiceRepo.ts";
import { localToday } from "../storage/kitRepo.ts";
import type { Screen } from "./App.tsx";
import { ExpiryInput } from "./ExpiryInput.tsx";
import { Icon } from "./Icons.tsx";
import { lotLabel } from "./MovementForm.tsx";
import { MediIcon } from "./MediIcon.tsx";
import { LotSuggestions } from "./LotSuggestions.tsx";
import { PresetList } from "./PresetList.tsx";
import { getSettings } from "../storage/settingsRepo.ts";
import { QtyInput } from "./QtyInput.tsx";
import { requestRefresh, useRefresh } from "./useRefresh.ts";

const UNKNOWN: Record<Extract<VoiceResult, { kind: "unknown" }>["reason"], string> = {
  negation: "La frase contiene «non»: per sicurezza non propongo niente. Dilla in un altro modo.",
  ordered: "Ordinare non cambia l'armadio. Quando il materiale arriva, dimmi per esempio «sono arrivate 10 garze».",
  undo: "Per annullare un comando apri lo Storico, tocca il comando e poi «Annulla».",
  delivery: "Dimmi cosa è arrivato, per esempio «sono arrivate 10 garze». Gli elenchi completi sono in Carica → Carichi rapidi.",
  kit: "Non ho ancora uno scarico rapido da usare: crealo in Scarica → Scarichi rapidi, oppure dimmi i singoli materiali.",
  nothing: "Non ho capito. Prova con una frase come quelle qui sotto.",
};
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

type View =
  | { kind: "idle" }
  | { kind: "message"; text: string }
  | { kind: "answer"; result: Extract<VoiceResult, { kind: "stock" | "expiry" | "usage" | "reorder" | "list" | "recount" | "autonomy" }> }
  | { kind: "draft"; key: number; lines: DraftLine[]; /** Consegna o kit da cui arrivano le righe. */ from?: { kitId: string; count: number; except: string[] } }
  | { kind: "pickkit"; result: Extract<VoiceResult, { kind: "kit" }> };

/** Risposta già pronta, da aprire in una schermata sopra quella iniziale di Medi. */
export interface MediAnswer { text: string; view: View; data: VoiceData; error: string | null }

/** Prodotti dell'ultimo comando, per "e quante ne restano?". Vale finché l'app resta aperta. */
let lastIds: string[] = [];
/** Avviso "Salvato" da mostrare sulla schermata iniziale di Medi dopo la conferma. */
let justSaved: string | null = null;
/** Il campo è alto due righe e cresce solo se la frase è più lunga. */
const grow = (el: HTMLTextAreaElement) => { el.style.height = ""; if (el.scrollHeight > el.clientHeight + 1) el.style.height = `${Math.min(el.scrollHeight + 4, 190)}px`; };
const TOAST_MS = 3500;

/** Comandi a voce: si detta (o si scrive) in un normale campo di testo, l'interprete propone, si salva solo con "Conferma". */
export function VoicePanel({ init, go, onBack, onClose }: {
  /** Assente = schermata iniziale di Medi. Presente = schermata con una risposta: il gesto indietro riporta a quella iniziale. */
  init?: MediAnswer; go: (s: Screen) => void; onBack: () => void; onClose: () => void;
}) {
  // Campo "non controllato": riscriverne il valore durante la dettatura di iOS la interromperebbe.
  const area = useRef<HTMLTextAreaElement>(null);
  const [data, setData] = useState<VoiceData | null>(init?.data ?? null);
  const [view, setView] = useState<View>(init?.view ?? { kind: "idle" });
  const [err, setErr] = useState<string | null>(init?.error ?? null);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const today = localToday();

  // I dati sono già pronti prima della domanda: si rileggono all'apertura e dopo ogni modifica, non a ogni tocco.
  const latest = useRef<Promise<VoiceData> | null>(null);
  const load = () => {
    const p = loadVoiceData(); latest.current = p;
    return p.then((d) => { if (latest.current === p) setData(d); return d; }, (e: unknown) => { if (latest.current === p) latest.current = null; throw e; });
  };
  /** Ultimo testo inserito a blocchi (dettatura): solo allora si aspetta che iOS finisca di scrivere. */
  const dictatedAt = useRef(0);
  useEffect(() => { void load().catch((e) => setErr(msg(e))); }, []);
  useRefresh(() => { void load(); if (!init && justSaved) { setToast(justSaved); justSaved = null; } });
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), TOAST_MS); return () => clearTimeout(t); }, [toast]);
  const [name, setName] = useState<string | null>(null);
  useEffect(() => { void getSettings().then((x) => setName(x.name.trim())); }, []);
  // Con una risposta a schermo il campo si riduce all'altezza della frase.
  useLayoutEffect(() => {
    const el = area.current; if (!el) return;
    el.style.height = "";
    if (view.kind !== "idle" && view.kind !== "message" && document.activeElement !== el) { el.style.height = "0"; el.style.height = `${el.scrollHeight + 4}px`; }
  }, [view]);
  /** Dalla schermata iniziale la risposta si apre in una schermata nuova; da lì in poi si aggiorna sul posto. */
  const show = (v: View, text: string, d: VoiceData, error: string | null = null) => {
    if (init || v.kind === "message") { setErr(error); setView(v); return; }
    if (area.current) area.current.value = "";
    setView({ kind: "idle" });
    go({ name: "medi", init: { text, view: v, data: d, error } });
  };
  const run = async (preset?: string) => {
    if (busy) return;
    setErr(null); setBusy(true);
    try {
      // Chiude la tastiera e lascia a iOS il tempo di scrivere l'ultima parola dettata.
      const wait = preset === undefined && Date.now() - dictatedAt.current < 3000;
      area.current?.blur();
      if (wait) await new Promise((r) => setTimeout(r, 200));
      dictatedAt.current = 0;
      const text = preset ?? area.current?.value ?? "", d = await (latest.current ?? load());
      if (!d.catalog.length) { setView({ kind: "message", text: "Non riesco a leggere l'elenco dei prodotti. Chiudi e riapri l'app; se succede ancora, importa di nuovo il catalogo." }); return; }
      const r = interpret(text, d.catalog, today, { lastProductIds: lastIds, kits: d.kits });
      const named = r.kind === "movement" ? r.lines : "items" in r ? r.items : [];
      const ids = named.flatMap((x) => (x.match.status === "one" ? [x.match.productId] : []));
      if (named.length) lastIds = ids;
      const products = new Map(d.catalog.map((p) => [p.id, p]));
      if (r.kind === "empty") setView({ kind: "message", text: "Il campo è vuoto: detta o scrivi una frase." });
      else if (r.kind === "unknown") setView({ kind: "message", text: UNKNOWN[r.reason] });
      else if (r.kind === "movement") show({ kind: "draft", key: Date.now(), lines: r.lines.map((l, i) => toDraft(`${i}`, l, products, d.lots, today)) }, text, d);
      else if (r.kind === "kit") { if (r.sure && r.kitIds.length === 1) openKit(r.kitIds[0]!, r, d, text); else show({ kind: "pickkit", result: r }, text, d); }
      else show({ kind: "answer", result: r }, text, d);
    } catch (e) { setErr(msg(e)); } finally { setBusy(false); }
  };
  /** Prepara le righe di una consegna o di un kit: da qui in poi si rivedono e si confermano come le altre. */
  const kitView = (kitId: string, count: number, except: string[], d: VoiceData): View => {
    const kit = d.kits.find((k) => k.id === kitId);
    if (!kit) return { kind: "message", text: "Non trovo più questa voce." };
    const lines = kitDraft(kit, count, new Map(d.catalog.map((p) => [p.id, p])), d.lots, today, new Set(except));
    return lines.length ? { kind: "draft", key: Date.now(), lines, from: { kitId, count, except } } : { kind: "message", text: `«${kit.name}» non ha materiali con una quantità.` };
  };
  const openKit = (kitId: string, r: Extract<VoiceResult, { kind: "kit" }>, d: VoiceData, text = "") => {
    const inKit = new Set(d.kits.find((k) => k.id === kitId)?.items.map((i) => i.productId));
    // "tranne le siringhe": se il nome è ambiguo si guarda quali sono in questa consegna.
    const except = r.except.flatMap((x) => { const ids = (x.match.status === "one" ? [x.match.productId] : x.match.status === "many" ? x.match.productIds : x.match.suggestions).filter((id) => inKit.has(id)); return ids.length === 1 ? ids : []; });
    show(kitView(kitId, r.count && r.count > 0 ? r.count : 1, except, d), text, d,
      except.length < r.except.length ? "Non ho capito bene cosa togliere: controlla l'elenco e togli con ✕ quello che manca." : null);
  };
  const confirm = async (lines: DraftLine[], d: VoiceData, label?: string) => {
    if (busy) return;
    setBusy(true); setErr(null);
    const products = new Map(d.catalog.map((p) => [p.id, p]));
    try {
      if (draftProblems(lines, products, d.lots).some(Boolean)) throw new Error("Correggi le righe segnalate.");
      const rows = lines.map((l) => { const p = products.get(l.productId!)!; return { l, p, q: draftQuantity(l, p)! }; });
      lastIds = [...new Set(rows.map(({ p }) => p.id))];
      await saveVoice(rows.map(({ l, p, q }) => ({ productId: p.id, direction: l.direction!, qty: q.total, detail: q.lines, lotId: l.lotId,
        lotNumber: l.lotNumber.trim() || null, expiry: l.expiry || null, remember: l.remember ? l.spoken : null })), label);
      const one = rows[0]!;
      justSaved = label ? `${label}: ${rows.length === 1 ? "1 riga salvata" : `${rows.length} righe salvate`}`
        : rows.length === 1 ? `Salvato: ${one.l.direction === "scarico" ? "−" : "+"}${unitCount(one.q.total, one.p.unitLabel)}` : `Salvati ${rows.length} materiali`;
      onBack();
    } catch (e) { setErr(msg(e)); void load(); } finally { setBusy(false); }
  };
  return (
    <div className={`voice ${view.kind === "idle" || view.kind === "message" ? "" : "small-field"}`} role="region" aria-label="Medi">
      <header className="voice-top"><span className="medi"><span className="medi-ic"><MediIcon size={28} /></span><h1>{name === null ? "\u00a0" : <>Ciao{name ? ` ${name}` : ""},<br />di cosa hai bisogno?</>}</h1></span><button className="round-btn" aria-label="Chiudi" onClick={onClose}>✕</button></header>
      {toast && <div className="toast" role="status"><Icon name="correggi" size={18} />{toast}</div>}
      <div className="stack">
        <textarea id={init ? undefined : "voice-text"} ref={area} className="voice-text" rows={2} defaultValue={init?.text} aria-label="Cosa vuoi fare?" placeholder="Tocca il microfono della tastiera e parla, oppure scrivi"
            autoCapitalize="sentences" enterKeyHint="go"
            onFocus={(e) => grow(e.currentTarget)}
            onInput={(e) => { grow(e.currentTarget); const data = (e.nativeEvent as InputEvent).data; if (data === null || data === undefined || data.length > 1) dictatedAt.current = Date.now(); if (view.kind !== "idle") setView({ kind: "idle" }); }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void run(); } }} />
          <button className="primary big" disabled={busy || !data} onClick={() => void run()}>Chiedi a Medi</button>
        {view.kind === "idle" && <div className="duo">
          <button className="list-btn ph-in" onClick={() => go({ name: "photoin" })}><Icon name="foto" size={18} /> Carica da foto</button>
          <button className="list-btn ph-out" onClick={() => go({ name: "photo" })}><Icon name="foto" size={18} /> Scarica da foto</button>
        </div>}
        {err && <div className="banner err" role="alert">{err}</div>}
        {view.kind === "message" && <div className="banner warn" role="status">{view.text}</div>}
        {(!init || view.kind === "message") && <PresetList onPick={(x) => { if (area.current) area.current.value = x; void run(x); }} />}
        {data && view.kind === "pickkit" && <section className="card stack"><h2>{view.result.type === "carico" ? "Quale carico rapido?" : "Quale scarico rapido?"}</h2>
          {!view.result.sure && view.result.spoken && <div className="banner warn">Non ho trovato «{view.result.spoken}» tra {view.result.type === "carico" ? "i tuoi carichi rapidi" : "i tuoi scarichi rapidi"}.</div>}
          <div className="voice-choice">{view.result.kitIds.map((id) => <button key={id} onClick={() => openKit(id, view.result, data)}>{data.kits.find((k) => k.id === id)?.name}</button>)}</div></section>}
        {data && view.kind === "answer" && <Answer key={JSON.stringify(view.result)} result={view.result} data={data} today={today} onError={setErr} onFix={(id) => go({ name: "move", id, kind: "rettifica", from: { name: "home" } })} onOpen={(id) => go({ name: "product", id, from: { name: "home" } })} />}
        {view.kind === "answer" && <button className="list-btn" onClick={onBack}>Altra domanda</button>}
        {data && view.kind === "draft" && <Draft key={view.key} lines={view.lines} data={data} today={today} busy={busy} setLines={(lines) => { setErr(null); setView(lines.length ? { ...view, lines } : { kind: "idle" }); }}
          onConfirm={() => void confirm(view.lines, data, data.kits.find((k) => k.id === view.from?.kitId)?.name)}
          title={view.from && (() => { const f = view.from, kit = data.kits.find((k) => k.id === f.kitId); return kit && <div className="voice-kit"><div><h2>{kit.name}</h2><span className="muted small">{view.lines.length === 1 ? "1 riga" : `${view.lines.length} righe`} · tocca una riga per cambiarla</span></div>
            {kit.type === "scarico" && <div className="voice-times"><button className="kit-b" aria-label="Una volta in meno" disabled={f.count <= 1} onClick={() => setView(kitView(f.kitId, f.count - 1, f.except, data))}>−</button><b>{f.count} {f.count === 1 ? "volta" : "volte"}</b><button className="kit-b" aria-label="Una volta in più" onClick={() => setView(kitView(f.kitId, f.count + 1, f.except, data))}>+</button></div>}</div>; })()} onFix={(id) => go({ name: "move", id, kind: "rettifica", from: { name: "home" } })} />}
      </div>
    </div>
  );
}

/** Scelta del prodotto: prima quelli possibili, poi l'elenco completo. */
function ProductChoice({ candidates, catalog, onPick }: { candidates: readonly string[]; catalog: readonly VoiceProduct[]; onPick: (p: VoiceProduct) => void }) {
  const near = candidates.map((id) => catalog.find((p) => p.id === id)).filter((p) => p !== undefined).slice(0, 8);
  return <>
    {near.length > 0 && <div className="voice-choice">{near.map((p) => <button key={p.id} onClick={() => onPick(p)}>{p.name}</button>)}</div>}
    <select className="text" aria-label="Scegli il prodotto" value="" onChange={(e) => { const p = catalog.find((x) => x.id === e.target.value); if (p) onPick(p); }}>
      <option value="">{near.length ? "Un altro prodotto…" : "Scegli il prodotto…"}</option>
      {catalog.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  </>;
}

function Draft({ title, lines, data, today, busy, setLines, onConfirm, onFix }: {
  title?: ReactNode; lines: DraftLine[]; data: VoiceData; today: string; busy: boolean; setLines: (l: DraftLine[]) => void; onConfirm: () => void; onFix: (productId: string) => void;
}) {
  /** Righe aperte per la modifica: restano aperte anche quando il problema si risolve (es. mentre si scrive "12"). */
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const products = new Map(data.catalog.map((p) => [p.id, p]));
  const problems = draftProblems(lines, products, data.lots);
  const change = (id: string, f: (l: DraftLine) => DraftLine) => setLines(lines.map((l) => (l.id === id ? f(l) : l)));
  const edit = (id: string, f: (l: DraftLine) => DraftLine) => { if (problems[lines.findIndex((l) => l.id === id)]) setOpen((o) => ({ ...o, [id]: true })); change(id, f); };
  const noVerb = lines.filter((l) => l.direction === null).length;
  const setDir = (l: DraftLine, direction: Direction): DraftLine => ({ ...l, direction });
  const running = new Map<string, number>();
  const bad = problems.filter(Boolean).length;
  const never = lines.filter((l) => l.direction === "carico" && l.productId && data.neverCounted.has(l.productId)).length;
  return <>
    {noVerb > 1 && <section className="card"><h2>È un carico o uno scarico?</h2>
      <div className="grid2"><button className="big" onClick={() => setLines(lines.map((l) => (l.direction ? l : setDir(l, "carico"))))}>Carico</button>
        <button className="big" onClick={() => setLines(lines.map((l) => (l.direction ? l : setDir(l, "scarico"))))}>Scarico</button></div></section>}
    <section className="card voice-lines">
    {title}
    {lines.map((l, i) => {
      const p = l.productId ? products.get(l.productId) : undefined, problem = problems[i];
      const lots = data.lots.get(l.productId ?? "") ?? [], lot = lots.find((x) => x.id === l.lotId);
      const before = running.get(l.productId ?? "") ?? lots.reduce((a, x) => a + x.qty, 0);
      const s = p ? draftSentence(l, p, before) : null;
      if (p && s) running.set(p.id, s.after);
      const name = p?.name ?? (l.spoken ? `«${l.spoken}»` : "Prodotto da scegliere");
      // In un elenco lungo le righe con poca giacenza restano chiuse: basta toccarle.
      const isOpen = open[l.id] ?? (!!problem && problem.code !== "product" && !(problem.code === "stock" && lines.length > 3));
      const q = p ? draftQuantity(l, p) : null;
      const sub = p && // Solo la scadenza: il numero di lotto si vede (e si cambia) toccando la riga.
        [(l.direction === "scarico" ? lot?.expiry : l.expiry) ?? ""].filter(Boolean).map((e) => `${lotLabel({ lotNumber: null, expiry: e })}${l.direction === "scarico" && e < today ? " · già scaduto" : ""}`).join("");
      return (
        <div key={l.id} className={`voice-line k-${l.direction ?? "carico"}`} role="group" aria-label={name}>
          <div className="voice-head">
            <button className="voice-main" disabled={!p} aria-expanded={!!p && isOpen} aria-label={`Modifica ${name}`} onClick={() => setOpen({ ...open, [l.id]: !isOpen })}>
              <span className="voice-name">{name}</span>
              {s && problem?.code !== "stock" && <span className="muted small">{s.rest}{sub ? ` · ${sub}` : ""}</span>}
            </button>
            {q && l.direction && <b className={l.direction === "scarico" ? "qty-minus" : "qty-plus"}>{l.direction === "scarico" ? "−" : "+"}{unitCount(q.total, p!.unitLabel)}</b>}
            <button className="voice-x" aria-label={`Togli ${name}`} onClick={() => setLines(lines.filter((x) => x.id !== l.id))}>✕</button>
          </div>
          {problem && <div className="banner warn voice-warn" role="status"><span>{problem.text}</span>
            {problem.code === "stock" && p && <button onClick={() => onFix(p.id)}>Correggi giacenza</button>}</div>}
          {!p && <ProductChoice candidates={l.candidates} catalog={data.catalog} onPick={(x) => change(l.id, (o) => withProduct(o, x, data.lots.get(x.id) ?? [], today))} />}
          {p && l.unknownName && <label className="radio"><input type="checkbox" checked={l.remember} onChange={(e) => change(l.id, (o) => ({ ...o, remember: e.target.checked }))} /><span>Ricorda «{l.spoken}» come soprannome</span></label>}
          {p && l.direction === "carico" && !isOpen && !l.expiry && lines.length <= 3 && <button className="voice-exp" onClick={() => setOpen({ ...open, [l.id]: true })}><Icon name="calendario" size={16} />Aggiungi scadenza (facoltativa)</button>}
          {p && isOpen && <div className="voice-edit">
            <div className="voice-choice two">{(["scarico", "carico"] as const).map((d) => <button key={d} className={l.direction === d ? "on" : ""} aria-pressed={l.direction === d} onClick={() => edit(l.id, (o) => setDir(o, d))}>{d === "scarico" ? "Scarico" : "Carico"}</button>)}</div>
            <div className="voice-qty"><button className="kit-b" aria-label={`Meno ${p.name}`} disabled={!l.count} onClick={() => edit(l.id, (o) => ({ ...o, count: Math.max(0, (o.count ?? 0) - 1) }))}>−</button>
              <QtyInput label={`Quantità ${p.name}`} value={l.count ?? 0} onChange={(count) => { if (count !== (l.count ?? 0)) edit(l.id, (o) => ({ ...o, count })); }} />
              <button className="kit-b" aria-label={`Più ${p.name}`} onClick={() => edit(l.id, (o) => ({ ...o, count: (o.count ?? 0) + 1 }))}>+</button></div>
            {(p.packs.length > 0 || l.unitKey === null) && <div className="voice-choice" aria-label="Unità">{[{ key: LOOSE, name: looseName(p, l.count) }, ...p.packs.map((o) => ({ key: o.key, name: `${packName(o.label)} (${o.units})` }))]
              .map((o) => <button key={o.key} className={l.unitKey === o.key ? "on" : ""} aria-pressed={l.unitKey === o.key} onClick={() => edit(l.id, (x) => ({ ...x, unitKey: o.key }))}>{o.name}</button>)}</div>}
            {l.direction === "carico" && <>
              <div className="duo">
                <label className="field"><span className="lab"><Icon name="calendario" size={16} />Scadenza</span><ExpiryInput value={l.expiry} onChange={(expiry) => edit(l.id, (o) => ({ ...o, expiry }))} /></label>
                <label className="field"><span className="lab"><Icon name="etichetta" size={16} />Lotto</span><input className="text" placeholder="facoltativo" value={l.lotNumber} onChange={(e) => edit(l.id, (o) => ({ ...o, lotNumber: e.target.value }))} /></label>
              </div>
              <LotSuggestions productId={p.id} lotNumber={l.lotNumber} expiry={l.expiry} onPick={(lotNumber, expiry) => edit(l.id, (o) => ({ ...o, lotNumber, expiry }))} />
            </>}
            {l.direction === "scarico" && lots.length > 0 && <div>{lots.map((x) => <label key={x.id} className="radio"><input type="radio" name={`vl-${l.id}`} checked={l.lotId === x.id} onChange={() => edit(l.id, (o) => ({ ...o, lotId: x.id }))} />
              <span>{lotLabel(x)} <span className="muted small">· {unitCount(x.qty, p.unitLabel)}{x.expiry && x.expiry < today ? " · già scaduto" : ""}</span></span></label>)}</div>}
            <select className="text" aria-label="Cambia prodotto" value={p.id} onChange={(e) => { const x = products.get(e.target.value); if (x) edit(l.id, (o) => ({ ...withProduct(o, x, data.lots.get(x.id) ?? [], today), remember: false })); }}>
              {data.catalog.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          </div>}
        </div>
      );
    })}
    </section>
    {never > 0 && <p className="muted small" style={{ margin: 0 }}>{never === 1 ? "1 materiale non è ancora stato contato" : `${never} materiali non sono ancora stati contati`}: se in armadio ne hai già, fai prima l'inventario.</p>}
    {bad > 0 && lines.length > 1 && <p className="muted small" style={{ margin: 0 }}>Non viene salvato niente finché non correggi o togli {bad === 1 ? "la riga segnalata" : "le righe segnalate"}.</p>}
    <button data-sticky className="confirm-in big voice-ok" disabled={busy || bad > 0} onClick={onConfirm}>Conferma</button>
  </>;
}

type AnswerResult = Extract<View, { kind: "answer" }>["result"];
interface AnswerRow { key: string; p: VoiceProduct; sub: string; value: string }
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const joinIt = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}` : parts[0] ?? "");

/**
 * Tutte le risposte hanno la stessa forma: una frase e sotto una riga per materiale. Un tocco sulla riga apre la scheda.
 * In azzurro c'è solo ciò che risponde alla domanda: la quantità per "quante…", il nome del materiale per "cosa…".
 * Nel testo della frase la parte in azzurro è tra asterischi.
 */
function Answer({ result, data, today, onOpen, onFix, onError }: { result: AnswerResult; data: VoiceData; today: string; onOpen: (id: string) => void; onFix: (id: string) => void; onError: (e: string | null) => void }) {
  const [picked, setPicked] = useState<Record<number, string>>({});
  const [saved, setSaved] = useState<Record<number, boolean>>({});
  const [moved, setMoved] = useState<Record<string, number>>({});
  const products = new Map(data.catalog.map((p) => [p.id, p]));
  const lotsOf = (id: string) => data.lots.get(id) ?? [];
  const total = (id: string) => lotsOf(id).reduce((a, l) => a + l.qty, 0);
  const never = (id: string) => data.neverCounted.has(id);
  const inStock = (p: VoiceProduct) => (never(p.id) ? "Da contare" : `In armadio ${total(p.id)}`);
  const lotRow = (p: VoiceProduct, l: VoiceLot): AnswerRow => ({ key: l.id, p, sub: `${lotLabel(l)}${l.expiry && l.expiry < today ? " · già scaduto" : ""}`, value: unitCount(l.qty, p.unitLabel) });

  // Prodotti nominati nella domanda: quelli ambigui si scelgono, gli altri entrano nella risposta.
  const asked = "items" in result ? result.items.map((x, i) => ({ ...x, i, p: products.get(picked[i] ?? (x.match.status === "one" ? x.match.productId : "")) })) : [];
  const found = asked.flatMap((x) => (x.p ? [x.p] : []));
  const movedKey = result.kind === "usage" ? found.map((p) => p.id).join() : "";
  useEffect(() => {
    if (result.kind !== "usage" || !movedKey) return;
    void Promise.all(movedKey.split(",").map(async (id) => [id, await movedBetween(id, result.direction, result.from, result.to)] as const)).then((x) => setMoved(Object.fromEntries(x)));
  }, [result, movedKey]);

  const which = result.kind === "autonomy" || result.kind === "reorder" || result.kind === "list" || (result.kind === "expiry" && result.to !== null);
  let title = "", rows: AnswerRow[] = [], caption: string | null = null, note: string | null = null;
  if (result.kind === "stock") {
    const counted = found.filter((p) => !never(p.id)), some = counted.filter((p) => total(p.id) > 0), none = counted.filter((p) => total(p.id) === 0), todo = found.filter((p) => never(p.id));
    title = [some.length ? `Hai ${joinIt(some.map((p) => `*${unitCount(total(p.id), p.unitLabel)}*`))}.` : "", none.length ? `Non hai più ${joinIt(none.map((p) => p.unitLabel))}.` : "", todo.length ? plural(todo.length, "Questo materiale è ancora da contare.", "Alcuni materiali sono ancora da contare.") : ""].filter(Boolean).join(" ");
    rows = found.flatMap((p) => (lotsOf(p.id).length ? lotsOf(p.id).map((l) => lotRow(p, l)) : [{ key: p.id, p, sub: never(p.id) ? "Da contare" : "Finito", value: never(p.id) ? "–" : unitCount(0, p.unitLabel) }]));
  } else if (result.kind === "usage") {
    const out = result.direction === "scarico", when = result.label ? ` ${result.label}` : " in tutto", qty = (p: VoiceProduct) => moved[p.id] ?? 0;
    const some = found.filter((p) => qty(p) > 0);
    title = found.some((p) => moved[p.id] === undefined) ? "…" : some.length ? `Hai ${out ? "usato" : "caricato"} ${joinIt(some.map((p) => `*${unitCount(qty(p), p.unitLabel)}*`))}${when}.` : `Non hai ${out ? "usato" : "caricato"} ${joinIt(found.map((p) => p.unitLabel))}${result.label ? when : ""}.`;
    rows = found.map((p) => ({ key: p.id, p, sub: inStock(p), value: unitCount(qty(p), p.unitLabel) }));
  } else if (result.kind === "recount") {
    title = `${total(found[0]?.id ?? "") === 1 ? "Risulta" : "Risultano"} ${joinIt(found.map((p) => `*${unitCount(total(p.id), p.unitLabel)}*`))}.`;
    rows = found.map((p) => ({ key: p.id, p, sub: result.count === null ? "Correggi la giacenza" : result.count === total(p.id) ? `Hai contato ${result.count}: tutto coincide` : `Hai contato ${result.count}`, value: unitCount(total(p.id), p.unitLabel) }));
  } else if (result.kind === "autonomy") {
    const of = (id: string) => { const n = data.needs.get(id); return never(id) ? null : autonomy(lotsOf(id).filter((l) => !l.expiry || l.expiry >= today).reduce((a, l) => a + l.qty, 0), n?.week, n?.month, today); };
    const pool = result.items.length ? found : data.catalog;
    const known = pool.flatMap((p) => { const a = of(p.id); return a ? [{ p, a }] : []; }).sort((x, y) => x.a.days - y.a.days);
    const rest = pool.filter((p) => !of(p.id));
    const why = (p: VoiceProduct) => (never(p.id) ? "Da contare" : "Manca il fabbisogno");
    if (result.items.length && found.length === 1) {
      const one = known[0];
      title = one ? (one.a.days < 1 ? "Non ti basta nemmeno per *un giorno*." : `Sei a posto per *${lasts(one.a.days)}*, ${untilText(one.a.until, today)}.`)
        : never(found[0]!.id) ? "Questo materiale è ancora da contare." : "Non so calcolarlo: manca il *fabbisogno indicativo*. Aggiungilo nella scheda.";
    } else title = !found.length && result.items.length ? "" : known.length ? (result.items.length ? "Ecco per quanto sei a posto." : `Il primo a finire: *${known[0]!.p.name}*, tra ${lasts(known[0]!.a.days)}.`) : "Non so calcolarlo: servono quantità contate e fabbisogno indicativo.";
    rows = known.map(({ p, a }) => ({ key: p.id, p, sub: `${inStock(p)} · ${untilText(a.until, today)}`, value: lasts(a.days) }));
    if (result.items.length) rows = [...rows, ...rest.map((p) => ({ key: p.id, p, sub: why(p), value: "–" }))];
    else if (rest.length) note = rest.length === 1 ? "1 materiale è senza fabbisogno o da contare: non compare." : `${rest.length} materiali sono senza fabbisogno o da contare: non compaiono.`;
  } else if (result.kind === "expiry") {
    const pool = (result.items.length ? found : data.catalog).flatMap((p) => lotsOf(p.id).map((l) => ({ p, l }))).sort((a, b) => (a.l.expiry ?? "9").localeCompare(b.l.expiry ?? "9"));
    const hit = pool.filter(({ l }) => (result.to === null ? true : l.expiry !== null && (result.from === null || l.expiry >= result.from) && l.expiry <= result.to));
    const kinds = new Set(hit.map((x) => x.p.id)).size, dated = pool.filter((x) => x.l.expiry), gone = result.label === "già scaduti";
    if (result.to === null) {
      const next = dated[0]?.l.expiry;
      title = next ? `${next < today ? "Scaduto il" : "La prima scadenza è il"} *${new Date(`${next}T00:00:00`).toLocaleDateString("it-IT")}*.` : "Nessuna scadenza segnata.";
    } else title = hit.length ? (gone ? `${plural(kinds, "1 materiale scaduto", `${kinds} materiali scaduti`)}.` : `${plural(kinds, "Scade 1 materiale", `Scadono ${kinds} materiali`)} ${result.label}.`) : gone ? "*Niente* di scaduto." : `*Niente* in scadenza ${result.label}.`;
    let shown = hit;
    // Nessun risultato: si mostra comunque il prossimo, così la risposta ha sempre la stessa forma.
    if (!hit.length && result.to !== null) { const next = dated.find((x) => x.l.expiry! >= today); if (next) { shown = [next]; caption = "Il prossimo a scadere"; } }
    rows = shown.map(({ p, l }) => lotRow(p, l));
    const undated = new Set(pool.filter((x) => !x.l.expiry).map((x) => x.p.id)).size;
    if (undated && result.to !== null) note = `${plural(undated, "1 materiale ha", `${undated} materiali hanno`)} pezzi senza scadenza segnata.`;
  } else {
    const lv = (id: string) => data.levels.get(id), list = result.kind === "list";
    const pick = list ? data.catalog.filter((p) => total(p.id) > 0) : data.catalog.filter((p) => ["riordinare", "calo"].includes(lv(p.id) ?? "") || (!never(p.id) && total(p.id) === 0));
    title = list ? (pick.length ? `In armadio hai ${plural(pick.length, "1 materiale", `${pick.length} materiali`)}.` : "In armadio non risulta niente.") : pick.length ? `${plural(pick.length, "1 materiale", `${pick.length} materiali`)} da ordinare o in calo.` : "*Niente* da ordinare.";
    rows = pick.map((p) => ({ key: p.id, p, sub: list ? "In armadio" : total(p.id) === 0 ? "Finito" : lv(p.id) === "calo" ? "In calo" : "Da ordinare", value: unitCount(total(p.id), p.unitLabel) }));
    const noMin = data.catalog.filter((p) => lv(p.id) === "senza-soglia").length, todo = data.catalog.filter((p) => never(p.id)).length;
    if (list && todo) note = `${plural(todo, "1 materiale è", `${todo} materiali sono`)} ancora da contare.`;
    if (!list && noMin) note = `${plural(noMin, "1 materiale non ha", `${noMin} materiali non hanno`)} una scorta minima: ${plural(noMin, "compare", "compaiono")} qui solo quando ${plural(noMin, "finisce", "finiscono")}.`;
  }

  return <>
    {asked.filter((x) => !x.p).map(({ spoken, match, i }) => <section key={i} className="card stack"><h2>«{spoken}»</h2><div className="banner warn">{match.status === "many" ? "Quale di questi?" : "Non lo conosco: scegli il prodotto."}</div>
      <ProductChoice candidates={match.status === "many" ? match.productIds : match.status === "none" ? match.suggestions : []} catalog={data.catalog} onPick={(x) => setPicked({ ...picked, [i]: x.id })} /></section>)}
    {(asked.length === 0 || found.length > 0) && <section className={`card voice-lines voice-answer ${caption || (result.kind === "expiry" && !which) ? "" : which ? "hl-name" : "hl-value"}`} role="status">
      <p className="voice-sum">{title.split("*").map((x, i) => (i % 2 ? <em key={i}>{x}</em> : x))}</p>
      {caption && <span className="muted small">{caption}</span>}
      {rows.map((r) => <button key={r.key} className="voice-row" aria-label={`Apri ${r.p.name}`} onClick={() => onOpen(r.p.id)}>
        <span><span className="voice-name">{r.p.name}</span><span className="muted small">{r.sub}</span></span><b>{r.value}</b></button>)}
      {note && <p className="muted small voice-note">{note}</p>}
      {result.kind === "recount" && found[0] && result.count !== total(found[0].id) && <button className="voice-act" onClick={() => onFix(found[0]!.id)}><Icon name="correggi" size={18} />Correggi giacenza</button>}
      {asked.filter((x) => x.p && x.match.status === "none" && x.spoken).map(({ spoken, p, i }) => (saved[i] ? <p key={i} className="muted small voice-note">Ricorderò «{spoken}».</p>
        : <button key={i} className="voice-act" onClick={() => void addNickname(p!.id, spoken).then(() => { onError(null); setSaved({ ...saved, [i]: true }); requestRefresh(); }, (e) => onError(msg(e)))}>Ricorda «{spoken}» come soprannome</button>))}
    </section>}
  </>;
}
