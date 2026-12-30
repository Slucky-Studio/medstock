/** Operazioni sul catalogo. Non tocca mai giacenze, lotti, soglie o movimenti. */
import { db, isAppCode, newId, type CodeRow, type Details, type ProductRow } from "./db.ts";
import {
  APP_PREFIX, isAppOnly, checkName, diffCatalog, keysForCatalogCode, nextProductId, productFingerprint, normalizeCode,
  type CatalogDiff, type CatalogFile, type CatalogProduct, type ExistingProduct,
} from "../domain/index.ts";

export async function existingProducts(): Promise<ExistingProduct[]> {
  const rows = await db.products.toArray();
  const codes = await db.codes.toArray();
  return rows.map((r) => ({ id: r.id, notionPageId: r.notionPageId, name: r.name, status: r.status, fingerprint: r.fingerprint,
    codeKeys: codes.filter((c) => c.productId === r.id).flatMap((c) => c.keys) }));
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
  // I codici aggiunti nell'app restano, a meno che il catalogo non porti lo stesso.
  const mine = (await db.codes.where("productId").equals(productId).toArray()).filter(isAppCode);
  await db.codes.where("productId").equals(productId).delete();
  await db.manualPackages.where("productId").equals(productId).delete();
  const codes: CodeRow[] = p.codes.map((c) => ({
    id: newId(), productId, raw: c.raw, keys: keysForCatalogCode(c.raw), level: c.level,
    unitsPerScan: c.unitsPerScan, origin: c.origin ?? "notion", verify: c.verify ?? "ok", notes: c.notes ?? null,
  }));
  const have = new Set(codes.flatMap((c) => c.keys));
  await db.codes.bulkAdd([...codes, ...mine.filter((c) => !c.keys.some((k) => have.has(k)))]);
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
      const old = await db.products.get(ch.id), fresh = toRow(ch.id, ch.incoming, now);
      const kept = old?.needByUser ? { ...fresh, needPerWeek: old.needPerWeek, needPerMonth: old.needPerMonth, needByUser: true } : fresh;
      const detailed = old?.myDetails ? { ...kept, ...old.myDetails, myDetails: old.myDetails } : kept;
      // Anche l'icona scelta dall'utente resta.
      const row = old && old.catalogIcon !== undefined ? { ...detailed, icon: old.icon ?? null, catalogIcon: detailed.icon ?? null } : detailed;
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
    if (isAppOnly(p)) { await db.products.put({ ...rest, name: c.name }); return; }
    await db.products.put(c.name === original ? { ...rest, name: original } : { ...rest, name: c.name, catalogName: original });
  });
}

/** Cambia l'icona di un materiale; resta anche dopo una nuova importazione del catalogo. */
export async function setIcon(id: string, icon: string): Promise<void> {
  await db.transaction("rw", db.products, async () => {
    const p = await db.products.get(id);
    if (!p) throw new Error("Materiale non trovato.");
    await db.products.put({ ...p, icon, catalogIcon: p.catalogIcon !== undefined ? p.catalogIcon : p.icon ?? null });
  });
}

export interface NewProduct { name: string; unitLabel: string; icon: string; code: string; unitsPerScan: number; needPerWeek: number | null; needPerMonth: number | null }

async function checkNewCode(raw: string, unitsPerScan: number) {
  const keys = keysForCatalogCode(raw);
  const owner = (await lookupCode(raw))[0];
  if (owner) throw new Error(`Questo codice è già di «${owner.product.name}».`);
  if (!keys.length) throw new Error("Codice non valido.");
  if (!Number.isSafeInteger(unitsPerScan) || unitsPerScan < 1) throw new Error("Scrivi quanti pezzi vale il codice.");
  return keys;
}

export async function addCode(productId: string, code: string, unitsPerScan: number): Promise<void> {
  await db.transaction("rw", db.products, db.codes, async () => {
    const raw = code.trim(), keys = await checkNewCode(raw, unitsPerScan);
    await db.codes.add({ id: newId(), productId, raw, keys, level: "Aggiunto nell'app", unitsPerScan, origin: "app", verify: "ok", notes: null });
  });
}

/** Si tolgono solo i codici aggiunti nell'app: quelli di Notion si cambiano in Notion. */
export async function removeCode(id: string): Promise<void> {
  const c = await db.codes.get(id);
  if (c && isAppCode(c)) await db.codes.delete(id);
}

/** Si ricordano solo i campi cambiati: gli altri continuano ad aggiornarsi dal catalogo. */
export async function setDetails(id: string, d: Details): Promise<void> {
  await db.transaction("rw", db.products, db.movements, async () => {
    const p = await db.products.get(id);
    if (!p) throw new Error("Materiale non trovato.");
    const clean = (v: string | null) => v?.trim() || null;
    const moved = (await db.movements.where("productId").equals(id).count()) > 0;
    const next: Details = { supplier: clean(d.supplier), manufacturer: clean(d.manufacturer), ref: clean(d.ref), notes: clean(d.notes),
      unitLabel: moved ? p.unitLabel : d.unitLabel, packageInfo: d.packageInfo };
    const changed = Object.fromEntries(Object.entries(next).filter(([k, v]) => p[k as keyof Details] !== v)) as Partial<Details>;
    await db.products.update(id, { ...changed, myDetails: { ...p.myDetails, ...changed } });
  });
}

export async function setNeed(id: string, needPerWeek: number | null, needPerMonth: number | null): Promise<void> {
  await db.products.update(id, { needPerWeek, needPerMonth, needByUser: true });
}

/** Materiale creato nell'app, senza passare da Notion. */
export async function addProduct(n: NewProduct): Promise<string> {
  return db.transaction("rw", db.products, db.codes, async () => {
    const all = await db.products.toArray();
    const c = checkName(n.name, all.filter((x) => x.status === "active").map((x) => x.name));
    if (!c.ok) throw new Error(c.error);
    const raw = n.code.trim();
    const keys = raw ? await checkNewCode(raw, n.unitsPerScan) : [];
    const id = nextProductId(all.map((x) => x.id)), now = new Date().toISOString();
    await db.products.add({ id, notionPageId: APP_PREFIX + newId(), name: c.name, searchAliases: [], manufacturer: null, categories: [], ref: null, supplier: null, notes: null,
      unitLabel: n.unitLabel, icon: n.icon, needPerWeek: n.needPerWeek, needPerMonth: n.needPerMonth, needByUser: n.needPerWeek !== null || n.needPerMonth !== null, packageInfo: null, status: "active", fingerprint: "", catalogUpdatedAt: now });
    if (raw) await db.codes.add({ id: newId(), productId: id, raw, keys, level: "Aggiunto nell'app", unitsPerScan: n.unitsPerScan, origin: "app", verify: "ok", notes: null });
    return id;
  });
}

/** Toglie il materiale dall'app. Movimenti, lotti e codici restano: si può recuperare. */
export async function deleteProduct(id: string): Promise<void> { await db.products.update(id, { status: "deleted" }); }

export async function restoreProduct(id: string): Promise<void> {
  await db.transaction("rw", db.products, async () => {
    const all = await db.products.toArray(), p = all.find((x) => x.id === id);
    if (!p) throw new Error("Materiale non trovato.");
    if (all.some((x) => x.id !== id && x.status === "active" && x.name.toLowerCase() === p.name.toLowerCase())) throw new Error(`C'è già un materiale che si chiama «${p.name}».`);
    await db.products.update(id, { status: "active" });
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
