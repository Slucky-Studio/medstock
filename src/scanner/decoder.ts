/** Client del worker di decodifica: una richiesta alla volta. */
import type { DecodeRequest, DecodeResponse } from "./protocol.ts";

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, (r: DecodeResponse) => void>();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL("./scanner.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (ev: MessageEvent<DecodeResponse>) => {
      const cb = pending.get(ev.data.id);
      pending.delete(ev.data.id);
      cb?.(ev.data);
    };
    worker.onerror = (ev) => {
      for (const [id, cb] of pending) cb({ id, ok: false, error: ev.message || "Errore del worker" });
      pending.clear();
    };
  }
  return worker;
}

/** Avvia il caricamento del modulo WebAssembly in anticipo. */
export function warmUpDecoder(): void {
  getWorker();
}

export function decode(image: ImageData, thorough: boolean): Promise<DecodeResponse> {
  const id = nextId++;
  const req: DecodeRequest = { id, image, thorough };
  return new Promise((resolve) => {
    pending.set(id, resolve);
    getWorker().postMessage(req, [image.data.buffer]);
  });
}
