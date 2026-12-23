/** Frasi pronte di Medi. Stanno tra le impostazioni ("meta"), quindi entrano da sole nel backup. */
import { db, newId } from "./db.ts";
import { DEFAULT_PRESETS, checkPreset, orderPresets, resolvePresets, type Preset, type SavedPreset } from "../domain/index.ts";
import { StockError } from "./stockRepo.ts";

const KEY = "presets";
const saved = async (): Promise<SavedPreset[] | null> => { const v = (await db.meta.get(KEY))?.value; return Array.isArray(v) ? (v as SavedPreset[]) : null; };
const kits = async () => (await db.kits.toArray()).map((k) => ({ name: k.name, type: k.type ?? ("scarico" as const), defaultCount: k.defaultCount }));

export async function listPresets(): Promise<Preset[]> { return resolvePresets(await saved(), await kits()); }

async function change(f: (list: SavedPreset[], shown: Preset[]) => SavedPreset[]): Promise<void> {
  await db.transaction("rw", db.meta, db.kits, async () => {
    const list = (await saved()) ?? [...DEFAULT_PRESETS];
    await db.meta.put({ key: KEY, value: f(list, resolvePresets(list, await kits())) });
  });
}

/** Crea (id null, in cima) o modifica una frase. */
export async function savePreset(id: string | null, text: string): Promise<void> {
  await change((list, shown) => {
    const c = checkPreset(text, shown.filter((p) => p.id !== id));
    if (!c.ok) throw new StockError(c.error, 0);
    return id === null ? [{ id: newId(), text: c.text }, ...list] : list.map((p) => (p.id === id ? { id, text: c.text } : p));
  });
}
export const deletePreset = (id: string): Promise<void> => change((list) => list.filter((p) => p.id !== id));
export const reorderPresets = (ids: readonly string[]): Promise<void> => change((list) => orderPresets(list, ids));
/** Rimette le frasi iniziali (solo quando non ne è rimasta nessuna). */
export async function restorePresets(): Promise<void> { await db.meta.delete(KEY); }
