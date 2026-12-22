/** Accesso alla fotocamera posteriore e cattura di fotogrammi. */

/**
 * iOS, nelle app aggiunte alla Home, dimentica il permesso poco dopo che la fotocamera viene spenta e lo richiede.
 * Per questo, uscendo da una schermata, lo stream non si chiude: resta in pausa per HOLD_MS e si riusa.
 */
const HOLD_MS = 5 * 60_000;
let current: MediaStream | null = null;
let pending: Promise<MediaStream> | null = null;
let users = 0;
let holdTimer = 0;

const isLive = (s: MediaStream | null): s is MediaStream => s?.getVideoTracks()[0]?.readyState === "live";
const stopAll = (s: MediaStream | null) => s?.getTracks().forEach((t) => t.stop());

function requestStream(): Promise<MediaStream> {
  pending ??= navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
  }).then((s) => { current = s; return s; }).finally(() => { pending = null; });
  return pending;
}

async function attach(video: HTMLVideoElement, stream: MediaStream): Promise<void> {
  stream.getVideoTracks().forEach((t) => { t.enabled = true; });
  if (video.srcObject !== stream) video.srcObject = stream;
  video.setAttribute("playsinline", "true");
  video.muted = true;
  await video.play();
}

/** true se arrivano davvero immagini nuove (uno stream ripreso può restare nero). */
async function hasFrames(video: HTMLVideoElement, stream: MediaStream): Promise<boolean> {
  const t0 = video.currentTime;
  for (let i = 0; i < 15; i++) {
    if (!isLive(stream) || !video.isConnected) return false;
    if (video.videoWidth > 0 && video.currentTime > t0 && !stream.getVideoTracks()[0]?.muted) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

export async function openCamera(video: HTMLVideoElement): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Fotocamera non disponibile in questo browser.");
  clearTimeout(holdTimer);
  users++;
  try {
    const kept = current;
    if (isLive(kept)) {
      const ok = await attach(video, kept).then(() => hasFrames(video, kept)).catch(() => false);
      if (ok) return kept;
      // Schermata già chiusa: lo stream è sano, resta in pausa per la prossima.
      if (!video.isConnected) throw new DOMException("Schermata chiusa", "AbortError");
      if (current === kept) { stopAll(kept); current = null; }
    }
    const stream = isLive(current) ? current : await requestStream();
    await attach(video, stream);
    return stream;
  } catch (e) {
    release();
    throw e;
  }
}

function release(): void {
  users = Math.max(0, users - 1);
  if (users > 0 || !current) return;
  const s = current;
  if (torchSupported(s)) void setTorch(s, false).catch(() => undefined);
  s.getVideoTracks().forEach((t) => { t.enabled = false; });
  clearTimeout(holdTimer);
  holdTimer = window.setTimeout(() => { if (users === 0) { stopAll(s); if (current === s) current = null; } }, HOLD_MS);
}

/** Lascia la fotocamera: va in pausa e si spegne del tutto dopo HOLD_MS se nessuna schermata la riapre. */
export function closeCamera(stream: MediaStream | null, video?: HTMLVideoElement | null): void {
  if (video) video.srcObject = null;
  if (stream) release();
}

/** Zoom ottico/digitale, se il dispositivo lo espone. */
export function zoomRange(stream: MediaStream | null): { min: number; max: number; step: number } | null {
  const track = stream?.getVideoTracks()[0];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const caps = (track?.getCapabilities?.() ?? {}) as any;
  if (!caps.zoom || typeof caps.zoom.max !== "number" || caps.zoom.max <= (caps.zoom.min ?? 1)) return null;
  return { min: caps.zoom.min ?? 1, max: Math.min(caps.zoom.max, 6), step: caps.zoom.step || 0.1 };
}

export async function setZoom(stream: MediaStream | null, zoom: number): Promise<void> {
  const track = stream?.getVideoTracks()[0];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await track?.applyConstraints({ advanced: [{ zoom } as any] });
}

/** Cattura la zona centrale del video (dove c'è il mirino) come ImageData. */
export function grabCenter(video: HTMLVideoElement, canvas: HTMLCanvasElement, fraction = 0.7, maxSide = 1280): ImageData | null {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) return null;
  const side = Math.round(Math.min(vw, vh) * fraction);
  const sx = Math.round((vw - side) / 2), sy = Math.round((vh - side) / 2);
  const out = Math.min(side, maxSide);
  canvas.width = out; canvas.height = out;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, sx, sy, side, side, 0, 0, out, out);
  return ctx.getImageData(0, 0, out, out);
}

/** Converte una foto (file) in ImageData, ridimensionata e con l'orientamento corretto. */
export async function imageFileToImageData(file: Blob, maxSide = 2400): Promise<ImageData> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas non disponibile");
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return ctx.getImageData(0, 0, w, h);
}

/** true se la fotocamera permette di accendere la torcia dal browser. */
export function torchSupported(stream: MediaStream | null): boolean {
  const track = stream?.getVideoTracks()[0];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return Boolean((track?.getCapabilities?.() as any)?.torch);
}

export async function setTorch(stream: MediaStream | null, on: boolean): Promise<void> {
  const track = stream?.getVideoTracks()[0];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await track?.applyConstraints({ advanced: [{ torch: on } as any] });
}
