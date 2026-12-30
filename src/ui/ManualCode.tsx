import { useState } from "react";
import { Sheet } from "./Sheet.tsx";

/** Codice scritto a mano, quando la fotocamera o la foto non lo leggono. */
export function ManualCode({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const [code, setCode] = useState("");
  return (
    <Sheet label="Inserisci il codice" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (code.trim()) onCode(code.trim()); }}>
        <h2 style={{ margin: 0 }}>Inserisci il codice</h2>
        <input className="text" aria-label="Codice" placeholder="Numeri o lettere sotto le barre" autoFocus autoCapitalize="characters" autoCorrect="off" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
        <button className="primary big" type="submit" disabled={!code.trim()}>Conferma</button>
      </form>
    </Sheet>
  );
}
