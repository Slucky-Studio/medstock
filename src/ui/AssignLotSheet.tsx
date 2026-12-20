import { useState } from "react";
import { assignLot, StockError } from "../storage/stockRepo.ts";
import type { LotRow, ProductRow } from "../storage/db.ts";
import { lotLabel } from "./MovementForm.tsx";
import { Icon } from "./Icons.tsx";
import { LotSuggestions } from "./LotSuggestions.tsx";

/** Pannello dal basso: assegna (o cambia) lotto e scadenza a una parte dei pezzi di un lotto. */
export function AssignLotSheet({ p, lot, qty, onClose }: { p: ProductRow; lot: LotRow; qty: number; onClose: (changed: boolean) => void }) {
  const [n, setN] = useState(qty);
  const [lotNumber, setLotNumber] = useState(lot.lotNumber ?? "");
  const [expiry, setExpiry] = useState(lot.expiry ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setErr(null); setSaving(true);
    try { await assignLot(p.id, lot.id, n, lotNumber, expiry); onClose(true); }
    catch (e) { setErr(e instanceof StockError ? e.message : String(e)); setSaving(false); }
  };

  return (
    <div className="sheet-veil" onClick={(e) => { if (e.target === e.currentTarget) onClose(false); }}>
      <div className="sheet" role="dialog" aria-label="Lotto e scadenza">
        <span className="grab" />
        <div><h1 style={{ fontSize: 24, fontWeight: 700 }}>{lot.lotNumber || lot.expiry ? "Cambia lotto e scadenza" : "Aggiungi lotto e scadenza"}</h1>
          <span className="muted small">{p.name} · ora: {lotLabel(lot)}</span></div>

        <div className="duo">
          <label className="field"><span className="lab"><Icon name="calendario" size={16} />Scadenza</span>
            <span className="date-wrap"><input className={`text${expiry ? "" : " empty"}`} type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />{!expiry && <span className="date-ph" aria-hidden="true">es. 31/12/2027</span>}</span></label>
          <label className="field"><span className="lab"><Icon name="etichetta" size={16} />Lotto</span>
            <input className="text" placeholder="es. 26D15-T" value={lotNumber} onChange={(e) => setLotNumber(e.target.value)} autoCapitalize="characters" /></label>
        </div>
        <LotSuggestions productId={p.id} lotNumber={lotNumber} expiry={expiry} exclude={lot.id} onPick={(l, e) => { setLotNumber(l); setExpiry(e); }} />

        <div><span className="small">Quanti pezzi riguarda (su {qty})</span>
          <div className="big-stepper">
            <button aria-label="meno" onClick={() => setN(Math.max(1, n - 1))}>−</button>
            <div className="val"><b>{n}</b><span className="muted small">{p.unitLabel}</span></div>
            <button className="plus" aria-label="più" onClick={() => setN(Math.min(qty, n + 1))}>+</button>
          </div>
        </div>

        <p className="muted small" style={{ margin: 0 }}>Il carico già fatto non cambia: nello storico compare una correzione "Lotto assegnato" e la giacenza totale resta uguale.</p>
        {err && <div className="banner warn">{err}</div>}
        <button className="primary big" disabled={saving || (!lotNumber.trim() && !expiry)} onClick={() => void save()}>Salva</button>
      </div>
    </div>
  );
}
