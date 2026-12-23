import { test } from "node:test";
import assert from "node:assert/strict";
import { validateBackup, backupFileName, backupDue, BACKUP_TABLES, type Movement } from "../src/domain/index.ts";

const mk = (movements: Movement[], stock: Array<{ productId: string; lotId: string; qty: number }>) => {
  const data = { products: [{ id: "MED-000001" }], codes: [], manualPackages: [], lots: [{ id: "L1" }], movements, stock, thresholds: [] as unknown[], kits: [] as unknown[], nicknames: [] as unknown[], meta: [] };
  const counts = Object.fromEntries(BACKUP_TABLES.map((t) => [t, (data as Record<string, unknown[]>)[t]!.length]));
  return { format: "medstock-backup", version: 1, exportedAt: "2026-12-19T00:00:00Z", app: "x", schemaVersion: 2, deviceId: "d", counts, sha256: "a".repeat(64), data };
};
const m = (seq: number, type: Movement["type"], qty: number): Movement => ({ id: `m${seq}`, seq, productId: "MED-000001", lotId: "L1", type, qty, at: "2026-12-19T00:00:00Z" });

test("backup valido e coerente", () => {
  const v = validateBackup(mk([m(1, "CARICO", 10), m(2, "SCARICO", 3)], [{ productId: "MED-000001", lotId: "L1", qty: 7 }]));
  assert.equal(v.ok, true);
  if (v.ok) assert.deepEqual(v.warnings, []);
});

test("backup: giacenza diversa dai movimenti → avviso", () => {
  const v = validateBackup(mk([m(1, "CARICO", 10)], [{ productId: "MED-000001", lotId: "L1", qty: 9 }]));
  assert.equal(v.ok, true);
  if (v.ok) assert.ok(v.warnings[0]?.includes("ricalcolate"));
});

test("backup: errori bloccanti", () => {
  assert.equal(validateBackup({ format: "altro" }).ok, false);
  const bad = mk([m(1, "CARICO", 10), m(1, "CARICO", 0)], []);
  const v = validateBackup(bad);
  assert.equal(v.ok, false);
  const wrongCount = mk([], []); wrongCount.counts.products = 5;
  assert.equal(validateBackup(wrongCount).ok, false);
  const orphan = mk([{ ...m(1, "CARICO", 1), productId: "MED-999999" }], []);
  assert.equal(validateBackup(orphan).ok, false);
});

test("nome file e promemoria mensile", () => {
  assert.equal(backupFileName(new Date(2026, 11, 19, 8, 5)), "medstock-backup-2026-12-19-0805.json");
  const now = new Date("2026-12-19T12:00:00Z");
  assert.equal(backupDue(null, now), true);
  assert.equal(backupDue("2026-12-01T12:00:00Z", now), false);
  assert.equal(backupDue("2026-11-01T12:00:00Z", now), true);
  assert.equal(backupDue(null, now, 30, false), false);
});

test("backup vecchio senza scorte minime: accettato", () => {
  const old = mk([m(1, "CARICO", 2)], [{ productId: "MED-000001", lotId: "L1", qty: 2 }]) as Record<string, any>;
  delete old.data.thresholds; delete old.counts.thresholds; delete old.data.kits; delete old.counts.kits; delete old.data.nicknames; delete old.counts.nicknames;
  const v = validateBackup(old);
  assert.equal(v.ok, true);
  if (v.ok) assert.deepEqual([v.backup.data.thresholds, v.backup.data.kits, v.backup.data.nicknames], [[], [], []]);
});
