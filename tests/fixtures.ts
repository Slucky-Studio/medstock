/**
 * Codici SINTETICI per i test: stessa struttura dei codici reali, valori inventati.
 * Per decisione dell'utente nessun codice reale dei suoi prodotti va nel repository pubblico.
 */
import { gs1CheckDigit } from "../src/domain/codes/gtin.ts";

const withCheck = (body: string) => body + gs1CheckDigit(body);

/** EAN-13 inventato (prefisso 200-299 = uso interno GS1, mai assegnato a prodotti reali). */
export const EAN13 = withCheck("200000000001");
/** GTIN-14 dello stesso EAN-13 con zero iniziale. */
export const EAN13_AS_GTIN14 = "0" + EAN13;
/** UPC-A inventato (12 cifre). */
export const UPCA = withCheck("02000000001");
/** EAN-8 inventato. */
export const EAN8 = withCheck("2000001");
/** GTIN-14 con indicatore 3 (es. confezione). */
export const GTIN14_BOX = withCheck("3200000000002");
/** AIC inventato e sue tre forme. */
export const AIC9 = "012345678";
export const AIC_A = "A" + AIC9;
/** Stringa DataMatrix italiana di 16 caratteri: 10 cifre inventate + AIC base 32 (calcolato nei test). */
export const ITALIAN16_PREFIX = "0001234567";
