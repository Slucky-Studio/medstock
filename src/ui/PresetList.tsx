import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { flushSync } from "react-dom";
import { PRESET_MAX, moveItem, type Preset } from "../domain/index.ts";
import { deletePreset, listPresets, reorderPresets, restorePresets, savePreset } from "../storage/presetRepo.ts";
import { Icon } from "./Icons.tsx";
import { SwipeRow } from "./SwipeRow.tsx";
import { useRefresh } from "./useRefresh.ts";

const HOLD_MS = 350, DROP_MS = 170;

/** Frasi pronte: tocco = chiedi; matita = modifica; tieni premuto e trascina = sposta; scorri a sinistra = elimina. */
export function PresetList({ onPick }: { onPick: (text: string) => void }) {
  const [list, setList] = useState<Preset[] | null>(null);
  const [edit, setEdit] = useState<Preset | "new" | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => void listPresets().then((x) => { if (!g.current.el) setList(x); }), []);
  useEffect(load, [load]);
  useRefresh(load);
  const act = (p: Promise<void>) => void p.then(() => setErr(null), (e: unknown) => setErr(e instanceof Error ? e.message : String(e))).then(load);

  const box = useRef<HTMLDivElement>(null), listRef = useRef<Preset[]>([]);
  if (list) listRef.current = list;
  const g = useRef({ timer: 0, raf: 0, id: "", x: 0, y: 0, clientY: 0, dragging: false, ignoreClick: false,
    el: null as HTMLElement | null, rows: [] as HTMLElement[], tops: [] as number[], heights: [] as number[], from: 0, to: 0, scroll: 0 });

  // Mentre si trascina la pagina non deve scorrere.
  useEffect(() => {
    const el = box.current; if (!el) return;
    const block = (e: TouchEvent) => { if (g.current.dragging) e.preventDefault(); };
    el.addEventListener("touchmove", block, { passive: false });
    return () => el.removeEventListener("touchmove", block);
  }, [list === null]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Durante il trascinamento l'elenco non cambia: si muovono solo le righe con "transform", una volta per fotogramma
   * (così resta fluido). L'ordine nuovo si applica alla fine, quando la riga è già arrivata al suo posto.
   */
  const handlers = useRef<{ move: (e: PointerEvent) => void; up: () => void; off: () => void; begin: (id: string) => void } | null>(null);
  if (!handlers.current) {
    const frame = () => {
      const s = g.current; if (!s.dragging || !s.el) return;
      const by = s.clientY < 90 ? -6 : s.clientY > window.innerHeight - 90 ? 6 : 0;
      if (by) window.scrollBy(0, by);
      const h = s.heights[s.from]!, top = s.tops[s.from]!, last = s.rows.length - 1, first = s.tops[0]!;
      const max = s.tops[last]! + s.heights[last]! - h;
      const dy = Math.max(first - top - 12, Math.min(max - top + 12, s.clientY - s.y + window.scrollY - s.scroll));
      s.el.style.transform = `translate3d(0, ${dy}px, 0) scale(1.02)`;
      const middle = top + dy + h / 2;
      let to = s.from;
      s.rows.forEach((_, i) => { const m = s.tops[i]! + s.heights[i]! / 2; if (i > s.from && middle > m) to = Math.max(to, i); if (i < s.from && middle < m) to = Math.min(to, i); });
      if (to !== s.to) {
        s.to = to;
        s.rows.forEach((r, i) => { if (i !== s.from) r.style.transform = i > s.from && i <= to ? `translate3d(0, ${-h}px, 0)` : i < s.from && i >= to ? `translate3d(0, ${h}px, 0)` : ""; });
      }
      s.raf = requestAnimationFrame(frame);
    };
    const off = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
    const move = (e: PointerEvent) => {
      const s = g.current; s.clientY = e.clientY;
      if (!s.dragging && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 8) { clearTimeout(s.timer); off(); }
    };
    const up = () => {
      const s = g.current; clearTimeout(s.timer); cancelAnimationFrame(s.raf); off();
      if (!s.dragging || !s.el) return;
      s.dragging = false; s.ignoreClick = true;
      const { from, to, rows, heights, el } = s;
      const sum = (a: number, b: number) => heights.slice(a, b).reduce((x, y) => x + y, 0);
      el.style.transition = `transform ${DROP_MS}ms ease-out`;
      el.style.transform = `translate3d(0, ${to > from ? sum(from + 1, to + 1) : -sum(to, from)}px, 0)`;
      window.setTimeout(() => {
        const ids = moveItem(listRef.current.map((p) => p.id), s.id, to), by = new Map(listRef.current.map((p) => [p.id, p]));
        // Nuovo ordine e righe rimesse a zero nello stesso istante: a schermo non si vede nessun salto.
        flushSync(() => { setList(ids.map((id) => by.get(id)!)); setDrag(false); });
        for (const r of rows) { r.style.transition = "none"; r.style.transform = ""; r.classList.remove("dragging"); }
        void box.current?.offsetHeight;
        for (const r of rows) r.style.transition = "";
        box.current?.classList.remove("reordering");
        s.el = null; s.ignoreClick = false;
        if (to !== from) act(reorderPresets(ids));
      }, DROP_MS);
    };
    const begin = (id: string) => {
      const s = g.current; if (!box.current) return;
      const rows = [...box.current.querySelectorAll<HTMLElement>("[data-preset]")], from = rows.findIndex((r) => r.dataset.preset === id);
      if (from < 0 || s.el) return;
      const base = box.current.getBoundingClientRect().top;
      Object.assign(s, { dragging: true, el: rows[from], rows, from, to: from, scroll: window.scrollY,
        tops: rows.map((r) => r.getBoundingClientRect().top - base), heights: rows.map((r) => r.getBoundingClientRect().height) });
      rows[from]!.querySelectorAll(".pressed").forEach((x) => x.classList.remove("pressed"));
      rows[from]!.classList.add("dragging"); box.current.classList.add("reordering");
      setOpen(null); setDrag(true);
      s.raf = requestAnimationFrame(frame);
    };
    handlers.current = { move, up, off, begin };
  }
  useEffect(() => () => { clearTimeout(g.current.timer); cancelAnimationFrame(g.current.raf); handlers.current?.off(); }, []);

  const down = (id: string, e: RPointerEvent) => {
    const s = g.current, h = handlers.current!;
    if (!e.isPrimary || open === id || s.el) return;
    Object.assign(s, { id, x: e.clientX, y: e.clientY, clientY: e.clientY });
    clearTimeout(s.timer); h.off();
    s.timer = window.setTimeout(() => h.begin(id), HOLD_MS);
    window.addEventListener("pointermove", h.move); window.addEventListener("pointerup", h.up); window.addEventListener("pointercancel", h.up);
  };

  if (!list) return null;
  return (
    <section className="card presets">
      <div className="presets-head"><h2>Frasi pronte</h2><button className="preset-add" onClick={() => setEdit("new")}>+ Nuova</button></div>
      {err && <div className="banner warn">{err}</div>}
      <div ref={box}>
        {list.map((p) => (
          <div key={p.id} data-preset={p.id} className="preset"
            onPointerDown={(e) => down(p.id, e)} onContextMenu={(e) => e.preventDefault()}>
            <SwipeRow open={open === p.id} onOpen={(o) => setOpen(o ? p.id : null)} label={p.text} locked={drag} onDelete={() => { setOpen(null); act(deletePreset(p.id)); }}>
              <div className="preset-row">
                <button className="voice-ex" onClick={() => { if (!g.current.ignoreClick) onPick(p.text); }}>{p.text}</button>
                <button className="preset-pen" aria-label={`Modifica ${p.text}`} onClick={() => { if (!g.current.ignoreClick) setEdit(p); }}><Icon name="matita" size={17} /></button>
              </div>
            </SwipeRow>
          </div>
        ))}
      </div>
      {list.length === 0
        ? <button onClick={() => act(restorePresets())}>Rimetti le frasi iniziali</button>
        : <p className="muted small" style={{ margin: "10px 0 0" }}>Tieni premuto per spostare, scorri a sinistra per eliminare.</p>}
      {edit && <PresetSheet preset={edit === "new" ? null : edit} onClose={(changed) => { setEdit(null); if (changed) load(); }} />}
    </section>
  );
}

function PresetSheet({ preset, onClose }: { preset: Preset | null; onClose: (changed: boolean) => void }) {
  const [text, setText] = useState(preset?.text ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const done = (p: Promise<void>) => void p.then(() => onClose(true), (e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
  return (
    <div className="sheet-veil" onClick={(e) => { if (e.target === e.currentTarget) onClose(false); }}>
      <div className="sheet" role="dialog" aria-label={preset ? "Modifica frase" : "Nuova frase"}>
        <span className="grab" />
        <h1 style={{ fontSize: 24, fontWeight: 700 }}>{preset ? "Modifica frase" : "Nuova frase"}</h1>
        <textarea className="voice-text" rows={2} autoFocus maxLength={PRESET_MAX} aria-label="Frase" placeholder="es. Ho preso una siringa e due garze" value={text}
          onChange={(e) => { setText(e.target.value); setErr(null); }} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); done(savePreset(preset?.id ?? null, text)); } }} />
        {err && <div className="banner warn">{err}</div>}
        <button className="primary big" disabled={!text.trim()} onClick={() => done(savePreset(preset?.id ?? null, text))}>Salva</button>
        {preset ? <button className={`danger ${armed ? "solid" : ""}`} onClick={() => { if (!armed) { setArmed(true); setTimeout(() => setArmed(false), 3000); } else done(deletePreset(preset.id)); }}>{armed ? "Tocca di nuovo per eliminare" : "Elimina"}</button>
          : <button className="list-btn" onClick={() => onClose(false)}>Annulla</button>}
      </div>
    </div>
  );
}
