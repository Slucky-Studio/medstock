import { test } from "node:test";
import assert from "node:assert/strict";
import { singularUnit, packName } from "../src/domain/index.ts";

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
