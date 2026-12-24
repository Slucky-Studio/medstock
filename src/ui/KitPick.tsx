import { useEffect, useState } from "react";
import type { KitType } from "../domain/index.ts";
import { listKits } from "../storage/kitRepo.ts";
import type { KitRow } from "../storage/db.ts";
import { Icon } from "./Icons.tsx";
import { useRefresh } from "./useRefresh.ts";

/** Materiali con quantità maggiore di 0. */
export function countLabel(k: KitRow): string {
  const n = k.items.filter((i) => i.qty > 0).length;
  return n === 1 ? "1 materiale" : `${n} materiali`;
}

/** Carica → Consegne e Scarica → Kit pronti: una card per ogni consegna o kit, da toccare per aprirne i materiali. */
export function KitPick({ type, onOpen, onManage }: { type: KitType; onOpen: (id: string) => void; onManage: () => void }) {
  const [kits, setKits] = useState<KitRow[] | null>(null);
  const load = () => { void listKits(type).then(setKits); };
  useEffect(load, [type]); // eslint-disable-line react-hooks/exhaustive-deps
  useRefresh(load);
  const del = type === "carico";
  if (!kits) return <p className="muted">Caricamento…</p>;
  if (!kits.length) return (
    <section className="card stack">
      <h2>{del ? "Nessun carico rapido" : "Nessuno scarico rapido"}</h2>
      <p style={{ margin: 0 }}>{del ? "Un carico rapido è l'elenco dei materiali che ti arrivano insieme." : "Uno scarico rapido è un elenco di materiali che togli sempre insieme."} Creane uno, oppure importa il file.</p>
      <button className="primary big" onClick={onManage}>{del ? "Vai ai carichi rapidi" : "Vai agli scarichi rapidi"}</button>
    </section>
  );
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>{del ? "Cosa è arrivato?" : "Cosa prendi?"}</p>
      {kits.map((k) => (
        <button key={k.id} className="card kit-card" onClick={() => onOpen(k.id)}>
          <span className={`kit-ic ${del ? "in" : "out"}`}><Icon name={del ? "pacco" : "esci"} size={26} /></span>
          <span className="kit-card-t"><b>{k.name}</b><span className="muted small">{countLabel(k)}</span></span>
          <span className="muted">›</span>
        </button>))}
      <button className="list-btn" onClick={onManage}><Icon name="gear" size={18} />{del ? "Aggiungi o modifica i carichi rapidi" : "Aggiungi o modifica gli scarichi rapidi"}</button>
    </div>
  );
}
