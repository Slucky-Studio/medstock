/**
 * Formato del backup completo (JSON aperto e documentato) e sua validazione.
 * Il backup contiene TUTTI i dati dell'app: catalogo, codici, confezioni, lotti, movimenti, giacenze, impostazioni.
 */
import { signedQty } from "../stock/stock.ts";
import type { Movement } from "../stock/types.ts";

export const BACKUP_FORMAT = "medstock-backup";
export const BACKUP_VERSION = 1;
export const BACKUP_TABLES = ["products", "codes", "manualPackages", "lots", "movements", "stock", "thresholds", "kits", "nicknames", "meta"] as const;
/** Tabelle aggiunte dopo la prima versione: assenti nei backup più vecchi, valgono come vuote. */
const OPTIONAL_TABLES = new Set<string>(["thresholds", "kits", "nicknames"]);
export type BackupTable = (typeof BACKUP_TABLES)[number];

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  app: string;
  schemaVersion: number;
  deviceId: string;
  counts: Record<BackupTable, number>;
  /** SHA-256 esadecimale di JSON.stringify(data). */
  sha256: string;
  data: Record<BackupTable, unknown[]>;
}

export type BackupCheck =
  | { ok: true; backup: BackupFile; warnings: string[] }
  | { ok: false; errors: string[] };

/** Controlli di struttura e coerenza. L'impronta SHA-256 si verifica a parte (serve crypto, asincrono). */
export function validateBackup(input: unknown): BackupCheck {
  const b = input as Partial<BackupFile> | null;
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!b || typeof b !== "object") return { ok: false, errors: ["Il file non contiene un oggetto JSON."] };
  if (b.format !== BACKUP_FORMAT) errors.push("Non è un backup di MEDSTOCK.");
  if (b.version !== BACKUP_VERSION) errors.push(`Versione del backup non supportata: ${String(b.version)}.`);
  if (!b.data || typeof b.data !== "object") errors.push("Dati mancanti.");
  if (typeof b.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(b.sha256)) errors.push("Impronta di controllo mancante.");
  if (errors.length) return { ok: false, errors };
  const data = b.data as Record<string, unknown>;
  const counts = (b.counts ?? {}) as Record<string, number>;
  for (const t of OPTIONAL_TABLES) if (!Array.isArray(data[t])) { data[t] = []; counts[t] = 0; }
  for (const t of BACKUP_TABLES) {
    if (!Array.isArray(data[t])) { errors.push(`Tabella mancante: ${t}.`); continue; }
    if (counts[t] !== (data[t] as unknown[]).length) errors.push(`Il numero di righe di ${t} non corrisponde.`);
  }
  if (errors.length) return { ok: false, errors };

  const products = data.products as Array<{ id?: unknown }>;
  const ids = new Set(products.map((p) => p.id));
  if (products.some((p) => typeof p.id !== "string")) errors.push("Prodotti senza ID.");
  const movements = data.movements as Movement[];
  const seqs = new Set<number>();
  for (const m of movements) {
    if (!ids.has(m.productId)) errors.push(`Movimento ${m.id}: prodotto inesistente.`);
    if (!Number.isSafeInteger(m.qty) || m.qty <= 0) errors.push(`Movimento ${m.id}: quantità non valida.`);
    if (seqs.has(m.seq)) errors.push(`Movimento ${m.id}: numero progressivo duplicato.`);
    seqs.add(m.seq);
  }
  // La giacenza salvata deve coincidere con quella ricostruita dai movimenti.
  const rebuilt = stockFromMovements(movements);
  const saved = new Map((data.stock as Array<{ productId: string; lotId: string; qty: number }>).map((s) => [`${s.productId}|${s.lotId}`, s.qty]));
  let diffs = 0;
  for (const [k, q] of rebuilt) if ((saved.get(k) ?? 0) !== q) diffs++;
  for (const [k, q] of saved) if (!rebuilt.has(k) && q !== 0) diffs++;
  if (diffs) warnings.push(`${diffs} giacenze non coincidono con i movimenti: verranno ricalcolate dai movimenti.`);
  const negative = [...rebuilt.values()].filter((q) => q < 0).length;
  if (negative) warnings.push(`${negative} lotti risultano negativi.`);
  return errors.length ? { ok: false, errors: errors.slice(0, 30) } : { ok: true, backup: b as BackupFile, warnings };
}

export function stockFromMovements(movements: readonly Movement[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of movements) { const k = `${m.productId}|${m.lotId}`; out.set(k, (out.get(k) ?? 0) + signedQty(m)); }
  return out;
}

/** Nome file del backup, es. medstock-backup-2026-12-19-0845.json */
export function backupFileName(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `medstock-backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;
}

/** true se è il momento di ricordare il backup (mai fatto, oppure più vecchio di `days`). */
export function backupDue(lastBackupAt: string | null, now: Date, days = 30, hasData = true): boolean {
  if (!hasData) return false;
  if (!lastBackupAt) return true;
  return now.getTime() - new Date(lastBackupAt).getTime() > days * 86_400_000;
}
