/** Tipi dei comandi a voce. L'interprete non conosce interfaccia, database o giacenze. */

export interface VoiceProduct {
  id: string;
  name: string;
  /** Altri nomi dal catalogo. */
  aliases: readonly string[];
  /** Soprannomi scelti dall'utente. */
  nicknames: readonly string[];
  /** Unità in cui si conta il prodotto, al plurale (es. "garze", "scatole"). */
  unitLabel: string;
  /** Unità per confezione, solo informativa: non è una conversione confermata. */
  packageInfo: number | null;
  /** Conversioni confermate, le stesse dei moduli di carico e scarico. */
  packs: ReadonlyArray<{ key: string; label: string; units: number }>;
}

export type ProductMatch =
  | { status: "one"; productId: string }
  | { status: "many"; productIds: string[] }
  | { status: "none"; suggestions: string[] };

/** Quantità detta senza dire di cosa ("e tre di garze"): l'unità va chiesta. */
export const UNCLEAR_UNIT = "?";

export type Direction = "carico" | "scarico";

/** Consegna abituale (carico) o kit pronto (scarico) salvato nell'app. */
export interface VoiceKit { id: string; name: string; type: Direction; items: ReadonlyArray<{ productId: string; qty: number }> }

export interface VoiceLine {
  /** Nome come è stato detto, senza quantità e verbo. */
  spoken: string;
  match: ProductMatch;
  /** null se manca. Può essere 0: va corretto dall'utente. */
  count: number | null;
  /** Unità detta (parola), null se non detta. */
  unit: string | null;
  /** null se nella frase non si capisce: va chiesto. */
  direction: Direction | null;
  lotNumber: string | null;
  expiry: string | null;
  /** "scatola da 50": quante unità ha la confezione detta. */
  packUnits: number | null;
  /** "tutte le garze", "ho finito le garze". */
  all: boolean;
  /** "garze scadute": va preso dal lotto scaduto. */
  expiredLot: boolean;
}

export type VoiceResult =
  | { kind: "empty" }
  | { kind: "unknown"; reason: "negation" | "ordered" | "undo" | "delivery" | "kit" | "nothing" }
  | { kind: "movement"; lines: VoiceLine[] }
  | { kind: "stock"; items: Array<{ spoken: string; match: ProductMatch }> }
  /** Quanto è stato usato o caricato in un periodo. */
  | { kind: "usage"; direction: Direction; from: string | null; to: string | null; label: string; items: Array<{ spoken: string; match: ProductMatch }> }
  /** "è arrivata la fornitura…", "ho usato due kit…": tutti i materiali di una consegna o di un kit. */
  | { kind: "kit"; type: Direction; spoken: string; kitIds: string[]; /** false se il nome detto non corrisponde: kitIds contiene tutte le scelte. */ sure: boolean; count: number | null; except: Array<{ spoken: string; match: ProductMatch }> }
  /** "ho contato 12 garze", "in armadio ci sono 12 garze": è un conteggio, non un movimento. */
  | { kind: "recount"; count: number | null; items: Array<{ spoken: string; match: ProductMatch }> }
  /** "cosa devo ordinare?" */
  | { kind: "reorder" }
  /** "per quanto ho le garze?": senza nomi vale per tutti i materiali. */
  | { kind: "autonomy"; items: Array<{ spoken: string; match: ProductMatch }> }
  /** "cosa c'è in armadio?" */
  | { kind: "list" }
  | { kind: "expiry"; from: string | null; to: string | null; label: string; items: Array<{ spoken: string; match: ProductMatch }> };
