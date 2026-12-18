/** GTIN (EAN-8, UPC-A, EAN-13, GTIN-14): cifra di controllo e normalizzazione a 14 cifre. */

const GTIN_LENGTHS = new Set([8, 12, 13, 14]);

/** Calcola la cifra di controllo GS1 per il corpo (tutte le cifre tranne l'ultima). */
export function gs1CheckDigit(body: string): number {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const digit = body.charCodeAt(body.length - 1 - i) - 48;
    sum += digit * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

/** true se la stringa è un GTIN di 8/12/13/14 cifre con cifra di controllo valida. */
export function isValidGtin(code: string): boolean {
  if (!/^\d+$/.test(code) || !GTIN_LENGTHS.has(code.length)) return false;
  return gs1CheckDigit(code.slice(0, -1)) === code.charCodeAt(code.length - 1) - 48;
}

/** Restituisce il GTIN-14 (zeri a sinistra) oppure null se non è un GTIN valido. */
export function toGtin14(code: string): string | null {
  return isValidGtin(code) ? code.padStart(14, "0") : null;
}
