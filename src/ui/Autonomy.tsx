import { useEffect, useState } from "react";
import { DEFAULT_WARN_DAYS, autonomyTone, lasts, untilText } from "../domain/index.ts";
import { localToday } from "../storage/kitRepo.ts";
import { getSettings } from "../storage/settingsRepo.ts";
import { useInventory, type InvRow } from "./useInventory.ts";
import { useRefresh } from "./useRefresh.ts";

export function useWarnDays(): number {
  const [days, setDays] = useState(DEFAULT_WARN_DAYS);
  const load = () => { void getSettings().then((s) => setDays(s.warnDays ?? DEFAULT_WARN_DAYS)); };
  useEffect(load, []);
  useRefresh(load);
  return days;
}

/** Card nella scheda del materiale. */
export function AutonomyCard({ productId }: { productId: string }) {
  const row = useInventory()?.find((r) => r.p.id === productId), warn = useWarnDays();
  if (!row) return null;
  const a = row.lasting;
  return (
    <section className="card autonomy">
      <h2>Per quanto sei a posto</h2>
      {a ? <><b className={`big-lasts ${autonomyTone(a.days, warn)}`}>{lasts(a.days)}</b><span className="muted">{a.days < 1 ? "da riordinare subito" : untilText(a.until, localToday())}</span></>
        : <span className="muted">{row.total === undefined ? "Conta prima il materiale." : "Per calcolarlo manca il fabbisogno indicativo."}</span>}
    </section>
  );
}

const SHOWN = 3;
/** Card in Home: i materiali che finiscono prima. */
export function AutonomyHome({ rows, open }: { rows: InvRow[]; open: (id: string) => void }) {
  const warn = useWarnDays();
  const first = rows.flatMap((r) => (r.lasting ? [{ r, a: r.lasting }] : [])).sort((x, y) => x.a.days - y.a.days).slice(0, SHOWN);
  if (!first.length) return null;
  return (
    <section className="card autonomy">
      <h2>Per quanto sei a posto</h2>
      {first.map(({ r, a }) => <button key={r.p.id} className="lasts-row" onClick={() => open(r.p.id)}><span>{r.p.name}</span><b className={autonomyTone(a.days, warn)}>{lasts(a.days)}</b></button>)}
    </section>
  );
}
