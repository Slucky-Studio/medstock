/** Anello di riempimento con il numero al centro. */
export function Ring({ value, fill, size = 60 }: { value: string; fill: number | null; size?: number }) {
  const r = size / 2 - 6, c = 2 * Math.PI * r;
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="6" />
        {fill !== null && fill > 0 && <circle className="fill" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="6" strokeLinecap="round"
          strokeDasharray={`${(c * fill).toFixed(1)} ${c.toFixed(1)}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
      </svg>
      <span className="num">{value}</span>
    </div>
  );
}
