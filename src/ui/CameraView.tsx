import { useEffect, useRef, useState } from "react";
import { closeCamera, grabCenter, imageFileToImageData, openCamera, setTorch, torchSupported } from "../scanner/camera.ts";
import { decode, warmUpDecoder } from "../scanner/decoder.ts";
import type { DecodedSymbol } from "../scanner/protocol.ts";
import { Icon } from "./Icons.tsx";

/** Un codice rimasto sempre inquadrato non si conta di nuovo: deve sparire per almeno questo tempo. */
const ABSENT_MS = 1200;
/** Dopo questo tempo senza letture si propone di scrivere il codice. */
const STUCK_MS = 8000;

/**
 * Fotocamera che si accende da sola e segnala i codici "nuovi" (comparsi nel riquadro).
 * Torcia, se l'iPhone la permette, e foto per i codici piccoli.
 */
export function CameraView({ onSymbols, onManual, paused = false, badge }: {
  onSymbols: (symbols: DecodedSymbol[], source: "camera" | "foto") => void;
  paused?: boolean;
  /** Se c'è, quando non legge compare la proposta di scrivere il codice. */
  onManual?: () => void;
  /** Etichetta in alto a sinistra, es. "Letto ✓". */
  badge?: string | null;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const busyRef = useRef(false);
  const lastSeen = useRef(new Map<string, number>());
  const pausedRef = useRef(paused);
  const cbRef = useRef(onSymbols);
  cbRef.current = onSymbols;

  const [stuck, setStuck] = useState(false);
  const readAt = useRef(Date.now());
  const gotCode = () => { readAt.current = Date.now(); setStuck(false); };
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [torch, setTorchState] = useState<boolean | null>(null);
  const [flash, setFlash] = useState(false);
  const [busyPhoto, setBusyPhoto] = useState(false);

  useEffect(() => {
    pausedRef.current = paused;
    // Alla ripresa, ciò che è ancora inquadrato resta "già visto".
    if (!paused) { const now = Date.now(); for (const k of lastSeen.current.keys()) lastSeen.current.set(k, now); }
  }, [paused]);

  /** Ogni avvio ha un numero: se nel frattempo la schermata si chiude, il risultato viene scartato. */
  const attempt = useRef(0);
  const start = async () => {
    setError(null);
    const video = videoRef.current;
    if (!video) return;
    const my = ++attempt.current;
    try {
      const stream = await openCamera(video);
      if (my !== attempt.current) { closeCamera(stream); return; }
      streamRef.current = stream;
      setTorchState(torchSupported(stream) ? false : null);
      setRunning(true);
    } catch (e) {
      if (my !== attempt.current) return;
      const name = e instanceof Error ? e.name : "";
      setError(name === "NotAllowedError"
        ? "Permesso fotocamera negato. Tocca \"Avvia fotocamera\" e scegli Consenti, oppure usa \"Scegli dalla lista\"."
        : `Fotocamera non disponibile${e instanceof Error ? ` (${e.message})` : ""}.`);
    }
  };

  useEffect(() => {
    warmUpDecoder();
    void start();
    return () => { attempt.current++; closeCamera(streamRef.current, videoRef.current); streamRef.current = null; setRunning(false); };
  }, []);

  useEffect(() => {
    if (!running || paused) return;
    readAt.current = Date.now();
    const t = setInterval(() => { if (Date.now() - readAt.current >= STUCK_MS) setStuck(true); }, 1000);
    return () => clearInterval(t);
  }, [running, paused]);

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
          if (!stop && res.ok && res.symbols.length) {
            gotCode();
            const now = Date.now();
            const texts = [...new Set(res.symbols.map((s) => s.text))];
            const fresh = texts.filter((t) => now - (lastSeen.current.get(t) ?? 0) > ABSENT_MS);
            texts.forEach((t) => lastSeen.current.set(t, now));
            if (fresh.length && !pausedRef.current) {
              const syms = res.symbols.filter((s, i) => fresh.includes(s.text) && res.symbols.findIndex((o) => o.text === s.text) === i);
              setFlash(true); setTimeout(() => setFlash(false), 250);
              cbRef.current(syms, "camera");
            }
          }
        }
      }
      if (!stop) setTimeout(tick, 120);
    };
    void tick();
    return () => { stop = true; };
  }, [running]);

  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    setBusyPhoto(true); setError(null);
    try {
      const res = await decode(await imageFileToImageData(file), true);
      if (!res.ok) setError(`Errore di lettura: ${res.error}`);
      else if (!res.symbols.length) { setStuck(true); setError("Nessun codice trovato nella foto. Riprova più vicino e con più luce."); }
      else { gotCode(); setError(null); cbRef.current(res.symbols, "foto"); }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setBusyPhoto(false); }
  };

  const toggleTorch = () => {
    const on = !torch;
    setTorchState(on);
    void setTorch(streamRef.current, on).catch(() => { setTorchState(null); setError("Torcia non disponibile: per i codici al buio usa la foto con il flash."); });
  };

  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className={`viewer cam ${flash ? "flash" : ""}`}>
        <video ref={videoRef} playsInline muted />
        {running && <div className={`reticle ${paused ? "dim" : ""}`} />}
        {!running && !error && <div className="viewer-placeholder">Accendo la fotocamera…</div>}
        {!running && error && <div className="viewer-placeholder"><button className="primary" onClick={() => void start()}>Avvia fotocamera</button></div>}
        {badge && <span className="cam-badge">{badge}</span>}
        <div className="cam-tools">
          {running && torch !== null
            ? <button className={`cam-btn ${torch ? "on" : ""}`} onClick={toggleTorch} aria-label={torch ? "Spegni torcia" : "Accendi torcia"} aria-pressed={torch}><Icon name="torcia" size={26} /></button>
            : <span />}
          <label className={`cam-btn ${busyPhoto ? "busy" : ""}`} aria-label="Scatta o Scegli foto">
            <Icon name="foto" size={24} />
            <input type="file" accept="image/*" hidden onChange={(e) => { void onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </div>
      </div>
      <canvas ref={canvasRef} hidden />
      {error && <div className="banner warn">{error}</div>}
      {stuck && onManual && <button className="list-btn" onClick={onManual}>Non lo legge? Scrivi il codice</button>}
    </div>
  );
}
