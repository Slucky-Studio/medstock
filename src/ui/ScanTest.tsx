import { useEffect, useRef, useState } from "react";
import { closeCamera, grabCenter, imageFileToImageData, openCamera, setTorch, setZoom, torchSupported, zoomRange } from "../scanner/camera.ts";
import { decode, warmUpDecoder } from "../scanner/decoder.ts";
import type { DecodedSymbol } from "../scanner/protocol.ts";
import { normalizeCode, type NormalizedCode } from "../domain/index.ts";
import { lookupCode, type CodeMatch } from "../storage/catalogRepo.ts";

/** Prodotto del catalogo corrispondente al codice letto (se il catalogo è stato importato). */
function MatchLine({ text, onOpen }: { text: string; onOpen: (id: string) => void }) {
  const [m, setM] = useState<CodeMatch[] | null>(null);
  useEffect(() => { void lookupCode(text).then(setM).catch(() => setM([])); }, [text]);
  if (m === null) return null;
  if (!m.length) return <div className="nomatch">Codice non presente nel catalogo</div>;
  return <>{m.map(({ product, code }) => (
    <button key={code.id} className="match" onClick={() => onOpen(product.id)}>
      → {product.name} · {code.level} · {code.unitsPerScan} {product.unitLabel}{code.verify === "da-riverificare" ? " · da riverificare" : ""}
    </button>))}</>;
}

interface ScanItem { symbol: DecodedSymbol; norm: NormalizedCode }

interface ScanEntry {
  n: number;
  at: string;
  source: "camera" | "foto" | "manuale";
  /** Codici letti nello stesso momento; se condividono una chiave sono la stessa confezione. */
  items: ScanItem[];
  ms?: number;
}

/** true se due codici normalizzati hanno almeno una chiave in comune (stesso prodotto/livello). */
const sameProduct = (a: NormalizedCode, b: NormalizedCode) => a.keys.some((k) => b.keys.includes(k));

/** Mostra i caratteri di controllo (es. GS) in modo leggibile. */
const visible = (s: string) => s.replace(/\u001d/g, "⟨GS⟩").replace(/[\u0000-\u001f]/g, (c) => `⟨${c.charCodeAt(0).toString(16)}⟩`);

function describe(e: ScanEntry): string {
  const lines = [`#${e.n} ${e.at} [${e.source}] ${e.items.length} codici`];
  e.items.forEach(({ symbol, norm }, i) => {
    const g = norm.gs1;
    const same = e.items.some((o, j) => j !== i && sameProduct(o.norm, norm));
    lines.push(`  - ${symbol.format} ${symbol.symbologyIdentifier}${same ? " (stesso prodotto)" : ""}`);
    lines.push(`    testo: ${visible(symbol.text)}`);
    lines.push(`    chiavi: ${norm.keys.join(", ")}`);
    if (g) lines.push(`    GS1: GTIN ${g.gtin ?? "-"} | lotto ${g.lot ?? "-"} | scadenza ${g.expiry?.iso ?? "-"} | produzione ${g.production?.iso ?? "-"}`);
  });
  return lines.join("\n");
}

export function ScanTest({ onOpenProduct }: { onOpenProduct: (id: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const busyRef = useRef(false);
  /** Ultimo istante in cui ogni testo è stato visto: un codice che resta inquadrato non si conta di nuovo. */
  const seenRef = useRef(new Map<string, number>());
  const counterRef = useRef(0);
  const pausedRef = useRef(false);

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entries, setEntries] = useState<ScanEntry[]>([]);
  const [flash, setFlash] = useState(false);
  const [zoom, setZoomValue] = useState<number | null>(null);
  const [zoomCaps, setZoomCaps] = useState<{ min: number; max: number; step: number } | null>(null);
  const [lastMs, setLastMs] = useState<number | null>(null);
  const [manual, setManual] = useState("");
  const [busyPhoto, setBusyPhoto] = useState(false);
  const [paused, setPaused] = useState(false);
  const [torch, setTorchState] = useState<boolean | null>(null);
  const [oneAtATime, setOneAtATime] = useState(true);
  const oneRef = useRef(true);
  useEffect(() => { oneRef.current = oneAtATime; }, [oneAtATime]);

  useEffect(() => { warmUpDecoder(); return () => closeCamera(streamRef.current, videoRef.current); }, []);

  const add = (symbols: DecodedSymbol[], source: ScanEntry["source"], ms?: number) => {
    const now = Date.now();
    // Testi diversi nello stesso fotogramma (es. EAN + DataMatrix): uno solo per testo.
    const unique = symbols.filter((s, i) => symbols.findIndex((o) => o.text === s.text) === i);
    let fresh = unique;
    if (source === "camera") {
      fresh = unique.filter((s) => now - (seenRef.current.get(s.text) ?? 0) > 3000);
      unique.forEach((s) => seenRef.current.set(s.text, now));
    }
    if (!fresh.length) return;
    // In modalità "una lettura alla volta" si registra tutto ciò che è nel fotogramma insieme, poi pausa.
    const items = (source === "camera" && oneRef.current ? unique : fresh).map((symbol) => ({ symbol, norm: normalizeCode(symbol.text) }));
    setFlash(true); setTimeout(() => setFlash(false), 250);
    const entry: ScanEntry = { n: ++counterRef.current, at: new Date().toLocaleTimeString("it-IT"), source, items, ms };
    setEntries((prev) => [entry, ...prev]);
    if (source === "camera" && oneRef.current) { pausedRef.current = true; setPaused(true); }
  };

  // Alla ripresa i codici appena letti restano "visti": se sono ancora inquadrati non vengono ricontati.
  const resume = () => {
    const now = Date.now();
    for (const k of seenRef.current.keys()) seenRef.current.set(k, now);
    pausedRef.current = false; setPaused(false);
  };

  // Ciclo di scansione: un fotogramma alla volta, solo quando il worker è libero.
  useEffect(() => {
    if (!running) return;
    let stop = false;
    const tick = async () => {
      if (stop) return;
      const video = videoRef.current, canvas = canvasRef.current;
      if (video && canvas && !busyRef.current && !pausedRef.current) {
        const img = grabCenter(video, canvas);
        if (img) {
          busyRef.current = true;
          const res = await decode(img, false);
          busyRef.current = false;
          if (res.ok) { setLastMs(res.ms); if (res.symbols.length) add(res.symbols, "camera", res.ms); }
          else setError(`Errore decodifica: ${res.error}`);
        }
      }
      if (!stop) setTimeout(tick, 120);
    };
    void tick();
    return () => { stop = true; };
  }, [running]);

  const start = async () => {
    setError(null);
    try {
      const video = videoRef.current;
      if (!video) return;
      streamRef.current = await openCamera(video);
      const caps = zoomRange(streamRef.current);
      setZoomCaps(caps); setZoomValue(caps ? caps.min : null);
      setTorchState(torchSupported(streamRef.current) ? false : null);
      resume();
      setRunning(true);
    } catch (e) {
      setError(e instanceof Error ? `${e.name}: ${e.message}` : String(e));
    }
  };

  const stopCam = () => { setRunning(false); closeCamera(streamRef.current, videoRef.current); streamRef.current = null; };

  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    setBusyPhoto(true); setError(null);
    try {
      const img = await imageFileToImageData(file);
      const res = await decode(img, true);
      if (!res.ok) setError(`Errore decodifica: ${res.error}`);
      else if (!res.symbols.length) setError("Nessun codice trovato nella foto. Riprova più vicino e con più luce.");
      else add(res.symbols, "foto", res.ms);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setBusyPhoto(false); }
  };

  const onManual = () => {
    const t = manual.trim();
    if (!t) return;
    add([{ format: "manuale", text: t, symbologyIdentifier: "", bytesHex: "" }], "manuale");
    setManual("");
  };

  const report = () => entries.slice().reverse().map(describe).join("\n\n");
  const copy = async () => {
    try { await navigator.clipboard.writeText(report()); setError(null); alert("Risultati copiati."); }
    catch { setError("Copia non riuscita: usa Condividi."); }
  };
  const share = async () => {
    try { await navigator.share({ title: "MEDSTOCK – prova scansione", text: report() }); } catch { /* annullato */ }
  };

  return (
    <div className="stack">
      <div className={`viewer ${flash ? "flash" : ""}`}>
        <video ref={videoRef} playsInline muted />
        {running && !paused && <div className="reticle" />}
        {running && paused && <button className="resume" onClick={resume}>Letto ✓ — Continua</button>}
        {!running && <div className="viewer-placeholder">Fotocamera spenta</div>}
      </div>
      <canvas ref={canvasRef} hidden />

      <div className="row">
        {!running ? <button className="primary" onClick={start}>Avvia fotocamera</button>
                  : <button onClick={stopCam}>Ferma</button>}
        <label className={`button ${busyPhoto ? "disabled" : ""}`}>
          {busyPhoto ? "Analisi…" : "Scatta foto"}
          <input type="file" accept="image/*" capture="environment" hidden
                 onChange={(e) => { void onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      </div>

      {running && torch !== null && (
        <button onClick={() => { const on = !torch; setTorchState(on); void setTorch(streamRef.current, on).catch(() => setError("Torcia non disponibile")); }}>
          {torch ? "Spegni torcia" : "Accendi torcia"}
        </button>
      )}
      {running && torch === null && <p className="muted small">Torcia non disponibile in modalità fotocamera su questo iPhone: per i codici al buio usa "Scatta foto" con il flash.</p>}

      <label className="toggle">
        <input type="checkbox" checked={oneAtATime} onChange={(e) => { setOneAtATime(e.target.checked); if (!e.target.checked) resume(); }} />
        Una lettura alla volta (pausa dopo ogni codice)
      </label>

      {zoomCaps && zoom !== null && (
        <label className="zoom">Zoom {zoom.toFixed(1)}×
          <input type="range" min={zoomCaps.min} max={zoomCaps.max} step={zoomCaps.step} value={zoom}
                 onChange={(e) => { const z = Number(e.target.value); setZoomValue(z); void setZoom(streamRef.current, z); }} />
        </label>
      )}
      {running && lastMs !== null && <p className="muted small">Tempo di analisi per fotogramma: {lastMs} ms</p>}
      {error && <div className="banner warn">{error}</div>}

      <div className="row">
        <input className="text" placeholder="Oppure scrivi un codice" value={manual}
               onChange={(e) => setManual(e.target.value)} onKeyDown={(e) => e.key === "Enter" && onManual()} />
        <button onClick={onManual}>Prova</button>
      </div>

      <section className="card">
        <div className="row spread">
          <h2>Letture ({entries.length})</h2>
          {entries.length > 0 && <button className="link" onClick={() => { setEntries([]); counterRef.current = 0; }}>Svuota</button>}
        </div>
        {entries.length === 0 && <p className="muted">Inquadra un codice nel riquadro, oppure usa "Scatta foto" per i codici piccoli o su superfici curve.</p>}
        <ul className="results">
          {entries.map((e) => (
            <li key={e.n}>
              <div className="res-head"><span className="muted small">#{e.n} · {e.source} · {e.at}{e.ms ? ` · ${e.ms} ms` : ""}{e.items.length > 1 ? ` · ${e.items.length} codici` : ""}</span></div>
              {e.items.map(({ symbol, norm }, i) => {
                const same = e.items.some((o, j) => j !== i && sameProduct(o.norm, norm));
                return (
                  <div key={i} className="res-item">
                    <div><span className="tag">{symbol.format}</span> <span className="muted small">{symbol.symbologyIdentifier}</span>{same && <span className="same"> stesso prodotto</span>}</div>
                    <code className="res-text">{visible(symbol.text)}</code>
                    <MatchLine text={symbol.text} onOpen={onOpenProduct} />
                    <div className="keys">{norm.keys.map((k) => <span key={k} className="key">{k}</span>)}</div>
                    {norm.gs1 && (
                      <div className="gs1">
                        GTIN {norm.gs1.gtin ?? "–"} · Lotto <b>{norm.gs1.lot ?? "–"}</b> · Scadenza <b>{norm.gs1.expiry?.iso ?? "–"}</b>
                        {norm.gs1.production && <> · Prod. {norm.gs1.production.iso}</>}
                      </div>
                    )}
                  </div>
                );
              })}
            </li>
          ))}
        </ul>
        {entries.length > 0 && (
          <div className="row">
            <button onClick={copy}>Copia risultati</button>
            {"share" in navigator && <button onClick={share}>Condividi</button>}
          </div>
        )}
      </section>
      <p className="muted small">Le letture restano solo su questa schermata e non vengono salvate.</p>
    </div>
  );
}
