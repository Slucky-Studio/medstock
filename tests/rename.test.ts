import test from "node:test";
import assert from "node:assert/strict";
import { checkName, interpret, type VoiceProduct } from "../src/domain/index.ts";

test("nome del materiale: ripulito, mai vuoto o doppio", () => {
  assert.deepEqual(checkName("  Garze   grandi ", ["Aghi Prova"]), { ok: true, name: "Garze grandi" });
  for (const bad of ["", "   ", "123", "x".repeat(80), "aghi PROVA"]) assert.equal(checkName(bad, ["Aghi Prova"]).ok, false, bad);
});
test("dopo un cambio nome si riconoscono sia il nuovo sia il vecchio", () => {
  const P = (id: string, name: string, aliases: string[] = []): VoiceProduct => ({ id, name, aliases, nicknames: [], unitLabel: "pezzi", packageInfo: null, packs: [] });
  const cat = [P("a", "Bustine blu", ["Garze Prova"]), P("b", "Aghi Prova")];
  for (const s of ["quante bustine blu ho?", "quante garze ho?"]) { const r = interpret(s, cat, "2026-12-24"); assert.ok(r.kind === "stock"); assert.deepEqual(r.items[0]!.match, { status: "one", productId: "a" }, s); }
});
