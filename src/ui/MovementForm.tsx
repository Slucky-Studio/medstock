import { useEffect, useMemo, useState } from "react";
import { getProduct } from "../storage/catalogRepo.ts";
import { findOrCreateLot, productBalances, recordMovement, StockError, type LotBalance } from "../storage/stockRepo.ts";
import { adjustmentFor, groupScans, isContainerUnit, matchLot, packOptions, singularUnit, summarizeQuantity, unitCount, usualDelivery, type PackOption, isExpired } from "../domain/index.ts";
import type { ScanPrefill } from "./ScanFlow.tsx";
import { listKits } from "../storage/kitRepo.ts";
import { LotSuggestions } from "./LotSuggestions.tsx";
import { Icon } from "./Icons.tsx";
import { ExpiryInput } from "./ExpiryInput.tsx";
import { QuantityPicker, emptyQty, toParts, type QtyState } from "./QuantityPicker.tsx";

export type MovementKind = "carico" | "inventario" | "scarico" | "rettifica";

const TITLE: Record<MovementKind, string> = {
  carico: "Carico", inventario: "Inventario iniziale", scarico: "Scarico", rettifica: "Correggi giacenza",
};
const HINT: Record<MovementKind, string> = {
  carico: "materiale entrato nell'armadio", inventario: "quanto c'è adesso nell'armadio",
  scarico: "materiale preso dall'armadio", rettifica: "scrivi quanti ne hai contati davvero",
};

export const lotLabel = (l: { lotNumber: string | null; expiry: string | null }) =>
  !l.lotNumber && !l.expiry ? "Lotto non specificato"
    : [l.lotNumber && `Lotto ${l.lotNumber}`, l.expiry && `${isExpired(l.expiry, new Date().toISOString().slice(0, 10)) ? "scaduto il" : "scade"} ${new Date(`${l.expiry}T00:00:00`).toLocaleDateString("it-IT")}`].filter(Boolean).join(" · ");

type Data = NonNullable<Awaited<ReturnType<typeof getProduct>>>;

export function MovementForm({ productId, kind, onDone, prefill }: { productId: string; kind: MovementKind; onDone: () => void; prefill?: ScanPrefill }) {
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
  /** Quantità che arriva di solito con la consegna (solo nel carico). */
  const [usual, setUsual] = useState<number | null>(null);
  useEffect(() => { if (kind === "carico") void listKits("carico").then((k) => setUsual(usualDelivery(k, productId))); }, [kind, productId]);
  const [lotWarn, setLotWarn] = useState<string | null>(null);
  const [qtyApplied, setQtyApplied] = useState(false);
  const fromScan = !!prefill && prefill.scans.length > 0;

  useEffect(() => {
    if (prefill && (kind === "carico" || kind === "inventario")) { setLotNumber(prefill.lot ?? ""); setExpiry(prefill.expiry ?? ""); }
  }, [prefill, kind]);

  useEffect(() => {
    void getProduct(productId).then((d) => setData(d));
    void productBalances(productId).then((b) => {
      const usable = kind === "rettifica" ? b.lots : b.lots.filter((l) => l.qty > 0);
      setLots(usable);
      const best = (kind === "scarico" ? usable.find((l) => !isExpired(l.lot.expiry, new Date().toISOString().slice(0, 10))) : undefined) ?? usable[0];
      if (best) setLotId(best.lot.id);
      if (prefill && (prefill.lot || prefill.expiry) && (kind === "scarico" || kind === "rettifica")) {
        const m = matchLot(usable.map((l) => ({ ...l.lot })), prefill.lot, prefill.expiry);
        if (m) setLotId(m.id);
        else setLotWarn(`Il lotto letto (${[prefill.lot && `lotto ${prefill.lot}`, prefill.expiry && `scade ${new Date(`${prefill.expiry}T00:00:00`).toLocaleDateString("it-IT")}`].filter(Boolean).join(", ")}) non risulta nell'armadio. Scegli il lotto da cui prendi, oppure correggi la giacenza dalla scheda.`);
      }
    });
  }, [productId, kind]);

  const options: PackOption[] = useMemo(() => (data ? packOptions(data.packages, data.codes) : []), [data]);

  useEffect(() => {
    if (!data || qtyApplied || !prefill?.scans.length) return;
    const g = groupScans(prefill.scans, options.map((o) => o.units));
    const packs: Record<string, number> = {};
    for (const [units, n] of g.packs) { const o = options.find((x) => x.units === units); if (o) packs[o.key] = n; }
    setQty({ loose: g.loose, packs });
    setQtyApplied(true);
  }, [data, options, prefill, qtyApplied]);

  if (!data) return <p className="muted">Caricamento…</p>;
  const p = data.product;
  const parts = toParts(qty, options);
  let summary: ReturnType<typeof summarizeQuantity> | null = null;
  try { if (parts.length) summary = summarizeQuantity(parts, p.unitLabel); } catch { summary = null; }
  /** Lotto da proporre nello scarico: il primo in scadenza tra quelli non scaduti. */
  const bestId = (lots.find((l) => !isExpired(l.lot.expiry, new Date().toISOString().slice(0, 10))) ?? lots[0])?.lot.id;
  const selected = lots.find((l) => l.lot.id === lotId);
  // Prodotti contati a scatola (es. "scatole"): la riga dice "Confezione" e, se Notion lo indica, cosa contiene.
  const contents = (p.catalogName ?? p.name).trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  const loose = options.length === 0 && isContainerUnit(p.unitLabel)
    ? { label: "Confezione", sub: p.packageInfo && p.packageInfo > 1 && contents ? `${p.packageInfo} ${contents}` : `1 ${singularUnit(p.unitLabel)}` }
    : undefined;

  const save = async () => {
    setError(null); setSaving(true);
    try {
      if (kind === "carico" || kind === "inventario") {
        if (!summary) throw new StockError("Indica una quantità.", 0);
        const lot = await findOrCreateLot(p.id, lotNumber, expiry || null);
        await recordMovement({ productId: p.id, lotId: lot.id, type: kind === "carico" ? "CARICO" : "INIZIALE", qty: summary.total,
          source: kind === "carico" ? (fromScan ? "scansione" : "manuale") : "inventario", detail: summary.lines, note: note || undefined });
      } else if (kind === "scarico") {
        if (!summary) throw new StockError("Indica una quantità.", 0);
        if (!selected) throw new StockError("Non c'è giacenza da scaricare: prima fai l'inventario o un carico.", 0);
        await recordMovement({ productId: p.id, lotId: selected.lot.id, type: "SCARICO", qty: summary.total, source: fromScan ? "scansione" : "manuale", detail: summary.lines, note: note || undefined });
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
      <h2>Lotto {kind === "scarico" && <span className="muted small">(proposto il primo in scadenza, non scaduto)</span>}</h2>
      {lots.length === 0 && <p className="muted">Nessun lotto con giacenza.</p>}
      <div className="stack">
        {lots.map(({ lot, qty: q }, i) => (
          <label key={lot.id} className="radio">
            <input type="radio" name="lot" checked={lotId === lot.id} onChange={() => setLotId(lot.id)} />
            <span>{lotLabel(lot)} <span className="muted small">· {q} {p.unitLabel}{lot.id === bestId && kind === "scarico" ? " · consigliato" : ""}</span></span>
          </label>
        ))}
      </div>
      {kind === "scarico" && lots.length > 1 && lotId !== bestId && <p className="nomatch" style={{ marginBottom: 0 }}>Attenzione: c'è un lotto che scade prima.</p>}
    </section>
  );

  const newLotFields = (
    <section className="card">
      <h2>Lotto e scadenza <span className="muted small" style={{ fontWeight: 400 }}>facoltativi</span></h2>
      <div className="duo">
        <label className="field"><span className="lab"><Icon name="calendario" size={16} />Scadenza</span><ExpiryInput value={expiry} onChange={setExpiry} /></label>
        <label className="field"><span className="lab"><Icon name="etichetta" size={16} />Lotto</span><input className="text" placeholder="es. 26D15-T" value={lotNumber} onChange={(e) => setLotNumber(e.target.value)} /></label>
      </div>
      <LotSuggestions productId={productId} lotNumber={lotNumber} expiry={expiry} onPick={(l, e) => { setLotNumber(l); setExpiry(e); }} />
    </section>
  );

  const kcls = kind === "inventario" ? "k-inventario" : `k-${kind}`;
  return (
    <div className={`stack ${kcls}`}>
      <div className="mv-title"><span className="mv-kind">{TITLE[kind]} · {HINT[kind]}</span><h1 style={{ fontSize: 24, fontWeight: 700 }}>{p.name}</h1></div>

      {fromScan && <div className="banner ok">Dati letti dalla scansione: controlla e conferma.</div>}
      {lotWarn && <div className="banner warn">{lotWarn}</div>}

      {(kind === "carico" || kind === "inventario") && <>
        <section className="card"><h2>Quantità</h2><QuantityPicker value={qty} onChange={setQty} options={options} unitLabel={p.unitLabel} loose={loose} />
        {usual !== null && <button className={`usual ${summary?.total === usual ? "on" : ""}`} onClick={() => setQty({ loose: usual, packs: {} })}><span>Quantità abituale</span><span className="small">{unitCount(usual, p.unitLabel)}</span></button>}</section>
        {newLotFields}
      </>}

      {kind === "scarico" && <>
        <section className="card"><h2>Quantità</h2><QuantityPicker value={qty} onChange={setQty} options={options} unitLabel={p.unitLabel} loose={loose} /></section>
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
        <section className="summary">
          <div>{summary.lines.join(" · ")}</div>
          <div className="sum-total">{kind === "scarico" ? "−" : "+"}{unitCount(summary.total, p.unitLabel)}</div>
        </section>
      )}

      {error && <div className="banner err">{error}</div>}
      <button className={`big ${kind === "scarico" ? "confirm-out" : kind === "rettifica" ? "confirm-fix" : "confirm-in"}`} onClick={save} disabled={saving}>{saving ? "Salvataggio…" : `Conferma ${TITLE[kind].toLowerCase()}`}</button>
    </div>
  );
}
