import { QtyInput } from "./QtyInput.tsx";
import { DEFAULT_WARN_DAYS } from "../domain/index.ts";
import { useRefresh } from "./useRefresh.ts";
import { useEffect, useState } from "react";
import { Icon } from "./Icons.tsx";
import type { Screen } from "./App.tsx";
import { createBackup, hasAnyData, lastBackupAt, markBackupDone, readBackupFile, restoreBackup, saveFile, type ReadResult } from "../storage/backupRepo.ts";
import { rebuildStock } from "../storage/stockRepo.ts";
import { getSettings, saveSettings, getThresholds, type AppSettings, type Background } from "../storage/settingsRepo.ts";
import { listProducts } from "../storage/catalogRepo.ts";
import { BgArt } from "./Background.tsx";

const BGS: Array<[Background, string]> = [["nero", "Tinta unita"], ["scaffali", "Scaffali"], ["puntini", "Puntini"], ["quadretti", "Quadretti"], ["onde", "Onde"], ["pillole", "Pillole"]];

type Restore = { step: "idle" } | { step: "checked"; res: ReadResult; hasData: boolean } | { step: "working" } | { step: "done" };

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("it-IT") : "mai");

export function Settings({ go }: { go: (s: Screen) => void }) {
  const [last, setLast] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [restore, setRestore] = useState<Restore>({ step: "idle" });
  const [st, setSt] = useState<AppSettings | null>(null);
  const [mins, setMins] = useState<{ set: number; all: number } | null>(null);
  const refresh = () => void lastBackupAt().then(setLast);
  useEffect(() => {
    refresh();
    void getSettings().then(setSt);
    void Promise.all([getThresholds(), listProducts()]).then(([t, p]) => setMins({ set: p.filter((x) => t.has(x.id)).length, all: p.length }));
  }, []);
  useRefresh(() => void Promise.all([getThresholds(), listProducts()]).then(([t, p]) => setMins({ set: p.filter((x) => t.has(x.id)).length, all: p.length })));
  const upd = async (patch: Partial<AppSettings>) => setSt(await saveSettings(patch));

  const doBackup = async () => {
    setBusy(true); setMsg(null);
    try {
      const { file, backup } = await createBackup();
      const r = await saveFile(file);
      if (r !== "cancelled") await markBackupDone(backup.exportedAt);
      setMsg(r === "cancelled" ? "Backup annullato: nessun file salvato." :
        `Backup creato: ${backup.counts.products} prodotti, ${backup.counts.movements} movimenti. Salvalo in File o iCloud Drive.`);
      refresh();
    } catch (e) { setMsg(`Backup non riuscito: ${e instanceof Error ? e.message : String(e)}`); }
    finally { setBusy(false); }
  };

  const onRestoreFile = async (file: File | undefined) => {
    if (!file) return;
    setRestore({ step: "checked", res: await readBackupFile(file), hasData: await hasAnyData() });
  };

  const confirmRestore = async () => {
    if (restore.step !== "checked" || !restore.res.ok) return;
    const backup = restore.res.backup;
    const hadData = restore.hasData;
    setRestore({ step: "working" });
    try {
      if (hadData) {
        // Copia di sicurezza dei dati attuali prima di sostituirli.
        const safety = await createBackup();
        await saveFile(new File([safety.file], safety.file.name.replace("medstock-backup-", "medstock-backup-prima-del-ripristino-"), { type: "application/json" }));
      }
      await restoreBackup(backup);
      setRestore({ step: "done" });
    } catch (e) {
      setRestore({ step: "idle" });
      setMsg(`Ripristino non riuscito, i dati non sono stati toccati: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const recompute = async () => { const d = await rebuildStock(); setMsg(d ? `Giacenze ricalcolate: corrette ${d} differenze.` : "Giacenze controllate: tutto coincide con lo storico."); };

  return (
    <div className="stack">
      {st && <section className="card">
        <h2>Aspetto</h2>
        <div className="seg" role="radiogroup" aria-label="Tema">
          {([["dark", "Scuro"], ["light", "Chiaro"], ["auto", "Automatico"]] as const).map(([v, l]) =>
            <button key={v} role="radio" aria-checked={st.theme === v} className={st.theme === v ? "on" : ""} onClick={() => void upd({ theme: v })}>{l}</button>)}
        </div>
        <p className="muted small">Automatico segue l'impostazione dell'iPhone. "Tinta unita" è nero nel tema scuro e bianco nel tema chiaro.</p>
        <h2 style={{ marginTop: 14 }}>Sfondo</h2>
        <div className="thumbs">
          {BGS.map(([v, l]) => (
            <button key={v} className={`thumb ${st.background === v ? "on" : ""}`} onClick={() => void upd({ background: v })} aria-pressed={st.background === v}>
              <span className="pv" style={{ background: "var(--bg)" }}><PreviewBg bg={v} /></span>{l}
            </button>))}
        </div>
        <h2 style={{ marginTop: 14 }}>Stile delle card</h2>
        <div className="seg" role="radiogroup" aria-label="Stile delle card">
          {([["pieno", "Pieno"], ["trasparente", "Trasparente"]] as const).map(([v, l]) =>
            <button key={v} role="radio" aria-checked={(st.cardStyle ?? "pieno") === v} className={(st.cardStyle ?? "pieno") === v ? "on" : ""} onClick={() => void upd({ cardStyle: v })}>{l}</button>)}
        </div>
        <h2 style={{ marginTop: 14 }}>Il tuo nome</h2>
        <input className="text" placeholder="per il saluto in Home" defaultValue={st.name} onBlur={(e) => void upd({ name: e.target.value.trim() })} />
      </section>}

      <div className="set-grid">
        {([["azure", "scatola", "Materiali", { name: "names" }], ["yellow", "soglia", "Scorte minime", { name: "minstock" }],
          ["green", "piu", "Carichi", { name: "movehub", type: "carico" }], ["red", "meno", "Scarichi", { name: "movehub", type: "scarico" }]] as const).map(([color, icon, label, to]) => (
          <button key={label} className={`set-btn ${color}`} onClick={() => go(to)}>
            <Icon name={icon} size={28} stroke={icon === "piu" || icon === "meno" ? 2.2 : 1.8} />
            <span className="lbl">{label}{label === "Scorte minime" && mins && <small>{mins.set} su {mins.all}</small>}</span>
          </button>
        ))}
      </div>

      {st && <section className="card">
        <h2>Avviso di autonomia</h2>
        <p className="muted small">«Per quanto sei a posto» diventa rosso quando restano meno di questi giorni, giallo fino al doppio.</p>
        <div className="voice-qty"><button className="kit-b" aria-label="Un giorno in meno" disabled={(st.warnDays ?? DEFAULT_WARN_DAYS) <= 1} onClick={() => void saveSettings({ warnDays: (st.warnDays ?? DEFAULT_WARN_DAYS) - 1 }).then(setSt)}>−</button>
          <QtyInput label="Giorni di avviso" max={365} value={st.warnDays ?? DEFAULT_WARN_DAYS} onChange={(n) => { if (n > 0) void saveSettings({ warnDays: n }).then(setSt); }} />
          <button className="kit-b" aria-label="Un giorno in più" onClick={() => void saveSettings({ warnDays: (st.warnDays ?? DEFAULT_WARN_DAYS) + 1 }).then(setSt)}>+</button><span className="muted">giorni</span></div>
      </section>}
      <section className="card">
        <h2>Backup</h2>
        <p>Ultimo backup: <b>{fmt(last)}</b></p>
        <p className="muted small">Il backup è un file con tutti i dati: catalogo, giacenze, lotti e storico. Tienine una copia in File o iCloud Drive. Se elimini l'icona di MEDSTOCK dalla schermata Home, i dati sull'iPhone vengono cancellati: il backup è l'unico modo per recuperarli.</p>
        <button className="primary big" style={{ width: "100%" }} onClick={doBackup} disabled={busy}>{busy ? "Preparazione…" : "Fai un backup ora"}</button>
        {msg && <p className="small">{msg}</p>}
      </section>

      <section className="card">
        <h2>Ripristina da backup</h2>
        {restore.step === "idle" && <>
          <p className="muted small">Sostituisce tutti i dati di questo iPhone con quelli del file scelto. Prima ti mostro cosa contiene.</p>
          <label className="button">Scegli il file di backup
            <input type="file" accept="application/json,.json" hidden onChange={(e) => { void onRestoreFile(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </>}
        {restore.step === "checked" && !restore.res.ok && <>
          <div className="banner warn"><strong>Il file non può essere ripristinato.</strong><ul className="plain">{restore.res.errors.map((e, i) => <li key={i}>{e}</li>)}</ul></div>
          <button onClick={() => setRestore({ step: "idle" })}>Indietro</button>
        </>}
        {restore.step === "checked" && restore.res.ok && <>
          <ul className="plain">
            <li>Backup del <b>{fmt(restore.res.backup.exportedAt)}</b></li>
            <li>{restore.res.backup.counts.products} prodotti · {restore.res.backup.counts.movements} movimenti · {restore.res.backup.counts.lots} lotti</li>
            <li>Impronta di controllo: verificata ✓</li>
          </ul>
          {restore.res.warnings.map((w, i) => <p key={i} className="nomatch small">{w}</p>)}
          {restore.hasData && <div className="banner warn">Su questo iPhone ci sono già dei dati: verranno <b>sostituiti</b>. Prima del ripristino ti faccio salvare automaticamente una copia di sicurezza dei dati attuali.</div>}
          <div className="row">
            <button onClick={() => setRestore({ step: "idle" })}>Annulla</button>
            <button className="primary" onClick={confirmRestore}>Ripristina</button>
          </div>
        </>}
        {restore.step === "working" && <p>Ripristino in corso…</p>}
        {restore.step === "done" && <>
          <div className="banner ok"><strong>Ripristino completato.</strong><span>Giacenze ricalcolate dallo storico.</span></div>
          <button className="primary" onClick={() => go({ name: "home" })}>Torna alla Home</button>
        </>}
      </section>

      <section className="card">
        <h2>Catalogo</h2>
        <button onClick={() => go({ name: "import" })}>Importa catalogo</button>
      </section>

      <section className="card">
        <h2>Controllo</h2>
        <p className="muted small">Ricostruisce le giacenze dallo storico dei movimenti e segnala eventuali differenze.</p>
        <button onClick={recompute}>Ricalcola giacenze</button>
      </section>

      <section className="card">
        <h2>Prova scansione</h2>
        <p className="muted small">Pagina tecnica: mostra cosa legge la fotocamera (testo, lotto, scadenza) senza registrare niente. Utile se un codice nuovo non viene riconosciuto.</p>
        <button onClick={() => go({ name: "scan" })}>Apri prova scansione</button>
      </section>

      <p className="muted small" style={{ textAlign: "center" }}>MEDSTOCK {typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : ""}</p>
    </div>
  );
}

declare const __APP_VERSION__: string;

/** Anteprima dello sfondo nella miniatura. */
function PreviewBg({ bg }: { bg: Background }) {
  return <span className={`app-bg bg-${bg}`} style={{ position: "absolute" }} aria-hidden="true"><BgArt bg={bg} /></span>;
}
