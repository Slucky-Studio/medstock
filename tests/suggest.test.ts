import { test } from "node:test";
import assert from "node:assert/strict";
import { suggestForCode } from "../src/domain/index.ts";

// Codici sintetici: stesso articolo, indicatore di confezione diverso.
const known = [{ productId: "A", raw: "00000000001236" }, { productId: "B", raw: "00000000004565" }];

test("propone il materiale della stessa serie di GTIN", () => {
  assert.equal(suggestForCode("10000000001233", known).productId, "A");
});
test("legge la quantità scritta nel codice", () => {
  assert.deepEqual(suggestForCode("(01)10000000001233(30)30", known), { productId: "A", units: 30 });
});
test("codice estraneo o ambiguo: nessuna proposta", () => {
  assert.deepEqual(suggestForCode("ABC123", known), { productId: null, units: null });
  assert.equal(suggestForCode("10000000001233", [...known, { productId: "C", raw: "00000000001236" }]).productId, null);
});
