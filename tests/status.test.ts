import { test } from "node:test";
import assert from "node:assert/strict";
import { productLevel, ringFill, suggestedMin, levelBands, homeStatus, isExpiringSoon, greeting } from "../src/domain/index.ts";

test("livello prodotto con soglia 4 (giallo fino a 6)", () => {
  assert.equal(productLevel(undefined, 4), "da-contare");
  assert.equal(productLevel(10, null), "senza-soglia");
  assert.equal(productLevel(3, 4), "riordinare");
  assert.equal(productLevel(4, 4), "calo");
  assert.equal(productLevel(6, 4), "calo");
  assert.equal(productLevel(7, 4), "ok");
  assert.equal(productLevel(0, 1), "riordinare");
  assert.deepEqual(levelBands(4), { redBelow: 4, yellowFrom: 4, yellowTo: 6, greenFrom: 7 });
  assert.deepEqual(levelBands(20), { redBelow: 20, yellowFrom: 20, yellowTo: 30, greenFrom: 31 });
});

test("anello e suggerimento", () => {
  assert.equal(ringFill(4, 4), 0.5);
  assert.equal(ringFill(20, 4), 1);
  assert.equal(ringFill(5, null), null);
  assert.equal(suggestedMin(2, 8), 4);
  assert.equal(suggestedMin(null, 50), 25);
  assert.equal(suggestedMin(30, 120), 60);
  assert.equal(suggestedMin(null, null), null);
});

test("stato Home: rosso > giallo > grigio > verde", () => {
  const z = { riordinare: 0, calo: 0, daContare: 0, scadenza: 0, ok: 0, senzaSoglia: 0 };
  assert.equal(homeStatus({ ...z, riordinare: 2, calo: 1, daContare: 3 }).title, "2 da riordinare");
  assert.equal(homeStatus({ ...z, riordinare: 1 }).title, "1 da riordinare");
  assert.equal(homeStatus({ ...z, scadenza: 1, daContare: 3 }).tone, "yellow");
  assert.equal(homeStatus({ ...z, daContare: 1 }).subtitle, "1 materiale ancora da contare");
  assert.equal(homeStatus({ ...z, ok: 5 }).title, "Tutto in ordine");
});

test("scadenza entro 30 giorni e saluto", () => {
  assert.equal(isExpiringSoon("2027-01-15", "2026-12-19"), true);
  assert.equal(isExpiringSoon("2027-01-19", "2026-12-19"), false);
  assert.equal(isExpiringSoon("2026-12-01", "2026-12-19"), true);
  assert.equal(isExpiringSoon(null, "2026-12-19"), false);
  assert.equal(greeting(8), "Buongiorno"); assert.equal(greeting(15), "Buon pomeriggio"); assert.equal(greeting(22), "Buonasera"); assert.equal(greeting(2), "Buonasera");
});
