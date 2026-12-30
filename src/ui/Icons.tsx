/** Icone a tratto (stile semplice, colore = currentColor). */
const P: Record<string, string> = {
  matita: "M4 20l1-4.5L16.500 4a2.100 2.100 0 0 1 3 0l.5.5a2.100 2.100 0 0 1 0 3L8.500 19 4 20zM14.500 6l3.500 3.500",
  pacco: "M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3zM12 12l8-4.5M12 12v9M12 12 4 7.5",
  esci: "M4 13v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6M12 15V3M7 8l5-5 5 5",
  scan: "M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M4 12h16",
  storico: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  back: "M15 18l-6-6 6-6",
  torcia: "M18 6c0 2-2 2-2 4v10a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V10c0-2-2-2-2-4V2h12zM6 6h12M12 12v2",
  foto: "M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM12 9a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
  freccia: "M7 17 17 7M8 7h9v9",
  filtro: "M4 7h9M19 7h1M4 17h1M11 17h9M16 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  cerca: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5",
  correggi: "M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9",
  calendario: "M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4",
  etichetta: "M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9zM7.5 7.5h.01",
  soglia: "M4 19h16M4 15l4-4 4 3 7-7",
  carrello: "M2 3h3l2.500 12h11l2.500-8H6M9 20h.01M18 20h.01",
  giu: "M12 4v16M5 13l7 7 7-7",
  orologio: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3.500 2",
  piu: "M12 5v14M5 12h14",
  meno: "M5 12h14",
  rapido: "M15 5.500 21.500 9v7L15 19.500 8.500 16V9zM15 12.500 21.500 9M15 12.500v7M15 12.500 8.500 9M1.500 9h4M3 12.500h2.500M1.500 16h4",
  automatico: "M21 9.500A9.500 9.500 0 0 0 4 7M4 2.500V7h4.500M3 14.500a9.500 9.500 0 0 0 17 2.500M20 21.500V17h-4.500M8 9h8v6.500H8zM8 11.300h8",
  pausa: "M9 5v14M15 5v14",
  play: "M7 5l12 7-12 7z",
  // tipi di materiale
  sacca: "M8 3h8v3l2 3v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V9l2-3zM6 13h12",
  flacone: "M10 2h4v3l3 3v12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V8l3-3zM7 12h10",
  fiala: "M9 3h6M10 3v4l-2 3v9a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2v-9l-2-3V3M8 13h8",
  ago: "M4 20l6-6M14 4l6 6M9 9l6 6M12 6l6 6-6 6-6-6z",
  siringa: "M18 2l4 4M15 5l4 4M17 7 8 16l-4 1 1-4 9-9M7 13l4 4M2 22l3-3",
  garza: "M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM4 9h16M4 14h16M9 4v16M14 4v16",
  cerotto: "M4.5 14.5l10-10a3.5 3.5 0 0 1 5 5l-10 10a3.5 3.5 0 0 1-5-5zM9 9l6 6M11 11h.01M13 13h.01",
  rotolo: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM20 12h2",
  guanti: "M7 21v-8L5 9a1.5 1.5 0 0 1 2.6-1.5L9 10V4a1.5 1.5 0 0 1 3 0v6V3a1.5 1.5 0 0 1 3 0v7V5a1.5 1.5 0 0 1 3 0v10a6 6 0 0 1-6 6z",
  tappo: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  deflussore: "M9 2h6v6l-3 3-3-3zM12 11v5M12 16c0 3-4 3-4 6M8 22h0",
  rubinetto: "M4 12h16M12 4v8M8 8h8M12 12v8",
  spray: "M9 9h6v12H9zM10 9V6h4v3M14 4h3M17 2v4",
  salvietta: "M4 7l8-4 8 4v10l-8 4-8-4zM8 10l8 0M8 14l6 0",
  stomia: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  scatola: "M3 7h18v13H3zM3 7l3-4h12l3 4M10 11h4",
  pila: "M3 13h8v7H3zM13 13h8v7h-8zM8 4h8v7H8z",
  pilavia: "M3 13h8v7H3zM13 13h8v7h-8zM8 6V4h2M14 4h2v2M16 9v2h-2M10 11H8V9",
};

export const MATERIAL_ICONS = ["sacca", "flacone", "fiala", "ago", "siringa", "garza", "cerotto", "rotolo", "guanti", "tappo", "deflussore", "rubinetto", "spray", "salvietta", "stomia", "scatola"];

export function Icon({ name, size = 24, stroke = 1.8 }: { name: string; size?: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke}
         strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name] ?? P.scatola} />
    </svg>
  );
}
