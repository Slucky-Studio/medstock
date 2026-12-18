export type MovementType = "INIZIALE" | "CARICO" | "SCARICO" | "RETTIFICA_POS" | "RETTIFICA_NEG";

export interface Movement {
  id: string;
  seq: number;
  productId: string;
  lotId: string;
  type: MovementType;
  /** Intero > 0 in unità di gestione; il segno dipende dal tipo. */
  qty: number;
  at: string;
  correctsMovementId?: string;
}

export interface Lot {
  id: string;
  productId: string;
  lotNumber: string | null;
  /** ISO AAAA-MM-GG oppure null. */
  expiry: string | null;
}

export const INCREASING: ReadonlySet<MovementType> = new Set(["INIZIALE", "CARICO", "RETTIFICA_POS"]);
