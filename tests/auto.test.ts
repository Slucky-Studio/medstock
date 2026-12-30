import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, dueDates, resumeDate } from "../src/domain/index.ts";

test("somma i giorni a cavallo di mese e anno", () => {
  assert.equal(addDays("2026-12-28", 7), "2027-01-04");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
});
test("niente di dovuto prima della data", () => {
  assert.deepEqual(dueDates("2027-01-04", 1, "2027-01-03"), { due: [], next: "2027-01-04" });
});
test("recupera tutte le volte saltate, compreso oggi", () => {
  assert.deepEqual(dueDates("2027-01-04", 1, "2027-01-18"), { due: ["2027-01-04", "2027-01-11", "2027-01-18"], next: "2027-01-25" });
  assert.deepEqual(dueDates("2027-01-05", 2, "2027-01-20"), { due: ["2027-01-05", "2027-01-19"], next: "2027-02-02" });
});
test("dopo una pausa non recupera", () => {
  assert.equal(resumeDate("2027-01-04", 1, "2027-01-20"), "2027-01-25");
  assert.equal(resumeDate("2027-01-25", 1, "2027-01-20"), "2027-01-25");
});
