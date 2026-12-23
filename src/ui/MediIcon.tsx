/** Medi, l'assistente: un piccolo bot con la cuffietta da infermiere. */
export function MediIcon({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5.5 10h13a2.5 2.5 0 0 1 2.5 2.5v4a4.5 4.5 0 0 1-4.5 4.5h-9A4.5 4.5 0 0 1 3 16.5v-4A2.5 2.5 0 0 1 5.5 10zM6 10 5 3.8C9.5 2.4 14.5 2.4 19 3.8L18 10M12 4.6v3.6M10.2 6.4h3.6M9.7 17.2c1.3 1 3.3 1 4.6 0" />
      <circle cx="8.7" cy="14.2" r="1.15" fill="currentColor" stroke="none" /><circle cx="15.3" cy="14.2" r="1.15" fill="currentColor" stroke="none" />
    </svg>
  );
}
