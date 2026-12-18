import { useEffect, useRef, useState } from "react";
import { closeCamera, grabCenter, imageFileToImageData, openCamera, setZoom, zoomRange } from "../scanner/camera.ts";
import { decode, warmUpDecoder } from "../scanner/decoder.ts";
import type { DecodedSymbol } from "../scanner/protocol.ts";
import { normalizeCode, type NormalizedCode } from "../domain/index.ts";

interface ScanEntry {
  n: number;
  at: string;
  source: "camera" | "foto" | "manuale";
  symbol: DecodedSymbol;
  norm: NormalizedCode;
  ms?: number;
}

/** Mostra i caratteri di controllo (es. GS) in modo leggibile. */
const visible = (s: string) => s.replace(/\u001d/g, "⟨GS⟩").replace(/[\u0000-\u001f]/g, (c) => `⟨${c.charCodeAt(0).toString(16)}⟩`);

function describe(e: ScanEntry): string {
  const g = e.norm.gs1;
  return [
    `#${e.n} ${e.at} [${e.source}] ${e.symbol.format} ${e.symbol.symbologyIdentifier}`,
    `  testo: ${visible(e.symbol.text)}`,
    `  chiavi: ${e.norm.keys.join(", ")}`,
    g ? `  GS1: GTIN ${g.gtin ?? "-"} | lotto ${g.lot ?? "-"} | scadenza ${g.expiry?.iso ?? "-"} | produzione ${g.production?.iso ?? "-"}` : "",
  ].filter(Boolean).join("\n");
}

export function ScanTest() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const busyRef = useRef(false);
  const lastRef = useRef<{ text: string; t: number }>({ text: "", t: 0 });
  const counterRef = useRef(0);

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entries, setEntries] = useState<ScanEntry[]>([]);
  const [flash, setFlash] = useState(false);
  const [zoom, setZoomValue] = useState<number | null>(null);
  const [zoomCaps, setZoomCaps] = useState<{ min: number; max: number; step: number } | null>(null);
  const [lastMs, setLastMs] = useState<number | null>(null);
  const [manual, setManual] = useState("");
  const [busyPhoto, setBusyPhoto] = useState(false);

  useEffect(() => { warmUpDecoder(); return () => closeCamera(streamRef.current, videoRef.current); }, []);

  const add = (symbols: DecodedSymbol[], source: ScanEntry["source"], ms?: number) => {
    const now = Date.now();
    const fresh = symbols.filter((s) => source !== "camera" || s.text !== lastRef.current.text || now - lastRef.current.t > 2500);
    if (!fresh.length) return;
    lastRef.current = { text: fresh[0]!.text, t: now };
    setFlash(true); setTimeout(() => setFlash(false), 250);
    setEntries((prev) => [
      ...fresh.map((symbol) => ({
        n: ++counterRef.current,
        at: new Date().toLocaleTimeString("it-IT"),
        source, symbol, norm: normalizeCode(symbol.text), ms,
      })),
      ...prev,
    ]);
  };

  // Ciclo di scansione: un fotogramma alla volta, solo quando il worker è libero.
  useEffect(() => {
    if (!running) return;
    let stop = false;
    const tick = async () => {
      if (stop) return;
      const video = videoRef.current, canvas = canvasRef.current;
      if (video && canvas && !busyRef.current) {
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
        {running && <div className="reticle" />}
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
          {entries.length > 0 && <button className="link" onClick={() => setEntries([])}>Svuota</button>}
        </div>
        {entries.length === 0 && <p className="muted">Inquadra un codice nel riquadro, oppure usa "Scatta foto" per i codici piccoli o su superfici curve.</p>}
        <ul className="results">
          {entries.map((e) => (
            <li key={e.n}>
              <div className="res-head"><span className="tag">{e.symbol.format}</span> <span className="muted small">{e.source} · {e.at}{e.ms ? ` · ${e.ms} ms` : ""} {e.symbol.symbologyIdentifier}</span></div>
              <code className="res-text">{visible(e.symbol.text)}</code>
              <div className="keys">{e.norm.keys.map((k) => <span key={k} className="key">{k}</span>)}</div>
              {e.norm.gs1 && (
                <div className="gs1">
                  GTIN {e.norm.gs1.gtin ?? "–"} · Lotto <b>{e.norm.gs1.lot ?? "–"}</b> · Scadenza <b>{e.norm.gs1.expiry?.iso ?? "–"}</b>
                  {e.norm.gs1.production && <> · Prod. {e.norm.gs1.production.iso}</>}
                </div>
              )}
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
