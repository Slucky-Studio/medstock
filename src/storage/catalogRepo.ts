/** Operazioni sul catalogo. Non tocca mai giacenze, lotti, soglie o movimenti. */
import { db, newId, type CodeRow, type ProductRow } from "./db.ts";
import {
  checkName, diffCatalog, keysForCatalogCode, nextProductId, productFingerprint, normalizeCode,
  type CatalogDiff, type CatalogFile, type CatalogProduct, type ExistingProduct,
} from "../domain/index.ts";

export async function existingProducts(): Promise<ExistingProduct[]> {
  const rows = await db.products.toArray();
  return rows.map((r) => ({ id: r.id, notionPageId: r.notionPageId, name: r.name, status: r.status, fingerprint: r.fingerprint }));
}

export async function previewCatalog(catalog: CatalogFile): Promise<CatalogDiff> {
  return diffCatalog(await existingProducts(), catalog);
}

function toRow(id: string, p: CatalogProduct, now: string): ProductRow {
  return {
    id, notionPageId: p.notionPageId, name: p.name, searchAliases: p.searchAliases ?? [],
    manufacturer: p.manufacturer ?? null, categories: p.categories ?? [], ref: p.ref ?? null,
    supplier: p.supplier ?? null, notes: p.notes ?? null, unitLabel: p.unitLabel, icon: p.icon ?? null,
    needPerWeek: p.needPerWeek ?? null, needPerMonth: p.needPerMonth ?? null, packageInfo: p.packageInfo ?? null,
    status: "active", fingerprint: productFingerprint(p), catalogUpdatedAt: now,
  };
}

async function replaceCodesAndPackages(productId: string, p: CatalogProduct): Promise<void> {
  await db.codes.where("productId").equals(productId).delete();
  await db.manualPackages.where("productId").equals(productId).delete();
  const codes: CodeRow[] = p.codes.map((c) => ({
    id: newId(), productId, raw: c.raw, keys: keysForCatalogCode(c.raw), level: c.level,
    unitsPerScan: c.unitsPerScan, origin: c.origin ?? "notion", verify: c.verify ?? "ok", notes: c.notes ?? null,
  }));
  await db.codes.bulkAdd(codes);
  await db.manualPackages.bulkAdd((p.manualPackages ?? []).map((m) => ({ id: newId(), productId, label: m.label, units: m.units })));
}

/** Applica il catalogo in un'unica transazione: tutto o niente. */
export async function applyCatalog(catalog: CatalogFile): Promise<CatalogDiff> {
  return db.transaction("rw", db.products, db.codes, db.manualPackages, db.meta, async () => {
    const existing = await existingProducts();
    const diff = diffCatalog(existing, catalog);
    const now = new Date().toISOString();
    const ids = existing.map((e) => e.id);
    for (const p of diff.added) {
      const id = nextProductId(ids); ids.push(id);
      await db.products.add(toRow(id, p, now));
      await replaceCodesAndPackages(id, p);
    }
    for (const ch of diff.changed) {
      const old = await db.products.get(ch.id), row = toRow(ch.id, ch.incoming, now);
      // Il nome scelto dall'utente resta anche dopo una nuova importazione.
      await db.products.put(old?.catalogName && old.name !== row.name ? { ...row, name: old.name, catalogName: row.name } : row);
      await replaceCodesAndPackages(ch.id, ch.incoming);
    }
    for (const r of diff.toReactivate) await db.products.update(r.id, { status: "active" });
    for (const a of diff.toArchive) await db.products.update(a.id, { status: "archived" });
    await db.meta.put({ key: "lastCatalogImport", value: { at: now, exportedAt: catalog.exportedAt, products: catalog.products.length } });
    return diff;
  });
}

export async function listProducts(includeArchived = false): Promise<ProductRow[]> {
  const rows = await db.products.toArray();
  return rows.filter((r) => includeArchived || r.status === "active").sort((a, b) => a.name.localeCompare(b.name, "it"));
}

export async function getProduct(id: string) {
  const product = await db.products.get(id);
  if (!product) return null;
  const codes = await db.codes.where("productId").equals(id).toArray();
  const packages = await db.manualPackages.where("productId").equals(id).toArray();
  return { product, codes, packages };
}

/** Cambia il nome mostrato di un materiale; null rimette quello del catalogo. Movimenti, lotti e codici non cambiano. */
export async function renameProduct(id: string, name: string | null): Promise<void> {
  await db.transaction("rw", db.products, async () => {
    const p = await db.products.get(id);
    if (!p) throw new Error("Materiale non trovato.");
    const { catalogName, ...rest } = p, original = catalogName ?? p.name;
    const c = checkName(name ?? original, (await db.products.toArray()).filter((x) => x.id !== id && x.status === "active").map((x) => x.name));
    if (!c.ok) throw new Error(c.error);
    await db.products.put(c.name === original ? { ...rest, name: original } : { ...rest, name: c.name, catalogName: original });
  });
}

export interface CodeMatch { product: ProductRow; code: CodeRow }

/** Trova i prodotti attivi corrispondenti a un codice scansionato. */
export async function lookupCode(rawScan: string): Promise<CodeMatch[]> {
  const keys = normalizeCode(rawScan).keys;
  if (!keys.length) return [];
  const codes = await db.codes.where("keys").anyOf(keys).toArray();
  const out: CodeMatch[] = [];
  const seen = new Set<string>();
  for (const code of codes) {
    if (seen.has(code.id)) continue; seen.add(code.id);
    const product = await db.products.get(code.productId);
    if (product?.status === "active") out.push({ product, code });
  }
  return out;
}

export async function lastCatalogImport(): Promise<{ at: string; exportedAt: string; products: number } | null> {
  const row = await db.meta.get("lastCatalogImport");
  return (row?.value as { at: string; exportedAt: string; products: number } | undefined) ?? null;
}
