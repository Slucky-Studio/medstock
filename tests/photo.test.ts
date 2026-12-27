import test from "node:test";
import assert from "node:assert/strict";
import { companionsFor, countPhoto, countPhotos, planPhotoLine, type Lot } from "../src/domain/index.ts";

const r = (text: string, lot: string | null = null, unitsPerScan = 1) => ({ productId: "A", unitsPerScan, text, lot });

test("foto: pezzi uguali si contano, due codici dello stesso pezzo no", () => {
  assert.equal(countPhoto([r("x", "L1"), r("x", "L1")])[0]?.units, 2);
  assert.equal(countPhoto([r("datamatrix", "L1"), r("lineare")])[0]?.units, 1);
  assert.equal(countPhoto([r("a", "L1"), r("b", "L2")])[0]?.units, 2);
  assert.equal(countPhoto([r("s", null, 15)])[0]?.units, 15);
});
test("foto: prima il lotto letto, poi quello che scade prima", () => {
  const lots: Lot[] = [{ id: "1", productId: "A", lotNumber: "L1", expiry: "2031-05-31" }, { id: "2", productId: "A", lotNumber: "L2", expiry: "2032-05-31" }] as Lot[];
  const bal = new Map([["1", 5], ["2", 1]]);
  const plan = planPhotoLine("A", 3, [{ lot: "L2", units: 3 }], lots, bal, "2030-01-01");
  assert.deepEqual(plan.take, [{ lotId: "2", qty: 1 }, { lotId: "1", qty: 2 }]);
  assert.equal(planPhotoLine("A", 9, [], lots, bal, "2030-01-01").missing, 3);
});
test("va insieme: aggiunto una volta, mai se è già nella foto", () => {
  const rules = new Map([["A", [{ productId: "G", qty: 2 }]]]);
  assert.equal(companionsFor(["A"], rules)[0]?.qty, 2);
  assert.equal(companionsFor(["A", "G"], rules).length, 0);
});
test("foto: due foto si sommano", () => {
  assert.equal(countPhotos([[r("x", "L1")], [r("x", "L1")]])[0]?.units, 2);
});
