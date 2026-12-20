import { useEffect, useState } from "react";
import { lotsById } from "../storage/stockRepo.ts";
import type { LotRow } from "../storage/db.ts";

const fmt = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("it-IT");

/** Lotti già registrati per il prodotto: un tocco compila lotto e scadenza. */
export function LotSuggestions({ productId, lotNumber, expiry, onPick, exclude }: {
  productId: string; lotNumber: string; expiry: string;
  onPick: (lotNumber: string, expiry: string) => void;
  /** Lotto da non proporre (es. quello che si sta modificando). */
  exclude?: string;
}) {
  const [lots, setLots] = useState<LotRow[]>([]);
  useEffect(() => {
    void lotsById().then((m) => setLots([...m.values()]
      .filter((l) => l.productId === productId && l.id !== exclude && (l.lotNumber || l.expiry))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 4)));
  }, [productId, exclude]);
  if (!lots.length) return null;
  return (
    <div className="lot-sugg">
      <span className="muted small">Lotti già usati</span>
      <div className="lot-sugg-list">
        {lots.map((l) => {
          const on = (l.lotNumber ?? "") === lotNumber.trim() && (l.expiry ?? "") === expiry;
          return <button key={l.id} type="button" className={`chip ${on ? "on" : ""}`} onClick={() => onPick(l.lotNumber ?? "", l.expiry ?? "")}>
            {[l.lotNumber, l.expiry && `scade ${fmt(l.expiry)}`].filter(Boolean).join(" · ")}</button>;
        })}
      </div>
    </div>
  );
}
