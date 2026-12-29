import { useEffect, useState } from "react";
import { imageFileToImageData } from "../scanner/camera.ts";
import { decode } from "../scanner/decoder.ts";
import { listProducts } from "../storage/catalogRepo.ts";
import { readPhoto } from "../storage/photoRepo.ts";
import type { ProductRow } from "../storage/db.ts";
import { Icon } from "./Icons.tsx";
import { UnknownCodes } from "./UnknownCodes.tsx";

/** Foto scelta in "Scansiona": riconosce i materiali, senza muovere nulla. Con uno solo apre la sua scheda. */
export function PhotoLook({ file, onFile, onOpen, onOne }: {
  file: File;
  onFile: (f: File) => void;
  onOpen: (id: string) => void;
  onOne: (id: string) => void;
}) {
  const [found, setFound] = useState<ProductRow[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [unknown, setUnknown] = useState<string[]>([]);
  const [again, setAgain] = useState(0);

  useEffect(() => {
    let live = true;
    setFound(null); setMsg(null); setUnknown([]);
    void (async () => {
      try {
        const res = await decode(await imageFileToImageData(file), true);
        if (!res.ok) throw new Error(`Errore di lettura: ${res.error}`);
        const r = await readPhoto(res.symbols.map((s) => s.text));
        const ids = new Set(r.reads.map((x) => x.productId));
        const list = (await listProducts()).filter((p) => ids.has(p.id));
        if (!live) return;
        if (list.length === 1 && !r.unknown.length) { onOne(list[0]!.id); return; }
        setFound(list); setUnknown(r.unknown);
        if (!res.symbols.length) setMsg("Nessun codice trovato nella foto. Scegline una più vicina e con più luce.");
      } catch (e) {
        if (live) { setFound([]); setMsg(e instanceof Error ? e.message : String(e)); }
      }
    })();
    return () => { live = false; };
  }, [file, again]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="stack">
      {!found && <p className="muted" style={{ margin: 0 }}>Leggo la foto…</p>}
      {msg && <div className="banner warn">{msg}</div>}
      {found && found.length > 0 && <section className="card">
        <h2>{found.length === 1 ? "Materiale riconosciuto" : "Materiali riconosciuti"}</h2>
        <div className="stack">{found.map((p) => <button key={p.id} onClick={() => onOpen(p.id)}>{p.name}</button>)}</div>
      </section>}
      <UnknownCodes texts={unknown} onAdded={() => setAgain((n) => n + 1)} />
      {found && <label className="button list-btn">
        <Icon name="foto" size={20} />Scegli un'altra foto
        <input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
      </label>}
    </div>
  );
}
