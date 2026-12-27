import test from "node:test";
import assert from "node:assert/strict";
import { homeStatus, isExpired } from "../src/domain/index.ts";

test("scaduto solo dal giorno dopo la scadenza", () => {
  assert.ok(isExpired("2031-01-30", "2031-01-31"));
  assert.ok(!isExpired("2031-01-31", "2031-01-31"));
  assert.ok(!isExpired(null, "2031-01-31"));
});
test("la Home segnala gli scaduti", () => {
  assert.equal(homeStatus({ riordinare: 0, calo: 0, daContare: 0, scadenza: 0, scaduti: 2, ok: 1, senzaSoglia: 0 }).title, "2 materiali scaduti");
});
