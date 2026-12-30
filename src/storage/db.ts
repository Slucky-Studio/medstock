/** Database locale (IndexedDB tramite Dexie). Lo schema cambia solo con nuove versioni + migrazioni. */
import Dexie, { type Table } from "dexie";
import type { CodeKey, KitItem, KitType } from "../domain/index.ts";

export interface Details { supplier: string | null; manufacturer: string | null; ref: string | null; notes: string | null; unitLabel: string; packageInfo: number | null }

export interface ProductRow {
  id: string;
  notionPageId: string;
  name: string;
  /** Presente solo se l'utente ha cambiato nome al materiale: è il nome del catalogo. Le reimportazioni aggiornano questo, non `name`. */
  catalogName?: string;
  searchAliases: string[];
  manufacturer: string | null;
  categories: string[];
  ref: string | null;
  supplier: string | null;
  notes: string | null;
  unitLabel: string;
  needPerWeek: number | null;
  needPerMonth: number | null;
  /** Fabbisogno scritto nell'app: l'importazione del catalogo non lo sovrascrive. */
  needByUser?: boolean;
  /** Dettagli scritti nell'app: valgono al posto di quelli del catalogo, anche dopo una nuova importazione. */
  myDetails?: Partial<Details>;
  packageInfo: number | null;
  /** Icona del tipo di materiale (dal catalogo). */
  icon?: string | null;
  /** Presente solo se l'utente ha scelto un'altra icona: è quella del catalogo, e le reimportazioni aggiornano questa. */
  catalogIcon?: string | null;
  status: "active" | "archived" | "deleted";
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
  origin: "notion" | "alias-aic-auto" | "app";
  verify: "ok" | "da-riverificare";
  notes: string | null;
}

/** Codice aggiunto nell'app (la seconda condizione vale per quelli creati con la 0.17). */
export const isAppCode = (c: CodeRow): boolean => c.origin === "app" || c.level === "Aggiunto nell'app";

export type { Movement as MovementBase } from "../domain/index.ts";
import type { Movement } from "../domain/index.ts";

export interface LotRow { id: string; productId: string; lotNumber: string | null; expiry: string | null; createdAt: string }

export interface MovementRow extends Movement {
  source: "manuale" | "scansione" | "inventario" | "rettifica" | "kit" | "voce";
  /** Movimenti registrati insieme (es. un kit): stesso identificativo e stessa etichetta. */
  groupId?: string;
  groupLabel?: string;
  note?: string;
  /** Dettaglio della quantità come mostrato all'utente, es. ["2 × Scatola da 50 = 100 tappi"]. */
  detail?: string[];
}

export interface StockRow { productId: string; lotId: string; qty: number }

export interface ThresholdRow { productId: string; min: number; updatedAt: string }

/** Kit pronto (scarico) o consegna abituale (carico): materiali da registrare insieme. */
export interface KitRow { id: string; /** Assente = scarico. */ type?: KitType; name: string; defaultCount: number; items: KitItem[]; updatedAt: string }

/** Soprannomi scelti dall'utente per i comandi a voce. Separati dal catalogo, che viene sostituito a ogni importazione. */
export interface NicknameRow { productId: string; names: string[]; updatedAt: string }

export interface ManualPackageRow { id: string; productId: string; label: string; units: number }
export interface MetaRow { key: string; value: unknown }

export class MedstockDB extends Dexie {
  products!: Table<ProductRow, string>;
  codes!: Table<CodeRow, string>;
  manualPackages!: Table<ManualPackageRow, string>;
  meta!: Table<MetaRow, string>;
  lots!: Table<LotRow, string>;
  movements!: Table<MovementRow, string>;
  stock!: Table<StockRow, [string, string]>;
  thresholds!: Table<ThresholdRow, string>;
  kits!: Table<KitRow, string>;
  nicknames!: Table<NicknameRow, string>;

  constructor() {
    super("medstock");
    // v1: catalogo. Le tabelle di lotti e movimenti arriveranno nella fase 4 con una nuova versione.
    this.version(1).stores({
      products: "id, &notionPageId, status, name",
      codes: "id, productId, *keys",
      manualPackages: "id, productId",
      meta: "key",
    });
    // v2 (fase 4): lotti, movimenti immutabili, giacenza in cache (ricostruibile dai movimenti).
    this.version(2).stores({
      lots: "id, productId",
      movements: "id, &seq, productId, lotId, at",
      stock: "[productId+lotId], productId",
    });
    // v3: scorte minime per prodotto (impostate dall'utente).
    this.version(3).stores({ thresholds: "productId" });
    // v4: kit pronti (materiali scaricati insieme).
    this.version(4).stores({ kits: "id" });
    // v5: soprannomi per i comandi a voce.
    this.version(5).stores({ nicknames: "productId" });
  }
}

export const db = new MedstockDB();

export const newId = (): string =>
  typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
