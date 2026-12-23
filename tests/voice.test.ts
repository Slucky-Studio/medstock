import test from "node:test";
import assert from "node:assert/strict";
import { interpret, matchProduct, parseNumber, type VoiceLine, type VoiceProduct } from "../src/domain/index.ts";

// Prodotti inventati.
const P = (id: string, name: string, unitLabel: string, o: Partial<VoiceProduct> = {}): VoiceProduct =>
  ({ id, name, unitLabel, aliases: [], nicknames: [], packageInfo: null, packs: [], ...o });
const CAT: VoiceProduct[] = [
  P("garze", "Garze Prova", "garze", { packs: [{ key: "a", label: "Confezione", units: 50 }] }),
  P("siringhe", "Siringhe Prova 10 ml", "siringhe"),
  P("deflussore", "Deflussori Prova", "deflussori", { nicknames: ["flebo"], packs: [{ key: "b", label: "Scatola", units: 20 }] }),
  P("cerottoA", "Cerotti Alfa 5 cm", "cerotti"),
  P("cerottoB", "Cerotti Beta 10 cm", "cerotti"),
  P("aghi", "Aghi Prova 22G", "aghi"),
  P("sacche", "Sacche Prova", "scatole", { packageInfo: 30 }),
];
const T = "2026-12-23";
const run = (s: string) => interpret(s, CAT, T);
const lines = (s: string): VoiceLine[] => { const r = run(s); assert.equal(r.kind, "movement", `${s} → ${JSON.stringify(r)}`); return r.kind === "movement" ? r.lines : []; };
const short = (s: string) => lines(s).map((l) => [l.direction, l.count, l.match.status === "one" ? l.match.productId : l.match.status, l.unit]);

test("numeri in cifre e in lettere", () => {
  const ok: Record<string, number> = { "3": 3, un: 1, una: 1, due: 2, dieci: 10, ventuno: 21, ventotto: 28, trentatre: 33, cinquanta: 50, cento: 100, centoventi: 120, duecento: 200, centotto: 108, mille: 1000, duemila: 2000, "1.000": 1000 };
  for (const [w, n] of Object.entries(ok)) assert.equal(parseNumber(w), n, w);
  for (const w of ["garze", "centro", "sette-otto", "milano", "unita", "seggio"]) assert.equal(parseNumber(w), null, w);
});

test("scarico", () => {
  assert.deepEqual(short("ho preso due garze"), [["scarico", 2, "garze", null]]);
  assert.deepEqual(short("togli 3 siringhe"), [["scarico", 3, "siringhe", null]]);
  assert.deepEqual(short("usato un deflussore"), [["scarico", 1, "deflussore", null]]);
  assert.deepEqual(short("Ho preso una dozzina di garze."), [["scarico", 12, "garze", null]]);
  assert.deepEqual(short("ho usato 2 aghi"), [["scarico", 2, "aghi", null]]);
});

test("carico", () => {
  assert.deepEqual(short("aggiungi una scatola di deflussori"), [["carico", 1, "deflussore", "scatola"]]);
  assert.deepEqual(short("sono arrivate 50 garze"), [["carico", 50, "garze", null]]);
  assert.deepEqual(short("sono arrivate cinquanta garze"), [["carico", 50, "garze", null]]);
  assert.deepEqual(short("carica 5 pezzi di garze"), [["carico", 5, "garze", "pezzi"]]);
  const [l] = lines("aggiungi 10 garze scadenza maggio 2027 lotto ab12");
  assert.equal(l!.expiry, "2027-05-31"); assert.equal(l!.lotNumber, "AB12"); assert.equal(l!.count, 10);
  assert.equal(lines("sono arrivate 10 garze che scadono il 05/2028")[0]!.expiry, "2028-05-31");
});

test("giacenza", () => {
  for (const [s, id] of [["quante garze ho?", "garze"], ["quanti deflussori restano?", "deflussore"], ["quante siringhe ci sono in armadio", "siringhe"]] as const) {
    const r = run(s); assert.equal(r.kind, "stock", s);
    if (r.kind === "stock") { assert.equal(r.items.length, 1); assert.deepEqual(r.items[0]!.match, { status: "one", productId: id }); }
  }
  const two = run("quante garze e quante siringhe ho?");
  assert.equal(two.kind === "stock" && two.items.length, 2);
});

test("scadenze", () => {
  const jan = run("cosa scade a gennaio?");
  assert.deepEqual(jan, { kind: "expiry", from: "2027-01-01", to: "2027-01-31", label: "a gennaio 2027", items: [] });
  const d30 = run("cosa scade entro 30 giorni?");
  assert.deepEqual(d30, { kind: "expiry", from: null, to: "2027-01-22", label: "entro 30 giorni", items: [] });
  assert.equal((run("cosa scade entro trenta giorni") as { to: string }).to, "2027-01-22");
  assert.equal((run("cosa scade questo mese?") as { to: string }).to, "2026-12-31");
  assert.equal((run("cosa è scaduto?") as { to: string }).to, "2026-12-22");
  const g = run("quando scadono le garze?");
  assert.equal(g.kind, "expiry"); if (g.kind === "expiry") { assert.equal(g.to, null); assert.deepEqual(g.items[0]!.match, { status: "one", productId: "garze" }); }
});

test("più prodotti: una riga ciascuno, senza verbo la direzione va chiesta", () => {
  assert.deepEqual(short("due garze e un deflussore"), [[null, 2, "garze", null], [null, 1, "deflussore", null]]);
  assert.deepEqual(short("ho preso due garze, tre siringhe e un deflussore"), [["scarico", 2, "garze", null], ["scarico", 3, "siringhe", null], ["scarico", 1, "deflussore", null]]);
  assert.deepEqual(short("ho preso due garze e aggiungi 3 siringhe"), [["scarico", 2, "garze", null], ["carico", 3, "siringhe", null]]);
  assert.deepEqual(short("due garze e un deflussore usati"), [["scarico", 2, "garze", null], ["scarico", 1, "deflussore", null]]);
});

test("maiuscole, accenti, singolari/plurali, errori di dettatura, soprannomi", () => {
  assert.deepEqual(short("HO PRESO DUE GARZE"), [["scarico", 2, "garze", null]]);
  assert.deepEqual(short("presa una garza"), [["scarico", 1, "garze", null]]);
  assert.deepEqual(short("preso un ago"), [["scarico", 1, "aghi", null]]);
  assert.deepEqual(short("usato un deflusore"), [["scarico", 1, "deflussore", null]]);
  assert.deepEqual(short("ho preso una flebo"), [["scarico", 1, "deflussore", null]]);
  assert.deepEqual(short("ho preso due sacche"), [["scarico", 2, "sacche", null]]);
  assert.deepEqual(short("preso 2 siringhe da 10 ml"), [["scarico", 2, "siringhe", null]]);
});

test("frase vuota, sconosciuta, negata", () => {
  assert.equal(run("").kind, "empty"); assert.equal(run("  ?!. ").kind, "empty");
  assert.equal(run("buongiorno").kind, "unknown");
  assert.deepEqual(run("non ho preso le garze"), { kind: "unknown", reason: "negation" });
  assert.equal(run("quante garze ho usato?").kind, "usage");
});

test("prodotto sconosciuto e prodotti simili: mai indovinare", () => {
  assert.equal(lines("ho preso due ombrelli")[0]!.match.status, "none");
  assert.deepEqual(lines("ho preso due cerotti")[0]!.match, { status: "many", productIds: ["cerottoA", "cerottoB"] });
  assert.deepEqual(lines("ho preso due cerotti beta")[0]!.match, { status: "one", productId: "cerottoB" });
  assert.deepEqual(matchProduct("cerotti 5 cm", CAT), { status: "one", productId: "cerottoA" });
});

test("quantità mancante, zero o con la virgola", () => {
  assert.equal(lines("ho preso le garze")[0]!.count, null);
  assert.equal(lines("ho preso zero garze")[0]!.count, 0);
  assert.equal(lines("ho preso 0 garze")[0]!.count, 0);
  assert.equal(lines("ho preso 1,5 garze")[0]!.count, null);
  assert.equal(lines("ho preso mezza scatola di garze")[0]!.count, null);
});

test("l'interprete non modifica il catalogo ricevuto", () => {
  const before = JSON.stringify(CAT); run("ho preso due garze e un deflussore"); assert.equal(JSON.stringify(CAT), before);
});

// ——— Proposta modificabile e regole di magazzino ———
import { LOOSE, draftProblems, draftQuantity, draftSentence, packOptions, resolveUnit, toDraft, withProduct, type VoiceLot } from "../src/domain/index.ts";
const PM = new Map(CAT.map((p) => [p.id, p]));
const LOTS = new Map<string, VoiceLot[]>([
  ["garze", [{ id: "g0", lotNumber: "OLD", expiry: "2026-06-30", qty: 4 }, { id: "g1", lotNumber: "A1", expiry: "2027-03-31", qty: 5 }, { id: "g2", lotNumber: "B2", expiry: "2028-03-31", qty: 20 }]],
  ["deflussore", [{ id: "d1", lotNumber: null, expiry: null, qty: 3 }]],
  ["sacche", [{ id: "s1", lotNumber: null, expiry: null, qty: 9 }]],
]);
const drafts = (s: string) => lines(s).map((l, i) => toDraft(String(i), l, PM, LOTS, T));
const codes = (s: string) => draftProblems(drafts(s), PM, LOTS).map((p) => p?.code ?? null);

test("riepilogo e lotto proposto: scade prima, tra quelli non scaduti", () => {
  const [d] = drafts("ho preso due garze");
  assert.equal(d!.lotId, "g1");
  assert.equal(draftSentence(d!, PM.get("garze")!, 20)!.text, "Scarico: 2 garze. Ne restano 18.");
  assert.equal(drafts("butta 2 garze scadute")[0]!.lotId, "g0");
  assert.equal(drafts("ho preso 2 garze lotto b2")[0]!.lotId, "g2");
  assert.equal(drafts("ho preso 2 garze, lotto B2")[0]!.lotId, "g2");
  assert.deepEqual(codes("ho preso 2 garze lotto zz9"), ["lot"]);
});

test("scarico oltre la giacenza del lotto: bloccato, anche sommando le righe", () => {
  assert.deepEqual(codes("ho preso 5 garze"), [null]);
  assert.deepEqual(codes("ho preso 6 garze"), ["stock"]);
  assert.deepEqual(codes("ho preso 3 garze e 3 garze"), [null, "stock"]);
  assert.deepEqual(codes("ho preso 2 siringhe"), ["stock"]);
  assert.deepEqual(codes("ho preso 2 garze e 9 deflussori"), [null, "stock"]);
});

test("cosa manca viene chiesto, mai indovinato", () => {
  assert.deepEqual(codes("ho preso le garze"), ["quantity"]);
  assert.deepEqual(codes("ho preso zero garze"), ["quantity"]);
  assert.deepEqual(codes("due garze e un deflussore"), ["direction", "direction"]);
  assert.deepEqual(codes("ho preso due cerotti"), ["product"]);
  assert.deepEqual(codes("ho preso due ombrelli"), ["product"]);
  assert.deepEqual(codes("ho preso due sacche"), ["unit"]);
  assert.deepEqual(codes("ho preso due scatole di sacche"), [null]);
  assert.deepEqual(codes("aggiungi una scatola di siringhe"), ["unit"]);
  assert.deepEqual(codes("aggiungi una scatola di deflussori e tre di garze"), [null, "unit"]);
});

test("unità e conversioni", () => {
  const q = (s: string) => { const [d] = drafts(s); return draftQuantity(d!, PM.get(d!.productId!))?.total; };
  assert.equal(q("aggiungi una scatola di deflussori"), 20);
  assert.equal(q("aggiungi una confezione di garze"), 50);
  assert.equal(q("aggiungi due scatole di garze"), 100);
  assert.equal(q("aggiungi un paio di scatole di garze"), 100);
  assert.equal(q("aggiungi un paio di garze"), 2);
  assert.equal(q("sono arrivati 3 pezzi di garze"), 3);
  const two = P("x", "Xilo", "pezzi", { packs: [{ key: "1", label: "Scatola da 10", units: 10 }, { key: "2", label: "Scatola da 50", units: 50 }] });
  assert.equal(resolveUnit(two, 1, "scatola").key, null);
  assert.equal(resolveUnit(two, 1, "pezzo").key, LOOSE);
  assert.deepEqual(packOptions([{ id: "a", label: "Scatola", units: 20 }], [{ level: "scatola", unitsPerScan: 20 }, { level: "cartone", unitsPerScan: 200 }, { level: "pezzo", unitsPerScan: 1 }]).map((o) => o.units), [20, 200]);
});

test("nome sconosciuto: dopo la scelta la riga è completa", () => {
  const [d] = drafts("ho preso due ombrelli");
  assert.equal(d!.unknownName, true);
  const ok = withProduct(d!, PM.get("garze")!, LOTS.get("garze")!, T);
  assert.deepEqual(draftProblems([ok], PM, LOTS), [null]);
});

test("frasi varie", () => {
  assert.deepEqual(short("è stata usata una garza"), [["scarico", 1, "garze", null]]);
  assert.deepEqual(short("segna che ho tolto dieci aghi"), [["scarico", 10, "aghi", null]]);
  assert.deepEqual(short("registra uno scarico di 2 garze"), [["scarico", 2, "garze", null]]);
  const r = run("quante scatole di garze ho?");
  assert.equal(r.kind === "stock" && r.items[0]!.match.status, "one");
  assert.equal(run("ho ancora garze?").kind, "stock");
  assert.equal(run("quanto resta di garze").kind, "stock");
  assert.equal((run("garze scadute?") as { items: unknown[] }).items.length, 1);
  assert.equal((run("cosa scade entro febbraio 2027?") as { to: string }).to, "2027-02-28");
  assert.equal((run("cosa scade nei prossimi due mesi?") as { to: string }).to, "2027-02-21");
});
