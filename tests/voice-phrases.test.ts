/** Molti modi di dire le stesse cose. Prodotti inventati. Per una frase nuova basta aggiungere una riga. */
import test from "node:test";
import assert from "node:assert/strict";
import { interpret, type VoiceProduct } from "../src/domain/index.ts";

const P = (id: string, name: string, unitLabel: string, o: Partial<VoiceProduct> = {}): VoiceProduct => ({ id, name, unitLabel, aliases: [], nicknames: [], packageInfo: null, packs: [], ...o });
const CAT: VoiceProduct[] = [
  P("garze", "Garze Prova", "garze", { packs: [{ key: "a", label: "Confezione da 50", units: 50 }] }),
  P("siringhe", "Siringhe Prova 10 ml", "siringhe"),
  P("defl", "Deflussori Prova", "deflussori", { packs: [{ key: "b", label: "Scatola da 20", units: 20 }] }),
  P("aghi", "Aghi Prova 22G", "aghi"),
  P("fisio500", "Fisiologiche Prova 500 ml", "flaconi"),
  P("fisio1000", "Fisiologiche Prova 1000 ml", "flaconi"),
  P("fisio2000", "Fisiologiche Prova 2000 ml", "sacche"),
  P("iv", "Cerotto IV9000", "cerotti"),
  P("neutro", "Tappi Clearprova", "tappi"),
  P("rub", "Rubinetto 3 vie Prova", "rubinetti"),
  P("guanti", "Guanti Prova", "confezioni (paia)"),
  P("sapone", "Acqua e Sapone Prova", "flaconi"),
];
const T = "2026-12-23"; // mercoledì
const m = (x: { match: { status: string; productId?: string; productIds?: string[]; suggestions?: string[] } }) => (x.match.status === "one" ? x.match.productId : x.match.status === "many" ? `{${x.match.productIds!.join(",")}}` : `?${x.match.suggestions!.length ? "~" : ""}`);
const show = (s: string, last?: string[]): string => {
  const r = interpret(s, CAT, T, { lastProductIds: last });
  if (r.kind === "movement") return r.lines.map((l) => `${l.direction === "scarico" ? "-" : l.direction === "carico" ? "+" : "="}${l.all ? "tutto" : l.count ?? "_"} ${l.unit ? `${l.unit}${l.packUnits ?? ""} ` : ""}${m(l)}`).join(" | ");
  if (r.kind === "stock") return `quanto ${r.items.map(m).join(",")}`;
  if (r.kind === "usage") return `usati${r.direction === "carico" ? "+" : "-"} ${r.from ?? ""}..${r.to ?? ""} ${r.items.map(m).join(",")}`;
  if (r.kind === "expiry") return `scade ${r.from ?? ""}..${r.to ?? ""} ${r.items.map(m).join(",")}`.trim();
  if (r.kind === "recount") return `conto ${r.count ?? "_"} ${r.items.map(m).join(",")}`;
  return r.kind === "unknown" ? r.reason : r.kind;
};

const CASES: Record<string, string> = {
  // scarico
  "Ho preso 2 garze": "-2 garze", "prendo due garze": "-2 garze", "prendi due garze": "-2 garze", "mi prendo un ago": "-1 aghi", "abbiamo usato tre siringhe": "-3 siringhe", "usate 4 garze": "-4 garze",
  "hanno preso due garze": "-2 garze", "la nonna ha usato due garze": "-2 garze", "oggi ho consumato 5 garze": "-5 garze", "stamattina ho usato due garze per la medicazione": "-2 garze",
  "per la medicazione ho usato due garze": "-2 garze", "ho fatto la medicazione con due garze": "-2 garze", "ho fatto una medicazione usando due garze e un ago": "-2 garze | -1 aghi",
  "togli 3 siringhe": "-3 siringhe", "togline due di garze": "-2 garze", "leva due garze": "-2 garze", "scala due garze": "-2 garze", "scalami due garze per favore": "-2 garze", "scarica due garze": "-2 garze", "scarico due garze": "-2 garze",
  "sottrai 2 garze": "-2 garze", "elimina una garza": "-1 garze", "buttato via una siringa": "-1 siringhe", "ho buttato 2 garze": "-2 garze", "si è rotta una siringa": "-1 siringhe", "mi è caduta una garza": "-1 garze", "ho perso un ago": "-1 aghi",
  "tirato fuori due garze": "-2 garze", "ho tirato fuori 2 garze dall'armadio": "-2 garze", "ho prelevato 2 garze": "-2 garze", "ho dato due garze a mio fratello": "-2 garze", "portato via due garze": "-2 garze",
  "ho applicato un cerotto": "-1 iv", "ho cambiato il cerotto": "-_ iv", "ho cambiato un cerotto": "-1 iv", "attaccata una fisiologica da 500": "-1 fisio500", "sostituito un deflussore": "-1 defl", "mi sono servite due garze": "-2 garze",
  "è stata usata una garza": "-1 garze", "sono state usate due garze": "-2 garze", "vorrei togliere due garze": "-2 garze", "puoi togliere due garze?": "-2 garze", "segna due garze usate": "-2 garze", "segna che ho preso due garze": "-2 garze",
  "registra uno scarico di 2 garze": "-2 garze", "scarico di due garze": "-2 garze", "due garze in uscita, scarico": "-2 garze", "garze: prese due": "-2 garze", "di garze ne ho prese due": "-2 garze", "le garze, ne ho usate tre": "-3 garze",
  "allora, ehm, ho preso tipo due garze": "-2 garze", "ciao, ho preso due garze, grazie": "-2 garze", "ho preso solo una garza": "-1 garze", "ho preso altre due garze": "-2 garze", "ho preso un'altra garza": "-1 garze", "ho preso un paio di garze": "-2 garze".replace("2 ", "1 paio "),
  "ho preso una garza e basta": "-1 garze", "ho preso due garzine": "-2 garze", "ho usato una siringhetta": "-1 siringhe", "usato un aghetto": "-1 aghi",
  // quantità
  "ho preso mezza dozzina di garze": "-6 garze", "ho preso una decina di garze": "-10 garze", "ho preso circa dieci garze": "-10 garze", "ho preso venticinque garze": "-25 garze", "ho preso tre o quattro garze": "-_ garze", "ho preso delle garze": "-_ garze", "ho preso qualche garza": "-_ garze", "ho preso un po' di garze": "-_ garze",
  "ho preso due garze, anzi tre": "-3 garze", "ho preso due anzi tre garze": "-3 garze", "ho preso due garze scusa tre": "-3 garze", "ho preso due garze no tre": "-3 garze",
  "ho preso tutte le garze": "-tutto garze", "ho finito le garze": "-tutto garze", "butta tutti gli aghi": "-tutto aghi", "3x garze prese": "-3 garze", "prese garze x 3": "-3 garze", "garze 3 prese": "-3 garze",
  // unità
  "ho preso una scatola di deflussori": "-1 scatola defl", "arrivate due scatole da 20 di deflussori": "+2 scatole20 defl", "arrivata una confezione da 50 garze": "+1 confezione50 garze", "aggiungi 3 pezzi di garze": "+3 pezzi garze", "ho preso un flacone di fisiologica da 500": "-1 flacone fisio500",
  "aggiungi un paio di scatole di deflussori": "+2 scatole defl", "ho usato un paio di guanti": "-1 paio guanti", "arrivati deflussori due scatole": "+2 scatole defl",
  // misure e nomi difficili
  "ho preso una fisiologica da mezzo litro": "-1 fisio500", "ho preso una fisiologica da un litro": "-1 fisio1000", "ho preso due fisiologiche da due litri": "-2 fisio2000", "presa fisiologica da mille": "-_ fisio1000", "due fisiologiche da 500ml prese": "-2 fisio500", "ho preso una fisiologica": "-1 {fisio500,fisio1000,fisio2000}",
  "ho preso una siringa da 10": "-1 siringhe", "ho preso una siringa da 5 ml": "-1 ?~", "ho preso un rubinetto a tre vie": "-1 rub", "ho preso un rubinetto 3 vie": "-1 rub", "usato un i v 9000": "-1 iv", "usato un IV novemila": "-1 iv", "ho preso un clear prova": "-1 neutro", "ho preso due clier prova": "-2 neutro",
  "usato un deflusore": "-1 defl", "usato un de flussore": "-1 defl", "ho preso due sirigne": "-2 siringhe", "ho preso due garse": "-2 garze", "ho preso acqua e sapone": "-_ sapone", "ho preso due garze e un acqua e sapone": "-2 garze | -1 sapone",
  // carico
  "sono arrivate 50 garze": "+50 garze", "è arrivata una scatola di deflussori": "+1 scatola defl", "mi hanno portato dieci garze": "+10 garze", "mi hanno dato 10 garze": "+10 garze", "ho comprato 10 garze": "+10 garze", "ho preso in farmacia 10 garze": "+10 garze", "ho preso 10 garze in farmacia": "+10 garze", "ho ritirato 10 garze": "+10 garze",
  "ho ricevuto 10 garze": "+10 garze", "aggiungine 10 di garze": "+10 garze", "metti 10 garze": "=10 garze", "metti dentro 10 garze": "+10 garze", "ho messo via 10 garze": "+10 garze", "ho messo 10 garze in armadio": "+10 garze", "ho messo nell'armadio 10 garze": "+10 garze", "inserisci 10 garze": "+10 garze", "carico di 10 garze": "+10 garze", "carica 10 garze": "+10 garze",
  "il corriere ha consegnato 10 garze": "+10 garze", "sono entrate 10 garze": "+10 garze", "ho sistemato in armadio 10 garze": "+10 garze", "ho rimesso a posto due garze": "+2 garze",
  // più prodotti
  "due garze e un deflussore": "=2 garze | =1 defl", "ho preso due garze tre siringhe un ago": "-2 garze | -3 siringhe | -1 aghi", "ho preso due garze con un ago": "-2 garze | -1 aghi", "ho preso due garze più un ago": "-2 garze | -1 aghi", "ho preso due garze, poi anche tre siringhe": "-2 garze | -3 siringhe", "ho preso 2 garze ed è arrivata una scatola di deflussori": "-2 garze | +1 scatola defl", "ho usato 10 garze e sono arrivate 20 siringhe": "-10 garze | +20 siringhe", "ho preso due garze oltre a un ago": "-2 garze | -1 aghi",
  // giacenza
  "quante garze ho?": "quanto garze", "quante garze": "quanto garze", "garze": "quanto garze", "quante garze abbiamo ancora": "quanto garze", "quante garze mi restano?": "quanto garze", "quante garze rimangono": "quanto garze", "quante ne ho di garze?": "quanto garze", "ho ancora garze?": "quanto garze", "ci sono garze?": "quanto garze", "ci sono ancora garze in armadio?": "quanto garze", "c'è ancora della fisiologica da 500?": "quanto fisio500", "abbiamo garze?": "quanto garze",
  "dimmi quante garze ci sono": "quanto garze", "controlla le garze": "quanto garze", "controlla quante garze ci sono": "quanto garze", "fammi vedere le garze": "quanto garze", "mostrami le garze": "quanto garze", "giacenza garze": "quanto garze", "qual è la giacenza delle garze?": "quanto garze", "situazione garze": "quanto garze", "sono finite le garze?": "quanto garze", "le garze sono finite?": "quanto garze", "stanno finendo le garze?": "quanto garze", "non ho più garze": "quanto garze", "non ci sono più garze?": "quanto garze", "mi bastano le garze?": "quanto garze", "a garze come siamo messi?": "quanto garze",
  "quante garze e quanti aghi ho?": "quanto garze,aghi", "quante garze e aghi ho?": "quanto garze,aghi", "quante scatole di deflussori ho?": "quanto defl", "quanta fisiologica ho?": "quanto {fisio500,fisio1000,fisio2000}", "non so quante garze ho": "quanto garze", "non mi ricordo quante garze ho": "quanto garze", "mi dici quante garze ho per favore": "quanto garze", "quante garze avanzano": "quanto garze", "il numero di garze": "quanto garze",
  // consumo
  "quante garze ho usato?": "usati- .. garze", "quante garze ho usato oggi?": "usati- 2026-12-23..2026-12-23 garze", "quante garze ho usato ieri": "usati- 2026-12-22..2026-12-22 garze", "quante garze ho usato questa settimana?": "usati- 2026-12-21..2026-12-23 garze", "quante garze ho usato negli ultimi 7 giorni?": "usati- 2026-12-16..2026-12-23 garze", "quante garze ho usato questo mese?": "usati- 2026-12-01..2026-12-23 garze", "quante garze ho consumato a novembre?": "usati- 2026-11-01..2026-11-30 garze", "quante garze sono arrivate il mese scorso?": "usati+ 2026-11-01..2026-11-30 garze",
  // scadenze
  "cosa scade a gennaio?": "scade 2027-01-01..2027-01-31", "cosa scade entro 30 giorni?": "scade ..2027-01-22", "cosa scade nei prossimi trenta giorni?": "scade ..2027-01-22", "cosa sta per scadere?": "scade ..2027-01-22", "che cosa scade presto": "scade ..2027-01-22", "scadenze": "scade ..2027-01-22", "c'è qualcosa in scadenza?": "scade ..2027-01-22", "ci sono prodotti scaduti?": "scade ..2026-12-22", "cosa è scaduto?": "scade ..2026-12-22", "cosa scade questa settimana?": "scade ..2026-12-27",
  "cosa scade il mese prossimo?": "scade 2027-01-01..2027-01-31", "cosa scade nel 2027?": "scade 2027-01-01..2027-12-31", "cosa scade entro marzo?": "scade ..2027-03-31", "cosa scade tra due mesi": "scade ..2027-02-21", "cosa scade quest'anno?": "scade ..2026-12-31", "cosa scade l'anno prossimo?": "scade 2027-01-01..2027-12-31", "cosa scade entro il 15 febbraio?": "scade ..2027-02-15", "quando scadono le garze?": "scade .. garze", "scadenza garze": "scade .. garze", "le garze quando scadono": "scade .. garze", "qual è la scadenza delle garze?": "scade .. garze", "le garze sono scadute?": "scade ..2026-12-22 garze", "ci sono garze che scadono a marzo?": "scade 2027-03-01..2027-03-31 garze",
  // elenchi
  "cosa devo ordinare?": "reorder", "cosa manca?": "reorder", "cosa manca in armadio?": "reorder", "cosa sta finendo?": "reorder", "cosa è finito?": "reorder", "che cosa devo comprare": "reorder", "lista della spesa": "reorder", "cosa c'è in armadio?": "list", "cosa ho in armadio": "list", "elenco": "list", "fammi l'elenco dei materiali": "list", "inventario": "list",
  // conteggi, segni e contorno mai visto
  "ho contato 12 garze": "conto 12 garze", "in armadio ci sono 12 garze": "conto 12 garze", "ho 12 garze": "conto 12 garze", "correggi garze a 10": "conto 10 garze", "-2 garze": "-2 garze", "+10 garze": "+10 garze", "meno due garze": "-2 garze", "più dieci garze": "+10 garze", "garze meno 2": "-2 garze",
  "ho messo una garza": "=1 garze", "ho aperto una scatola di deflussori": "=1 scatola defl", "mi servirebbero tre garze": "=3 garze", "quante garze abbiamo a disposizione in questo momento": "quanto garze", "mi sono fatto una puntura con una siringa e un ago": "=1 siringhe | =1 aghi", "sono rimasto senza garze?": "quanto garze", "ho preso due garze blu": "-2 ?~",
  "ho attaccato una fisiologica da 500 con deflussore": "-1 fisio500 | -_ defl", "oggi consegna: 15 deflussori, 10 fisiologiche da 1000 e 50 garze": "+15 defl | +10 fisio1000 | +50 garze", "quanto materiale ho": "list", "cosa scade entro natale?": "scade ..2026-12-25", "arrivata la consegna": "delivery", "annulla l'ultimo": "undo",
  // cose da non fare
  "non ho preso le garze": "negation", "devo ordinare 10 garze": "ordered", "ho ordinato 10 garze": "ordered", "buongiorno": "nothing", "che tempo fa domani": "nothing", "": "empty", "...": "empty", "ho preso due ombrelli": "-2 ?", "ho preso le garze": "-_ garze", "ho preso zero garze": "-0 garze",
};
for (const [s, want] of Object.entries(CASES)) test(`«${s}»`, () => assert.equal(show(s), want));

test("il numero di lotto resta intero", () => {
  const r = interpret("aggiungi 20 garze scadenza 06/28 lotto X12", CAT, T);
  assert.ok(r.kind === "movement"); assert.deepEqual([r.lines[0]!.count, r.lines[0]!.expiry, r.lines[0]!.lotNumber], [20, "2028-06-30", "X12"]);
});

test("contesto: il prodotto dell'ultimo comando", () => {
  assert.equal(show("e quante ne restano?", ["garze"]), "quanto garze");
  assert.equal(show("quante ne ho usate oggi?", ["garze"]), "usati- 2026-12-23..2026-12-23 garze");
  assert.equal(show("ne ho prese altre due", ["garze"]), "-2 ?~");
  assert.equal(show("e quante ne restano?"), "nothing");
});

test("combinazioni: verbo × quantità × nome × contorno", () => {
  const out = ["ho preso", "ho usato", "abbiamo usato", "togli", "leva", "scarica", "ho consumato", "ho utilizzato", "ho tolto", "prendo", "scala", "ho adoperato"];
  const inn = ["aggiungi", "sono arrivati", "ho comprato", "carica", "ho ricevuto", "mi hanno consegnato", "mi hanno portato", "inserisci", "hanno recapitato"];
  const qty: Array<[string, number]> = [["due", 2], ["3", 3], ["dodici", 12], ["una dozzina di", 12], ["cinquanta", 50], ["altri 4", 4]];
  const names: Array<[string, string]> = [["garze", "garze"], ["siringhe", "siringhe"], ["siringhe da 10 ml", "siringhe"], ["aghi", "aghi"], ["deflussori", "defl"], ["fisiologiche da 500", "fisio500"], ["cerotti", "iv"], ["tappi", "neutro"], ["rubinetti a 3 vie", "rub"]];
  const around: Array<[string, string]> = [["", ""], ["allora ", ""], ["oggi ", ""], ["stamattina ", " dall'armadio"], ["ciao, ", ", grazie"], ["", " per la medicazione"], ["", " stasera"], ["senti ", " per la nonna"], ["", " poco fa"], ["", "."]];
  let n = 0; const bad: string[] = [];
  for (const [verbs, sign] of [[out, "-"], [inn, "+"]] as const) for (const v of verbs) for (const [q, k] of qty) for (const [name, id] of names) for (const [a, b] of around) {
    const s = `${a}${v} ${q} ${name}${b}`, got = show(s); n++;
    if (got !== `${sign}${k} ${id}`) bad.push(`${s} → ${got}`);
  }
  assert.deepEqual(bad.slice(0, 15), [], `${bad.length} su ${n}`);
});

// ——— Consegne e kit salvati ———
import { draftProblems, kitDraft, type VoiceKit, type VoiceLot } from "../src/domain/index.ts";
const KITS: VoiceKit[] = [
  { id: "forn", name: "Consegna Medirapid", type: "carico", items: [{ productId: "garze", qty: 60 }, { productId: "siringhe", qty: 30 }, { productId: "defl", qty: 0 }] },
  { id: "kp", name: "Kit Mattino", type: "scarico", items: [{ productId: "garze", qty: 2 }, { productId: "aghi", qty: 1 }] },
];
const two: VoiceKit[] = [...KITS, { id: "altra", name: "Consegna Farmablu", type: "carico", items: [{ productId: "iv", qty: 5 }] }];
const kit = (s: string, kits = KITS) => { const r = interpret(s, CAT, T, { kits }); return r.kind === "kit" ? `${r.type} ${r.kitIds.join(",")}${r.sure ? "" : " ?" + r.spoken}${r.count !== null ? ` x${r.count}` : ""}${r.except.length ? ` tranne ${r.except.map(m).join(",")}` : ""}` : `(${r.kind})`; };
const KIT_CASES: Record<string, string> = {
  "Mi è arrivata la fornitura Medirapid": "carico forn", "è arrivata la consegna Medirapid": "carico forn", "è arrivata la Medirapid": "carico forn", "è arrivato Medirapid": "carico forn", "consegna Medirapid arrivata": "carico forn", "fornitura Medirapid": "carico forn", "carica la consegna Medirapid": "carico forn",
  "mi hanno consegnato il materiale Medirapid": "carico forn", "oggi il corriere ha portato la fornitura medi rapid": "carico forn", "ho ricevuto la fornitura medirapit": "carico forn", "stamattina è arrivato il pacco della Medirapid": "carico forn", "ho ricevuto l'ordine Medirapid": "carico forn", "aggiungi la consegna Medirapid": "carico forn",
  "è arrivata la fornitura": "carico forn", "è arrivata la consegna mensile": "carico forn", "è arrivato il materiale": "carico forn", "arrivata la consegna": "carico forn",
  "è arrivata la fornitura Medirapid tranne le garze": "carico forn tranne garze", "è arrivata la fornitura Medirapid ma mancano le garze e le siringhe": "carico forn tranne garze,siringhe", "è arrivata la consegna senza garze": "carico forn tranne garze",
  "è arrivata la fornitura Pincopallo": "carico forn ?pincopallo",
  "ho usato un kit mattino": "scarico kp x1", "ho usato due kit mattino": "scarico kp x2", "ho preso il kit mattino": "scarico kp", "ho preparato 5 kit mattino": "scarico kp x5", "scarica 3 kit": "scarico kp x3", "ho fatto la medicazione mattino": "scarico kp",
  // restano movimenti normali
  "sono arrivate 50 garze": "(movement)", "sono arrivate 50 garze dalla Medirapid": "(movement)", "ho preso due garze": "(movement)", "ho preso un kit di garze": "(movement)", "ho fatto la medicazione con due garze": "(movement)", "non è arrivata la consegna": "(unknown)", "ho ordinato la fornitura Medirapid": "(unknown)", "quante garze ho?": "(stock)", "cosa scade a gennaio?": "(expiry)",
};
for (const [s, want] of Object.entries(KIT_CASES)) test(`consegne e kit «${s}»`, () => assert.equal(kit(s), want));
test("più consegne: senza nome si sceglie", () => {
  assert.equal(kit("è arrivata la fornitura", two), "carico forn,altra");
  assert.equal(kit("è arrivata la fornitura Farmablu", two), "carico altra");
});
test("i kit salvati non cambiano le altre frasi", () => { for (const [s, want] of Object.entries(CASES)) { const r = interpret(s, CAT, T, { kits: two }); if (r.kind === "kit") assert.ok(/consegna/.test(s), s); else assert.equal(show(s), want); } });
test("righe di consegna e kit: quantità giuste, lotti in ordine di scadenza, blocco se manca", () => {
  const products = new Map(CAT.map((p) => [p.id, p]));
  const lots = new Map<string, VoiceLot[]>([["garze", [{ id: "g1", lotNumber: "A", expiry: "2027-01-31", qty: 3 }, { id: "g2", lotNumber: "B", expiry: "2028-01-31", qty: 9 }]], ["aghi", [{ id: "a1", lotNumber: null, expiry: null, qty: 1 }]]]);
  assert.deepEqual(kitDraft(KITS[0]!, 1, products, lots, T).map((l) => [l.productId, l.count, l.direction]), [["garze", 60, "carico"], ["siringhe", 30, "carico"]]);
  assert.deepEqual(kitDraft(KITS[0]!, 1, products, lots, T, new Set(["garze"])).map((l) => l.productId), ["siringhe"]);
  const d = kitDraft(KITS[1]!, 2, products, lots, T);
  assert.deepEqual(d.map((l) => [l.productId, l.count, l.lotId]), [["garze", 3, "g1"], ["garze", 1, "g2"], ["aghi", 2, "a1"]]);
  assert.deepEqual(draftProblems(d, products, lots).map((p) => p?.code ?? null), [null, null, "stock"]);
});

// ——— Frasi pronte ———
import { DEFAULT_PRESETS, checkPreset, orderPresets, resolvePresets } from "../src/domain/index.ts";
test("frasi pronte: iniziali, con consegna e kit solo se salvati, e tutte comprese da Medi", () => {
  const saved = [{ name: "Consegna Medirapid", type: "carico" as const, defaultCount: 1 }, { name: "Kit Mattino", type: "scarico" as const, defaultCount: 5 }];
  const all = resolvePresets(null, saved);
  assert.equal(resolvePresets(null, []).length, all.length - 2);
  assert.ok(all.some((p) => p.text === "Mi è arrivata la fornitura Medirapid") && all.some((p) => p.text === "Ho preparato 5 kit mattino"));
  for (const p of all) assert.ok(!["unknown", "empty"].includes(interpret(p.text, CAT, T, { kits: KITS }).kind), p.text);
});
test("frasi pronte: modifica, ordine e controlli", () => {
  const list = [{ id: "mia", text: "Quanti aghi ho?" }, ...DEFAULT_PRESETS];
  const shown = resolvePresets(list, []);
  assert.equal(shown[0]!.text, "Quanti aghi ho?");
  assert.deepEqual(checkPreset("  quanti   aghi ho ", shown), { ok: false, error: "Hai già questa frase." });
  assert.equal(checkPreset(" ", shown).ok, false);
  assert.equal(checkPreset("x".repeat(200), shown).ok, false);
  assert.deepEqual(checkPreset(" Ho  preso un ago ", shown), { ok: true, text: "Ho preso un ago" });
  const ids = shown.map((p) => p.id).reverse(), next = orderPresets(list, ids);
  assert.deepEqual(resolvePresets(next, []).map((p) => p.id), ids);
  assert.equal(next.length, list.length, "le frasi nascoste non si perdono");
});

// Un kit pronto può avere un nome che sembra una consegna.
const WEEK: VoiceKit[] = [...KITS, { id: "week", name: "Rifornimento settimanale", type: "scarico", items: [{ productId: "garze", qty: 7 }, { productId: "siringhe", qty: 7 }] }];
const WEEK_CASES: Record<string, string> = {
  "Togli il rifornimento settimanale": "scarico week", "togli rifornimento settimanale": "scarico week", "ho preso il rifornimento settimanale": "scarico week", "scarica il rifornimento settimanale": "scarico week", "ho fatto il rifornimento settimanale": "scarico week",
  "ho preparato il rifornimento settimanale": "scarico week", "rifornimento settimanale": "scarico week", "togli due rifornimenti settimanali": "scarico week x2", "togli il rifornimento": "scarico week", "togli il kit rifornimento settimanale": "scarico week", "leva il riforimento settimanale": "scarico week",
  "togli il rifornimento settimanale tranne le garze": "scarico week tranne garze", "togli il rifornimento settimanale senza siringhe": "scarico week tranne siringhe", "vorrei togliere il rifornimento settimanale di oggi": "scarico week",
  "Scarica Rifornimento settimanale": "scarico week", "fai lo scarico rapido rifornimento settimanale": "scarico week", "scarico rapido kit mattino": "scarico kp", "carico rapido Medirapid": "carico forn", "fai il carico rapido Medirapid": "carico forn",
  "togli 3 garze dal rifornimento settimanale": "(movement)", "ho usato un kit mattino": "scarico kp x1", "scarica 3 kit": "scarico kp x3", "togli il kit": "scarico kp",
  "è arrivata la consegna Medirapid": "carico forn", "mi è arrivata la fornitura": "carico forn", "ho preso la consegna Medirapid": "carico forn", "togli la consegna Medirapid": "(unknown)", "togli due garze": "(movement)",
};
for (const [s, want] of Object.entries(WEEK_CASES)) test(`kit con nome da consegna «${s}»`, () => assert.equal(kit(s, WEEK), want));
