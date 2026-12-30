import { requestRefresh } from "./useRefresh.ts";
import { useRefresh } from "./useRefresh.ts";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { getProduct } from "../storage/catalogRepo.ts";
import { listMovements, lotsById, productBalances, resetProduct } from "../storage/stockRepo.ts";
import { getThreshold } from "../storage/settingsRepo.ts";
import type { MovementRow, LotRow } from "../storage/db.ts";
import { isExpired, isExpiringSoon, packContents, productLevel, ringFill } from "../domain/index.ts";
import type { MovementKind } from "./MovementForm.tsx";
import { lotLabel } from "./MovementForm.tsx";
import { Sheet } from "./Sheet.tsx";
import { MovementList } from "./MovementList.tsx";
import { MinStockSheet } from "./MinStockSheet.tsx";
import { AssignLotSheet } from "./AssignLotSheet.tsx";
import { AutonomyCard } from "./Autonomy.tsx";
import { dayText, everyText } from "./Autos.tsx";
import { listAutos, type Auto } from "../storage/autoRepo.ts";
import { CardOrderSheet, cardOrder } from "./CardOrderSheet.tsx";
import { getSettings, saveSettings } from "../storage/settingsRepo.ts";
import { CodesEditor, DetailsSheet, NeedEditor } from "./MaterialExtras.tsx";
import { NicknamesCard } from "./NicknamesCard.tsx";
import { Icon } from "./Icons.tsx";
import { LEVEL_LABEL } from "./useInventory.ts";

type Data = Awaited<ReturnType<typeof getProduct>>;
type Bal = Awaited<ReturnType<typeof productBalances>>;

export function ProductDetail({ id, onMove, onAutos }: { id: string; onMove: (kind: MovementKind) => void; onAutos: () => void }) {
  const [data, setData] = useState<Data | undefined>(undefined);
  const [bal, setBal] = useState<Bal | null>(null);
  const [min, setMin] = useState<number | null>(null);
  const [moves, setMoves] = useState<MovementRow[]>([]);
  const [lots, setLots] = useState<Map<string, LotRow>>(new Map());
  const [sheet, setSheet] = useState(false);
  const [assign, setAssign] = useState<{ lot: LotRow; qty: number } | null>(null);
  const [armed, setArmed] = useState(false);
  const [details, setDetails] = useState(false);
  const [allMoves, setAllMoves] = useState(false);
  const [moving, setMoving] = useState(false);
  const [order, setOrder] = useState(() => cardOrder(undefined));
  const [autos, setAutos] = useState<Auto[]>([]);
  const loadAutos = () => void listAutos().then((l) => setAutos(l.filter((a) => a.items.some((i) => i.productId === id))));
  useEffect(loadAutos, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useRefresh(loadAutos);
  useEffect(() => { void getSettings().then((x) => setOrder(cardOrder(x.cardOrder))); }, [id]);
  const reload = () => {
    void productBalances(id).then(setBal);
    void listMovements(id, 1000).then(setMoves);
    void getThreshold(id).then(setMin);
    void lotsById().then(setLots);
  };
  useEffect(() => { void getProduct(id).then(setData); void lotsById().then(setLots); reload(); }, [id]);
  useRefresh(reload);
  const onReset = async () => {
    if (!armed) { setArmed(true); setTimeout(() => setArmed(false), 3000); return; }
    setArmed(false); await resetProduct(id); reload();
  };
  if (data === undefined || !bal) return <p className="muted">Caricamento…</p>;
  if (data === null) return <p>Prodotto non trovato.</p>;
  const { product: p, codes, packages } = data;
  const total = bal.hasMovements ? bal.total : undefined;
  const level = productLevel(total, min);
  const fill = ringFill(total, min);
  const today = new Date().toISOString().slice(0, 10);
  const activeLots = bal.lots.filter((l) => l.qty > 0);

  const inPack = packContents({ ...p, name: p.catalogName ?? p.name }, packages.map((m) => m.units), codes.map((c) => c.unitsPerScan));
  /** Le card sotto i tasti: l'ordine lo sceglie l'utente ed è lo stesso per tutti i materiali. */
  const cards: Record<string, ReactNode> = {
    autonomia: p.status === "active" && <AutonomyCard productId={id} />,
    lotti: activeLots.length > 0 && (
        <section className="card"><h2>Lotti</h2>
          {activeLots.map(({ lot, qty }, i) => {
            const gone = isExpired(lot.expiry, today), soon = !gone && isExpiringSoon(lot.expiry, today);
            const first = activeLots.findIndex((x) => !isExpired(x.lot.expiry, today));
            const unspecified = !lot.lotNumber && !lot.expiry;
            return <div key={lot.id} className="lot-row">
              <div className="kv"><span>{lotLabel(lot)}</span><span className={`pill ${gone ? "t-red" : soon ? "t-yellow" : "t-azure"}`}>{qty}{i === first && activeLots.length > 1 ? " · prima" : ""}{gone ? " · scaduto" : ""}{soon ? " · in scadenza" : ""}</span></div>
              {p.status === "active" && <button className={`lot-edit ${unspecified ? "strong" : ""}`} onClick={() => setAssign({ lot, qty })}>
                <Icon name={unspecified ? "etichetta" : "correggi"} size={16} />{unspecified ? "Aggiungi lotto e scadenza" : "Cambia lotto o scadenza"}</button>}
            </div>;
          })}
        </section>
      ),
    movimenti: moves.length > 0 && (
        <section className="card"><h2>Ultimi movimenti ({moves.length})</h2><MovementList rows={moves.slice(0, 3)} lots={lots} pageSize={3} />
          {moves.length > 3 && <button style={{ width: "100%", marginTop: 12 }} onClick={() => setAllMoves(true)}>Vedi tutti</button>}
          <button className={`danger ${armed ? "solid" : ""}`} style={{ width: "100%", marginTop: 12 }} onClick={onReset}>{armed ? "Tocca di nuovo per azzerare" : "Azzera"}</button></section>
      ),
    fabbisogno: p.status === "active" && <section className="card"><NeedEditor key={p.id} p={p} onSaved={() => { void getProduct(id).then(setData); requestRefresh(); }} /></section>,
    soprannomi: <NicknamesCard productId={id} productName={p.name} />,
    dettagli: (
      <section className="card"><h2>Dettagli</h2>
        <dl className="facts">
          {p.manufacturer && <><dt>Produttore</dt><dd>{p.manufacturer}</dd></>}
          {p.ref && <><dt>REF</dt><dd><code>{p.ref}</code></dd></>}
          {p.notes && <><dt>Note</dt><dd>{p.notes}</dd></>}
          <dt>Si conta in</dt><dd>{p.unitLabel}</dd>
          <dt>In una confezione</dt><dd>{inPack ?? <span className="muted">{p.notionPageId.startsWith("app:") ? "non indicato" : "non indicato in Notion"}</span>}</dd>
          <dt>ID interno</dt><dd className="muted">{p.id}</dd>
        </dl>
        {p.status === "active" && <button className="list-btn" style={{ marginTop: 12 }} onClick={() => setDetails(true)}><Icon name="matita" size={16} /> Compila i dettagli</button>}
      </section>
    ),
    codici: p.status === "active" && <section className="card"><CodesEditor id={p.id} unitLabel={p.unitLabel} /></section>,
  };

  return (
    <div className="stack">
      <section className={`hero h-${level}`}>
        <div className="row spread"><span className="small">{[p.supplier, p.categories.join(", ")].filter(Boolean).join(" · ")}</span><Icon name={p.icon ?? "scatola"} /></div>
        <h1>{p.name}</h1>
        {total === undefined
          ? <span style={{ fontSize: 18 }}>Non ancora contato</span>
          : <div className="row" style={{ alignItems: "baseline", gap: 8 }}><span className="big" style={{ flex: "none" }}>{total}</span><span style={{ fontSize: 18 }}>{p.unitLabel} nell'armadio</span></div>}
        {inPack && <span className="pack-chip"><Icon name="scatola" size={16} />In una confezione: <b>{inPack}</b></span>}
        {fill !== null && <div className="bar"><div style={{ width: `${Math.round(fill * 100)}%` }} /></div>}
        <div className="row spread small">
          <span>{min !== null ? `Scorta minima ${min} · ${LEVEL_LABEL[level]}` : "Scorta minima non impostata"}</span>
        </div>
        {p.status === "active" && <button className="set-min" onClick={() => setSheet(true)}><Icon name="soglia" size={18} />{min !== null ? "Cambia scorta minima" : "Imposta scorta minima"}</button>}
      </section>
      {p.status === "deleted" && <p className="banner warn">Materiale eliminato: recuperalo da Impostazioni → Materiali.</p>}
      {p.status === "archived" && <p className="banner warn">Prodotto archiviato: non è più nel catalogo Notion.</p>}

      {p.status === "active" && (total === undefined
        ? <button className="go big" onClick={() => onMove("inventario")}><Icon name="pacco" />Inventario iniziale</button>
        : <div className="sq-actions">
            <button className="go" onClick={() => onMove("carico")}><span className="ic"><Icon name="piu" size={22} stroke={2.6} /></span>Carica</button>
            <button className="stop" onClick={() => onMove("scarico")} disabled={total === 0}><span className="ic"><Icon name="meno" size={22} stroke={2.6} /></span>Scarica</button>
            <button className="neutral" onClick={() => onMove("rettifica")}><span className="ic"><Icon name="correggi" size={28} /></span>Correggi<br />giacenza</button>
          </div>)}

      {autos.map((a) => <button key={a.id} className="list-btn" onClick={onAutos}><Icon name="storico" size={16} /> {a.type === "scarico" ? "Scarico" : "Carico"} automatico: {a.type === "scarico" ? "−" : "+"}{a.items.find((i) => i.productId === id)?.qty} {everyText(a.everyWeeks)} · {a.paused ? "in pausa" : dayText(a.nextDate)}</button>)}

      {order.map((c) => <Fragment key={c}>{cards[c]}</Fragment>)}
      <button className="list-btn" onClick={() => setMoving(true)}>≡ Sposta le card</button>
      {moving && <CardOrderSheet order={order} onChange={(o) => { setOrder(o); void saveSettings({ cardOrder: o }); }} onClose={() => setMoving(false)} />}
      {allMoves && <Sheet label="Ultimi movimenti" onClose={() => setAllMoves(false)}>
        <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>Movimenti</h1>
        <MovementList rows={moves} lots={lots} pageSize={30} />
      </Sheet>}
      {details && <DetailsSheet p={p} unitLocked={moves.length > 0} onClose={(ch) => { setDetails(false); if (ch) void getProduct(id).then(setData); }} />}


      {assign && <AssignLotSheet p={p} lot={assign.lot} qty={assign.qty} onClose={(ch) => { setAssign(null); if (ch) reload(); }} />}
      {sheet && <MinStockSheet p={p} current={min} onClose={(ch) => { setSheet(false); if (ch) reload(); }} />}
    </div>
  );
}
