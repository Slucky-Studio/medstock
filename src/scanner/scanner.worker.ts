/// <reference lib="webworker" />
/**
 * Decodifica dei codici con zxing-wasm (ZXing-C++ in WebAssembly, licenza MIT).
 * Il file .wasm è servito dall'app stessa (cartella /wasm), quindi funziona offline.
 */
import * as zxing from "zxing-wasm/reader";
import type { DecodeRequest, DecodeResponse, DecodedSymbol } from "./protocol.ts";

const wasmUrl = (file: string) => new URL(`${import.meta.env.BASE_URL}wasm/${file}`, self.location.origin).href;

// L'API di configurazione ha cambiato nome tra le versioni: si usa quella disponibile.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const z = zxing as any;
const overrides = {
  locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? wasmUrl(path) : prefix + path),
};
if (typeof z.prepareZXingModule === "function") z.prepareZXingModule({ overrides });
else if (typeof z.setZXingModuleOverrides === "function") z.setZXingModuleOverrides(overrides);

const toHex = (bytes: Uint8Array | undefined) =>
  bytes ? Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(" ") : "";

self.onmessage = async (ev: MessageEvent<DecodeRequest>) => {
  const { id, image, thorough } = ev.data;
  const t0 = performance.now();
  try {
    const results = await z.readBarcodes(image, {
      tryHarder: true,
      tryRotate: thorough,
      tryInvert: thorough,
      tryDownscale: true,
      maxNumberOfSymbols: thorough ? 30 : 4,
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const symbols: DecodedSymbol[] = (results as any[])
      .filter((r) => r.isValid !== false && typeof r.text === "string" && r.text.length > 0)
      .map((r) => ({
        format: String(r.format ?? "?"),
        text: r.text as string,
        symbologyIdentifier: String(r.symbologyIdentifier ?? ""),
        bytesHex: toHex(r.bytes as Uint8Array | undefined),
      }));
    const msg: DecodeResponse = { id, ok: true, symbols, ms: Math.round(performance.now() - t0) };
    self.postMessage(msg);
  } catch (e) {
    const msg: DecodeResponse = { id, ok: false, error: e instanceof Error ? e.message : String(e) };
    self.postMessage(msg);
  }
};
