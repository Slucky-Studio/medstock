import { test } from "node:test";
import assert from "node:assert/strict";
import { applyOrder, moveItem } from "../src/domain/index.ts";

test("ordine salvato dei filtri", () => {
  assert.deepEqual(applyOrder(["A", "B", "C", "D"], []), ["A", "B", "C", "D"]);
  assert.deepEqual(applyOrder(["A", "B", "C", "D"], ["C", "A"]), ["C", "A", "B", "D"]);
  assert.deepEqual(applyOrder(["A", "B"], ["X", "B", "B"]), ["B", "A"]); // voci sparite e doppioni ignorati
});

test("spostamento di un filtro", () => {
  assert.deepEqual(moveItem(["A", "B", "C", "D"], "C", 0), ["C", "A", "B", "D"]);
  assert.deepEqual(moveItem(["A", "B", "C", "D"], "A", 3), ["B", "C", "D", "A"]);
  assert.deepEqual(moveItem(["A", "B", "C", "D"], "A", 99), ["B", "C", "D", "A"]);
  assert.deepEqual(moveItem(["A", "B"], "Z", 0), ["A", "B"]);
});
