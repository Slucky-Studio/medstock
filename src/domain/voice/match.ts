/** Riconosce i prodotti dal nome detto: singolari, plurali, diminutivi, soprannomi, errori di dettatura. Non sceglie mai tra più possibilità. */
import { fold, withinOneEdit } from "../catalog/search.ts";
import { parseNumber } from "./numbers.ts";
import type { ProductMatch, VoiceProduct } from "./types.ts";
import { FILLER, RELATED, STOP, SYNONYMS } from "./words.ts";

/** Radice semplice: garza/garze, ago/aghi, sacca/sacche, deflussore/deflussori. */
export function stem(w: string): string {
  return w.length >= 3 && !/\d/.test(w) ? w.replace(/(?:h?[aeiou]|ch?i[aoe])$/, "") : w;
}

/** Parole utili di un testo: senza accenti, senza articoli, numeri in cifre, "AB1200" diviso in "ab" e "1200". */
export function nameTokens(text: string): string[] {
  return fold(text).replace(/\bi v\b/g, "iv").split(/[^a-z0-9]+/).flatMap((w) => w.match(/[a-z]+|\d+/g) ?? []).filter((w) => !STOP.has(w))
    .map((w) => { const n = /^un[oa]?$/.test(w) ? null : parseNumber(w); return n === null ? w : String(n); });
}

/** Come suona: doppie, "h", "k", "y" non contano. */
const sound = (w: string) => stem(w).replace(/ph/g, "f").replace(/[kq]/g, "c").replace(/ck/g, "c").replace(/h/g, "").replace(/[yj]/g, "i").replace(/w/g, "v").replace(/x/g, "s").replace(/(.)\1+/g, "$1");
/** Distanza limitata a due errori, per le parole lunghe. */
function withinTwo(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 2) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length]! <= 2;
}
/** Due lettere vicine scambiate ("sirigne"). */
function swapped(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const i = [...a].findIndex((c, k) => c !== b[k]);
  return i >= 0 && a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}
type Eq = (a: string, b: string) => boolean;
const digits = (a: string, b: string) => /\d/.test(a) || /\d/.test(b);
const same: Eq = (a, b) => a === b || (!digits(a, b) && stem(a) === stem(b));
const inGroup = (groups: ReadonlyArray<ReadonlySet<string>>, a: string, b: string) => { const x = stem(a), y = stem(b); return groups.some((g) => g.has(x) && g.has(y)); };
const synonym: Eq = (a, b) => same(a, b) || (!digits(a, b) && inGroup(SYNONYMS, a, b));
const similar: Eq = (a, b) => {
  if (synonym(a, b)) return true;
  if (digits(a, b)) return false;
  const x = sound(a), y = sound(b), n = Math.min(a.length, b.length);
  return (n >= 4 && x === y && x.length >= 3) || (n >= 5 && (withinOneEdit(stem(a), stem(b)) || withinOneEdit(x, y) || swapped(stem(a), stem(b)))) || (n >= 8 && withinTwo(x, y));
};
const related: Eq = (a, b) => similar(a, b) || (!digits(a, b) && inGroup(RELATED, a, b));

/** true se ogni parola detta si trova nel testo; "foto grafia" vale anche per "fotografia" e viceversa. */
function covers(doc: readonly string[], said: readonly string[], eq: Eq): boolean {
  const pairs = (t: readonly string[]) => t.slice(1).map((w, i) => (/\d/.test(t[i]! + w) ? "" : t[i]! + w)).filter(Boolean);
  const docAll = [...doc, ...pairs(doc)];
  for (let i = 0; i < said.length; i++) {
    if (docAll.some((d) => eq(d, said[i]!))) continue;
    let joined = said[i]!, hit = 0;
    for (let k = 1; k <= 2 && said[i + k] !== undefined && !hit; k++) { joined += said[i + k]!; if (doc.some((d) => eq(d, joined))) hit = k; }
    if (!hit) return false;
    i += hit;
  }
  return true;
}
const equalPhrase = (a: readonly string[], b: readonly string[], eq: Eq) => covers(a, b, eq) && covers(b, a, eq);

const toMatch = (ps: readonly VoiceProduct[]): ProductMatch | null =>
  ps.length === 0 ? null : ps.length === 1 ? { status: "one", productId: ps[0]!.id } : { status: "many", productIds: ps.map((p) => p.id) };

/** true se nella frase ci sono tutte le parole di un nome ("togli il rifornimento settimanale" ↔ "Rifornimento settimanale"). */
export function saysName(spoken: string, name: string): boolean {
  const wanted = nameTokens(name);
  return wanted.length > 0 && covers(nameTokens(spoken), wanted, similar);
}

interface Doc { p: VoiceProduct; name: string[]; nicks: string[][]; all: string[] }
const cache = new WeakMap<readonly VoiceProduct[], Doc[]>();
function docs(catalog: readonly VoiceProduct[]): Doc[] {
  let d = cache.get(catalog);
  if (!d) {
    d = catalog.map((p) => ({ p, name: nameTokens(p.name), nicks: p.nicknames.map(nameTokens), all: nameTokens([p.name, ...p.aliases, ...p.nicknames].join(" ")) }));
    cache.set(catalog, d);
  }
  return d;
}

/** Toglie le parole di contorno che non fanno parte di nessun prodotto. */
export function usefulTokens(spoken: string, catalog: readonly VoiceProduct[]): string[] {
  const all = docs(catalog);
  return nameTokens(spoken).filter((w) => !/^un[oa]?$/.test(w) && (!(FILLER.has(w) || w.length === 1 && !/\d/.test(w)) || all.some((d) => d.all.some((x) => x === w || (stem(w).length >= 3 && same(x, w))))));
}

/** Toglie le parole mai viste che stanno prima del nome o dopo una preposizione ("garze a disposizione"). Quelle attaccate al nome restano: possono essere una variante. */
function withoutContext(spoken: string, all: readonly Doc[]): string | null {
  const w = fold(spoken).split(/[^a-z0-9]+/).filter(Boolean);
  const isKnown = (x: string) => /\d/.test(x) || (!STOP.has(x) && all.some((d) => d.all.some((y) => similar(y, x))));
  const start = w.findIndex((x) => !STOP.has(x) && /[a-z]{2}/.test(x) && isKnown(x));
  // Un numero tolto cambierebbe il senso ("da 20", "5 ml"): meglio non indovinare.
  if (start < 0 || w.slice(0, start).some((x) => /\d/.test(x))) return null;
  const kept = w.slice(start).filter((x, i, a) => STOP.has(x) || isKnown(x) || !(i > 0 && STOP.has(a[i - 1]!)));
  return kept.length < w.length ? kept.join(" ") : null;
}

export function matchProduct(spoken: string, catalog: readonly VoiceProduct[]): ProductMatch {
  const m = matchExact(spoken, catalog);
  if (m.status !== "none") return m;
  const less = withoutContext(spoken, docs(catalog)), again = less === null ? m : matchExact(less, catalog);
  return again.status !== "none" ? again : m;
}

function matchExact(spoken: string, catalog: readonly VoiceProduct[]): ProductMatch {
  const said = usefulTokens(spoken, catalog), all = docs(catalog);
  const pick = (f: (d: Doc) => boolean) => toMatch(all.filter(f).map((d) => d.p));
  // Solo numeri e misure ("2 ml") non bastano a riconoscere un prodotto.
  if (!said.some((w) => /^[a-z]{2,}$/.test(w) && !/^(ml|cm|mm|gr|cc)$/.test(w))) return { status: "none", suggestions: [] };
  for (const eq of [same, synonym, similar]) {
    // 1. soprannome; 2. nome completo; 3. tutte le parole dette si trovano nel nome o negli altri nomi del prodotto.
    const hit = pick((d) => d.nicks.some((n) => equalPhrase(n, said, eq))) ?? pick((d) => equalPhrase(d.name, said, eq)) ?? pick((d) => covers(d.all, said, eq));
    if (hit) return hit;
  }
  // Nessuna certezza: si propongono i più vicini, dal più somigliante.
  const score = (d: Doc) => said.reduce((n, w) => n + (w.length < 2 ? 0 : d.all.some((x) => similar(x, w)) ? (/\d/.test(w) ? 1 : 3) : d.all.some((x) => related(x, w)) ? 2 : 0), 0);
  const ranked = all.map((d) => ({ id: d.p.id, s: score(d) })).filter((x) => x.s >= 2).sort((a, b) => b.s - a.s);
  return { status: "none", suggestions: ranked.map((x) => x.id) };
}
