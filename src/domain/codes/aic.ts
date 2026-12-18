/**
 * Codice AIC / Minsan italiano (9 cifre).
 * Sul Code 39 delle confezioni è codificato in base 32 (6 caratteri) con un alfabeto
 * senza vocali; sotto il barcode è stampato in chiaro come "A" + 9 cifre.
 */

export const AIC_BASE32_ALPHABET = "0123456789BCDFGHJKLMNPQRSTUVWXYZ";
const AIC_MAX = 999_999_999;

/** Decodifica un AIC base 32 di 6 caratteri; null se non valido. */
export function decodeAicBase32(code: string): string | null {
  if (!/^[0-9A-Z]{6}$/.test(code)) return null;
  let n = 0;
  for (const ch of code) {
    const v = AIC_BASE32_ALPHABET.indexOf(ch);
    if (v < 0) return null;
    n = n * 32 + v;
  }
  return n <= AIC_MAX ? String(n).padStart(9, "0") : null;
}

/** Codifica 9 cifre decimali nella forma base 32 a 6 caratteri. */
export function encodeAicBase32(aic9: string): string {
  if (!/^\d{9}$/.test(aic9)) throw new Error(`AIC non valido: ${aic9}`);
  let n = Number(aic9);
  let out = "";
  do {
    out = AIC_BASE32_ALPHABET[n % 32] + out;
    n = Math.floor(n / 32);
  } while (n > 0);
  return out.padStart(6, "0");
}

/**
 * Riconosce un AIC nelle forme ammesse e restituisce le 9 cifre:
 * - base 32 a 6 caratteri (es. dal Code 39);
 * - "A" + 9 cifre (scritta leggibile);
 * - 9 cifre (alcune app scanner convertono già).
 * Restituisce null se la stringa non è riconducibile a un AIC.
 */
export function parseAic(code: string): string | null {
  if (/^A\d{9}$/.test(code)) return code.slice(1);
  if (/^\d{9}$/.test(code)) return code;
  return decodeAicBase32(code);
}

/**
 * Stringhe DataMatrix italiane non GS1 di 16 caratteri: 10 cifre + AIC base 32.
 * Restituisce l'AIC a 9 cifre contenuto negli ultimi 6 caratteri, oppure null.
 */
export function aicFromItalian16(code: string): string | null {
  if (!/^\d{10}[0-9A-Z]{6}$/.test(code)) return null;
  return decodeAicBase32(code.slice(10));
}
