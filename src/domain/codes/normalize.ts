/**
 * Normalizzazione dei codici scansionati o registrati (documento di consegna §7.1).
 * Ogni codice produce una o più chiavi: GTIN:<14>, AIC:<9>, PZN:<8>, RAW:<stringa>.
 * Lo stesso prodotto viene così trovato qualunque barcode si inquadri
 * e qualunque forma restituisca lo scanner.
 */
import { toGtin14 } from "./gtin.ts";
import { aicFromItalian16, parseAic } from "./aic.ts";
import { GS, hriToRaw, looksLikeGs1, parseGs1, parseGs1Partial, stripGs1Prefix, type Gs1Data } from "./gs1.ts";

export type CodeKey = `GTIN:${string}` | `AIC:${string}` | `PZN:${string}` | `RAW:${string}`;

export interface NormalizedCode {
  /** Valore originale, intatto. */
  original: string;
  /** Valore dopo la pulizia. */
  cleaned: string;
  /** Chiavi con cui cercare il codice, dalla più specifica. */
  keys: CodeKey[];
  /** Presente se il codice era un messaggio GS1: lotto/date sono dati del carico, non identificativi. */
  gs1?: Gs1Data;
}

/** Prefissi di simbologia ISO/IEC 15424 non GS1 (]A0 Code 39, ]E0 EAN, ]I0 ITF, ]d1 DataMatrix, ...). */
const SYMBOLOGY_PREFIX = /^\][A-Za-z][0-9A-Za-z]/;

/** Toglie spazi ai bordi, caratteri di controllo (tranne GS, utile al parser GS1) e prefissi di simbologia non GS1. */
export function cleanRaw(raw: string): string {
  let s = raw.trim();
  // eslint-disable-next-line no-control-regex
  s = s.replace(/[\u0000-\u001c\u001e\u001f\u007f]/g, "");
  if (SYMBOLOGY_PREFIX.test(s) && !looksLikeGs1(s)) s = s.slice(3);
  return s;
}

function pushUnique(keys: CodeKey[], key: CodeKey): void {
  if (!keys.includes(key)) keys.push(key);
}

/** Normalizza un codice in chiavi di ricerca. Non lancia mai eccezioni. */
export function normalizeCode(raw: string): NormalizedCode {
  const original = raw;
  const cleaned = cleanRaw(raw);
  const keys: CodeKey[] = [];
  const result: NormalizedCode = { original, cleaned, keys };

  // 1. Messaggio GS1: la chiave è solo il GTIN dell'AI 01.
  if (looksLikeGs1(cleaned)) {
    const gs1 = parseGs1(cleaned) ?? parseGs1Partial(cleaned);
    const gtin = gs1?.gtin ? toGtin14(gs1.gtin) : null;
    if (gs1 && gtin) {
      result.gs1 = gs1;
      pushUnique(keys, `GTIN:${gtin}`);
      return result;
    }
  }

  // Forma leggibile senza AI 01, es. "(30)0119772": si aggiunge la forma grezza "300119772".
  const hri = cleaned.startsWith("(") ? hriToRaw(stripGs1Prefix(cleaned).body) : null;
  if (hri) pushUnique(keys, `RAW:${hri.replaceAll(GS, "").toUpperCase()}`);

  const upper = cleaned.replaceAll(GS, "").toUpperCase();

  // 2. GTIN puro (EAN-8, UPC-A, EAN-13, GTIN-14) con cifra di controllo valida.
  const gtin = toGtin14(upper);
  if (gtin) pushUnique(keys, `GTIN:${gtin}`);

  // 3. PZN.
  const pzn = /^(?:PZN)?-(\d{7,8})$/.exec(upper);
  if (pzn?.[1]) pushUnique(keys, `PZN:${pzn[1].padStart(8, "0")}`);

  // 4. AIC nelle varie forme (6 car. base 32, A+9 cifre, 9 cifre) e stringa italiana di 16 caratteri.
  //    Un numero che è già un GTIN valido non viene reinterpretato come AIC.
  if (!gtin) {
    const aic = parseAic(upper);
    if (aic) pushUnique(keys, `AIC:${aic}`);
  }
  const aic16 = aicFromItalian16(upper);

  // 5. Chiave grezza sempre presente per i codici non GTIN, così una stringa registrata tale e quale
  //    viene trovata anche se non è riconducibile a uno standard.
  if (!gtin) pushUnique(keys, `RAW:${upper}`);
  if (aic16) pushUnique(keys, `AIC:${aic16}`);

  return result;
}

/** Chiavi di un codice registrato nel catalogo (stesse regole della scansione). */
export function keysForCatalogCode(raw: string): CodeKey[] {
  return normalizeCode(raw).keys;
}
