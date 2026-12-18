import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isValidGtin, toGtin14, decodeAicBase32, encodeAicBase32, parseAic, aicFromItalian16,
  parseGs1, parseGs1Date, GS, normalizeCode,
} from "../src/domain/index.ts";
import { EAN13, EAN13_AS_GTIN14, UPCA, EAN8, GTIN14_BOX, AIC9, AIC_A, ITALIAN16_PREFIX } from "./fixtures.ts";

test("GTIN: cifra di controllo e normalizzazione a 14 cifre", () => {
  for (const c of [EAN13, UPCA, EAN8, GTIN14_BOX]) assert.ok(isValidGtin(c), c);
  assert.equal(toGtin14(EAN13), EAN13_AS_GTIN14);
  assert.equal(toGtin14(UPCA), "00" + UPCA);
  assert.equal(toGtin14(EAN8), "000000" + EAN8);
  const wrong = EAN13.slice(0, -1) + ((Number(EAN13.at(-1)) + 1) % 10);
  assert.equal(isValidGtin(wrong), false);
  assert.equal(toGtin14("12345"), null);
  assert.equal(toGtin14("ABC"), null);
});

test("AIC: base 32 ↔ decimale, andata e ritorno", () => {
  const b32 = encodeAicBase32(AIC9);
  assert.equal(b32.length, 6);
  assert.equal(decodeAicBase32(b32), AIC9);
  for (const n of ["000000000", "000000001", "999999999", "500000000"]) {
    assert.equal(decodeAicBase32(encodeAicBase32(n)), n);
  }
  assert.equal(decodeAicBase32("AEIOU0"), null, "le vocali non fanno parte dell'alfabeto");
  assert.equal(decodeAicBase32("JOE"), null);
});

test("AIC: tutte le forme portano alle stesse 9 cifre", () => {
  const b32 = encodeAicBase32(AIC9);
  assert.equal(parseAic(b32), AIC9);
  assert.equal(parseAic(AIC_A), AIC9);
  assert.equal(parseAic(AIC9), AIC9);
  assert.equal(aicFromItalian16(ITALIAN16_PREFIX + b32), AIC9);
});

test("GS1: data con giorno 00 = ultimo giorno del mese", () => {
  assert.equal(parseGs1Date("280200")?.iso, "2028-02-29");
  assert.equal(parseGs1Date("270200")?.iso, "2027-02-28");
  assert.equal(parseGs1Date("291100")?.iso, "2029-11-30");
  assert.equal(parseGs1Date("291131"), null);
  assert.equal(parseGs1Date("291300"), null);
});

test("GS1: AI 01 + 11 + 17 + 10 (lotto in coda, senza separatore)", () => {
  const s = `01${GTIN14_BOX}11250627` + `17300627` + `10LOT123`;
  const g = parseGs1(s);
  assert.ok(g);
  assert.equal(g.gtin, GTIN14_BOX);
  assert.equal(g.production?.iso, "2025-06-27");
  assert.equal(g.expiry?.iso, "2030-06-27");
  assert.equal(g.lot, "LOT123");
});

test("GS1: lotto in mezzo con separatore GS e prefisso ]d2", () => {
  const s = `]d201${EAN13_AS_GTIN14}10AB-12${GS}17291100`;
  const g = parseGs1(s);
  assert.ok(g);
  assert.equal(g.lot, "AB-12");
  assert.equal(g.expiry?.iso, "2029-11-30");
});

test("GS1: quantità AI 37 e struttura non valida", () => {
  assert.equal(parseGs1(`01${EAN13_AS_GTIN14}3712`)?.quantity, 12);
  assert.equal(parseGs1(`01${EAN13_AS_GTIN14}99XYZ`), null, "AI sconosciuto");
  assert.equal(parseGs1(`01123`), null, "GTIN troncato");
});

test("normalize: EAN-13, GTIN-14 e DataMatrix GS1 dello stesso prodotto danno la stessa chiave", () => {
  const key = `GTIN:${EAN13_AS_GTIN14}`;
  assert.deepEqual(normalizeCode(EAN13).keys, [key]);
  assert.deepEqual(normalizeCode(EAN13_AS_GTIN14).keys, [key]);
  const dm = normalizeCode(`01${EAN13_AS_GTIN14}17281101` + "10LOTTO9");
  assert.deepEqual(dm.keys, [key]);
  assert.equal(dm.gs1?.lot, "LOTTO9", "lotto disponibile per il carico");
  assert.equal(dm.gs1?.expiry?.iso, "2028-11-01");
});

test("normalize: prefissi di simbologia ed spazi vengono rimossi", () => {
  assert.deepEqual(normalizeCode(`]E0${EAN13}`).keys, [`GTIN:${EAN13_AS_GTIN14}`]);
  assert.deepEqual(normalizeCode(`  ${EAN13}\n`).keys, [`GTIN:${EAN13_AS_GTIN14}`]);
  assert.ok(normalizeCode(`]C101${EAN13_AS_GTIN14}10X`).gs1);
});

test("normalize: le tre forme dell'AIC condividono la chiave AIC", () => {
  const b32 = encodeAicBase32(AIC9);
  const key = `AIC:${AIC9}`;
  for (const form of [b32, AIC_A, AIC9, `]A0${b32}`, b32.toLowerCase(), ITALIAN16_PREFIX + b32]) {
    assert.ok(normalizeCode(form).keys.includes(key as never), `${form} → ${normalizeCode(form).keys}`);
  }
});

test("normalize: PZN con o senza prefisso", () => {
  assert.ok(normalizeCode("PZN-01234567").keys.includes("PZN:01234567"));
  assert.ok(normalizeCode("-01234567").keys.includes("PZN:01234567"));
});

test("normalize: codici non standard restano come chiave grezza", () => {
  assert.deepEqual(normalizeCode("XQZ").keys, ["RAW:XQZ"]);
  assert.deepEqual(normalizeCode("ab-12-34").keys, ["RAW:AB-12-34"]);
  const bad8 = EAN8.slice(0, -1) + ((Number(EAN8.at(-1)) + 1) % 10);
  assert.deepEqual(normalizeCode(bad8).keys, [`RAW:${bad8}`], "8 cifre con controllo errato non è un EAN-8");
});

test("normalize: non lancia mai eccezioni su input strani", () => {
  for (const s of ["", " ", "]", "]d2", GS, "\u0000\u0001", "01", "A12", "😀"]) {
    assert.doesNotThrow(() => normalizeCode(s), JSON.stringify(s));
  }
});

test("GS1: forma leggibile con parentesi (output dei lettori)", () => {
  const hri = `(01)${EAN13_AS_GTIN14}(17)300101(10)LOT77`;
  const n = normalizeCode(hri);
  assert.deepEqual(n.keys, [`GTIN:${EAN13_AS_GTIN14}`]);
  assert.equal(n.gs1?.lot, "LOT77");
  assert.equal(n.gs1?.expiry?.iso, "2030-01-01");
  const mid = parseGs1(`]d2(01)${GTIN14_BOX}(10)AB(17)291100`);
  assert.equal(mid?.lot, "AB");
  assert.equal(mid?.expiry?.iso, "2029-11-30");
});

test("GS1 leggibile senza GTIN: aggiunge la forma grezza", () => {
  assert.ok(normalizeCode("(30)0012345").keys.includes("RAW:300012345"));
});
