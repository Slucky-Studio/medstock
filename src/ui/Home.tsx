import { useEffect, useState } from "react";
import { autoNotice } from "../storage/autoRepo.ts";
import { useRefresh } from "./useRefresh.ts";
import type { Screen } from "./App.tsx";
import { flushSync } from "react-dom";
import { MediIcon } from "./MediIcon.tsx";
import { Icon } from "./Icons.tsx";
import { AutonomyHome } from "./Autonomy.tsx";
import { useInventory } from "./useInventory.ts";
import { getSettings } from "../storage/settingsRepo.ts";
import { lastBackupAt, hasAnyData } from "../storage/backupRepo.ts";
import { backupDue, greeting, homeStatus } from "../domain/index.ts";

export function Home({ go }: { go: (s: Screen) => void }) {
  const rows = useInventory();
  const [name, setName] = useState("");
  const [due, setDue] = useState<{ last: string | null } | null>(null);
  useEffect(() => {
    void getSettings().then((s) => setName(s.name.trim()));
    void Promise.all([lastBackupAt(), hasAnyData()]).then(([last, has]) => setDue(backupDue(last, new Date(), 30, has) ? { last } : null));
  }, []);

  const [auto, setAuto] = useState({ pending: 0, done: 0, failed: 0 });
  const loadAuto = () => void autoNotice().then(setAuto);
  useEffect(loadAuto, []);
  useRefresh(loadAuto);

  if (rows === null) return null;
  // Il campo va attivato dentro il tocco, altrimenti iOS non apre la tastiera.
  const openVoice = () => { flushSync(() => go({ name: "medi" })); document.getElementById("voice-text")?.focus(); };
  const count = (lv: string) => rows.filter((r) => r.level === lv).length;
  const c = { riordinare: count("riordinare"), calo: count("calo"), daContare: count("da-contare"), ok: count("ok"), senzaSoglia: count("senza-soglia"),
    scadenza: rows.filter((r) => r.expiring > 0).length, scaduti: rows.filter((r) => r.expired > 0).length };
  const st = homeStatus(c);
  // L'icona dice perché: scaduto, da ordinare, in calo, in scadenza (stesse icone delle pillole).
  const mark = (r: (typeof rows)[number]) => (r.expired > 0 ? "calendario" : r.level === "riordinare" ? "carrello" : r.level === "calo" ? "giu" : r.expiring > 0 ? "orologio" : null);
  // Nei rettangolini lo scaduto è rosso e la scadenza vicina è gialla, anche se la quantità è a posto.
  const shelfLevel = (r: (typeof rows)[number]) => (r.expired > 0 || r.level === "riordinare" ? "riordinare" : r.level === "calo" || r.expiring > 0 ? "calo" : r.level);
  const order: Record<string, number> = { riordinare: 0, calo: 1, ok: 2, "senza-soglia": 3, "da-contare": 4 };
  const shelf = [...rows].sort((a, b) => (order[shelfLevel(a)] ?? 9) - (order[shelfLevel(b)] ?? 9));
  const shelves = [shelf.slice(0, 10), shelf.slice(10, 20), shelf.slice(20, 30)].filter((s) => s.length);

  return (
    <div className="stack home">
      <div className="home-top">
        <span className="hello">{greeting(new Date().getHours())}{name ? <>,<br />{name}</> : ""}</span>
        <span className="home-btns">
        <button className="round-btn" aria-label="Impostazioni" onClick={() => go({ name: "settings" })} style={{ width: 44, height: 44, minHeight: 44, padding: 0, borderRadius: 22 }}><Icon name="gear" size={19} /></button>
        </span>
      </div>

      {rows.length === 0 ? (
        <section className="card"><h2>Benvenuto in MEDSTOCK</h2><p>Per iniziare importa il catalogo dei materiali.</p>
          <button className="primary big" onClick={() => go({ name: "import" })} style={{ width: "100%" }}>Importa catalogo</button></section>
      ) : (
        <section className={`status-card tone-${st.tone}`} aria-label="Stato dell'armadio">
          <div className="status-head">
            <div>
              <h1 className="status-title">{st.title}</h1>
              <div className="status-sub">{st.subtitle}</div>
            </div>
            <span className="status-dot" />
          </div>
          <div className="status-pills">
            {/* L'avviso del backup è una pillola, per non far scorrere la Home. */}
            {auto.pending > 0 && <button className="pill t-yellow tap" onClick={() => go({ name: "autos" })}><Icon name="pacco" size={13} stroke={2.4} />{auto.pending === 1 ? "Carico da confermare" : `${auto.pending} carichi da confermare`}</button>}
            {auto.failed > 0 && <button className="pill t-red tap" onClick={() => go({ name: "autos" })}><Icon name="storico" size={13} stroke={2.4} />Automatico non riuscito</button>}
            {auto.done > 0 && <button className="pill t-grey tap" onClick={() => go({ name: "autos" })}><Icon name="storico" size={13} stroke={2.4} />{auto.done === 1 ? "1 scarico automatico" : `${auto.done} scarichi automatici`}</button>}
            {due && <button className="pill t-yellow tap" onClick={() => go({ name: "settings" })}><i className="sw" />Fai il backup</button>}
            {c.riordinare > 0 && <button className="pill t-red tap" onClick={() => go({ name: "products", filter: "Da ordinare" })}><Icon name="carrello" size={13} stroke={2.4} />{c.riordinare} da ordinare</button>}
            {c.calo > 0 && <button className="pill t-yellow tap" onClick={() => go({ name: "products", filter: "In calo" })}><Icon name="giu" size={13} stroke={2.4} />{c.calo} in calo</button>}
            {c.scaduti > 0 && <button className="pill t-red tap" onClick={() => go({ name: "products", filter: "Scaduti" })}><Icon name="calendario" size={13} stroke={2.4} />{c.scaduti} {c.scaduti === 1 ? "scaduto" : "scaduti"}</button>}
            {c.scadenza > 0 && <button className="pill t-yellow tap" onClick={() => go({ name: "products", filter: "In scadenza" })}><Icon name="orologio" size={13} stroke={2.4} />{c.scadenza} in scadenza</button>}
            {c.daContare > 0 && <button className="pill t-grey tap" onClick={() => go({ name: "products", filter: "Da contare" })}><i className="sw" />{c.daContare} da contare</button>}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {shelves.map((s, i) => <div key={i} className="shelf">{s.map((r) => shelfLevel(r) === "ok" ? <span key={r.p.id} className="lv-ok" />
              : <button key={r.p.id} className="slot" aria-label={r.p.name} onClick={() => go({ name: "product", id: r.p.id, from: { name: "home" } })}><span className={`lv-${shelfLevel(r)}`}>{mark(r) && <Icon name={mark(r)!} size={12} stroke={2.6} />}</span></button>)}</div>)}
          </div>
          <AutonomyHome rows={rows} open={(id) => go({ name: "product", id, from: { name: "home" } })} />
        </section>
      )}

      {rows.length > 0 && <>
        <button className="products-card" onClick={() => go({ name: "products" })}>
          <div className="pc-head"><span>Materiali</span><span className="pc-arrow"><Icon name="freccia" size={18} stroke={2} /></span></div>
          <div className="pc-stats">
            <div><b>{rows.length}</b><span>in tutto</span></div>
            <div><b>{c.riordinare}</b><span>da ordinare</span></div>
            <div><b>{c.scadenza}</b><span>in scadenza</span></div>
            {c.scaduti > 0 && <div><b>{c.scaduti}</b><span>{c.scaduti === 1 ? "scaduto" : "scaduti"}</span></div>}
          </div>
        </button>

        <div className="home-actions">
          <button className="action-sq in" onClick={() => go({ name: "scanflow", mode: "carico" })}>
            <span className="ic"><Icon name="pacco" size={30} /></span><span className="sign" aria-hidden="true">+</span><span className="lbl">Carica</span>
          </button>
          <button className="action-sq out" onClick={() => go({ name: "scanflow", mode: "scarico" })}>
            <span className="ic"><Icon name="esci" size={30} /></span><span className="sign" aria-hidden="true">−</span><span className="lbl">Scarica</span>
          </button>
        </div>
        <div className="home-low">
          <button className="action-sm" onClick={() => go({ name: "scanflow", mode: "cerca" })}><Icon name="scan" /><span>Scansiona</span></button>
          <button className="action-sm" onClick={() => go({ name: "history" })}><Icon name="storico" /><span>Storico</span></button>
        </div>
        <button className="medi-home" aria-label="Medi" onClick={openVoice}><MediIcon size={32} /></button>
      </>}
    </div>
  );
}
