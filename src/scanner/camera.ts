/** Accesso alla fotocamera posteriore e cattura di fotogrammi. */

export async function openCamera(video: HTMLVideoElement): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Fotocamera non disponibile in questo browser.");
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
  });
  video.srcObject = stream;
  video.setAttribute("playsinline", "true");
  video.muted = true;
  try { await video.play(); }
  catch (e) { stream.getTracks().forEach((t) => t.stop()); throw e; }
  return stream;
}

export function closeCamera(stream: MediaStream | null, video?: HTMLVideoElement | null): void {
  stream?.getTracks().forEach((t) => t.stop());
  if (video) video.srcObject = null;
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
