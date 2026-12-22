import { test } from "node:test";
import assert from "node:assert/strict";
import { usualDelivery, kitLineQty, maxKits, planKitLine, validateKitFile } from "../src/domain/index.ts";

const lot = (id: string, expiry: string | null, productId = "P1") => ({ id, productId, lotNumber: null, expiry });
const today = "2026-12-22";

test("kit: quantità per riga con ritocco", () => {
  assert.equal(kitLineQty(2, 5), 10);
  assert.equal(kitLineQty(2, 5, 1), 11);
  assert.equal(kitLineQty(1, 1, -3), 0);
});

test("kit: prende prima i lotti che scadono prima, anche da più lotti", () => {
  const lots = [lot("senza", null), lot("tardi", "2028-01-31"), lot("presto", "2027-01-31"), lot("altro", "2026-12-31", "P2")];
  const bal = new Map([["senza", 5], ["tardi", 5], ["presto", 3], ["altro", 9]]);
  const p = planKitLine("P1", 10, lots, bal, today);
  assert.deepEqual(p.take, [{ lotId: "presto", qty: 3 }, { lotId: "tardi", qty: 5 }, { lotId: "senza", qty: 2 }]);
  assert.equal(p.missing, 0);
  assert.equal(p.available, 13);
});

test("kit: lotti scaduti esclusi, quello che scade oggi è ancora valido", () => {
  const lots = [lot("scaduto", "2026-12-21"), lot("oggi", "2026-12-22")];
  const p = planKitLine("P1", 2, lots, new Map([["scaduto", 4], ["oggi", 1]]), today);
  assert.equal(p.available, 1);
  assert.equal(p.expired, 4);
  assert.equal(p.missing, 1);
  assert.deepEqual(p.take, []);
});

test("kit: numero massimo", () => {
  const items = [{ productId: "P1", qty: 1 }, { productId: "P2", qty: 2 }];
  assert.equal(maxKits(items, new Map([["P1", 5], ["P2", 7]])), 3);
  assert.equal(maxKits(items, new Map([["P1", 5]])), 0);
  assert.equal(maxKits([], new Map()), 0);
});

test("kit: controllo del file", () => {
  const ok = { format: "medstock-kits", version: 1, kits: [{ name: "Prova", defaultCount: 5, items: [{ notionPageId: "x", name: "Y", qty: 1 }] }] };
  assert.equal(validateKitFile(ok).ok, true);
  assert.equal(validateKitFile({ format: "medstock-catalog" }).ok, false);
  assert.equal(validateKitFile({ ...ok, kits: [{ name: "Prova", defaultCount: 5, items: [{ notionPageId: "x", name: "Y", qty: 0 }] }] }).ok, false);
});

test("consegna abituale: quantità del prodotto", () => {
  const kits = [{ items: [{ productId: "P1", qty: 2 }] }, { type: "carico" as const, items: [{ productId: "P1", qty: 60 }] }];
  assert.equal(usualDelivery(kits, "P1"), 60);
  assert.equal(usualDelivery(kits, "P2"), null);
  assert.equal(validateKitFile({ format: "medstock-kits", version: 1, kits: [{ type: "boh", name: "A", defaultCount: 1, items: [{ notionPageId: "x", name: "Y", qty: 1 }] }] }).ok, false);
});
