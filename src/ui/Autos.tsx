import { useEffect, useState } from "react";
import { addDays, singularUnit, unitCount, type KitItem } from "../domain/index.ts";
import { confirmEvent, deleteAuto, listAutos, listEvents, markSeen, pauseAuto, runAutos, saveAuto, skipEvent, undoEvent, type Auto, type AutoEvent } from "../storage/autoRepo.ts";
import { listProducts } from "../storage/catalogRepo.ts";
import { localToday } from "../storage/kitRepo.ts";
import type { ProductRow } from "../storage/db.ts";
import { Icon } from "./Icons.tsx";
import { QtyInput } from "./QtyInput.tsx";
import { Sheet } from "./Sheet.tsx";
import { requestRefresh } from "./useRefresh.ts";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const date = (iso: string) => new Date(`${iso}T00:00:00`);
export const dayText = (iso: string) => date(iso).toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short" });
export const everyText = (n: number) => (n === 1 ? "ogni settimana" : `ogni ${n} settimane`);

/** Senza filtri mostra tutto; dalle Impostazioni un solo tipo, dalla scheda un solo materiale. */
export function Autos({ type, productId }: { type?: "carico" | "scarico"; productId?: string }) {
  const [autos, setAutos] = useState<Auto[]>([]);
  const [events, setEvents] = useState<AutoEvent[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [edit, setEdit] = useState<Partial<Auto> | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    const [a, e, p] = await Promise.all([listAutos(), listEvents(), listProducts(true)]);
    const shown = (x: { type: string; items: KitItem[] }) => (!type || x.type === type) && (!productId || x.items.some((i) => i.productId === productId));
    setAutos(a.filter(shown)); setEvents(e.filter(shown)); setProducts(p);
  };
  useEffect(() => { void load().then(markSeen); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const act = (job: Promise<unknown>) => { setErr(null); void job.then(async () => { await load(); requestRefresh(); }, (e: unknown) => setErr(errText(e))); };
  const byId = new Map(products.map((p) => [p.id, p]));
  const nameOf = (id: string) => byId.get(id)?.name ?? "Materiale non trovato";
  const line = (i: KitItem) => `${nameOf(i.productId)} · ${unitCount(i.qty, byId.get(i.productId)?.unitLabel ?? "")}`;
  const pend = events.filter((e) => e.status === "pending"), past = events.filter((e) => e.status !== "pending").slice(0, 20);
  const STATUS = { done: "", failed: "non fatto", skipped: "saltato", undone: "annullato", pending: "" } as const;

  return (
    <div className="stack">
      {err && <div className="banner warn">{err}</div>}
      {pend.map((e) => <Pending key={e.id} e={e} byId={byId} onConfirm={(items) => act(confirmEvent(e.id, items))} onSkip={() => act(skipEvent(e.id))} />)}

      {!autos.length && <p className="muted" style={{ margin: 0 }}>{productId ? "Nessun automatismo per questo materiale." : "Ancora nessuno."} Quello che è dovuto viene registrato quando apri l'app.</p>}
      {type && <p className="muted" style={{ margin: 0 }}>{type === "carico" ? "Un carico automatico ti ricorda una consegna che arriva a intervalli regolari: nel giorno scelto controlli le quantità e confermi." : "Uno scarico automatico toglie da solo, ogni tot settimane, il materiale che usi con regolarità. Puoi metterlo in pausa, modificarlo o annullarlo."}</p>}
      {autos.map((a) => (
        <section key={a.id} className={`card k-${a.type}`}>
          <h2>{a.type === "scarico" ? "Scarico" : "Carico"} {everyText(a.everyWeeks)}</h2>
          {a.items.map((i) => <div key={i.productId} className="kv"><span>{nameOf(i.productId)}</span><b className={a.type === "scarico" ? "qty-minus" : "qty-plus"}>{a.type === "scarico" ? "−" : "+"}{i.qty}</b></div>)}
          <p className="muted small">{a.paused ? "In pausa" : `Prossimo: ${dayText(a.nextDate)}`}</p>
          <div className="stack" style={{ gap: 8 }}>
            <button className="list-btn" onClick={() => act(pauseAuto(a, !a.paused).then(runAutos))}><Icon name={a.paused ? "play" : "pausa"} size={16} /> {a.paused ? "Riprendi" : "Metti in pausa"}</button>
            <button className="list-btn primary" onClick={() => setEdit(a)}><Icon name="matita" size={16} /> Modifica</button>
            <button className="danger" onClick={() => { if (confirm("Eliminare questo automatismo? I movimenti già fatti restano.")) act(deleteAuto(a.id)); }}>Elimina</button>
          </div>
        </section>
      ))}
      {(["carico", "scarico"] as const).filter((t) => !type || t === type).map((t) => (
        <button key={t} className="list-btn primary" onClick={() => setEdit({ type: t, items: productId ? [{ productId, qty: 1 }] : undefined })}>+ {t === "scarico" ? "Scarico" : "Carico"} automatico</button>
      ))}

      {past.length > 0 && <section className="card">
        <h2>Cosa è successo</h2>
        {past.map((e) => (
          <div key={e.id} className="stack" style={{ gap: 4, padding: "8px 0" }}>
            <b style={{ fontWeight: 500 }}>{dayText(e.date)} · {e.type === "scarico" ? "scarico" : "carico"}{STATUS[e.status] ? ` · ${STATUS[e.status]}` : ""}</b>
            {e.items.map((i) => <span key={i.productId} className="small">{line(i)}</span>)}
            {e.missing.length > 0 && <span className="small">Non tolto, non bastava: {e.missing.join(", ")}</span>}
            {e.status === "done" && <button className="list-btn" onClick={() => act(undoEvent(e))}>Annulla</button>}
          </div>
        ))}
      </section>}

      {edit && <AutoForm auto={edit} products={products.filter((p) => p.status === "active")} onClose={() => setEdit(null)}
        onSave={(a) => { setEdit(null); act(saveAuto(a).then(runAutos)); }} />}
    </div>
  );
}

/** Carico in attesa: si correggono le quantità arrivate davvero. */
function Pending({ e, byId, onConfirm, onSkip }: { e: AutoEvent; byId: Map<string, ProductRow>; onConfirm: (items: KitItem[]) => void; onSkip: () => void }) {
  const [items, setItems] = useState(e.items);
  const set = (id: string, qty: number) => setItems((l) => l.map((i) => (i.productId === id ? { ...i, qty: Math.max(0, qty) } : i)));
  return (
    <section className="card k-carico">
      <h2>Carico del {dayText(e.date)}: è arrivato?</h2>
      {items.map((i) => {
        const p = byId.get(i.productId), name = p?.name ?? "Materiale";
        return (
          <div key={i.productId} className={`kit-line wide ${i.qty === 0 ? "off" : ""}`}>
            <div className="kit-name"><span>{name}</span><span className="muted small">{i.qty === 1 ? singularUnit(p?.unitLabel ?? "") : p?.unitLabel}</span></div>
            <button className="kit-b" aria-label={`Meno ${name}`} disabled={i.qty <= 0} onClick={() => set(i.productId, i.qty - 1)}>−</button>
            <QtyInput value={i.qty} onChange={(n) => set(i.productId, n)} label={`Quantità ${name}`} />
            <button className="kit-b" aria-label={`Più ${name}`} onClick={() => set(i.productId, i.qty + 1)}>+</button>
          </div>
        );
      })}
      <div className="stack" style={{ gap: 8, marginTop: 10 }}>
        <button className="confirm-in big" disabled={!items.some((i) => i.qty > 0)} onClick={() => onConfirm(items)}>Conferma carico</button>
        <button className="list-btn" onClick={onSkip}>Non è arrivato</button>
      </div>
    </section>
  );
}

function AutoForm({ auto, products, onSave, onClose }: {
  auto: Partial<Auto>; products: ProductRow[];
  onSave: (a: Omit<Auto, "id"> & { id?: string }) => void; onClose: () => void;
}) {
  const type = auto.type ?? "scarico", today = localToday();
  const [items, setItems] = useState<KitItem[]>(auto.items?.length ? auto.items : [{ productId: "", qty: 1 }]);
  const [weeks, setWeeks] = useState(auto.everyWeeks ?? 1);
  const [first, setFirst] = useState(auto.nextDate && auto.nextDate >= today ? auto.nextDate : addDays(today, 1));
  const set = (n: number, x: Partial<KitItem>) => setItems((l) => l.map((i, k) => (k === n ? { ...i, ...x } : i)));
  const weekday = first ? date(first).toLocaleDateString("it-IT", { weekday: "long" }) : "";
  const stepper = (value: number, onChange: (n: number) => void, label: string) => (
    <div className="big-stepper">
      <button onClick={() => onChange(Math.max(1, value - 1))} aria-label="Meno">−</button>
      <div className="val"><QtyInput value={value} onChange={onChange} label={label} /></div>
      <button className="plus" onClick={() => onChange(value + 1)} aria-label="Più">+</button>
    </div>
  );
  return (
    <Sheet label={type === "scarico" ? "Scarico automatico" : "Carico automatico"} onClose={onClose}>
      <div className="stack">
        <h2 style={{ margin: 0 }}>{type === "scarico" ? "Scarico automatico" : "Carico automatico"}</h2>
        {items.map((i, n) => (
          <div key={n} className="stack" style={{ gap: 8 }}>
            <select className="text" aria-label="Materiale" value={i.productId} onChange={(e) => set(n, { productId: e.target.value })}>
              <option value="">Scegli il materiale…</option>
              {products.filter((p) => p.id === i.productId || !items.some((x) => x.productId === p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            {stepper(i.qty, (qty) => set(n, { qty }), "Quantità")}
            {items.length > 1 && <button className="link" onClick={() => setItems((l) => l.filter((_, k) => k !== n))}>Togli questo materiale</button>}
          </div>
        ))}
        <button className="list-btn" onClick={() => setItems((l) => [...l, { productId: "", qty: 1 }])}>+ Aggiungi materiale</button>
        <span className="muted small">Ogni quante settimane</span>
        {stepper(weeks, setWeeks, "Settimane")}
        <label className="field"><span className="lab"><Icon name="calendario" size={16} />Prima volta</span><input className="text" type="date" min={today} value={first} onChange={(e) => setFirst(e.target.value)} /></label>
        {first && <span className="muted small">Poi {everyText(weeks)}, di {weekday}.{first <= today ? " La prima parte subito." : ""}</span>}
        <button className="primary big" disabled={!first || first < today || !items.some((i) => i.productId && i.qty > 0)}
          onClick={() => onSave({ id: auto.id, type, items, everyWeeks: weeks, nextDate: first, paused: auto.paused ?? false })}>Salva</button>
      </div>
    </Sheet>
  );
}
