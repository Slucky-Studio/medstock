/**
 * Interprete delle frasi: riceve testo e catalogo, restituisce l'azione PROPOSTA. Non salva nulla e non legge giacenze.
 * Funziona offline con sole regole, così si potrà riusare anche fuori dall'app.
 */
import { fold } from "../catalog/search.ts";
import { endOfMonth } from "../ui/units.ts";
import { matchProduct, saysName, stem, usefulTokens } from "./match.ts";
import { GROUPS, parseNumber } from "./numbers.ts";
import { UNCLEAR_UNIT, type Direction, type ProductMatch, type VoiceKit, type VoiceLine, type VoiceProduct, type VoiceResult } from "./types.ts";
import { FILLER, IN, NEUTRAL, OUT, STOP } from "./words.ts";

const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const MONTH_RE = MONTHS.join("|");
/** Contenitori: sono sempre un'unità, anche senza "di". */
const PACK = /^(scatol[ae]|scatolin[ae]|scatolett[ae]|scatolon[ei]|confezion[ei]|kit|set|pacc(?:o|hi)|pacchett[oi]|bust[ae]|bustin[ae]|carton[ei]|blister|multipack)$/;
const PIECE = /^(pezz[oi]|pezzett[oi]|unita|singol[oaie])$/;
const PAIR = /^(?:pai[oa]|coppi[ae])$/;
/** Forme fisiche: sono unità solo se seguite da "di" ("due flaconi di…"); altrimenti fanno parte del nome. */
const FORM = /^(flacon[ei]|flaconcin[oi]|fial[ae]|sacc(?:a|he)|sacchett[oi]|rotol[oi]|bottigli[ae]|bottigliett[ae]|tubett[oi]|bombolett[ae]|bend[ae])$/;
const PREP = /^(di|d|del|dello|della|dei|degli|delle|dell)$/;
const MEASURE = /^(ml|cm|mm|g|gr|cc|litr[oi]|l|vie|gauge|percento|x)$/;
const ALL = /^tutt[oaei]$/;
/** Da qui in poi si parla del perché, non del cosa. */
const PURPOSE = /^(per|perche|quando|mentre|siccome|visto|dato|dopo|prima|durante|dentro|insieme)$/;

const pad = (n: number) => String(n).padStart(2, "0");
const addDays = (iso: string, days: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
const itDate = (iso: string) => `${Number(iso.slice(8))}/${Number(iso.slice(5, 7))}/${iso.slice(0, 4)}`;

/** Mese (0-11) con anno detto, oppure il prossimo in cui cade (quello in corso compreso). */
function monthIso(month: number, year: number | null, today: string): string {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)) - 1;
  return `${year ?? (month >= m ? y : y + 1)}-${pad(month + 1)}`;
}

function normalize(text: string): string {
  // "-2 garze", "+10 garze".
  const signed = fold(text).replace(/^\s*[-−–]\s*(?=\d)/, "togli ").replace(/^\s*\+\s*(?=\d)/, "aggiungi ");
  let t = ` ${signed.replace(/[’'`´]/g, " ").replace(/\bc e\b/g, " ce ").replace(/(\d),(\d)/g, "$1#$2").replace(/[^a-z0-9.,;:#/+?!\s-]/g, " ")
    .replace(/(?<!\d)\.|\.(?!\d{3})/g, " , ").replace(/[;:+!]/g, " , ").replace(/\?/g, " ? ").replace(/,/g, " , ").replace(/-(?=\s)|(?<=\s)-/g, " ").replace(/\s+/g, " ").trim()} `;
  // Misure: "da mezzo litro" = 500 ml, "da un litro" = 1000 ml, "da due litri" = 2000 ml.
  t = t.replace(/ (?:da )?mezzo litro(?= )/g, " da 500 ml").replace(/ (?:da|di) (?:un |1 )?(?:litro|l)(?= )/g, " da 1000 ml")
    .replace(/ (?:da|di) ([a-z0-9]+) (?:litri|l)(?= )/g, (all, w: string) => { const n = parseNumber(w); return n ? ` da ${n * 1000} ml` : all; })
    .replace(/ (\d+)(ml|cc|cm|mm|g)(?= )/g, " $1 $2").replace(/ (?:cc|millilitr[oi]|emmeelle)(?= )/g, " ml").replace(/ centimetr[oi](?= )/g, " cm").replace(/ millimetr[oi](?= )/g, " mm").replace(/ gauge(?= )/g, " g").replace(/ i v (?=\d)/g, " iv ");
  // "3x garze" e "garze x 3".
  t = t.replace(/ (\d+) ?x (?=[a-z])/g, " $1 ").replace(/(?<! lotto) x ?(\d+)(?= (?:$|,|e ))/g, " $1");
  t = t.replace(/^ meno (?=[a-z0-9]+ )/, (all) => (parseNumber(t.split(" ")[2] ?? "") !== null ? " togli " : all)).replace(/^ piu (?=[a-z0-9]+ )/, (all) => (parseNumber(t.split(" ")[2] ?? "") !== null ? " aggiungi " : all))
    .replace(/ meno ([a-z0-9]+) $/, (all, w: string) => (parseNumber(w) !== null ? ` togli ${w} ` : all)).replace(/ (?:rimast[oaei]|resto|siamo|sono) senza(?= )/g, " finito");
  t = t.replace(/ mezza dozzina(?= )/g, " 6").replace(/ un po (?:di|d)(?= )/g, " ").replace(/ (?:per (?:favore|piacere)|se puoi|grazie|ok|okay)(?= )/g, " ");
  return t.replace(/\s+/g, " ");
}

/** "due garze, anzi tre" → "tre garze": vale l'ultimo numero detto. */
function applyCorrection(t: string): string {
  const m = /^(.*?)(?: ,)? (?:anzi|scusa|no scusa|volevo dire|correggo|mi correggo|no aspetta|no) (?:, )?(?:(?:ne ho \w+|erano|sono|e|di) )?([a-z0-9]+)( .*)$/.exec(t);
  if (!m) return t;
  const n = parseNumber(m[2]!), before = m[1]!.split(" ");
  if (n === null) return t;
  for (let i = before.length - 1; i >= 0; i--) if (before[i] && parseNumber(before[i]!) !== null && before[i - 1] !== "da") {
    const tail = m[3]!.trim();
    if (!tail) { before[i] = String(n); return `${before.join(" ")} `; }
    return `${before.slice(0, i).join(" ")} ${n} ${tail} `;
  }
  return t;
}

/** Estrae "scadenza maggio 2027" o "lotto AB1" da una frase, togliendoli dal testo. */
function takeLotAndExpiry(seg: string, today: string): { rest: string; lotNumber: string | null; expiry: string | null } {
  let rest = seg, lotNumber: string | null = null, expiry: string | null = null;
  rest = rest.replace(new RegExp(` (?:con |che |in |e |ha |hanno )*(?:data di )?(?:scad(?:e|ono|enza|enze|ra|ranno|ente|enti)) (?:a |ad |nel |il |al |di |fine |entro |e |mese |del |sul )*(?:(?:\\d{1,2} )?(${MONTH_RE})(?: (?:del |nel )?(\\d{4}|\\d{2}))?|(\\d{1,2}[/-](?:\\d{1,2}[/-])?(?:\\d{4}|\\d{2})))(?= )`), (_all, mon: string | undefined, y: string | undefined, num: string | undefined) => {
    const year = (s: string) => (s.length === 2 ? 2000 + Number(s) : Number(s));
    if (mon) expiry = endOfMonth(monthIso(MONTHS.indexOf(mon), y ? year(y) : null, today));
    else if (num) { const p = num.split(/[/-]/); expiry = endOfMonth(`${year(p[p.length - 1]!)}-${pad(Number(p[p.length - 2]))}`) || null; }
    return " ";
  });
  rest = rest.replace(/ (?:del |con |dal |numero (?:di )?|il )*lotto (?:numero |n )?([a-z0-9][a-z0-9/-]*)(?= )/, (all, l: string) => { if (STOP.has(l) && !/\d/.test(l)) return all; lotNumber = l.toUpperCase(); return " "; });
  return { rest, lotNumber, expiry };
}

const known = (m: ProductMatch) => m.status !== "none";
const rank = (m: ProductMatch) => (m.status === "one" ? 3 : m.status === "many" ? 2 : m.suggestions.length ? 1 : 0);

interface Piece { spoken: string; match: ProductMatch; count: number | null; unit: string | null; packUnits: number | null; all: boolean; odd: boolean }

/** Quantità, unità e nome da una sequenza di parole senza verbi. */
function parsePiece(words: readonly string[], catalog: readonly VoiceProduct[]): Piece {
  let i = 0, count: number | null = null, unit: string | null = null, packUnits: number | null = null, odd = false, match: ProductMatch | null = null;
  const all = words.some((w) => ALL.test(w));
  const inName = (w: string) => usefulTokens(w, catalog).length > 0;
  const skippable = (w: string | undefined) => w !== undefined && !ALL.test(w) && (STOP.has(w) || (FILLER.has(w) && !PIECE.test(w) && !inName(w)));
  const skipPrep = (from: number) => { let k = from; while (PREP.test(words[k] ?? "")) k++; return k; };
  while (skippable(words[i]) || ALL.test(words[i] ?? "")) i++;
  const w0 = words[i] ?? "", n0 = parseNumber(w0);
  if (/#/.test(w0) || /^mezz[oa]$/.test(w0)) { odd = true; i++; }
  else if (n0 !== null) {
    count = n0; i++;
    if (words[i] === "o" && parseNumber(words[i + 1] ?? "") !== null) { count = null; odd = true; i += 2; } // "tre o quattro"
    if (words[i] === "e" && /^mezz[oa]$/.test(words[i + 1] ?? "")) { count = null; odd = true; i += 2; }
  }
  while (skippable(words[i]) && !PREP.test(words[i]!)) i++;
  const group = GROUPS[words[i] ?? ""];
  if (group !== undefined) { if (!odd) count = (count ?? 1) * group; i = skipPrep(i + 1); }
  else if (PAIR.test(words[i] ?? "") && PACK.test(words[skipPrep(i + 1)] ?? "")) { count = (count ?? 1) * 2; i = skipPrep(i + 1); }
  else if (count !== null && PREP.test(words[i] ?? "")) unit = UNCLEAR_UNIT; // "…e tre di garze": tre cosa?
  const w = words[i] ?? "";
  if (PIECE.test(w) || PAIR.test(w)) { unit = w; i++; }
  else if (PACK.test(w) || (FORM.test(w) && PREP.test(words[i + 1] ?? ""))) {
    // "scatola da 50": il numero dice quale confezione, non quanti pezzi.
    const inner = words[i + 1] === "da" ? parseNumber(words[i + 2] ?? "") : null;
    const tail = inner !== null && !MEASURE.test(words[i + 3] ?? "") ? i + 3 : null;
    // La parola può essere sia l'unità sia parte del nome ("due kit medicazione"): si cerca prima il nome intero.
    const whole = matchProduct(words.slice(i).join(" "), catalog);
    if (known(whole)) match = whole;
    unit = w;
    if (tail !== null && !match) { packUnits = inner; i = tail; } else if (!match) i++;
  }
  let name = words.slice(i).filter((x) => !ALL.test(x));
  if (!match) {
    match = matchProduct(name.join(" "), catalog);
    if (!known(match)) {
      // Il motivo ("per la medicazione…") non fa parte del nome.
      const cut = name.findIndex((x, k) => k > 0 && PURPOSE.test(x));
      if (cut > 0) { const m = matchProduct(name.slice(0, cut).join(" "), catalog); if (rank(m) > rank(match)) { match = m; name = name.slice(0, cut); } }
    }
    // Quantità detta dopo o in mezzo ("garze 3", "di garze ne ho prese due"): solo se senza quel numero il prodotto si riconosce.
    if (count === null && !odd) for (let k = 0; k < name.length; k++) {
      const n = parseNumber(name[k]!);
      if (n === null || name[k - 1] === "da" || MEASURE.test(name[k + 1] ?? "")) continue;
      const article = /^un[oa]?$/.test(name[k]!), less = name.filter((_, j) => j !== k), m = matchProduct(less.join(" "), catalog);
      if (known(m) && (article || !known(match))) {
        count = n; match = m; name = less;
        const u = name[k] ?? "";
        if (PACK.test(u) || PIECE.test(u)) { unit = u; const l2 = name.filter((_, j) => j !== k), m2 = matchProduct(l2.join(" "), catalog); if (known(m2)) { match = m2; name = l2; } }
        break;
      }
    }
    // "garze due scatole": l'unità dopo il nome.
    if (!known(match)) for (let k = 0; k < name.length; k++) if (PACK.test(name[k]!) || PIECE.test(name[k]!)) {
      const less = name.filter((_, j) => j !== k), n = k > 0 ? parseNumber(name[k - 1]!) : null;
      const l2 = count === null && n !== null ? less.filter((_, j) => j !== k - 1) : less, m = matchProduct(l2.join(" "), catalog);
      if (known(m)) { match = m; unit ??= name[k]!; if (count === null && n !== null) count = n; name = l2; break; }
    }
  }
  const useful = new Set(usefulTokens(name.join(" "), catalog));
  const spoken = name.filter((x) => !STOP.has(x) && (useful.has(x) || useful.has(String(parseNumber(x) ?? "-")) || usefulTokens(x, catalog).length > 0)).join(" ");
  return { spoken, match, count, unit, packUnits, all: all && count === null, odd };
}

/** Verso del movimento in un pezzo di frase. */
function directionOf(seg: string): { direction: Direction | null; conflict: boolean } {
  const t = ` ${seg.trim()} `;
  if (/ (?:hanno|ha) (?:dato|portato|lasciato|mandato|spedito|consegnato) | (?:mess[oaei]|mett(?:o|i|ere)) (?:.* )?(?:via|a posto|dentro|in armadio|nell armadio|in magazzino|nel cassetto|sullo scaffale) | pres[oaei] (?:.* )?(?:in|dalla|alla) farmacia /.test(t)) return { direction: "carico", conflict: false };
  if (/ (?:ho|abbiamo) dato | portat[oaei] via | dat[oaei] via | tir(?:o|at[oaei]|a) fuori | (?:fatto|fatta|faccio) (?:.* )?medicazion[ei] | (?:ho|abbiamo) finito /.test(t)) return { direction: "scarico", conflict: false };
  const words = t.trim().split(" ");
  const out = words.some((w) => OUT.test(w)), inn = words.some((w) => IN.test(w));
  return { direction: out === inn ? null : out ? "scarico" : "carico", conflict: out && inn };
}
const isVerb = (w: string) => OUT.test(w) || IN.test(w);

interface Segment { direction: Direction | null; conflict: boolean; line: VoiceLine | null; lotNumber: string | null; expiry: string | null }

function parseSegment(seg: string, catalog: readonly VoiceProduct[], today: string): Segment {
  const { rest, lotNumber, expiry } = takeLotAndExpiry(` ${seg.trim()} `, today);
  // "registra uno scarico di 2 garze": qui "uno" non è una quantità.
  const clean = rest.replace(/ (?:un|uno|il|lo|in) (s?carico)(?: di)?(?= )/, " $1");
  const { direction, conflict } = directionOf(clean);
  const everything = clean.split(" ").filter((w) => w && w !== "?");
  const expiredLot = everything.some((w) => /^scadut[oaei]$/.test(w));
  const words = everything.filter((w) => !/^scadut[oaei]$/.test(w));
  const finished = / (?:ho|abbiamo) finito /.test(clean);
  const noVerb = words.filter((w) => !isVerb(w));
  // Con un verbo in mezzo si guarda prima quello che viene dopo, poi quello che viene prima, poi tutto.
  const last = words.map(isVerb).lastIndexOf(true), tries = [noVerb];
  if (last >= 0) tries.unshift(words.slice(last + 1), words.slice(0, last).filter((w) => !isVerb(w)));
  const pieces = tries.map((t) => parsePiece(t, catalog));
  let best = pieces[0]!;
  for (const p of pieces) if (rank(p.match) > rank(best.match)) best = p;
  if (!known(best.match)) best = pieces.find((p) => rank(p.match) === rank(best.match) && (p.count !== null || p.unit !== null)) ?? best;
  // "di garze ne ho prese due": il numero sta dall'altra parte del verbo.
  if (best.count === null && !best.odd && known(best.match)) {
    const other = pieces.find((p) => p !== best && p.count !== null && !known(p.match) && p.spoken === "");
    if (other) best = { ...best, count: other.count, unit: best.unit ?? other.unit, packUnits: best.packUnits ?? other.packUnits };
  }
  const { spoken, match, count, unit, packUnits, all, odd } = best;
  if (!spoken && count === null && !unit && !odd && !all) return { direction, conflict, line: null, lotNumber, expiry };
  return { direction, conflict, lotNumber, expiry, line: { spoken, match, count, unit, packUnits, all: all || (finished && count === null), direction, lotNumber, expiry, expiredLot } };
}

const JOIN = / (?:e|ed|piu|poi|inoltre|insieme a|insieme ad|oltre a|assieme a|nonche|e anche|,) /;
/** Divide la frase in un pezzo per prodotto, anche quando la dettatura non mette le virgole. */
function split(t: string, catalog: readonly VoiceProduct[]): string[] {
  const parts: string[] = [];
  let rest = t.replace(/ e mezz([oa])(?= )/g, " e_mezz$1");
  for (let m = JOIN.exec(rest); m; m = JOIN.exec(rest)) { parts.push(rest.slice(0, m.index)); rest = ` ${rest.slice(m.index + m[0].length)}`; }
  parts.push(rest);
  const raw = parts.map((s) => s.replace(/e_mezz/g, "e mezz").trim()).filter(Boolean);
  // "acqua e sapone": se il pezzo dopo la "e" da solo non dice niente ma insieme è un prodotto, si riunisce.
  const merged: string[] = [];
  for (const s of raw) {
    const prev = merged[merged.length - 1];
    const oneOf = (x: string) => { const r = matchProduct(x.split(" ").filter((w) => !isVerb(w) && parseNumber(w) === null).join(" "), catalog); return r.status === "one" ? r.productId : null; };
    if (prev !== undefined && !s.split(" ").some((w) => isVerb(w) || parseNumber(w) !== null) && oneOf(s) !== null && oneOf(s) === oneOf(prev)) { merged[merged.length - 1] = `${prev} ${s}`; continue; }
    if (prev !== undefined && !s.split(" ").some((w) => isVerb(w) || parseNumber(w) !== null) && !known(matchProduct(s, catalog))) {
      const names = (x: string) => x.split(" ").filter((w) => !isVerb(w) && parseNumber(w) === null).join(" ");
      if (known(matchProduct(`${names(prev)} ${s}`, catalog)) && usefulTokens(s, catalog).length) { merged[merged.length - 1] = `${prev} ${s}`; continue; }
    }
    merged.push(s);
  }
  // "due garze tre siringhe un ago"
  const cutNumbers = (s: string): string[] => {
    const w = s.split(" ");
    const name = (x: string[]) => matchProduct(x.filter((y) => !isVerb(y)).join(" "), catalog);
    for (let k = 1; k < w.length - 1; k++) {
      if (parseNumber(w[k]!) === null || /^(da|di|lotto|a|o|n|numero)$/.test(w[k - 1]!) || MEASURE.test(w[k + 1]!)) continue;
      const left = parsePiece(w.slice(0, k).filter((y) => !isVerb(y)), catalog);
      if (!known(left.match) || left.count === null) continue;
      if (name(w).status === "one") continue;
      const right = cutNumbers(w.slice(k).join(" "));
      if (known(parsePiece(right[0]!.split(" ").filter((y) => !isVerb(y)), catalog).match)) return [w.slice(0, k).join(" "), ...right];
    }
    return [s];
  };
  // "una sacca con un deflussore": due prodotti, se insieme non sono un prodotto solo.
  const cutWith = (s: string): string[] => {
    const w = s.split(" "), k = w.indexOf("con", 1);
    if (k < 0 || k >= w.length - 1) return [s];
    const get = (x: string[]) => parsePiece(x.filter((y) => !isVerb(y)), catalog).match;
    return !known(get(w)) && known(get(w.slice(0, k))) && known(get(w.slice(k + 1))) ? [w.slice(0, k).join(" "), ...cutWith(w.slice(k + 1).join(" "))] : [s];
  };
  return merged.flatMap(cutNumbers).flatMap(cutWith);
}

/** Prodotti nominati in una domanda. */
function askedProducts(t: string, catalog: readonly VoiceProduct[]) {
  const out: Array<{ spoken: string; match: ProductMatch }> = [];
  for (const s of split(` ${t.trim()} `, catalog)) {
    const p = parsePiece(s.split(" ").filter((w) => w !== "?" && w !== "," && !isVerb(w)), catalog);
    if (p.spoken) out.push({ spoken: p.spoken, match: p.match });
  }
  // Le parole sconosciute accanto a un prodotto riconosciuto sono contorno.
  return out.some((x) => known(x.match)) ? out.filter((x) => known(x.match) || rank(x.match) > 0) : out;
}

/** Trova un periodo ("entro 30 giorni", "a gennaio", "questa settimana"). `past`: per le domande su quanto è stato usato. */
function takePeriod(t: string, today: string, past: boolean): { from: string | null; to: string | null; label: string; rest: string } {
  let from: string | null = null, to: string | null = null, label = "", rest = t;
  const cut = (re: RegExp, fn: (m: RegExpExecArray) => void | false) => { const m = re.exec(rest); if (!m || fn(m) === false) return false; rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`; return true; };
  const range = (a: string | null, b: string, l: string) => { from = a; to = b; label = l; };
  const year = today.slice(0, 4), thisMonth = today.slice(0, 7), nextMonth = addDays(endOfMonth(thisMonth), 1).slice(0, 7), prevMonth = addDays(`${thisMonth}-01`, -1).slice(0, 7);
  const whole = (iso: string, l?: string) => range(`${iso}-01`, endOfMonth(iso), l ?? `a ${MONTHS[Number(iso.slice(5)) - 1]} ${iso.slice(0, 4)}`);
  const days = (n: number, u: string) => (u.startsWith("giorn") ? n : u.startsWith("sett") ? n * 7 : u.startsWith("ann") ? n * 365 : n * 30);
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const pastMonth = (i: number, y: string | undefined) => { const m = Number(today.slice(5, 7)) - 1; return `${y ?? (i <= m ? year : Number(year) - 1)}-${pad(i + 1)}`; };
  if (past) void (
    cut(/ (?:oggi|stamattina|stasera|stamani)(?= )/, () => range(today, today, "oggi")) || cut(/ ieri(?= )/, () => range(addDays(today, -1), addDays(today, -1), "ieri")) ||
    cut(/ (?:in |di )?(?:questa settimana)(?= )/, () => range(addDays(today, -weekday), today, "questa settimana")) ||
    cut(/ (?:nella |la )?(?:settimana scorsa|scorsa settimana|settimana passata)(?= )/, () => range(addDays(today, -weekday - 7), addDays(today, -weekday - 1), "la settimana scorsa")) ||
    cut(/ (?:in |di )?questo mese(?= )/, () => range(`${thisMonth}-01`, today, "questo mese")) || cut(/ (?:nel |il |lo )?(?:mese scorso|scorso mese|mese passato)(?= )/, () => whole(prevMonth, "il mese scorso")) ||
    cut(/ (?:in )?quest anno(?= )/, () => range(`${year}-01-01`, today, "quest'anno")) ||
    cut(/ (?:negli|nelle|nei|nell|nel|gli|le|da|in|ultimi|ultime|ultimo|ultima)(?: (?:ultimi|ultime|ultimo|ultima))?(?: ([a-z0-9]+))? (giorn[oi]|settiman[ae]|mes[ei]|ann[oi])(?= )/, (m) => { const n = m[1] ? parseNumber(m[1]) : 1; if (n === null) return false; range(addDays(today, -days(n, m[2]!)), today, `negli ultimi ${days(n, m[2]!)} giorni`); return undefined; }) ||
    cut(new RegExp(` (?:a |ad |in |nel mese di |di )?(${MONTH_RE})(?: (?:del )?(\\d{4}))?(?= )`), (m) => whole(pastMonth(MONTHS.indexOf(m[1]!), m[2])))
  );
  else void (
    cut(/ (?:gia )?scadut[oaei](?= )/, () => range(null, addDays(today, -1), "già scaduti")) ||
    cut(/ (?:entro|nei|nelle|prossimi|prossime|tra|fra|in|per i|per le|nel giro di)(?: i| le| prossimi| prossime)*(?: ([a-z0-9]+))? (giorn[oi]|settiman[ae]|mes[ei]|ann[oi])(?= )/, (m) => {
      const n = m[1] ? parseNumber(m[1]) : null; if (n === null) return false;
      range(null, addDays(today, days(n, m[2]!)), `entro ${n} ${m[2]}`); return undefined;
    }) ||
    cut(new RegExp(` entro (?:il |l )?(\\d{1,2}) (${MONTH_RE})(?: (?:del )?(\\d{4}))?(?= )`), (m) => { const iso = `${monthIso(MONTHS.indexOf(m[2]!), m[3] ? Number(m[3]) : null, today)}-${pad(Number(m[1]))}`; range(null, iso, `entro il ${itDate(iso)}`); }) ||
    cut(new RegExp(` (?:entro|prima di|fino a|per) (?:fine |la fine di |il mese di )?(${MONTH_RE})(?: (?:del )?(\\d{4}))?(?= )`), (m) => { const iso = monthIso(MONTHS.indexOf(m[1]!), m[2] ? Number(m[2]) : null, today); range(null, endOfMonth(iso), `entro ${m[1]} ${iso.slice(0, 4)}`); }) ||
    cut(new RegExp(` (?:a |ad |in |nel |nel mese di |di )?(${MONTH_RE})(?: (?:del )?(\\d{4}))?(?= )`), (m) => whole(monthIso(MONTHS.indexOf(m[1]!), m[2] ? Number(m[2]) : null, today))) ||
    cut(/ (?:entro )?(?:il |nel |del )?(?:mese prossimo|prossimo mese)(?= )/, () => whole(nextMonth)) || cut(/ (?:entro |in |di )?(?:questo mese|fine mese|la fine del mese)(?= )/, () => whole(thisMonth)) ||
    cut(/ (?:entro |in |di )?(?:questa settimana|la settimana prossima|la prossima settimana|settimana prossima|prossima settimana)(?= )/, (m) => { const next = m[0].includes("prossim"); const n = 7 - weekday - 1 + (next ? 7 : 0); range(null, addDays(today, n), next ? "entro la prossima settimana" : "questa settimana"); }) ||
    cut(/ (?:entro |a |per |prima di )(natale|capodanno|ferragosto|epifania)(?= )/, (m) => { const md = { natale: "12-25", capodanno: "12-31", ferragosto: "08-15", epifania: "01-06" }[m[1]!]!; const iso = `${`${year}-${md}` >= today ? year : Number(year) + 1}-${md}`; range(null, iso, `entro il ${itDate(iso)}`); }) ||
    cut(/ (?:entro )?oggi(?= )/, () => range(null, today, "entro oggi")) || cut(/ (?:entro )?dopodomani(?= )/, () => range(null, addDays(today, 2), "entro dopodomani")) || cut(/ (?:entro )?domani(?= )/, () => range(null, addDays(today, 1), "entro domani")) ||
    cut(/ (?:entro |in )?(?:quest anno|l anno|fine anno|la fine dell anno)(?= (?!prossim))/, () => range(null, `${year}-12-31`, `entro il ${itDate(`${year}-12-31`)}`)) ||
    cut(/ (?:entro |nel |il |l )*(?:anno prossimo|prossimo anno)(?= )/, () => range(`${Number(year) + 1}-01-01`, `${Number(year) + 1}-12-31`, `nel ${Number(year) + 1}`)) ||
    cut(/ (entro |nel |del )(?:il )?(20\d\d)(?= )/, (m) => { const until = m[1] === "entro "; range(until ? null : `${m[2]}-01-01`, `${m[2]}-12-31`, `${until ? "entro il" : "nel"} ${m[2]}`); })
  );
  return { from, to, label, rest };
}

export interface VoiceContext {
  /** Prodotti dell'ultimo comando: servono per "e quante ne restano?". */
  lastProductIds?: readonly string[];
  /** Consegne abituali e kit pronti salvati. */
  kits?: readonly VoiceKit[];
}

const DELIVERY = /^(consegn[ae]|fornitur[ae]|forniment[oi]|riforniment[oi]|spedizion[ei]|ordin[ei]|ordine|pacc(?:o|hi)|scatolon[ei]|materiale|materiali|roba|furgone|corriere|carico)$/;
const KIT_WORD = /^(kit|set|sacchett[oi]|medicazion[ei])$/;
const EXCEPT = / (?:tranne|eccetto|salvo|escluso|esclusa|esclusi|escluse|a parte|senza|ma (?:mi )?manca(?:no|va|vano)?|manca(?:no|va|vano)?|mancavano) /;

/** "Mi è arrivata la fornitura X", "ho usato due kit X": consegne e kit salvati. null se la frase parla d'altro. */
function kitCommand(t: string, catalog: readonly VoiceProduct[], kits: readonly VoiceKit[]): VoiceResult | null {
  const cut = EXCEPT.exec(t), main = cut ? `${t.slice(0, cut.index)} ` : t, tail = cut ? ` ${t.slice(cut.index + cut[0].length)}` : "";
  const words = main.trim().split(" ").filter((w) => w !== "," && w !== "?");
  // "consegna" è anche un verbo d'arrivo: "togli la consegna" resta un'uscita.
  const d = directionOf(words.filter((w) => !/^consegn[ae]$/.test(w)).join(" ")).direction ?? directionOf(main).direction, saysDelivery = words.some((w) => DELIVERY.test(w)), saysKit = words.some((w) => KIT_WORD.test(w));
  // Il nome dato dall'utente conta più delle parole generiche: un kit può chiamarsi "Rifornimento settimanale".
  const plain = words.filter((w) => !isVerb(w)).join(" "), full = kits.filter((k) => saysName(plain, k.name));
  const longest = (ks: readonly VoiceKit[]) => { const n = Math.max(0, ...ks.map((k) => nameWords(fold(k.name)).length)); return ks.filter((k) => nameWords(fold(k.name)).length === n); };
  let named = longest(d ? full.filter((k) => k.type === d) : full);
  if (!named.length && d === "scarico" && (saysDelivery || saysKit)) {
    // "togli il rifornimento": anche solo una parte del nome di un kit.
    const outs = kits.filter((k) => k.type === "scarico"), said = words.filter((w) => !isVerb(w) && parseNumber(w) === null).join(" ");
    const m = matchProduct(said, outs.map((k) => ({ id: k.id, name: k.name, aliases: [], nicknames: [], unitLabel: "", packageInfo: null, packs: [] })));
    if (known(m) && !known(matchProduct(said, catalog))) named = outs.filter((k) => (m.status === "one" ? m.productId === k.id : m.status === "many" && m.productIds.includes(k.id)));
  }
  if (named.length) {
    const own = new Set(named.flatMap((k) => nameWords(fold(k.name)).map(stem)));
    const other = words.filter((w) => !isVerb(w) && !NEUTRAL.test(w) && !own.has(stem(w)));
    // "30 garze dal rifornimento settimanale": si parla di un prodotto preciso.
    if (known(matchProduct(other.filter((w) => parseNumber(w) === null).join(" "), catalog))) return null;
    const n = other.map(parseNumber).find((x) => x !== null) ?? null;
    return { kind: "kit", type: named[0]!.type, spoken: "", kitIds: named.map((k) => k.id), sure: true, count: n, except: tail ? askedProducts(tail, catalog) : [] };
  }
  // "togli la consegna X": una consegna si può solo caricare; se è stata caricata per sbaglio si annulla dallo Storico.
  if (d === "scarico" && saysDelivery && !saysKit && !words.some((w) => /^(pres[oaei]|prend.*)$/.test(w))) return { kind: "unknown", reason: "undo" };
  // "Ho preso la consegna" è comunque merce arrivata; "kit" da solo è uno scarico.
  const type: Direction = saysDelivery && !(saysKit && d === "scarico") ? "carico" : saysKit ? (d === "carico" ? "carico" : "scarico") : d ?? "carico";
  // "materiale", "roba"… contano solo con un verbo ("è arrivato il materiale").
  const strong = saysKit || (saysDelivery && (d !== null || words.some((w) => DELIVERY.test(w) && !/^(materiale|materiali|roba|furgone|corriere|carico)$/.test(w)))), generic = (w: string) => DELIVERY.test(w) || KIT_WORD.test(w);
  const own = kits.filter((k) => k.type === type);
  // I nomi delle consegne si riconoscono come quelli dei prodotti (errori di dettatura compresi), senza la parola "consegna" o "kit".
  const names: VoiceProduct[] = own.map((k) => ({ id: k.id, name: fold(k.name).split(/\s+/).filter((w) => !generic(w)).join(" "), aliases: [], nicknames: [], unitLabel: "", packageInfo: null, packs: [] }));
  let count: number | null = null;
  const rest = words.filter((w) => !generic(w) && !isVerb(w) && !NEUTRAL.test(w)).filter((w) => {
    const n = parseNumber(w); if (n !== null && count === null) { count = n; return false; } return true;
  });
  const said = rest.join(" "), left = usefulTokens(said, names).filter((w) => !STOP.has(w)), byName = matchProduct(said, names);
  const product = matchProduct(said, catalog);
  if (byName.status === "none") {
    // Senza la parola "consegna" o "kit", oppure se si nomina un prodotto ("un kit di garze"), è un movimento normale.
    if (!strong || known(product) || (product.status === "none" && product.suggestions.length > 0)) return null;
    if (!own.length) return null;
  } else if (known(product) && !strong) return null;
  // "30 garze dalla consegna X": si parla di un prodotto preciso.
  const inKits = new Set(names.flatMap((k) => nameWords(k.name)));
  if (byName.status !== "none" && known(matchProduct(rest.filter((w) => !inKits.has(w)).join(" "), catalog))) return null;
  if (!strong && d === null) return null;
  const except = tail ? askedProducts(tail, catalog) : [];
  const kitIds = byName.status === "one" ? [byName.productId] : byName.status === "many" ? byName.productIds : own.map((k) => k.id);
  return { kind: "kit", type, spoken: byName.status === "none" ? left.join(" ") : "", kitIds, sure: byName.status !== "none" || left.length === 0, count, except };
}
const nameWords = (s: string) => s.split(/[^a-z0-9]+/).filter(Boolean);

/** `today`: data locale AAAA-MM-GG. */
export function interpret(text: string, catalog: readonly VoiceProduct[], today: string, context: VoiceContext = {}): VoiceResult {
  let t = normalize(text);
  if (!/[a-z0-9]/.test(t)) return { kind: "empty" };
  const last = (context.lastProductIds ?? []).map((productId) => ({ spoken: "", match: { status: "one" as const, productId } }));
  const stock = (rest: string): VoiceResult => {
    const items = askedProducts(rest, catalog);
    return items.length ? { kind: "stock", items } : last.length ? { kind: "stock", items: last } : { kind: "unknown", reason: "nothing" };
  };
  // "non ho più garze", "non ce ne sono più": si risponde con la giacenza vera.
  if (/ non (?:ho|abbiamo|ci sono|ce|ce ne sono|ce n|ne ho|ne abbiamo|restano|resta|ne restano|rimangono|ne resta) /.test(t) && / piu /.test(t)) return stock(t.replace(/ (?:non|piu)(?= )/g, " "));
  if (/ non /.test(t) && !/ non (?:so|ricordo|mi ricordo) /.test(t)) return { kind: "unknown", reason: "negation" };
  t = applyCorrection(t.replace(/ non (?:so|ricordo|mi ricordo)(?: se)?(?= )/g, " "));
  const words = t.trim().split(" "), question = words.includes("?");
  const verb = words.some(isVerb), first = words.find((w) => !STOP.has(w) && !FILLER.has(w)), numberFirst = first !== undefined && parseNumber(first) !== null;

  if (/ (?:annulla(?:re|lo)?|ho sbagliato|torna indietro) /.test(t)) return { kind: "unknown", reason: "undo" };

  // Conteggi: "ho contato 12 garze", "correggi garze a 10", "in armadio ci sono 12 garze".
  if (!question && !verb && (/ (?:contat[oaei]|conto|correggi|correggere|rettifica|risultano) /.test(t) || (directionOf(t).direction === null && parseNumber(/^ (?:in armadio |nell armadio |adesso |ora |oggi )*(?:ho|abbiamo|ci sono|ce) (?:ancora |solo |in armadio |nell armadio )*([a-z0-9]+) /.exec(t)?.[1] ?? "") !== null)) && !words.some((w) => NEUTRAL.test(w))) {
    const line = parseSegment(t, catalog, today).line;
    if (line && known(line.match) && (line.count !== null || / (?:contat|corregg|rettific)/.test(t))) return { kind: "recount", count: line.count, items: [{ spoken: line.spoken, match: line.match }] };
  }

  // Per quanto basta quello che c'è.
  const HOW_LONG = / (?:per quant[oie](?: tempo| giorni| settimane| mesi)?|quanto (?:tempo )?(?:mi |ci )?(?:dur[a-z]*|bast[a-z]*)|fino a quando|quando (?:mi |ci )?(?:finisc[a-z]*|finir[a-z]*)|autonomia|cosa finisce prima|sono a posto|siamo a posto)(?= )/g;
  if (!/ scad/.test(t) && new RegExp(HOW_LONG.source).test(t)) {
    const rest = t.replace(HOW_LONG, " ").replace(/ (?:per|quanto|tempo|giorni|settimane|mesi|sono|siamo|a|posto|bastano|basta|durano|dura|finisco|finisce|finiscono|finiro|prima|materiale|materiali|tutto|tutti|con|mi|ci)(?= )/g, " ");
    return { kind: "autonomy", items: askedProducts(rest, catalog).filter((x) => rank(x.match) > 0) };
  }

  // Cosa manca, cosa c'è.
  if (/ (?:cosa|che|quali|quale|lista|elenco|cos|qualcosa|cose|prodotti|materiali) (?:.* )?(?:manca|mancano|mancante|mancanti|ordinare|riordinare|comprare|ricomprare|acquistare|finendo|esaurendo|esaurimento|esaurit[oaei]|scarseggia(?:no)?|finit[oaei]|terminat[oaei]|terminando|calo|spesa) /.test(t)) {
    const items = askedProducts(t.replace(/ (?:manca(?:no)?|ordinare|riordinare|comprare|finendo|esaurimento|calo)(?= )/g, " "), catalog);
    if (!items.some((x) => known(x.match))) return { kind: "reorder" };
  }
  if (/^ (?:in calo|in esaurimento|da ordinare|da riordinare|da comprare|lista della spesa) (?:\? )?$/.test(t)) return { kind: "reorder" };
  if (/ (?:devo|bisogna|dobbiamo|dovrei|vorrei|voglio|ho|abbiamo|da|di|ricordami di) (?:gia )?(?:ordin(?:are|ato|ate|ati|ata)|riordin(?:are|ato)|comprare|acquistare) /.test(t) && !question) return { kind: "unknown", reason: "ordered" };

  if (!question && context.kits?.length) {
    const kit = kitCommand(t, catalog, context.kits);
    if (kit) return kit;
  }

  const imperative = words.some((w) => /^(aggiung|toglie?|togli|caric[ao]$|scaric[ao]$|registr|segna|butta$|leva$|inserisc)/.test(w));
  // Scadenze.
  if (/ (?:in )?scad/.test(t) && !verb && !numberFirst) {
    const p = takePeriod(t, today, false);
    const rest = p.rest.replace(/ (?:che cosa|cos|cosa|quando|scad[a-z]*|vicin[oaei]|lott[oi]|data|date|qualcosa|prossim[oaei]|prim[oaei]|presto|breve|andare|andra|entro|ordine)(?= )/g, " ");
    const items = askedProducts(rest, catalog).filter((x) => x.match.status !== "none" || x.match.suggestions.length || !p.label);
    if (p.to === null && !items.length) return { kind: "expiry", from: null, to: addDays(today, 30), label: "entro 30 giorni", items: [] };
    return { kind: "expiry", from: p.from, to: p.to, label: p.label, items };
  }
  // Quanto ne ho, quanto ne ho usato.
  const asks = / quant[oaei]? | giacenz[ae] | quantita (?:di|del|dei|delle|della) /.test(t) && !imperative;
  if (asks && words.some((w) => isVerb(w) && w.length > 3 && /[ts][oaei]$/.test(w))) {
    const d = directionOf(t).direction;
    if (d) {
      const p = takePeriod(t, today, true), items = askedProducts(p.rest, catalog);
      if (items.length || last.length) return { kind: "usage", direction: d, from: p.from, to: p.to, label: p.label, items: items.length ? items : last };
    }
    return { kind: "unknown", reason: "nothing" };
  }
  if (asks) return / quant[oaei] (?:materiale|materiali|roba|cose|prodotti) /.test(t) && !askedProducts(t, catalog).some((x) => rank(x.match) > 0) ? { kind: "list" } : stock(t);
  const seems = / (?:rest[ao]|restano|rimane|rimangono|rimast[oaei]|avanza(?:no|t[oaei])?|disponibil[ei]|controll[a-z]*|verific[a-z]*|mostra(?:mi|re)?|dimmi|guarda|vedi|vedere|cerca(?:mi)?|trova(?:mi)?|situazione|sapere|sai|(?:sono|e|sta|stanno) (?:gia )?(?:finit[oaei]|esaurit[oaei]|terminat[oaei]|finendo)|finiscono|bastano|basta) /.test(t);
  if (!verb && (seems || question) && !(numberFirst && !question)) {
    if (/ (?:cosa|tutto|tutti|elenco|lista|inventario|armadio) /.test(t) && !askedProducts(t, catalog).some((x) => rank(x.match) > 0)) return { kind: "list" };
    return stock(t);
  }
  if (!verb && /^ (?:(?:fammi|dimmi|mostrami|dammi|dei|delle|del|quello|vedi|vedere|un|l|il|la|cosa|che|elenco|lista|inventario|di|tutto|tutti|i|materiali|prodotti|ce|ci|ho|abbiamo|sono|in|nell|armadio|completo|completa) )+$/.test(t) && / (?:cosa|elenco|lista|inventario|tutto|tutti) /.test(t)) return { kind: "list" };

  // Movimenti.
  const segs = split(t, catalog).map((s) => parseSegment(s, catalog, today));
  const dirs = new Set(segs.map((s) => s.direction).filter((d): d is Direction => d !== null));
  const only = dirs.size === 1 && !segs.some((s) => s.conflict) ? [...dirs][0]! : null;
  const lines: VoiceLine[] = [];
  let current: Direction | null = null;
  for (const s of segs) {
    if (s.conflict) current = null; else if (s.direction) current = s.direction;
    if (!s.line) {
      // "…, lotto AB1" dopo una virgola appartiene al prodotto appena detto.
      const prev = lines[lines.length - 1];
      if (prev) { prev.lotNumber ??= s.lotNumber; prev.expiry ??= s.expiry; }
      continue;
    }
    const before = lines[lines.length - 1];
    if (before && !s.line.spoken && !known(s.line.match) && known(before.match) && before.count === null && (s.line.count !== null || s.line.all)) {
      // "garze: prese due", "le garze, ne ho usate tre".
      Object.assign(before, { count: s.line.count, unit: before.unit ?? s.line.unit, packUnits: before.packUnits ?? s.line.packUnits, all: s.line.all, direction: s.direction ?? before.direction });
      continue;
    }
    // "tre di garze" è dubbio solo dopo un'altra unità ("una scatola di deflussori e tre di garze").
    if (s.line.unit === UNCLEAR_UNIT && !lines.some((l) => l.unit !== null)) s.line.unit = null;
    lines.push({ ...s.line, direction: s.direction ?? current ?? only });
  }
  if (!lines.some((l) => rank(l.match) > 0 || l.count !== null)) {
    if (/ (?:consegn[ae]|fornitur[ae]|spedizione|ordine|pacco) /.test(t)) return { kind: "unknown", reason: "delivery" };
    if (/ kit /.test(t)) return { kind: "unknown", reason: "kit" };
  }
  // Pezzi di contorno senza prodotto, numero o unità, accanto a righe vere.
  const real = lines.filter((l) => l.match.status !== "none" || l.count !== null || l.unit !== null);
  const used = real.length ? real : lines;
  // "ne ho prese due": di cosa? Si propone il prodotto del comando precedente.
  for (const l of used) if (!l.spoken && l.match.status === "none" && last.length) l.match = { status: "none", suggestions: [...(context.lastProductIds ?? [])] };
  if (!used.length) return verb && last.length ? { kind: "movement", lines: [{ spoken: "", match: { status: "none", suggestions: [...(context.lastProductIds ?? [])] }, count: null, unit: null, packUnits: null, all: false, direction: directionOf(t).direction, lotNumber: null, expiry: null, expiredLot: false }] } : { kind: "unknown", reason: "nothing" };
  // Solo il nome di un prodotto: la cosa più utile (e innocua) è dire quanto ce n'è.
  if (!verb && !dirs.size && !words.some((w) => NEUTRAL.test(w)) && used.every((l) => l.count === null && !l.unit && !l.all)) {
    const items = used.filter((l) => rank(l.match) > 0).map((l) => ({ spoken: l.spoken, match: l.match }));
    // Parole mai viste, da sole o in poche: può essere un nome da insegnare, ma non un saluto.
    return items.length ? { kind: "stock", items } : { kind: "unknown", reason: "nothing" };
  }
  return { kind: "movement", lines: used };
}
