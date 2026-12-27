import { test } from "node:test";
import assert from "node:assert/strict";
import { autonomy, autonomyTone, interpret, lasts, untilText, type VoiceProduct } from "../src/domain/index.ts";

const today = "2026-12-27";
test("autonomia: settimana, mese e senza fabbisogno", () => {
  assert.deepEqual(autonomy(25, 35, null, today), { days: 5, until: "2027-01-01" });
  assert.equal(autonomy(10, null, 8, today)!.days, 35);
  assert.equal(autonomy(10, null, null, today), null);
  assert.equal(autonomy(0, 3, null, today)!.days, 0);
});
test("autonomia: testi e colori", () => {
  assert.equal(lasts(0), "meno di un giorno"); assert.equal(lasts(5), "5 giorni"); assert.equal(lasts(35), "5 settimane"); assert.equal(lasts(95), "3 mesi");
  assert.equal(untilText("2027-01-01", today), "fino al 1° gennaio");
  assert.equal(untilText("2027-01-08", today), "fino all'8 gennaio");
  assert.equal(untilText("2028-02-03", today), "fino al 3 febbraio 2028");
  assert.equal(autonomyTone(5, 14), "red"); assert.equal(autonomyTone(20, 14), "yellow"); assert.equal(autonomyTone(40, 14), "");
});

const p = (id: string, name: string): VoiceProduct => ({ id, name, aliases: [], nicknames: [], unitLabel: "pezzi", packageInfo: null, packs: [] });
const catalog = [p("g", "Garze"), p("s", "Siringhe")];
test("Medi: domande sulla durata", () => {
  for (const q of ["per quanto ho le garze?", "quanto mi durano le garze", "fino a quando ho garze?", "per quante settimane sono a posto con le garze", "quando finisco le garze?"]) {
    const r = interpret(q, catalog, today);
    assert.equal(r.kind, "autonomy", q);
    assert.equal(r.kind === "autonomy" && r.items.length, 1, q);
  }
  for (const q of ["per quanto sono a posto?", "cosa finisce prima?", "quanto mi dura il materiale"]) {
    const r = interpret(q, catalog, today);
    assert.equal(r.kind === "autonomy" && r.items.length, 0, q);
  }
  assert.equal(interpret("quante garze ho?", catalog, today).kind, "stock");
});
