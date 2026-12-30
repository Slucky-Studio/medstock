import { useRef, useState } from "react";
import { CameraView } from "./CameraView.tsx";
import type { DecodedSymbol } from "../scanner/protocol.ts";
import { addScan, normalizeCode, sessionTotal, undoScan, unitCount, type ScanSession } from "../domain/index.ts";
import { lookupCode, type CodeMatch } from "../storage/catalogRepo.ts";
import { productBalances } from "../storage/stockRepo.ts";
import type { ProductRow } from "../storage/db.ts";
import { Icon } from "./Icons.tsx";
import { UnknownCodes } from "./UnknownCodes.tsx";
import { ManualCode } from "./ManualCode.tsx";

export type ScanMode = "carico" | "scarico" | "cerca";

/** Dati che la scansione passa al modulo di carico/scarico. */
export interface ScanPrefill { scans: number[]; lot: string | null; expiry: string | null }

/** Dopo una scansione contata, altri codici dello stesso prodotto per questo tempo sono la stessa confezione. */
const SAME_BOX_MS = 1500;

interface Resolved { product: ProductRow; unitsPerScan: number; level: string; lot: string | null; expiry: string | null }

const fmtDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("it-IT");

/** Legge i codici di un fotogramma e li raggruppa per prodotto. Lotto e scadenza dal codice GS1, se c'è. */
async function resolve(symbols: DecodedSymbol[]): Promise<{ found: Resolved[]; unknown: { text: string; lot: string | null; expiry: string | null }[] }> {
  const byProduct = new Map<string, Resolved>();
  const unknown: { text: string; lot: string | null; expiry: string | null }[] = [];
  for (const s of symbols) {
    const n = normalizeCode(s.text);
    const lot = n.gs1?.lot ?? null, expiry = n.gs1?.expiry?.iso ?? null;
    const matches: CodeMatch[] = await lookupCode(s.text).catch(() => []);
    if (!matches.length) { unknown.push({ text: s.text, lot, expiry }); continue; }
    for (const { product, code } of matches) {
      const prev = byProduct.get(product.id);
      if (!prev) byProduct.set(product.id, { product, unitsPerScan: code.unitsPerScan, level: code.level, lot, expiry });
      else {
        // Stessa confezione con più codici (es. EAN + DataMatrix): vale il codice GS1, che porta lotto e scadenza.
        if (n.gs1) { prev.unitsPerScan = code.unitsPerScan; prev.level = code.level; }
        prev.lot ??= lot; prev.expiry ??= expiry;
      }
    }
  }
  return { found: [...byProduct.values()], unknown };
}

export function ScanFlow({ mode, onOpenProduct, onContinue, onPickList, onKits, onPhoto }: {
  /** Carico o scarico: una sola foto con più materiali. */
  onPhoto?: () => void;
  /** Consegne nel carico, kit pronti nello scarico. */
  onKits?: () => void;
  mode: ScanMode;
  onOpenProduct: (id: string) => void;
  onContinue: (productId: string, prefill: ScanPrefill) => void;
  /** Apre l'elenco; lotto/scadenza letti da un codice sconosciuto vengono passati avanti. */
  onPickList: (gs1: { lot: string | null; expiry: string | null } | null) => void;
}) {
  const [session, setSession] = useState<ScanSession | null>(null);
  const [current, setCurrent] = useState<{ product: ProductRow; level: string; inStock: number } | null>(null);
  const [msg, setMsg] = useState<{ tone: "warn" | "err"; text: string } | null>(null);
  const [choices, setChoices] = useState<Resolved[] | null>(null);
  const [unknownCodes, setUnknownCodes] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [typing, setTyping] = useState(false);
  const [badge, setBadge] = useState<string | null>(null);
  const unknownGs1 = useRef<{ lot: string | null; expiry: string | null } | null>(null);
  const sessionRef = useRef<ScanSession | null>(null);
  const lastCount = useRef<{ productId: string; at: number } | null>(null);
  const busy = useRef(false);

  const showBadge = (t: string) => { setBadge(t); setTimeout(() => setBadge((b) => (b === t ? null : b)), 1500); };
  const setSess = (s: ScanSession | null) => { sessionRef.current = s; setSession(s); };

  const onSymbols = async (symbols: DecodedSymbol[]) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const { found, unknown } = await resolve(symbols);

      if (mode === "cerca") {
        setUnknownCodes(found.length ? [] : unknown.map((u) => u.text));
        if (found.length === 1) { onOpenProduct(found[0]!.product.id); return; }
        if (found.length > 1) { setChoices(found); setMsg(null); return; }
        setMsg({ tone: "warn", text: "Questo codice non è nel catalogo. Prova un altro codice della scatola, oppure cerca per nome." });
        return;
      }

      const sess = sessionRef.current;
      const pick = (sess && found.find((f) => f.product.id === sess.productId)) ?? found[0];
      if (!pick) {
        const u = unknown[0];
        if (u) {
          unknownGs1.current = u.lot || u.expiry ? { lot: u.lot, expiry: u.expiry } : null;
          setMsg({ tone: "warn", text: `Codice non riconosciuto${u.lot || u.expiry ? ` (lotto ${u.lot ?? "–"}, scade ${u.expiry ? fmtDate(u.expiry) : "–"})` : ""}. Prova un altro codice della scatola, oppure scegli dalla lista.` });
        }
        return;
      }

      const now = Date.now();
      const read = { productId: pick.product.id, unitsPerScan: pick.unitsPerScan, lot: pick.lot, expiry: pick.expiry };
      // Secondo codice della stessa scatola appena contata: completa lotto/scadenza ma non conta di nuovo.
      if (sess && lastCount.current && lastCount.current.productId === pick.product.id && now - lastCount.current.at < SAME_BOX_MS) {
        if ((!sess.lot && pick.lot) || (!sess.expiry && pick.expiry)) setSess({ ...sess, lot: sess.lot ?? pick.lot?.toUpperCase() ?? null, expiry: sess.expiry ?? pick.expiry });
        return;
      }
      const { session: next, outcome } = addScan(sess, read);
      if (outcome === "other-product") {
        setMsg({ tone: "warn", text: `Hai inquadrato un altro prodotto (${pick.product.name}). Conferma prima questo, poi scansiona il successivo.` });
        return;
      }
      if (outcome === "other-lot") {
        setMsg({ tone: "warn", text: "Questa confezione ha lotto o scadenza diversi. Conferma prima queste, poi scansiona l'altro lotto separatamente." });
        return;
      }
      setMsg(null);
      lastCount.current = { productId: pick.product.id, at: now };
      setSess(next);
      showBadge(`Letto ✓ ${next.scans.length > 1 ? `×${next.scans.length}` : ""}`.trim());
      if (!current || current.product.id !== pick.product.id) {
        const b = await productBalances(pick.product.id);
        setCurrent({ product: pick.product, level: pick.level, inStock: b.total });
      }
    } finally { busy.current = false; }
  };

  const total = session ? sessionTotal(session) : 0;
  const unit = current?.product.unitLabel ?? "";
  const isOut = mode === "scarico";

  return (
    <div className={`stack k-${mode === "cerca" ? "cerca" : mode}`}>
      <p className="muted" style={{ margin: 0 }}>
        {mode === "carico" ? "Inquadra il codice della confezione arrivata. Ogni scatola che inquadri si aggiunge."
          : mode === "scarico" ? "Inquadra il codice della confezione che prendi dall'armadio."
          : "Inquadra un codice per aprire la scheda del prodotto."}
      </p>

      {onKits && !session && <button className="list-btn" onClick={onKits}><Icon name="rapido" size={20} />{mode === "carico" ? "Carichi rapidi" : "Scarichi rapidi"}</button>}

      <CameraView onSymbols={(s) => void onSymbols(s)} badge={badge} paused={adding || typing} onManual={session ? undefined : () => setTyping(true)} />
      <p className="muted small" style={{ margin: 0, textAlign: "center" }}><Icon name="foto" size={14} /> Tocca l'icona della fotocamera nel riquadro per scattare o scegliere una foto.</p>
      {typing && <ManualCode onClose={() => setTyping(false)} onCode={(text) => { setTyping(false); void onSymbols([{ format: "", text, symbologyIdentifier: "", bytesHex: "" }]); }} />}

      <UnknownCodes texts={unknownCodes} onOpenChange={setAdding} onAdded={(_t, id) => onOpenProduct(id)} />

      {onPhoto && !session && <button className={`list-btn ${mode === "carico" ? "ph-in" : "ph-out"}`} onClick={onPhoto}><Icon name="foto" size={18} /> {mode === "carico" ? "Carica" : "Scarica"} da una foto</button>}

      {choices && (
        <section className="card">
          <h2>Materiali trovati</h2>
          <div className="stack">{choices.map((c) => <button key={c.product.id} onClick={() => onOpenProduct(c.product.id)}>{c.product.name}</button>)}</div>
        </section>
      )}

      {msg && <div className={`banner ${msg.tone}`}>{msg.text}</div>}

      {session && current && (
        <section className="scan-card">
          <div className="sc-head">
            <div className="sc-title"><span className="small">{current.level}{session.scans.length > 1 ? ` · ${session.scans.length} scansioni` : ""}</span><b>{current.product.name}</b></div>
            <div className="sc-stock"><b>{current.inStock}</b><span>in armadio</span></div>
          </div>
          {(session.lot || session.expiry) && (
            <div className="sc-chips">
              {session.lot && <span><Icon name="etichetta" size={14} />Lotto <b>{session.lot}</b></span>}
              {session.expiry && <span><Icon name="calendario" size={14} />Scade <b>{fmtDate(session.expiry)}</b></span>}
            </div>
          )}
          {isOut && current.inStock <= 0 && <p className="small" style={{ margin: 0 }}>Nell'armadio non risulta: potrai correggere la giacenza dalla scheda.</p>}
          <div className="sc-actions">
            <button className={isOut ? "confirm-out big" : "confirm-in big"} onClick={() => onContinue(session.productId, { scans: session.scans, lot: session.lot, expiry: session.expiry })}>
              Continua · {isOut ? "−" : "+"}{unitCount(total, unit)}
            </button>
            <button className="sc-undo" onClick={() => { const u = undoScan(session); setSess(u); if (!u) setCurrent(null); lastCount.current = null; }}>Annulla ultima</button>
          </div>
        </section>
      )}

      <div className="stack" style={{ gap: 8 }}>
        {!session && <span className="muted small">{mode === "cerca" ? "Non lo trova?" : "Senza codice o non lo legge?"}</span>}
        {mode !== "cerca"
          ? <button className="list-btn" onClick={() => onPickList(session ? null : unknownGs1.current)}><Icon name="cerca" size={18} />{session ? "Non è questo? Scegli dalla lista" : "Scegli dalla lista"}</button>
          : <button className="list-btn" onClick={() => onPickList(null)}><Icon name="cerca" size={18} />Cerca per nome</button>}
        {!session && <button className="list-btn" onClick={() => setTyping(true)}><Icon name="matita" size={18} />Inserisci manualmente</button>}
      </div>
    </div>
  );
}
