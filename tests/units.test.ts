import { test } from "node:test";
import assert from "node:assert/strict";
import { singularUnit, packName, unitCount, isContainerUnit, summarizeQuantity } from "../src/domain/index.ts";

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
