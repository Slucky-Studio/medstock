import { useState } from "react";
import { validateCatalog, type CatalogDiff, type CatalogFile } from "../domain/index.ts";
import { applyCatalog, previewCatalog } from "../storage/catalogRepo.ts";

type State =
  | { step: "choose" }
  | { step: "invalid"; errors: string[] }
  | { step: "preview"; catalog: CatalogFile; diff: CatalogDiff; warnings: string[] }
  | { step: "working" }
  | { step: "done"; diff: CatalogDiff };

export function ImportCatalog({ onDone }: { onDone: () => void }) {
  const [s, setS] = useState<State>({ step: "choose" });

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    let json: unknown;
    try { json = JSON.parse(await file.text()); }
    catch { setS({ step: "invalid", errors: ["Il file non è un JSON leggibile."] }); return; }
    const v = validateCatalog(json);
    if (!v.ok) { setS({ step: "invalid", errors: v.errors }); return; }
    setS({ step: "preview", catalog: v.catalog, warnings: v.warnings, diff: await previewCatalog(v.catalog) });
  };

  const confirm = async () => {
    if (s.step !== "preview") return;
    const catalog = s.catalog;
    setS({ step: "working" });
    try { setS({ step: "done", diff: await applyCatalog(catalog) }); }
    catch (e) { setS({ step: "invalid", errors: [`Import non riuscito, nessuna modifica salvata: ${e instanceof Error ? e.message : String(e)}`] }); }
  };

  const picker = (
    <label className="button primary big">
      Scegli il file del catalogo
      <input type="file" accept="application/json,.json" hidden onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
    </label>
  );

  return (
    <div className="stack">
      {s.step === "choose" && <>
        <p>Scegli il file <code>medstock-catalogo-….json</code> (per esempio da File o iCloud Drive). Prima di salvare ti mostro cosa cambia.</p>
        {picker}
        <p className="muted small">L'import aggiorna solo i dati di catalogo. Non tocca giacenze, lotti, soglie e movimenti. I prodotti spariti dal catalogo vengono archiviati, mai cancellati.</p>
      </>}

      {s.step === "invalid" && <>
        <div className="banner warn"><strong>Il file non può essere importato.</strong>
          <ul className="plain">{s.errors.slice(0, 20).map((e, i) => <li key={i}>{e}</li>)}</ul>
          {s.errors.length > 20 && <span>…e altri {s.errors.length - 20}.</span>}
        </div>
        {picker}
      </>}

      {s.step === "preview" && <>
        <section className="card">
          <h2>Anteprima</h2>
          <p className="muted small">File del {new Date(s.catalog.exportedAt).toLocaleString("it-IT")} · {s.catalog.products.length} prodotti</p>
          <ul className="plain">
            <li>Nuovi: <b>{s.diff.added.length}</b></li>
            <li>Modificati: <b>{s.diff.changed.length}</b></li>
            <li>Invariati: <b>{s.diff.unchanged}</b></li>
            <li>Da archiviare: <b>{s.diff.toArchive.length}</b></li>
            {s.diff.toReactivate.length > 0 && <li>Da riattivare: <b>{s.diff.toReactivate.length}</b></li>}
          </ul>
        </section>
        {s.diff.changed.length > 0 && <section className="card"><h2>Modifiche</h2>
          <ul className="plain">{s.diff.changed.map((c) => <li key={c.id}><b>{c.incoming.name}</b>: {c.fields.join(", ")}</li>)}</ul></section>}
        {s.diff.toArchive.length > 0 && <section className="card"><h2>Da archiviare</h2>
          <ul className="plain">{s.diff.toArchive.map((a) => <li key={a.id}>{a.name}</li>)}</ul></section>}
        {s.warnings.length > 0 && <section className="card"><h2>Avvisi</h2>
          <ul className="plain small">{s.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></section>}
        <button className="primary big" onClick={confirm}>Conferma import</button>
        <button onClick={() => setS({ step: "choose" })}>Annulla</button>
      </>}

      {s.step === "working" && <p>Import in corso…</p>}

      {s.step === "done" && <>
        <div className="banner ok"><strong>Catalogo importato.</strong>
          <span>{s.diff.added.length} nuovi · {s.diff.changed.length} modificati · {s.diff.toArchive.length} archiviati</span></div>
        <button className="primary big" onClick={onDone}>Vai ai prodotti</button>
      </>}
    </div>
  );
}
