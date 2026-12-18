/** Database locale (IndexedDB tramite Dexie). Lo schema cambia solo con nuove versioni + migrazioni. */
import Dexie, { type Table } from "dexie";
import type { CodeKey } from "../domain/index.ts";

export interface ProductRow {
  id: string;
  notionPageId: string;
  name: string;
  searchAliases: string[];
  manufacturer: string | null;
  categories: string[];
  ref: string | null;
  supplier: string | null;
  notes: string | null;
  unitLabel: string;
  needPerWeek: number | null;
  needPerMonth: number | null;
  packageInfo: number | null;
  status: "active" | "archived";
  fingerprint: string;
  catalogUpdatedAt: string;
}

export interface CodeRow {
  id: string;
  productId: string;
  raw: string;
  keys: CodeKey[];
  level: string;
  unitsPerScan: number;
  origin: "notion" | "alias-aic-auto";
  verify: "ok" | "da-riverificare";
  notes: string | null;
}

export interface ManualPackageRow { id: string; productId: string; label: string; units: number }
export interface MetaRow { key: string; value: unknown }

export class MedstockDB extends Dexie {
  products!: Table<ProductRow, string>;
  codes!: Table<CodeRow, string>;
  manualPackages!: Table<ManualPackageRow, string>;
  meta!: Table<MetaRow, string>;

  constructor() {
    super("medstock");
    // v1: catalogo. Le tabelle di lotti e movimenti arriveranno nella fase 4 con una nuova versione.
    this.version(1).stores({
      products: "id, &notionPageId, status, name",
      codes: "id, productId, *keys",
      manualPackages: "id, productId",
      meta: "key",
    });
  }
}

export const db = new MedstockDB();

export const newId = (): string =>
  typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
