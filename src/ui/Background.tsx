import { useEffect, useState } from "react";

/** Sfondo decorativo fisso dietro l'app; colori dalle variabili CSS (cambiano con il tema). */
export function Background() {
  const [bg, setBg] = useState(document.documentElement.dataset.bg ?? "scaffali");
  useEffect(() => {
    const on = () => setBg(document.documentElement.dataset.bg ?? "scaffali");
    window.addEventListener("medstock-settings", on);
    return () => window.removeEventListener("medstock-settings", on);
  }, []);
  return <div className={`app-bg bg-${bg}`} aria-hidden="true"><BgArt bg={bg} /></div>;
}

export function BgArt({ bg }: { bg: string }) {
  return <>{bg === "scaffali" && <Scaffali />}{bg === "onde" && <Onde />}{bg === "pillole" && <Pillole />}</>;
}

const box = (x: number, y: number, w: number, h: number, rot = 0) => (
  <g key={`${x}-${y}`} transform={rot ? `rotate(${rot} ${x + w / 2} ${y + h / 2})` : undefined}>
    <rect x={x} y={y} width={w} height={h} rx={4} className="bg-fill" />
    <line x1={x + w / 2} y1={y} x2={x + w / 2} y2={y + h * 0.45} />
    <line x1={x} y1={y + h * 0.28} x2={x + w} y2={y + h * 0.28} strokeWidth={2} />
  </g>
);

function Scaffali() {
  return (
    <svg viewBox="0 0 390 844" preserveAspectRatio="xMidYMax slice" className="bg-svg">
      <g className="bg-stroke">
        <line x1="6" y1="120" x2="6" y2="700" strokeWidth="5" /><line x1="384" y1="120" x2="384" y2="700" strokeWidth="5" />
        {[250, 470, 690].map((y) => <line key={y} x1="0" y1={y} x2="390" y2={y} strokeWidth="5" strokeLinecap="round" />)}
        {box(20, 196, 64, 54)}{box(92, 214, 46, 36)}{box(262, 190, 80, 60)}{box(30, 420, 56, 50)}
        {box(220, 404, 70, 66)}{box(298, 436, 44, 34)}{box(110, 640, 60, 50)}{box(310, 630, 52, 60)}
        <g className="bg-fall">{box(150, 300, 58, 48, -18)}<path d="M140 286 l-14 -10 M156 276 l-6 -14 M214 290 l12 -10" strokeLinecap="round" /></g>
        <rect x="196" y="770" width="90" height="62" rx="5" className="bg-fill" />
        <path d="M196 770 l-26 -22 l40 -6 l14 28" className="bg-fill" strokeLinejoin="round" />
        <path d="M286 770 l24 -24 l-38 -6 l-14 30" className="bg-fill" strokeLinejoin="round" />
      </g>
      <g className="bg-accent">
        <rect x="226" y="716" width="14" height="30" rx="5" transform="rotate(-20 233 731)" />
        <path d="M252 704 h14 M259 697 v14" strokeLinecap="round" /><circle cx="272" cy="732" r="6" />
      </g>
    </svg>
  );
}

function Onde() {
  return (
    <svg viewBox="0 0 390 844" preserveAspectRatio="none" className="bg-svg">
      <path d="M0 560 C110 500 220 620 390 540 V844 H0Z" className="bg-wave1" />
      <path d="M0 660 C130 600 250 720 390 640 V844 H0Z" className="bg-wave2" />
    </svg>
  );
}

function Pillole() {
  return (
    <svg width="100%" height="100%" className="bg-svg">
      <defs>
        <pattern id="pil" width="56" height="56" patternUnits="userSpaceOnUse">
          <g transform="rotate(-30 28 28)" className="bg-stroke" strokeWidth="2.5">
            <rect x="12" y="21" width="32" height="14" rx="7" fill="none" /><line x1="28" y1="21" x2="28" y2="35" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#pil)" />
    </svg>
  );
}
