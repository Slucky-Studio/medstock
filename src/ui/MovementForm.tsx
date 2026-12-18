import { useEffect, useMemo, useState } from "react";
import { getProduct } from "../storage/catalogRepo.ts";
import { findOrCreateLot, productBalances, recordMovement, StockError, type LotBalance } from "../storage/stockRepo.ts";
import { adjustmentFor, summarizeQuantity } from "../domain/index.ts";
import { QuantityPicker, emptyQty, toParts, type PackOption, type QtyState } from "./QuantityPicker.tsx";

export type MovementKind = "carico" | "inventario" | "scarico" | "rettifica";

const TITLE: Record<MovementKind, string> = {
  carico: "Carico: materiale entrato nell'armadio", inventario: "Inventario iniziale: quanto c'è adesso",
  scarico: "Scarico: materiale preso dall'armadio", rettifica: "Correggi giacenza: scrivi quanti ne hai contati davvero",
};

export const lotLabel = (l: { lotNumber: string | null; expiry: string | null }) =>
  !l.lotNumber && !l.expiry ? "Lotto non specificato"
    : [l.lotNumber && `Lotto ${l.lotNumber}`, l.expiry && `scade ${new Date(`${l.expiry}T00:00:00`).toLocaleDateString("it-IT")}`].filter(Boolean).join(" · ");

type Data = NonNullable<Awaited<ReturnType<typeof getProduct>>>;

export function MovementForm({ productId, kind, onDone }: { productId: string; kind: MovementKind; onDone: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [lots, setLots] = useState<LotBalance[]>([]);
  const [qty, setQty] = useState<QtyState>(emptyQty);
  const [lotNumber, setLotNumber] = useState("");
  const [expiry, setExpiry] = useState("");
  const [lotId, setLotId] = useState<string>("");
  const [counted, setCounted] = useState<string>("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void getProduct(productId).then((d) => setData(d));
    void productBalances(productId).then((b) => {
      const usable = kind === "rettifica" ? b.lots : b.lots.filter((l) => l.qty > 0);
      setLots(usable);
      if (usable[0]) setLotId(usable[0].lot.id);
    });
  }, [productId, kind]);

  const options: PackOption[] = useMemo(() => {
    if (!data) return [];
    const fromPackages = data.packages.map((m) => ({ key: `m:${m.id}`, label: m.label, units: m.units }));
    const seen = new Set(fromPackages.map((o) => o.units));
    const fromCodes: PackOption[] = [];
    for (const c of data.codes) if (c.unitsPerScan > 1 && !seen.has(c.unitsPerScan)) {
      seen.add(c.unitsPerScan); fromCodes.push({ key: `c:${c.unitsPerScan}`, label: `${c.level} da ${c.unitsPerScan}`, units: c.unitsPerScan });
    }
    return [...fromPackages, ...fromCodes];
  }, [data]);

  if (!data) return <p className="muted">Caricamento…</p>;
  const p = data.product;
  const parts = toParts(qty, options);
  let summary: ReturnType<typeof summarizeQuantity> | null = null;
  try { if (parts.length) summary = summarizeQuantity(parts, p.unitLabel); } catch { summary = null; }
  const selected = lots.find((l) => l.lot.id === lotId);

  const save = async () => {
    setError(null); setSaving(true);
    try {
      if (kind === "carico" || kind === "inventario") {
        if (!summary) throw new StockError("Indica una quantità.", 0);
        const lot = await findOrCreateLot(p.id, lotNumber, expiry || null);
        await recordMovement({ productId: p.id, lotId: lot.id, type: kind === "carico" ? "CARICO" : "INIZIALE", qty: summary.total,
          source: kind === "carico" ? "manuale" : "inventario", detail: summary.lines, note: note || undefined });
      } else if (kind === "scarico") {
        if (!summary) throw new StockError("Indica una quantità.", 0);
        if (!selected) throw new StockError("Non c'è giacenza da scaricare: prima fai l'inventario o un carico.", 0);
        await recordMovement({ productId: p.id, lotId: selected.lot.id, type: "SCARICO", qty: summary.total, source: "manuale", detail: summary.lines, note: note || undefined });
      } else {
        const n = parseInt(counted, 10);
        if (!Number.isFinite(n) || n < 0) throw new StockError("Scrivi quanti ne hai contati (anche 0).", 0);
        let target = selected?.lot;
        let current = selected?.qty ?? 0;
        if (!target) { target = await findOrCreateLot(p.id, lotNumber, expiry || null); current = 0; }
        const adj = adjustmentFor(current, n);
        if (!adj) { setError("Il conteggio coincide con la giacenza: nessuna rettifica necessaria."); setSaving(false); return; }
        await recordMovement({ productId: p.id, lotId: target.id, type: adj.type, qty: adj.qty, source: "rettifica",
          detail: [`Contati ${n}, risultavano ${current}`], note: note || undefined });
      }
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setSaving(false); }
  };

  const lotPicker = (
    <section className="card">
      <h2>Lotto {kind === "scarico" && <span className="muted small">(proposto quello che scade prima)</span>}</h2>
      {lots.length === 0 && <p className="muted">Nessun lotto con giacenza.</p>}
      <div className="stack">
        {lots.map(({ lot, qty: q }, i) => (
          <label key={lot.id} className="radio">
            <input type="radio" name="lot" checked={lotId === lot.id} onChange={() => setLotId(lot.id)} />
            <span>{lotLabel(lot)} <span className="muted small">· {q} {p.unitLabel}{i === 0 && kind === "scarico" ? " · consigliato" : ""}</span></span>
          </label>
        ))}
      </div>
      {kind === "scarico" && lots.length > 1 && lotId !== lots[0]?.lot.id && <p className="nomatch">Attenzione: c'è un lotto che scade prima.</p>}
    </section>
  );

  const newLotFields = (
    <section className="card">
      <h2>Lotto e scadenza <span className="muted small">(facoltativi)</span></h2>
      <div className="stack">
        <input className="text" placeholder="Numero di lotto" value={lotNumber} onChange={(e) => setLotNumber(e.target.value)} />
        <label className="field">Scadenza<input className="text" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></label>
      </div>
    </section>
  );

  return (
    <div className="stack">
      <section className="card">
        <h2 className="title">{p.name}</h2>
        <p className="muted">{TITLE[kind]}</p>
      </section>

      {(kind === "carico" || kind === "inventario") && <>
        <section className="card"><h2>Quantità</h2><QuantityPicker value={qty} onChange={setQty} options={options} unitLabel={p.unitLabel} /></section>
        {newLotFields}
      </>}

      {kind === "scarico" && <>
        <section className="card"><h2>Quantità</h2><QuantityPicker value={qty} onChange={setQty} options={options} unitLabel={p.unitLabel} /></section>
        {lotPicker}
      </>}

      {kind === "rettifica" && <>
        {lots.length > 0 ? lotPicker : newLotFields}
        <section className="card">
          <h2>Quanti ne hai contati {lots.length > 0 && "in questo lotto"}?</h2>
          <input className="text big-num" inputMode="numeric" pattern="[0-9]*" value={counted} placeholder="0" onChange={(e) => setCounted(e.target.value.replace(/\D/g, ""))} />
          {selected && <p className="muted small">Risultano: {selected.qty} {p.unitLabel}</p>}
        </section>
      </>}

      <input className="text" placeholder="Nota (facoltativa)" value={note} onChange={(e) => setNote(e.target.value)} />

      {summary && kind !== "rettifica" && (
        <section className="card summary">
          {summary.lines.map((l, i) => <div key={i}>{l}</div>)}
          <div className="sum-total">{kind === "scarico" ? "−" : "+"}{summary.total} {p.unitLabel}</div>
        </section>
      )}

      {error && <div className="banner warn">{error}</div>}
      <button className="primary big" onClick={save} disabled={saving}>{saving ? "Salvataggio…" : "Conferma"}</button>
    </div>
  );
}
