/** Impostazioni dell'app (aspetto, sfondo, nome) e scorte minime. */
import { db, type ThresholdRow } from "./db.ts";

export type Theme = "dark" | "light" | "auto";
export type Background = "nero" | "scaffali" | "puntini" | "quadretti" | "onde" | "pillole";
export interface AppSettings { theme: Theme; background: Background; name: string; /** ordine dei filtri in Prodotti */ chipOrder: string[]; /** scorciatoie tolte */ chipHidden?: string[]; /** scorciatoie aggiunte */ chipExtra?: string[]; /** ordine delle card nelle schede dei materiali */ cardOrder?: string[]; /** sotto questi giorni di autonomia si avvisa */ warnDays?: number; /** colori pieni o trasparenti, in tutta l'app */ cardStyle?: "pieno" | "trasparente" }

export const DEFAULT_SETTINGS: AppSettings = { theme: "dark", background: "scaffali", name: "", chipOrder: [] };

export async function getSettings(): Promise<AppSettings> {
  const row = await db.meta.get("settings");
  return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<AppSettings> | undefined) ?? {}) };
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const next = { ...(await getSettings()), ...patch };
  await db.meta.put({ key: "settings", value: next });
  applySettings(next);
  return next;
}

/** Applica tema e sfondo al documento (classi e attributi letti dal CSS). */
export function applySettings(s: AppSettings): void {
  const dark = s.theme === "dark" || (s.theme === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.dataset.bg = s.background;
  document.documentElement.dataset.cards = s.cardStyle ?? "pieno";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0E0F11" : "#F4F5F2");
  window.dispatchEvent(new CustomEvent("medstock-settings", { detail: s }));
}

export async function initSettings(): Promise<void> {
  const s = await getSettings();
  applySettings(s);
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => void getSettings().then(applySettings));
}

export async function getThresholds(): Promise<Map<string, number>> {
  return new Map((await db.thresholds.toArray()).map((t) => [t.productId, t.min]));
}

export async function getThreshold(productId: string): Promise<number | null> {
  return (await db.thresholds.get(productId))?.min ?? null;
}

/** Imposta (min ≥ 1) o toglie (null) la scorta minima di un prodotto. */
export async function setThreshold(productId: string, min: number | null): Promise<void> {
  if (min === null) { await db.thresholds.delete(productId); return; }
  if (!Number.isSafeInteger(min) || min < 1) throw new RangeError("La scorta minima deve essere un intero ≥ 1");
  const row: ThresholdRow = { productId, min, updatedAt: new Date().toISOString() };
  await db.thresholds.put(row);
}
