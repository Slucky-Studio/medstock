/** Esportazione e ripristino del backup completo. */
import { db, newId } from "./db.ts";
import {
  BACKUP_FORMAT, BACKUP_TABLES, BACKUP_VERSION, backupFileName, stockFromMovements, validateBackup,
  type BackupFile, type BackupTable,
} from "../domain/index.ts";
import type { MovementRow, StockRow } from "./db.ts";

const APP = "MEDSTOCK";

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function deviceId(): Promise<string> {
  const row = await db.meta.get("deviceId");
  if (typeof row?.value === "string") return row.value;
  const id = newId();
  await db.meta.put({ key: "deviceId", value: id });
  return id;
}

export async function markBackupDone(at: string): Promise<void> {
  await db.meta.put({ key: "lastBackupAt", value: at });
}

export async function lastBackupAt(): Promise<string | null> {
  const row = await db.meta.get("lastBackupAt");
  return typeof row?.value === "string" ? row.value : null;
}

/** Crea il file di backup con tutti i dati (non modifica nulla). */
export async function createBackup(): Promise<{ file: File; backup: BackupFile }> {
  const dev = await deviceId();
  const data = {} as Record<BackupTable, unknown[]>;
  await db.transaction("r", [db.products, db.codes, db.manualPackages, db.lots, db.movements, db.stock, db.thresholds, db.kits, db.nicknames, db.meta], async () => {
    for (const t of BACKUP_TABLES) data[t] = await db.table(t).toArray();
  });
  data.meta = (data.meta as Array<{ key: string }>).filter((m) => m.key !== "lastBackupAt");
  const counts = Object.fromEntries(BACKUP_TABLES.map((t) => [t, data[t].length])) as Record<BackupTable, number>;
  const now = new Date();
  const backup: BackupFile = {
    format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now.toISOString(), app: APP,
    schemaVersion: db.verno, deviceId: dev, counts, sha256: await sha256Hex(JSON.stringify(data)), data,
  };
  const file = new File([JSON.stringify(backup)], backupFileName(now), { type: "application/json" });
  return { file, backup };
}

export type ReadResult =
  | { ok: true; backup: BackupFile; warnings: string[] }
  | { ok: false; errors: string[] };

/** Legge e controlla un file di backup, impronta SHA-256 compresa. Non modifica nulla. */
export async function readBackupFile(file: File): Promise<ReadResult> {
  let json: unknown;
  try { json = JSON.parse(await file.text()); } catch { return { ok: false, errors: ["Il file non è un JSON leggibile."] }; }
  // L'impronta va calcolata PRIMA della validazione, che aggiunge le tabelle mancanti dei backup più vecchi.
  const rawData = JSON.stringify((json as { data?: unknown } | null)?.data ?? null);
  const v = validateBackup(json);
  if (!v.ok) return v;
  const sha = await sha256Hex(rawData);
  if (sha !== v.backup.sha256) return { ok: false, errors: ["Il file è stato modificato o è danneggiato (impronta di controllo diversa)."] };
  if (v.backup.schemaVersion > db.verno) return { ok: false, errors: ["Il backup viene da una versione più recente dell'app: aggiorna l'app e riprova."] };
  return v;
}

export async function hasAnyData(): Promise<boolean> {
  return (await db.products.count()) + (await db.movements.count()) > 0;
}

/** Sostituisce TUTTI i dati con quelli del backup, in un'unica transazione. Le giacenze vengono ricalcolate dai movimenti. */
export async function restoreBackup(backup: BackupFile): Promise<void> {
  const movements = backup.data.movements as MovementRow[];
  const stock: StockRow[] = [...stockFromMovements(movements)].map(([k, qty]) => {
    const [productId = "", lotId = ""] = k.split("|"); return { productId, lotId, qty };
  });
  const dev = await db.meta.get("deviceId");
  await db.transaction("rw", [db.products, db.codes, db.manualPackages, db.lots, db.movements, db.stock, db.thresholds, db.kits, db.nicknames, db.meta], async () => {
    for (const t of BACKUP_TABLES) await db.table(t).clear();
    for (const t of BACKUP_TABLES) {
      if (t === "stock") continue;
      const rows = t === "meta" ? (backup.data.meta as Array<{ key: string }>).filter((m) => m.key !== "deviceId") : backup.data[t];
      if (rows.length) await db.table(t).bulkAdd(rows);
    }
    if (stock.length) await db.stock.bulkAdd(stock);
    if (dev) await db.meta.put(dev);
    await db.meta.put({ key: "lastRestore", value: { at: new Date().toISOString(), from: backup.exportedAt } });
  });
}

/** Salva o condivide il file: menu Condividi di iOS se disponibile, altrimenti download. */
export async function saveFile(file: File): Promise<"shared" | "downloaded" | "cancelled"> {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: file.name }); return "shared"; }
    catch (e) { if (e instanceof DOMException && e.name === "AbortError") return "cancelled"; }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "downloaded";
}
