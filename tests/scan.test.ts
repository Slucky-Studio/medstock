import { test } from "node:test";
import assert from "node:assert/strict";
import { addScan, undoScan, sessionTotal, groupScans, matchLot } from "../src/domain/index.ts";

const r = (o: Partial<{ productId: string; unitsPerScan: number; lot: string | null; expiry: string | null }> = {}) =>
  ({ productId: "MED-000001", unitsPerScan: 1, lot: null, expiry: null, ...o });

test("le scansioni dello stesso prodotto si sommano", () => {
  let s = addScan(null, r({ lot: "ab1", expiry: "2027-01-31" })).session;
  s = addScan(s, r()).session;                       // EAN senza lotto: si somma
  s = addScan(s, r({ lot: "AB1" })).session;           // stesso lotto (maiuscole/minuscole)
  assert.equal(s.scans.length, 3);
  assert.equal(s.lot, "AB1");
  assert.equal(s.expiry, "2027-01-31");
  assert.equal(sessionTotal(s), 3);
});

test("altro prodotto o altro lotto non si sommano", () => {
  const s = addScan(null, r({ lot: "L1", expiry: "2027-01-31" })).session;
  assert.equal(addScan(s, r({ productId: "MED-000002" })).outcome, "other-product");
  assert.equal(addScan(s, r({ lot: "L2" })).outcome, "other-lot");
  assert.equal(addScan(s, r({ expiry: "2028-01-31" })).outcome, "other-lot");
  assert.equal(addScan(s, r({ expiry: "2027-01-31" })).outcome, "added");
});

test("il lotto letto dopo completa la sessione", () => {
  let s = addScan(null, r()).session;
  s = addScan(s, r({ lot: "X9", expiry: "2030-06-27" })).session;
  assert.deepEqual([s.lot, s.expiry], ["X9", "2030-06-27"]);
});

test("annulla ultima scansione", () => {
  let s = addScan(null, r({ unitsPerScan: 12 })).session;
  s = addScan(s, r({ unitsPerScan: 12 })).session;
  const u = undoScan(s);
  assert.equal(u?.scans.length, 1);
  assert.equal(undoScan(u!), null);
  assert.throws(() => addScan(null, r({ unitsPerScan: 0 })));
});

test("scansioni → confezioni e pezzi", () => {
  const g = groupScans([50, 50, 1, 12], [50]);
  assert.equal(g.packs.get(50), 2);
  assert.equal(g.loose, 13);
  assert.equal(groupScans([1, 1, 1], [1]).loose, 3);
});

test("lotto corrispondente per lo scarico", () => {
  const lots = [
    { id: "a", lotNumber: "L1", expiry: "2027-01-31" },
    { id: "b", lotNumber: null, expiry: "2027-03-31" },
    { id: "c", lotNumber: "L3", expiry: null },
  ];
  assert.equal(matchLot(lots, "l1", "2027-01-31")?.id, "a");
  assert.equal(matchLot(lots, "L1", null)?.id, "a");
  assert.equal(matchLot(lots, null, "2027-03-31")?.id, "b");
  assert.equal(matchLot(lots, "L3", "2029-01-31")?.id, "c");   // lotto senza scadenza registrata
  assert.equal(matchLot(lots, "L9", "2027-01-31"), null);       // lotto diverso: nessuna corrispondenza
  assert.equal(matchLot(lots, null, null), null);
});
