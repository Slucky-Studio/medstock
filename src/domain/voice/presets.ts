/** Frasi pronte: quelle iniziali, più quelle create, modificate, spostate o eliminate dall'utente. */

/** Senza `text` è una frase iniziale: il testo si ricava dall'id (e, per consegna e kit, dai nomi salvati nell'app). */
export interface SavedPreset { id: string; text?: string }
export interface Preset { id: string; text: string }
export interface PresetKit { name: string; type: "carico" | "scarico"; defaultCount: number }

const BASE: ReadonlyArray<readonly [string, string | null]> = [
  ["scarico", "Ho preso due garze"], ["carico", "Sono arrivate 50 garze"], ["consegna", null], ["kit", null],
  ["quante", "Quante garze ho?"], ["consumo", "Quante garze ho usato questo mese?"], ["ordinare", "Cosa devo ordinare?"], ["scadenze", "Cosa scade entro 30 giorni?"],
];
export const PRESET_MAX = 160;

function baseText(id: string, kits: readonly PresetKit[]): string | null {
  if (id === "consegna") {
    const k = kits.find((x) => x.type === "carico");
    return k ? `Mi è arrivata la fornitura ${k.name.replace(/^(?:consegna|fornitura)\s+/i, "")}` : null;
  }
  if (id === "kit") {
    const outs = kits.filter((x) => x.type === "scarico"), named = outs.find((x) => /^kit\b/i.test(x.name));
    return named ? `Ho preparato ${named.defaultCount} ${named.name.toLowerCase()}` : outs[0] ? `Scarica ${outs[0].name}` : null;
  }
  return BASE.find(([b]) => b === id)?.[1] ?? null;
}

export const DEFAULT_PRESETS: readonly SavedPreset[] = BASE.map(([id]) => ({ id }));

/** Frasi da mostrare. `saved` null = mai toccate. Consegna e kit non salvati non compaiono. */
export function resolvePresets(saved: readonly SavedPreset[] | null, kits: readonly PresetKit[]): Preset[] {
  return (saved ?? DEFAULT_PRESETS).flatMap((p) => { const text = p.text ?? baseText(p.id, kits); return text ? [{ id: p.id, text }] : []; });
}

/** Testo ripulito, oppure il motivo per cui non va bene. */
export function checkPreset(text: string, others: readonly Preset[]): { ok: true; text: string } | { ok: false; error: string } {
  const t = text.trim().replace(/\s+/g, " ");
  if (!t) return { ok: false, error: "Scrivi la frase." };
  if (t.length > PRESET_MAX) return { ok: false, error: `La frase è troppo lunga (al massimo ${PRESET_MAX} caratteri).` };
  const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  if (others.some((o) => key(o.text) === key(t))) return { ok: false, error: "Hai già questa frase." };
  return { ok: true, text: t };
}

/** Mette le frasi nell'ordine degli id dati; quelle non elencate (es. nascoste) restano in fondo. */
export function orderPresets(saved: readonly SavedPreset[], ids: readonly string[]): SavedPreset[] {
  const by = new Map(saved.map((p) => [p.id, p])), seen = new Set(ids);
  return [...ids.flatMap((id) => by.get(id) ?? []), ...saved.filter((p) => !seen.has(p.id))];
}
