/** Numeri italiani scritti in cifre o in lettere (interi). */
const ONES: Record<string, number> = {
  zero: 0, un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10,
  undici: 11, dodici: 12, tredici: 13, quattordici: 14, quindici: 15, sedici: 16, diciassette: 17, diciotto: 18, diciannove: 19,
};
const TENS: Record<string, number> = { venti: 20, trenta: 30, quaranta: 40, cinquanta: 50, sessanta: 60, settanta: 70, ottanta: 80, novanta: 90 };

/** Valore della parola (minuscola, senza accenti), oppure null se non è un numero intero. */
export function parseNumber(word: string): number | null {
  if (/^\d+$/.test(word)) return Number(word);
  if (/^\d{1,3}(\.\d{3})+$/.test(word)) return Number(word.replace(/\./g, ""));
  if (word in ONES) return ONES[word]!;
  if (word in TENS) return TENS[word]!;
  for (const [t, v] of Object.entries(TENS)) {
    // ventuno, ventotto (cade la vocale), ventidue, ventitre
    for (const stem of [t, t.slice(0, -1)]) {
      const one = word.startsWith(stem) ? ONES[word.slice(stem.length)] : undefined;
      if (one !== undefined && one >= 1 && one <= 9) return v + one;
    }
  }
  const mille = /^(.*?)(mille|mila)(.*)$/.exec(word);
  if (mille) {
    const a = mille[1] ? parseNumber(mille[1]) : 1, b = mille[3] ? parseNumber(mille[3]) : 0;
    return a === null || b === null || a < 1 || b >= 1000 ? null : a * 1000 + b;
  }
  // "centodue" e "centotto" (cade la "o").
  for (const re of [/^(.*?)cento(.*)$/, /^(.*?)cent(o.*)$/]) {
    const cento = re.exec(word);
    if (!cento) continue;
    const a = cento[1] ? parseNumber(cento[1]) : 1, b = cento[2] ? parseNumber(cento[2]) : 0;
    if (a !== null && b !== null && a >= 1 && a <= 9 && b < 100) return a * 100 + b;
  }
  return null;
}

/** "una dozzina di…": moltiplica il numero che precede. */
export const GROUPS: Record<string, number> = {
  dozzina: 12, dozzine: 12, decina: 10, decine: 10, quindicina: 15, quindicine: 15, ventina: 20, ventine: 20, quarantina: 40, sessantina: 60, trentina: 30, cinquantina: 50, centinaio: 100, centinaia: 100,
};
