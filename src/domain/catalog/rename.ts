import { fold } from "./search.ts";

export const NAME_MAX = 60;
/** Nome scelto dall'utente, ripulito; oppure il motivo per cui non va bene. `others`: nomi degli altri materiali. */
export function checkName(text: string, others: readonly string[]): { ok: true; name: string } | { ok: false; error: string } {
  const name = text.trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, error: "Scrivi un nome." };
  if (!/\p{L}/u.test(name)) return { ok: false, error: "Il nome deve contenere almeno una lettera." };
  if (name.length > NAME_MAX) return { ok: false, error: `Il nome è troppo lungo (al massimo ${NAME_MAX} caratteri).` };
  if (others.some((o) => fold(o).trim() === fold(name))) return { ok: false, error: "C'è già un materiale con questo nome." };
  return { ok: true, name };
}
