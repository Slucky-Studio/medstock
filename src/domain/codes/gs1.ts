/**
 * Parser minimo per stringhe GS1 (DataMatrix GS1 / GS1-128).
 * Estrae GTIN (01), lotto (10), produzione (11), scadenza (17), seriale (21), quantità (37).
 * Gli AI a lunghezza fissa seguono la tabella GS1 dei prefissi a lunghezza predefinita;
 * gli AI variabili terminano con il separatore GS (ASCII 29) o con la fine della stringa.
 */

export const GS = "\u001d";

/** Lunghezza dei dati per gli AI a lunghezza fissa più comuni (dati esclusi i caratteri dell'AI). */
const FIXED: Record<string, number> = {
  "00": 18, "01": 14, "02": 14, "11": 6, "12": 6, "13": 6, "15": 6, "16": 6, "17": 6, "20": 2,
};
/** AI a lunghezza variabile riconosciuti, con lunghezza massima dei dati. */
const VARIABLE: Record<string, number> = { "10": 20, "21": 20, "22": 20, "30": 8, "37": 8, "240": 30, "241": 30,
  // Dati interni del produttore: non servono, ma non devono impedire di leggere il resto.
  "90": 30, "91": 90, "92": 90, "93": 90, "94": 90, "95": 90, "96": 90, "97": 90, "98": 90, "99": 90 };

export interface Gs1Date {
  /** ISO AAAA-MM-GG; con giorno "00" è l'ultimo giorno del mese. */
  iso: string;
  raw: string;
}

export interface Gs1Data {
  gtin?: string;
  lot?: string;
  serial?: string;
  production?: Gs1Date;
  expiry?: Gs1Date;
  quantity?: number;
  /** Tutti gli AI letti, in ordine. */
  elements: Array<{ ai: string; value: string }>;
}

/** Converte AAMMGG in data ISO. Secolo: 2000-2099 (sufficiente per scadenze e produzioni attuali). */
export function parseGs1Date(raw: string): Gs1Date | null {
  if (!/^\d{6}$/.test(raw)) return null;
  const year = 2000 + Number(raw.slice(0, 2));
  const month = Number(raw.slice(2, 4));
  let day = Number(raw.slice(4, 6));
  if (month < 1 || month > 12) return null;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day === 0) day = lastDay;
  if (day > lastDay) return null;
  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { iso, raw };
}

/** Rimuove un eventuale identificatore di simbologia GS1 (]d2 DataMatrix, ]C1 GS1-128, ]Q3 QR GS1, ]e0 DataBar). */
export function stripGs1Prefix(s: string): { body: string; hadGs1Prefix: boolean } {
  const m = /^\](d2|C1|Q3|e0|J1)/.exec(s);
  return m ? { body: s.slice(3), hadGs1Prefix: true } : { body: s, hadGs1Prefix: false };
}

/**
 * Converte la forma leggibile "(01)…(17)…(10)…" (restituita da alcuni lettori) nel formato grezzo
 * con separatori GS dopo i campi a lunghezza variabile. Restituisce null se non è in quella forma.
 */
export function hriToRaw(s: string): string | null {
  const parts = [...s.matchAll(/\((\d{2,4})\)([^(]*)/g)];
  if (!parts.length || parts.map((m) => m[0]).join("") !== s) return null;
  return parts.map((m) => {
    const ai = m[1] ?? "", value = m[2] ?? "";
    return ai in FIXED ? ai + value : ai + value + GS;
  }).join("").replace(new RegExp(`${GS}$`), "");
}

/** true se la stringa ha l'aspetto di un messaggio GS1 che inizia con AI 01. */
export function looksLikeGs1(input: string): boolean {
  const s = stripGs1Prefix(input).body;
  if (/^\(01\)\d{14}/.test(s)) return true;
  const { body, hadGs1Prefix } = stripGs1Prefix(input);
  const b = body.startsWith(GS) ? body.slice(1) : body;
  return hadGs1Prefix || /^01\d{14}/.test(b);
}

/** Analizza un messaggio GS1. Restituisce null se la struttura non è valida. */
export function parseGs1(input: string): Gs1Data | null { return parse(input, false); }

/**
 * Come parseGs1, ma se una parte non si capisce si ferma lì e tiene quello già letto (GTIN, scadenza…).
 * Serve per i codici con campi sconosciuti o senza separatori.
 */
export function parseGs1Partial(input: string): Gs1Data | null { return parse(input, true); }

function parse(input: string, partial: boolean): Gs1Data | null {
  let { body } = stripGs1Prefix(input);
  if (body.startsWith("(")) { const raw = hriToRaw(body); if (raw === null) return null; body = raw; }
  if (body.startsWith(GS)) body = body.slice(1);
  const out: Gs1Data = { elements: [] };
  let i = 0;
  const stop = () => (partial && out.gtin ? out : null);
  while (i < body.length) {
    if (body[i] === GS) { i++; continue; }
    let ai: string | undefined;
    for (const len of [2, 3]) {
      const cand = body.slice(i, i + len);
      if (cand in FIXED || cand in VARIABLE) { ai = cand; break; }
    }
    if (!ai) return stop();
    i += ai.length;
    let value: string;
    const fixedLen = FIXED[ai];
    if (fixedLen !== undefined) {
      value = body.slice(i, i + fixedLen);
      if (value.length !== fixedLen) return stop();
      i += fixedLen;
    } else {
      const maxLen = VARIABLE[ai] ?? 0;
      const end = body.indexOf(GS, i);
      value = end === -1 ? body.slice(i) : body.slice(i, end);
      if (value.length === 0 || value.length > maxLen) return stop();
      i = end === -1 ? body.length : end + 1;
    }
    out.elements.push({ ai, value });
    switch (ai) {
      case "01": out.gtin = value; break;
      case "10": out.lot = value; break;
      case "21": out.serial = value; break;
      case "11": { const d = parseGs1Date(value); if (!d) return stop(); out.production = d; break; }
      case "17": { const d = parseGs1Date(value); if (!d) return stop(); out.expiry = d; break; }
      case "37": if (!/^\d+$/.test(value)) return stop(); out.quantity = Number(value); break;
    }
  }
  return out.elements.length ? out : null;
}
