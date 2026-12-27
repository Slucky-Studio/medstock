/**
 * Formato del file catalogo (generato da Notion in sola lettura, importato dall'utente)
 * e confronto con il catalogo già presente nell'app. Nessun dato reale nel repository.
 */
import { keysForCatalogCode, type CodeKey } from "../codes/normalize.ts";

export const CATALOG_FORMAT = "medstock-catalog";
export const CATALOG_VERSION = 1;

export interface CatalogCode {
  notionPageId?: string;
  raw: string;
  level: string;
  unitsPerScan: number;
  origin?: "notion" | "alias-aic-auto";
  verify?: "ok" | "da-riverificare";
  notes?: string;
}

export interface CatalogPackage { label: string; units: number }

export interface CatalogProduct {
  notionPageId: string;
  name: string;
  searchAliases?: string[];
  manufacturer?: string | null;
  categories?: string[];
  ref?: string | null;
  supplier?: string | null;
  notes?: string | null;
  unitLabel: string;
  /** Icona del tipo di materiale: sacca, flacone, fiala, ago, siringa, garza, cerotto, rotolo, guanti, tappo, deflussore, rubinetto, spray, salvietta, stomia, scatola. */
  icon?: string | null;
  needPerWeek?: number | null;
  needPerMonth?: number | null;
  packageInfo?: number | null;
  codes: CatalogCode[];
  manualPackages?: CatalogPackage[];
}

export interface CatalogFile {
  format: typeof CATALOG_FORMAT;
  version: number;
  exportedAt: string;
  source?: string;
  products: CatalogProduct[];
  warnings?: string[];
}

export type Validation = { ok: true; catalog: CatalogFile; warnings: string[] } | { ok: false; errors: string[] };

const isPosInt = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
const isStr = (s: unknown): s is string => typeof s === "string" && s.trim().length > 0;

/** Controlla struttura, quantità e collisioni di codici prima di qualsiasi scrittura. */
export function validateCatalog(input: unknown): Validation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const c = input as Partial<CatalogFile> | null;
  if (!c || typeof c !== "object") return { ok: false, errors: ["Il file non contiene un oggetto JSON."] };
  if ((c as { format?: unknown }).format === "medstock-kits") {
    return { ok: false, errors: ["Questo è un file di kit, non un catalogo. Vai in Impostazioni → Kit pronti → Importa da file."] };
  }
  if ((c as { format?: unknown }).format === "medstock-backup") {
    return { ok: false, errors: ["Questo è un file di backup, non un catalogo. Per rimettere i tuoi dati vai in Impostazioni → Ripristina da backup → Scegli il file di backup."] };
  }
  if (c.format !== CATALOG_FORMAT) errors.push(`Formato non riconosciuto (atteso "${CATALOG_FORMAT}").`);
  if (c.version !== CATALOG_VERSION) errors.push(`Versione del formato non supportata: ${String(c.version)}.`);
  if (!Array.isArray(c.products) || c.products.length === 0) errors.push("Nessun prodotto nel file.");
  if (errors.length) return { ok: false, errors };

  const seenIds = new Set<string>();
  const keyOwner = new Map<CodeKey, string>();
  c.products!.forEach((p, i) => {
    const where = `Prodotto ${i + 1}${isStr(p?.name) ? ` (${p.name})` : ""}`;
    if (!isStr(p?.notionPageId)) errors.push(`${where}: manca notionPageId.`);
    else if (seenIds.has(p.notionPageId)) errors.push(`${where}: notionPageId duplicato.`);
    else seenIds.add(p.notionPageId);
    if (!isStr(p?.name)) errors.push(`${where}: manca il nome.`);
    if (!isStr(p?.unitLabel)) errors.push(`${where}: manca l'unità di gestione.`);
    if (!Array.isArray(p?.codes)) { errors.push(`${where}: elenco codici mancante.`); return; }
    p.codes.forEach((code, j) => {
      const cw = `${where}, codice ${j + 1}`;
      if (!isStr(code?.raw)) { errors.push(`${cw}: valore mancante.`); return; }
      if (/^DA CODIFICARE/i.test(code.raw)) { errors.push(`${cw}: riga segnaposto, va esclusa dal file.`); return; }
      if (!isPosInt(code.unitsPerScan)) errors.push(`${cw} (${code.raw}): unità per scansione non valida.`);
      for (const k of keysForCatalogCode(code.raw)) {
        const owner = keyOwner.get(k);
        const me = `${p.notionPageId}|${code.level}|${code.unitsPerScan}`;
        if (owner && owner !== me) errors.push(`${cw}: la chiave ${k} appartiene già a un altro prodotto o livello.`);
        keyOwner.set(k, me);
      }
      if (code.verify === "da-riverificare") warnings.push(`${cw} (${code.raw}): da riverificare.`);
    });
    (p.manualPackages ?? []).forEach((m, j) => {
      if (!isStr(m?.label) || !isPosInt(m?.units)) errors.push(`${where}, confezione manuale ${j + 1}: etichetta o unità non valide.`);
    });
  });
  if (Array.isArray(c.warnings)) warnings.push(...c.warnings.filter(isStr));
  return errors.length ? { ok: false, errors } : { ok: true, catalog: c as CatalogFile, warnings };
}

/** Materiali creati nell'app (non ancora su Notion): si riconoscono dal prefisso dell'identificativo. */
export const APP_PREFIX = "app:";
export const isAppOnly = (p: { notionPageId: string }): boolean => p.notionPageId.startsWith(APP_PREFIX);

/** Stato attuale di un prodotto nell'app, per il confronto. */
export interface ExistingProduct {
  id: string;
  notionPageId: string;
  name: string;
  /** "deleted": eliminato dall'utente, l'importazione non lo fa ricomparire. */
  status: "active" | "archived" | "deleted";
  fingerprint: string;
  /** Chiavi dei codici: servono a unire un materiale creato nell'app con la sua riga Notion. */
  codeKeys?: string[];
}

export interface CatalogDiff {
  added: CatalogProduct[];
  changed: Array<{ id: string; incoming: CatalogProduct; fields: string[] }>;
  unchanged: number;
  /** Presenti nell'app ma non più nel file: vanno archiviati, mai cancellati. */
  toArchive: ExistingProduct[];
  /** Erano archiviati e ricompaiono nel file. */
  toReactivate: ExistingProduct[];
}

/** Impronta dei campi di catalogo: serve solo a capire se qualcosa è cambiato. */
export function productFingerprint(p: CatalogProduct): string {
  return JSON.stringify([
    p.name, p.searchAliases ?? [], p.manufacturer ?? null, p.categories ?? [], p.ref ?? null, p.supplier ?? null,
    p.notes ?? null, p.unitLabel, p.icon ?? null, p.needPerWeek ?? null, p.needPerMonth ?? null, p.packageInfo ?? null,
    p.codes.map((c) => [c.raw, c.level, c.unitsPerScan, c.verify ?? "ok"]).sort(),
    (p.manualPackages ?? []).map((m) => [m.label, m.units]).sort(),
  ]);
}

function changedFields(prev: string, next: CatalogProduct): string[] {
  const names = ["nome", "alias", "produttore", "categorie", "REF", "fornitore", "note", "unità", "icona", "fabbisogno settimanale", "fabbisogno mensile", "contenuto confezione", "codici", "confezioni manuali"];
  let a: unknown[] = [];
  try { a = JSON.parse(prev) as unknown[]; } catch { return ["tutti"]; }
  const b = JSON.parse(productFingerprint(next)) as unknown[];
  return names.filter((_, i) => JSON.stringify(a[i]) !== JSON.stringify(b[i]));
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function diffCatalog(existing: readonly ExistingProduct[], incoming: CatalogFile): CatalogDiff {
  const byNotion = new Map(existing.map((e) => [e.notionPageId, e]));
  const inFile = new Set(incoming.products.map((p) => p.notionPageId));
  const diff: CatalogDiff = { added: [], changed: [], unchanged: 0, toArchive: [], toReactivate: [] };
  for (const p of incoming.products) {
    const e = byNotion.get(p.notionPageId);
    if (e?.status === "deleted") continue;
    if (!e) {
      const keys = new Set<string>(p.codes.flatMap((c) => keysForCatalogCode(c.raw)));
      const free = existing.filter((x) => isAppOnly(x) && x.status === "active" && !diff.changed.some((c) => c.id === x.id));
      const mine = free.find((x) => x.codeKeys?.some((k) => keys.has(k))) ?? free.find((x) => sameName(x.name, p.name));
      if (mine) diff.changed.push({ id: mine.id, incoming: p, fields: ["unito al materiale aggiunto nell'app"] });
      else diff.added.push(p);
      continue;
    }
    if (e.status === "archived") diff.toReactivate.push(e);
    if (e.fingerprint === productFingerprint(p)) diff.unchanged++;
    else diff.changed.push({ id: e.id, incoming: p, fields: changedFields(e.fingerprint, p) });
  }
  for (const e of existing) if (e.status === "active" && !isAppOnly(e) && !inFile.has(e.notionPageId)) diff.toArchive.push(e);
  return diff;
}

/** Prossimo ID interno immutabile: MED-000001, MED-000002, ... */
export function nextProductId(existingIds: readonly string[]): string {
  let max = 0;
  for (const id of existingIds) { const m = /^MED-(\d{6})$/.exec(id); if (m?.[1]) max = Math.max(max, Number(m[1])); }
  return `MED-${String(max + 1).padStart(6, "0")}`;
}
