import test from "node:test";
import assert from "node:assert/strict";
import { diffCatalog, type CatalogFile, type ExistingProduct } from "../src/domain/index.ts";

const file = (notionPageId: string, name: string, raw: string): CatalogFile => ({ format: "medstock-catalog", version: 1, exportedAt: "2031-01-01", products: [{ notionPageId, name, unitLabel: "pezzi", codes: [{ raw, level: "x", unitsPerScan: 1 }] }] });
const old = (notionPageId: string, status: ExistingProduct["status"], codeKeys: string[] = []): ExistingProduct => ({ id: "MED-000001", notionPageId, name: "Finto", status, fingerprint: "", codeKeys });

test("un materiale eliminato non ricompare con l'importazione", () => {
  const d = diffCatalog([old("p1", "deleted")], file("p1", "Finto", "PROVA1"));
  assert.equal(d.added.length + d.changed.length + d.toReactivate.length, 0);
});
test("un materiale creato nell'app non viene archiviato", () => {
  assert.equal(diffCatalog([old("app:1", "active")], file("p2", "Altro", "PROVA2")).toArchive.length, 0);
});
test("stesso codice: la riga Notion si unisce al materiale dell'app", () => {
  const d = diffCatalog([old("app:1", "active", ["RAW:PROVA3"])], file("p3", "Nome diverso", "PROVA3"));
  assert.equal(d.added.length, 0);
  assert.equal(d.changed[0]?.id, "MED-000001");
});
