import { test } from "node:test";
import assert from "node:assert/strict";
import { validateCatalog, diffCatalog, productFingerprint, nextProductId, type CatalogFile, type CatalogProduct } from "../src/domain/index.ts";
import { EAN13, GTIN14_BOX, EAN13_AS_GTIN14 } from "./fixtures.ts";

const prod = (id: string, over: Partial<CatalogProduct> = {}): CatalogProduct => ({
  notionPageId: id, name: `Prodotto ${id}`, unitLabel: "pezzo",
  codes: [{ raw: id === "A" ? EAN13 : GTIN14_BOX, level: "Unità singola", unitsPerScan: 1 }], ...over,
});
const file = (products: CatalogProduct[]): CatalogFile => ({ format: "medstock-catalog", version: 1, exportedAt: "2026-12-18T00:00:00Z", products });

test("catalogo valido", () => {
  const v = validateCatalog(file([prod("A"), prod("B", { codes: [] })]));
  assert.equal(v.ok, true);
});

test("catalogo: errori di formato, segnaposto, quantità, collisioni", () => {
  assert.equal(validateCatalog({ format: "altro" }).ok, false);
  const v = validateCatalog(file([
    prod("A"),
    prod("B", { codes: [{ raw: EAN13_AS_GTIN14, level: "Confezione", unitsPerScan: 1 }] }),
    prod("C", { codes: [{ raw: "DA CODIFICARE — X", level: "Altro", unitsPerScan: 1 }] }),
    prod("D", { codes: [{ raw: "XYZ", level: "Unità singola", unitsPerScan: 0 }] }),
  ]));
  assert.equal(v.ok, false);
  if (!v.ok) {
    assert.ok(v.errors.some((e) => e.includes("appartiene già")), "EAN e GTIN-14 uguali su prodotti diversi");
    assert.ok(v.errors.some((e) => e.includes("segnaposto")));
    assert.ok(v.errors.some((e) => e.includes("unità per scansione")));
  }
});

test("catalogo: stesso codice ripetuto sullo stesso prodotto e livello è ammesso", () => {
  const v = validateCatalog(file([prod("A", { codes: [
    { raw: EAN13, level: "Unità singola", unitsPerScan: 1 }, { raw: EAN13_AS_GTIN14, level: "Unità singola", unitsPerScan: 1 }] })]));
  assert.equal(v.ok, true);
});

test("differenze: nuovi, cambiati, invariati, da archiviare e riattivare", () => {
  const a = prod("A"), b = prod("B"), c = prod("C");
  const existing = [
    { id: "MED-000001", notionPageId: "A", name: a.name, status: "active" as const, fingerprint: productFingerprint(a) },
    { id: "MED-000002", notionPageId: "B", name: b.name, status: "archived" as const, fingerprint: productFingerprint(b) },
    { id: "MED-000003", notionPageId: "Z", name: "Vecchio", status: "active" as const, fingerprint: "[]" },
  ];
  const d = diffCatalog(existing, file([a, { ...b, ref: "R-1" }, c]));
  assert.equal(d.unchanged, 1);
  assert.deepEqual(d.added.map((p) => p.notionPageId), ["C"]);
  assert.deepEqual(d.changed.map((x) => [x.id, x.fields]), [["MED-000002", ["REF"]]]);
  assert.deepEqual(d.toArchive.map((x) => x.id), ["MED-000003"]);
  assert.deepEqual(d.toReactivate.map((x) => x.id), ["MED-000002"]);
});

test("ID interni progressivi e immutabili", () => {
  assert.equal(nextProductId([]), "MED-000001");
  assert.equal(nextProductId(["MED-000002", "MED-000010", "X"]), "MED-000011");
});

import { matchesQuery, searchText } from "../src/domain/index.ts";
test("ricerca: accenti, campi multipli, errori di battitura", () => {
  const h = searchText(["Prodotto Àlfa", "Fornitore Uno", "Categoria/Due", "REF-123"]);
  assert.ok(matchesQuery(h, "alfa"));
  assert.ok(matchesQuery(h, "fornitore due"));
  assert.ok(matchesQuery(h, "ref-12"));
  assert.ok(matchesQuery(h, "fornitre"), "una lettera mancante");
  assert.ok(matchesQuery(h, "prodoto"));
  assert.ok(!matchesQuery(h, "beta"));
  assert.ok(matchesQuery(h, ""));
});

test("un backup importato come catalogo dà un messaggio chiaro", async () => {
  const { validateCatalog } = await import("../src/domain/index.ts");
  const v = validateCatalog({ format: "medstock-backup", version: 1 });
  assert.equal(v.ok, false);
  assert.match(v.errors.join(" "), /Ripristina da backup/);
});
