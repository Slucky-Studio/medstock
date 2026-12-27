import test from "node:test";
import assert from "node:assert/strict";
import { GS, gs1CheckDigit, normalizeCode, parseGs1 } from "../src/domain/index.ts";

// GTIN inventato con cifra di controllo valida.
const body = "2990000000012", gtin = body + gs1CheckDigit(body);
test("campi interni del produttore (90-99) non bloccano la lettura", () => {
  for (const s of [`01${gtin}17300900` + `30100${GS}10LOT7${GS}91123`, `(01)${gtin}(17)300900(30)100(10)LOT7(91)123`]) {
    const r = normalizeCode(s);
    assert.deepEqual(r.keys, [`GTIN:${gtin}`]); assert.equal(r.gs1?.expiry?.iso, "2030-09-30"); assert.equal(r.gs1?.lot, "LOT7");
  }
});
test("senza separatori: restano prodotto e scadenza, il lotto non si inventa", () => {
  const s = `01${gtin}173009003010010LOT7AB91123456`;
  assert.equal(parseGs1(s), null);
  const r = normalizeCode(s);
  assert.deepEqual(r.keys, [`GTIN:${gtin}`]); assert.equal(r.gs1?.expiry?.iso, "2030-09-30"); assert.equal(r.gs1?.lot, undefined);
});
test("campo sconosciuto in fondo: si riconosce comunque il prodotto", () => { assert.deepEqual(normalizeCode(`(01)${gtin}(7003)3009001200`).keys, [`GTIN:${gtin}`]); });
test("GTIN con cifra di controllo sbagliata: mai accettato", () => { const bad = body + ((Number(gtin[13]) + 1) % 10); assert.ok(!normalizeCode(`01${bad}17300900`).keys.some((k) => k.startsWith("GTIN:"))); });
