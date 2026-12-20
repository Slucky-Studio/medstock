import { test } from "node:test";
import assert from "node:assert/strict";
import { singularUnit, packName, unitCount, isContainerUnit, summarizeQuantity, packContents, endOfMonth } from "../src/domain/index.ts";

test("singolare dell'unità", () => {
  assert.equal(singularUnit("aghi"), "ago");
  assert.equal(singularUnit("tappi"), "tappo");
  assert.equal(singularUnit("sacche"), "sacca");
  assert.equal(singularUnit("flaconi"), "flacone");
  assert.equal(singularUnit("confezioni (paia)"), "confezione (paio)");
  assert.equal(singularUnit("spray"), "spray");
  assert.equal(singularUnit("placche"), "placca");
});

test("nome della confezione senza numero", () => {
  assert.equal(packName("Scatola da 50"), "Scatola");
  assert.equal(packName("Confezione da 12"), "Confezione");
  assert.equal(packName("Kit"), "Kit");
});

test("numero con unità al singolare o plurale", () => {
  assert.equal(unitCount(1, "scatole"), "1 scatola");
  assert.equal(unitCount(2, "scatole"), "2 scatole");
  assert.deepEqual(summarizeQuantity([{ kind: "loose", units: 1 }], "scatole").lines, ["1 scatola"]);
  assert.equal(isContainerUnit("scatole"), true);
  assert.equal(isContainerUnit("confezioni (paia)"), true);
  assert.equal(isContainerUnit("aghi"), false);
});

test("quante unità in una confezione", () => {
  assert.equal(packContents({ name: "Prodotto Uno", unitLabel: "sacche", packageInfo: 6 }), "6 sacche");
  assert.equal(packContents({ name: "Sacche Prova", unitLabel: "scatole", packageInfo: 30 }), "30 sacche");
  assert.equal(packContents({ name: "Prodotto", unitLabel: "tappi", packageInfo: null }, [50]), "50 tappi");
  assert.equal(packContents({ name: "Prodotto", unitLabel: "aghi", packageInfo: null }, [], [1, 12]), "12 aghi");
  assert.equal(packContents({ name: "Prodotto", unitLabel: "rotoli", packageInfo: 1 }), null);
  assert.equal(packContents({ name: "Prodotto", unitLabel: "confezioni", packageInfo: null }), null);
});

test("scadenza all'ultimo giorno del mese", () => {
  assert.equal(endOfMonth("2027-05"), "2027-05-31");
  assert.equal(endOfMonth("2028-02-10"), "2028-02-29");
  assert.equal(endOfMonth("2027-02"), "2027-02-28");
  assert.equal(endOfMonth("2027-04-01"), "2027-04-30");
  assert.equal(endOfMonth(""), "");
  assert.equal(endOfMonth("2027-13"), "");
});
