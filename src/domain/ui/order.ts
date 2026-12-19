/** Ordine personalizzato di una lista (es. i filtri): prima le voci salvate, nell'ordine salvato; poi le nuove, nell'ordine di partenza. */
export function applyOrder(items: readonly string[], saved: readonly string[]): string[] {
  const present = new Set(items);
  const head = [...new Set(saved)].filter((s) => present.has(s));
  const inHead = new Set(head);
  return [...head, ...items.filter((i) => !inHead.has(i))];
}

/** Sposta `id` alla posizione `to` (0-based, contata senza l'elemento stesso). */
export function moveItem(list: readonly string[], id: string, to: number): string[] {
  const rest = list.filter((x) => x !== id);
  if (rest.length === list.length) return [...list];
  const i = Math.max(0, Math.min(to, rest.length));
  return [...rest.slice(0, i), id, ...rest.slice(i)];
}
