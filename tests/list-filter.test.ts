import test from "node:test";
import assert from "node:assert/strict";
import { addMonths, compareList, NO_FILTER, passesList } from "../src/domain/index.ts";

const row = (name: string, total: number | undefined, expiry: string | null = null, level: "riordinare" | "calo" | "ok" | "senza-soglia" | "da-contare" = total === undefined ? "da-contare" : "senza-soglia") => ({ name, total, min: null, hasCode: true, expiry, level });
const TODAY = "2031-01-31";

test("scadono entro: compresi gli scaduti, fine mese corretta", () => {
  assert.equal(addMonths(TODAY, 1), "2031-02-28");
  const f = { ...NO_FILTER, months: 1 };
  assert.ok(passesList(row("a", 1, "2030-05-31"), f, TODAY));
  assert.ok(passesList(row("a", 1, "2031-02-28"), f, TODAY));
  assert.ok(!passesList(row("a", 1, "2031-03-01"), f, TODAY));
  assert.ok(!passesList(row("a", 1), f, TODAY));
});
test("solo finiti: zero, non 'mai contato'; senza codice", () => {
  const f = { ...NO_FILTER, only: ["finiti" as const] };
  assert.ok(passesList(row("a", 0), f, TODAY));
  assert.ok(!passesList(row("a", undefined), f, TODAY));
  assert.ok(!passesList(row("a", 0), { ...NO_FILTER, only: ["senza-codice"] }, TODAY));
});
test("ordinamento: chi non ha il dato va in fondo", () => {
  const rs = [row("c", undefined), row("b", 5, "2032-01-01"), row("a", 9, "2031-06-01")];
  const names = (s: "" | "urgenza" | "scadenza") => [...rs].sort((x, y) => compareList(x, y, s)).map((r) => r.name).join("");
  assert.equal(names(""), "abc"); assert.equal(names("urgenza"), "bac"); assert.equal(names("scadenza"), "abc");
});
test("urgenza: da ordinare prima di in calo, anche se ne ha di più", () => {
  const rs = [row("calo", 4, null, "calo"), row("ordina", 5, null, "riordinare"), row("ok", 1, null, "ok"), row("zero", 0)];
  assert.deepEqual(rs.sort((a, b) => compareList(a, b, "urgenza")).map((r) => r.name), ["zero", "ordina", "calo", "ok"]);
});
