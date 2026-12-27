import test from "node:test";
import assert from "node:assert/strict";
import { passesOff } from "../src/domain/index.ts";

test("filtro avanzato: fornitori accesi insieme, una categoria spenta", () => {
  assert.ok(passesOff("Rossi", ["Port"], ["Uno"]));
  assert.ok(passesOff("Bianchi", ["Port"], ["Uno"]));
  assert.ok(!passesOff("Bianchi", ["Uno"], ["Uno"]));
  assert.ok(passesOff("Rossi", ["Port", "Uno"], ["Uno"]), "resta se ha un'altra categoria accesa");
  assert.ok(!passesOff("Rossi", ["Port"], ["Rossi"]));
  assert.ok(passesOff(null, [], ["Rossi", "Uno"]));
});
