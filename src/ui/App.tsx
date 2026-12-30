import { useLayoutEffect, useRef, useState, useEffect } from "react";
import { requestRefresh } from "./useRefresh.ts";
import { useEdgeSwipe } from "./useEdgeSwipe.ts";
import { usePwa } from "./usePwa.ts";
import { applyUpdate } from "./pwa.ts";
import { Home } from "./Home.tsx";
import { ScanTest } from "./ScanTest.tsx";
import { ScanFlow, type ScanMode, type ScanPrefill } from "./ScanFlow.tsx";
import { Products, type ProductsUi } from "./Products.tsx";
import { ProductDetail } from "./ProductDetail.tsx";
import { ImportCatalog } from "./ImportCatalog.tsx";
import { MovementForm, type MovementKind } from "./MovementForm.tsx";
import { KitPick } from "./KitPick.tsx";
import { KitRun } from "./KitRun.tsx";
import { DeliveryRun } from "./DeliveryRun.tsx";
import type { KitType } from "../domain/index.ts";
import { KitEdit, KitList } from "./KitManage.tsx";
import { History } from "./History.tsx";
import { Settings } from "./Settings.tsx";
import { NamesList } from "./NamesList.tsx";
import { PhotoUnload } from "./PhotoUnload.tsx";
import { PhotoLoad } from "./PhotoLoad.tsx";
import { Autos } from "./Autos.tsx";
import { runAutos } from "../storage/autoRepo.ts";
import { MinStockList } from "./MinStockList.tsx";
import { VoicePanel, type MediAnswer } from "./VoicePanel.tsx";
import { Background } from "./Background.tsx";
import { Icon } from "./Icons.tsx";

/** Navigazione a stato interno: l'URL non cambia mai (evita i problemi della fotocamera nelle PWA iOS). */
export type Screen =
  | { name: "home" } | { name: "scan" } | { name: "products"; filter?: string } | { name: "import" }
  | { name: "medi"; init?: MediAnswer } | { name: "history" } | { name: "settings" } | { name: "minstock" } | { name: "names" } | { name: "photo" } | { name: "photoin" } | { name: "movehub"; type: KitType } | { name: "autos"; type?: "carico" | "scarico"; productId?: string }
  | { name: "kitpick"; type: KitType } | { name: "kitrun"; id: string } | { name: "delivery"; id: string } | { name: "kits"; type: KitType } | { name: "kitedit"; type: KitType; id: string | null }
  | { name: "scanflow"; mode: ScanMode }
  | { name: "pick"; kind: "carico" | "scarico"; gs1?: { lot: string | null; expiry: string | null } | null }
  | { name: "product"; id: string; from: Screen }
  | { name: "move"; id: string; kind: MovementKind; from: Screen; prefill?: ScanPrefill };

const TITLES: Record<Screen["name"], string> = {
  home: "", medi: "", scan: "Prova scansione", scanflow: "", products: "Materiali", import: "Importa catalogo", product: "", history: "Storico",
  move: "", settings: "Impostazioni", minstock: "Scorte minime", names: "Materiali", photo: "Scarica da foto", photoin: "Carica da foto", autos: "Automatismi", movehub: "", kitrun: "Scarico rapido", kitpick: "", kits: "", kitedit: "", delivery: "Carico rapido", pick: "",
};

interface Layer { s: Screen; uid: number }
let nextUid = 1;

export function App() {
  // Pila di schermate: quelle sotto restano montate (nascoste), così tornando indietro compaiono subito.
  const [stack, setStack] = useState<Layer[]>([{ s: { name: "home" }, uid: 0 }]);
  const depth = stack.length - 1;
  const pwa = usePwa();
  const scrollAt = useRef<number[]>([]);
  const uiAt = useRef<Record<number, unknown>>({});
  const restoreTo = useRef<number | null>(null);
  const layerRefs = useRef(new Map<number, HTMLDivElement>());

  // Gli automatismi dovuti si registrano all'apertura e quando l'app torna in primo piano.
  useEffect(() => {
    const run = () => { if (document.visibilityState === "visible") void runAutos().then((n) => { if (n) requestRefresh(); }, () => undefined); };
    run();
    document.addEventListener("visibilitychange", run);
    return () => document.removeEventListener("visibilitychange", run);
  }, []);

  const go = (s: Screen) => {
    scrollAt.current[depth] = window.scrollY;
    const nextDepth = s.name === "home" ? 0 : depth + 1;
    for (const k of Object.keys(uiAt.current)) if (Number(k) >= nextDepth) delete uiAt.current[Number(k)];
    setStack((st) => (s.name === "home" ? [{ s, uid: nextUid++ }] : [...st, { s, uid: nextUid++ }]));
    restoreTo.current = 0;
  };
  const back = () => {
    if (stack.length <= 1) return;
    delete uiAt.current[depth];
    restoreTo.current = scrollAt.current[depth - 1] ?? 0;
    setStack((st) => (st.length > 1 ? st.slice(0, -1) : st));
    requestRefresh();
  };
  const replace = (s: Screen) => { delete uiAt.current[depth]; setStack((st) => [...st.slice(0, -1), { s, uid: nextUid++ }]); restoreTo.current = 0; };

  // Prima che lo schermo venga disegnato: rimette a posto i livelli e lo scorrimento.
  useLayoutEffect(() => {
    for (const el of layerRefs.current.values()) resetLayer(el);
    const y = restoreTo.current;
    if (y === null) return;
    restoreTo.current = null;
    window.scrollTo(0, y);
    if (y === 0) return;
    // Su iPhone lo scorrimento "per inerzia" può continuare dopo il gesto: per circa mezzo secondo si rimette la posizione.
    let frames = 0, raf = 0, stop = false;
    const cancel = () => { stop = true; };
    window.addEventListener("touchstart", cancel, { once: true, passive: true });
    window.addEventListener("wheel", cancel, { once: true, passive: true });
    const tick = () => {
      if (stop) return;
      frames++;
      if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
      if (frames < 36 || (Math.abs(window.scrollY - y) > 1 && frames < 120)) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { stop = true; cancelAnimationFrame(raf); window.removeEventListener("touchstart", cancel); window.removeEventListener("wheel", cancel); };
  }, [stack]);

  const top = () => layerRefs.current.get(stack[depth]!.uid) ?? null;
  const under = () => (depth > 0 ? layerRefs.current.get(stack[depth - 1]!.uid) ?? null : null);
  useEdgeSwipe(top, under, () => scrollAt.current[depth - 1] ?? 0, stack.length > 1, back);

  const render = (screen: Screen, i: number) => {
    const uiFor = <T,>() => ({ initial: uiAt.current[i] as T | undefined, onUi: (v: T) => { uiAt.current[i] = v; } });
    const title = screen.name === "pick" ? (screen.kind === "carico" ? "Carica" : "Scarica")
      : screen.name === "scanflow" ? (screen.mode === "carico" ? "Carica" : screen.mode === "scarico" ? "Scarica" : "Scansiona")
      : screen.name === "kits" || screen.name === "kitpick" ? (screen.type === "carico" ? "Carichi rapidi" : "Scarichi rapidi")
      : screen.name === "kitedit" ? (screen.type === "carico" ? "Carico rapido" : "Scarico rapido")
      : screen.name === "movehub" ? (screen.type === "carico" ? "Carichi" : "Scarichi")
      : screen.name === "autos" && screen.type ? (screen.type === "carico" ? "Carichi automatici" : "Scarichi automatici")
      : TITLES[screen.name];
    return <>
      {screen.name !== "home" && screen.name !== "medi" && (
        <header className="topbar">
          <button className="round-btn" onClick={back} aria-label="Indietro"><Icon name="back" size={20} stroke={2} /></button>
          {title && <h1>{title}</h1>}
        </header>
      )}
      {(screen.name === "home" || screen.name === "medi") && <div style={{ height: "calc(env(safe-area-inset-top) + 18px)" }} />}

      {pwa.needRefresh && (
        <div className="banner update"><span>È disponibile una nuova versione.</span><button onClick={applyUpdate}>Aggiorna</button></div>
      )}

      <main className="content">
        {screen.name === "home" && <Home go={go} />}
        {screen.name === "medi" && <VoicePanel init={screen.init} go={go} onBack={back} onClose={() => go({ name: "home" })} />}
        {screen.name === "scan" && <ScanTest onOpenProduct={(id) => go({ name: "product", id, from: screen })} />}
        {screen.name === "products" && <Products {...uiFor<ProductsUi>()} initial={(uiAt.current[i] as ProductsUi | undefined) ?? (screen.filter ? { q: "", filter: screen.filter } : undefined)} onOpen={(id) => go({ name: "product", id, from: screen })} />}
        {screen.name === "scanflow" && <ScanFlow key={screen.mode} mode={screen.mode} onPhoto={screen.mode === "cerca" ? undefined : () => replace({ name: screen.mode === "scarico" ? "photo" : "photoin" })} onKits={screen.mode === "cerca" ? undefined : () => replace({ name: "kitpick", type: screen.mode === "carico" ? "carico" : "scarico" })}
          onOpenProduct={(id) => replace({ name: "product", id, from: { name: "home" } })}
          onContinue={(id, prefill) => replace({ name: "move", id, kind: screen.mode === "scarico" ? "scarico" : "carico", from: { name: "home" }, prefill })}
          onPickList={(gs1) => screen.mode === "cerca" ? replace({ name: "products" }) : replace({ name: "pick", kind: screen.mode, gs1 })} />}
        {screen.name === "pick" && <Products {...uiFor<ProductsUi>()} pickFor={screen.kind} onOpen={(id) => replace({ name: "move", id, kind: screen.kind, from: { name: "home" },
          prefill: screen.gs1 ? { scans: [], lot: screen.gs1.lot, expiry: screen.gs1.expiry } : undefined })} />}
        {screen.name === "product" && <ProductDetail key={screen.id} id={screen.id} onAutos={() => go({ name: "autos", productId: screen.id })} onMove={(kind) => go({ name: "move", id: screen.id, kind, from: screen })} />}
        {screen.name === "move" && <MovementForm key={screen.id + screen.kind} productId={screen.id} kind={screen.kind} prefill={screen.prefill} onDone={back} />}
        {screen.name === "kitpick" && <KitPick type={screen.type} onOpen={(id) => go(screen.type === "carico" ? { name: "delivery", id } : { name: "kitrun", id })} onManage={() => go({ name: "kits", type: screen.type })} />}
        {screen.name === "kitrun" && <KitRun id={screen.id} onManage={() => go({ name: "kitedit", type: "scarico", id: screen.id })} onDone={() => go({ name: "home" })} onOpenProduct={(id) => go({ name: "product", id, from: screen })} />}
        {screen.name === "delivery" && <DeliveryRun id={screen.id} onManage={() => go({ name: "kitedit", type: "carico", id: screen.id })} onDone={() => go({ name: "home" })} />}
        {screen.name === "kits" && <KitList type={screen.type} onEdit={(id) => go({ name: "kitedit", type: screen.type, id })} />}
        {screen.name === "kitedit" && <KitEdit id={screen.id} type={screen.type} onDone={back} onOpenProduct={(id) => go({ name: "product", id, from: screen })} />}
        {screen.name === "history" && <History />}
        {screen.name === "settings" && <Settings go={go} />}
        {screen.name === "minstock" && <MinStockList />}
        {screen.name === "names" && <NamesList />}
        {screen.name === "photoin" && <PhotoLoad onDone={() => go({ name: "home" })} />}
        {screen.name === "photo" && <PhotoUnload onDone={() => go({ name: "home" })} />}
        {screen.name === "movehub" && <div className="stack">
          {([["kits", "rapidi"], ["autos", "automatici"]] as const).map(([name, kind]) => (
            <button key={name} className="card kit-card" onClick={() => go({ name, type: screen.type })}>
              <span className={`kit-ic ${screen.type === "carico" ? "in" : "out"}`}><Icon name={name === "kits" ? "rapido" : "automatico"} size={28} /></span>
              <span className="kit-card-t"><b>{screen.type === "carico" ? "Carichi" : "Scarichi"} {kind}</b></span><span className="muted">›</span>
            </button>
          ))}
        </div>}
        {screen.name === "autos" && <Autos type={screen.type} productId={screen.productId} />}
        {screen.name === "import" && <ImportCatalog onDone={() => replace({ name: "products" })} />}
      </main>
    </>;
  };

  return (
    <>
      <Background />
      {stack.map((l, i) => (
        <div key={l.uid} className="app layer" hidden={i !== depth} aria-hidden={i !== depth}
          ref={(el) => { if (el) layerRefs.current.set(l.uid, el); else layerRefs.current.delete(l.uid); }}>
          {/* Le schermate con la fotocamera o un modulo aperto non restano accese sotto le altre. */}
          {(i === depth || !["scan", "scanflow", "move"].includes(l.s.name)) && render(l.s, i)}
        </div>
      ))}
    </>
  );
}

/** Toglie gli stili messi durante il gesto. */
export function resetLayer(el: HTMLElement) {
  delete el.dataset.peek;
  for (const k of ["position", "top", "left", "right", "transform", "transition", "zIndex", "pointerEvents", "display", "background", "boxShadow", "minHeight", "opacity"] as const) el.style[k] = "";
}
