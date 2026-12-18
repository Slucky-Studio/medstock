import { test } from "node:test";
import assert from "node:assert/strict";
import {
  stockByLot, stockOfProduct, checkUnload, adjustmentFor, fefoOrder, lotsExpiringWithin,
  summarizeQuantity, type Movement, type Lot,
} from "../src/domain/index.ts";

let seq = 0;
const mv = (type: Movement["type"], qty: number, lotId = "L1", productId = "MED-000001"): Movement =>
  ({ id: `m${++seq}`, seq, productId, lotId, type, qty, at: "2026-12-18T10:00:00Z" });

test("giacenza ricostruita dai movimenti, per lotto e totale", () => {
  const ms = [mv("INIZIALE", 10), mv("CARICO", 50, "L2"), mv("SCARICO", 3), mv("RETTIFICA_NEG", 1), mv("RETTIFICA_POS", 2, "L2"), mv("CARICO", 5, "L1", "MED-000002")];
  assert.deepEqual([...stockByLot(ms, "MED-000001")], [["L1", 6], ["L2", 52]]);
  assert.equal(stockOfProduct(ms, "MED-000001"), 58);
  assert.equal(stockOfProduct(ms, "MED-000002"), 5);
  assert.equal(stockOfProduct(ms, "MED-999999"), 0);
});

test("scarico bloccato oltre la giacenza del lotto", () => {
  const ms = [mv("CARICO", 4)];
  assert.deepEqual(checkUnload(ms, "MED-000001", "L1", 4), { ok: true });
  assert.deepEqual(checkUnload(ms, "MED-000001", "L1", 5), { ok: false, reason: "SUPERA_GIACENZA_LOTTO", available: 4 });
  assert.deepEqual(checkUnload(ms, "MED-000001", "L9", 1), { ok: false, reason: "SUPERA_GIACENZA_LOTTO", available: 0 });
  assert.equal(checkUnload(ms, "MED-000001", "L1", 0).ok, false);
  assert.equal(checkUnload(ms, "MED-000001", "L1", 1.5).ok, false);
});

test("rettifica da conteggio fisico", () => {
  assert.deepEqual(adjustmentFor(10, 7), { type: "RETTIFICA_NEG", qty: 3 });
  assert.deepEqual(adjustmentFor(10, 12), { type: "RETTIFICA_POS", qty: 2 });
  assert.equal(adjustmentFor(10, 10), null);
  assert.throws(() => adjustmentFor(10, -1));
});

test("FEFO: scadenza più vicina prima, lotti senza scadenza in fondo, lotti vuoti esclusi", () => {
  const lots: Lot[] = [
    { id: "A", productId: "P", lotNumber: "A", expiry: "2029-01-01" },
    { id: "N", productId: "P", lotNumber: null, expiry: null },
    { id: "B", productId: "P", lotNumber: "B", expiry: "2027-06-30" },
    { id: "E", productId: "P", lotNumber: "E", expiry: "2026-01-01" },
  ];
  const bal = new Map([["A", 5], ["N", 2], ["B", 1], ["E", 0]]);
  assert.deepEqual(fefoOrder(lots, bal).map((l) => l.id), ["B", "A", "N"]);
  assert.deepEqual(lotsExpiringWithin(lots, bal, "2027-01-01", 365).map((l) => l.id), ["B"]);
});

test("conversioni: scansione, confezioni manuali e pezzi sfusi", () => {
  const s = summarizeQuantity([
    { kind: "package", count: 2, units: 50, label: "Scatola da 50" },
    { kind: "loose", units: 7 },
  ], "tappi");
  assert.equal(s.total, 107);
  assert.deepEqual(s.lines, ["2 × Scatola da 50 = 100 tappi", "7 tappi sfusi"]);
  assert.equal(summarizeQuantity([{ kind: "scan", pieces: 20, unitsPerScan: 3, label: "Kit" }], "garze").total, 60);
  assert.equal(summarizeQuantity([{ kind: "scan", pieces: 1, unitsPerScan: 12, label: "Scatola" }], "aghi").lines[0], "1 × Scatola (12) = 12 aghi");
  assert.throws(() => summarizeQuantity([], "x"));
  assert.throws(() => summarizeQuantity([{ kind: "loose", units: 0 }], "x"));
});
