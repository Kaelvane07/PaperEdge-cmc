export function Pip({
  size = 64,
  color = "var(--text)",
  cut = "var(--bg)",
  animate = false,
}: {
  size?: number;
  color?: string;
  cut?: string;
  animate?: boolean;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="Vega">
      <circle cx="50" cy="50" r="38" fill={color} />
      <rect x="22" y="40" width="80" height="15" rx="7.5" fill={cut} />
      <rect className={animate ? "pip-visor" : ""} x="30" y="45.5" width="12" height="4" rx="2" fill={color} />
    </svg>
  );
}

export function PipIcon({ size = 32 }: { size?: number }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.26,
        background: "#000",
        border: "1px solid var(--line2)",
        display: "grid",
        placeItems: "center",
        flexShrink: 0,
      }}
    >
      <Pip size={size * 0.8} color="#fff" cut="#000" />
    </div>
  );
}
