/** Messaggi tra interfaccia e worker di decodifica. */
export interface DecodeRequest {
  id: number;
  image: ImageData;
  /** true per le foto: ricerca più accurata e lenta. */
  thorough: boolean;
}

export interface DecodedSymbol {
  format: string;
  text: string;
  /** Identificatore di simbologia ISO/IEC 15424 (es. "]d2" = DataMatrix GS1). */
  symbologyIdentifier: string;
  /** Byte grezzi in esadecimale: mostrano anche i separatori GS (1d). */
  bytesHex: string;
}

export type DecodeResponse =
  | { id: number; ok: true; symbols: DecodedSymbol[]; ms: number }
  | { id: number; ok: false; error: string };
