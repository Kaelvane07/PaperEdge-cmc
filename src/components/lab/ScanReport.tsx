import { priceText, type ChartScan } from "../../lib/api";

export function spread(ys: number[], gap: number, lo = 0.02, hi = 0.98) {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  const out = new Array<number>(ys.length);
  let prev = -Infinity;
  for (const o of order) {
    const y = Math.max(o.y, prev + gap, lo);
    out[o.i] = y;
    prev = y;
  }
  const over = prev - hi;
  if (over > 0) {
    let next = Infinity;
    for (const o of [...order].reverse()) {
      const y = Math.min(out[o.i] - over, next - gap);
      out[o.i] = Math.max(lo, y);
      next = out[o.i];
    }
  }
  return out;
}

export const lower = (t: string) => (/^[A-Z](?![A-Z0-9])/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);

type Pt = [number, number];
interface Guide {
  from: Pt;
  to: Pt;
  kind: "resistance" | "support";
}
interface Shape {
  label: string;
  path: Pt[];
  guides: Guide[];
}

const flip = (s: Shape, label: string): Shape => ({
  label,
  path: s.path.map(([x, y]) => [x, 1 - y]),
  guides: s.guides.map((g) => ({
    from: [g.from[0], 1 - g.from[1]],
    to: [g.to[0], 1 - g.to[1]],
    kind: g.kind === "support" ? "resistance" : "support",
  })),
});

const UPTREND: Shape = {
  label: "Uptrend",
  path: [
    [0, 0.86],
    [0.1, 0.64],
    [0.18, 0.74],
    [0.3, 0.46],
    [0.38, 0.57],
    [0.5, 0.28],
    [0.62, 0.4],
  ],
  guides: [
    { from: [0, 0.92], to: [0.62, 0.46], kind: "support" },
    { from: [0.1, 0.64], to: [0.62, 0.2], kind: "resistance" },
  ],
};
const RANGE: Shape = {
  label: "Range",
  path: [
    [0, 0.55],
    [0.1, 0.27],
    [0.21, 0.73],
    [0.33, 0.27],
    [0.45, 0.73],
    [0.55, 0.3],
    [0.62, 0.52],
  ],
  guides: [
    { from: [0, 0.25], to: [0.62, 0.25], kind: "resistance" },
    { from: [0, 0.75], to: [0.62, 0.75], kind: "support" },
  ],
};
const ASC_TRIANGLE: Shape = {
  label: "Ascending triangle",
  path: [
    [0, 0.86],
    [0.12, 0.3],
    [0.23, 0.72],
    [0.35, 0.3],
    [0.45, 0.58],
    [0.55, 0.3],
    [0.62, 0.44],
  ],
  guides: [
    { from: [0, 0.3], to: [0.62, 0.3], kind: "resistance" },
    { from: [0, 0.9], to: [0.62, 0.42], kind: "support" },
  ],
};
const SYM_TRIANGLE: Shape = {
  label: "Symmetrical triangle",
  path: [
    [0, 0.5],
    [0.1, 0.15],
    [0.22, 0.82],
    [0.34, 0.28],
    [0.45, 0.68],
    [0.55, 0.4],
    [0.62, 0.54],
  ],
  guides: [
    { from: [0.04, 0.12], to: [0.62, 0.44], kind: "resistance" },
    { from: [0.16, 0.86], to: [0.62, 0.58], kind: "support" },
  ],
};
const BULL_FLAG: Shape = {
  label: "Bull flag",
  path: [
    [0, 0.9],
    [0.08, 0.78],
    [0.25, 0.22],
    [0.32, 0.36],
    [0.39, 0.28],
    [0.47, 0.42],
    [0.54, 0.34],
    [0.62, 0.47],
  ],
  guides: [
    { from: [0.25, 0.2], to: [0.62, 0.32], kind: "resistance" },
    { from: [0.3, 0.38], to: [0.62, 0.5], kind: "support" },
  ],
};
const RISING_WEDGE: Shape = {
  label: "Rising wedge",
  path: [
    [0, 0.88],
    [0.12, 0.45],
    [0.22, 0.7],
    [0.35, 0.33],
    [0.45, 0.5],
    [0.56, 0.26],
    [0.62, 0.36],
  ],
  guides: [
    { from: [0.04, 0.42], to: [0.62, 0.22], kind: "resistance" },
    { from: [0, 0.92], to: [0.62, 0.38], kind: "support" },
  ],
};
const DOUBLE_TOP: Shape = {
  label: "Double top",
  path: [
    [0, 0.88],
    [0.15, 0.24],
    [0.3, 0.6],
    [0.45, 0.25],
    [0.62, 0.58],
  ],
  guides: [
    { from: [0.08, 0.24], to: [0.52, 0.24], kind: "resistance" },
    { from: [0.2, 0.6], to: [0.62, 0.6], kind: "support" },
  ],
};
const HEAD_SHOULDERS: Shape = {
  label: "Head and shoulders",
  path: [
    [0, 0.82],
    [0.1, 0.42],
    [0.2, 0.62],
    [0.32, 0.14],
    [0.44, 0.62],
    [0.54, 0.42],
    [0.62, 0.6],
  ],
  guides: [
    { from: [0.15, 0.62], to: [0.62, 0.62], kind: "support" },
    { from: [0.26, 0.14], to: [0.38, 0.14], kind: "resistance" },
  ],
};
const CHANNEL_UP: Shape = {
  label: "Rising channel",
  path: [
    [0, 0.84],
    [0.1, 0.6],
    [0.2, 0.74],
    [0.32, 0.46],
    [0.42, 0.6],
    [0.54, 0.32],
    [0.62, 0.46],
  ],
  guides: [
    { from: [0, 0.68], to: [0.62, 0.28], kind: "resistance" },
    { from: [0, 0.88], to: [0.62, 0.48], kind: "support" },
  ],
};

const SHAPES: Record<string, Shape> = {
  uptrend: UPTREND,
  downtrend: flip(UPTREND, "Downtrend"),
  range: RANGE,
  ascending_triangle: ASC_TRIANGLE,
  descending_triangle: flip(ASC_TRIANGLE, "Descending triangle"),
  symmetrical_triangle: SYM_TRIANGLE,
  bull_flag: BULL_FLAG,
  bear_flag: flip(BULL_FLAG, "Bear flag"),
  rising_wedge: RISING_WEDGE,
  falling_wedge: flip(RISING_WEDGE, "Falling wedge"),
  double_top: DOUBLE_TOP,
  double_bottom: flip(DOUBLE_TOP, "Double bottom"),
  head_and_shoulders: HEAD_SHOULDERS,
  inverse_head_and_shoulders: flip(HEAD_SHOULDERS, "Inverse head and shoulders"),
  channel_up: CHANNEL_UP,
  channel_down: flip(CHANNEL_UP, "Falling channel"),
};

type Scenario = NonNullable<ChartScan["scenarios"]>[number];

const W = 320;
const H = 170;
const PAD = { left: 62, right: 62, top: 14, bottom: 14 };
const short = (p: number) =>
  p >= 1000
    ? p.toLocaleString("en-US", { maximumFractionDigits: 0 })
    : p >= 1
      ? p.toLocaleString("en-US", { maximumFractionDigits: 2 })
      : priceText(p);
const X = (x: number) => PAD.left + x * (W - PAD.left - PAD.right);
const Y = (y: number) => PAD.top + y * (H - PAD.top - PAD.bottom);
const line = (pts: Pt[]) => pts.map(([x, y], i) => `${i ? "L" : "M"} ${X(x).toFixed(1)} ${Y(y).toFixed(1)}`).join(" ");

function branch(shape: Shape, bias: Scenario["bias"]): Pt[] {
  const [lx, ly] = shape.path.at(-1)!;
  const top = Math.min(...shape.path.map((p) => p[1]));
  const bottom = Math.max(...shape.path.map((p) => p[1]));
  if (bias === "up") {
    const end = Math.max(0.04, top - 0.14);
    return [
      [lx, ly],
      [lx + 0.1, (ly + top) / 2],
      [lx + 0.16, (ly + top) / 2 + 0.07],
      [1, end],
    ];
  }
  if (bias === "down") {
    const end = Math.min(0.96, bottom + 0.14);
    return [
      [lx, ly],
      [lx + 0.1, (ly + bottom) / 2],
      [lx + 0.16, (ly + bottom) / 2 - 0.07],
      [1, end],
    ];
  }
  const span = Math.max(0.12, (bottom - top) / 3);
  return [
    [lx, ly],
    [lx + 0.1, ly - span],
    [lx + 0.2, ly + span],
    [lx + 0.3, ly - span * 0.8],
    [1, ly],
  ];
}

function nearest(scan: ChartScan, kind: "support" | "resistance") {
  const last = scan.lastPrice;
  const list = (scan.levels ?? []).filter((l) => l.kind === kind);
  if (!list.length) return null;
  if (!last) return list[0].price;
  return list.reduce((a, b) => (Math.abs(b.price - last) < Math.abs(a.price - last) ? b : a)).price;
}

function Diagram({
  shape,
  scan,
  outcome,
  title,
}: {
  shape: Shape;
  scan: ChartScan;
  outcome?: Scenario;
  title: string;
}) {
  const res = nearest(scan, "resistance");
  const sup = nearest(scan, "support");
  const path = shape.path;
  const [lx, ly] = path.at(-1)!;
  const more = outcome ? branch(shape, outcome.bias) : null;
  const end = more?.at(-1);
  const tone = outcome?.bias === "up" ? "up" : outcome?.bias === "down" ? "down" : "flat";
  const atZero = (g: Guide) => {
    const [x1, y1] = g.from;
    const [x2, y2] = g.to;
    return x2 === x1 ? y1 : y1 - (x1 * (y2 - y1)) / (x2 - x1);
  };
  const labelYs = spread(
    shape.guides.map((g) => Math.min(0.96, Math.max(0.04, atZero(g)))),
    0.13,
    0.04,
    0.96,
  );
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={`shape-svg ${outcome ? tone : ""}`} role="img" aria-label={title}>
      <line className="shape-now" x1={X(lx)} x2={X(lx)} y1={PAD.top - 6} y2={H - PAD.bottom + 6} />
      {shape.guides.map((g, i) => {
        const extend: Pt = outcome ? [Math.min(1, g.to[0] + 0.12), g.to[1] + (g.to[1] - g.from[1]) * 0.2] : g.to;
        return <path key={i} className={`shape-guide ${g.kind}`} d={line([[0, atZero(g)], extend])} />;
      })}
      {shape.guides.map((g, i) => {
        const price = g.kind === "resistance" ? res : sup;
        if (!price) return null;
        return (
          <text
            key={`t${i}`}
            className={`shape-label ${g.kind}`}
            x={PAD.left - 6}
            y={Y(labelYs[i]) + 3.5}
            textAnchor="end"
          >
            {g.kind === "resistance" ? "R" : "S"}
            {` ${short(price)}`}
          </text>
        );
      })}
      <path className="shape-path" d={line(path)} />
      {more && <path className={`shape-branch ${tone}`} d={line(more)} />}
      {end && (
        <>
          <circle className={`shape-end ${tone}`} cx={X(end[0])} cy={Y(end[1])} r={4} />
          {outcome?.target ? (
            <text className={`shape-target ${tone}`} x={X(end[0]) + 7} y={Y(end[1]) + 4}>
              {short(outcome.target)}
            </text>
          ) : null}
        </>
      )}
      <circle className="shape-dot" cx={X(lx)} cy={Y(ly)} r={4} />
      {!outcome && scan.lastPrice ? (
        <text className="shape-target" x={X(lx) + 8} y={Y(ly) + 4}>
          now {short(scan.lastPrice)}
        </text>
      ) : null}
    </svg>
  );
}

const RANK = { high: 3, medium: 2, low: 1 } as const;

export function ScanReport({ scan }: { scan: ChartScan }) {
  const shape = SHAPES[scan.setup?.shape ?? ""] ?? SHAPES.range;
  const name = scan.setup?.name || shape.label;
  const outcomes = [...(scan.scenarios ?? [])].sort((a, b) => RANK[b.chance] - RANK[a.chance]).slice(0, 2);
  const letters = ["X", "Y"];
  const pct = (p: number | null) =>
    p && scan.lastPrice
      ? `${p >= scan.lastPrice ? "+" : ""}${(((p - scan.lastPrice) / scan.lastPrice) * 100).toFixed(1)}%`
      : "";

  return (
    <div className="card col scan-report" data-guide="scan-report">
      <div className="report-row">
        <div className="col report-now">
          <span className="label">Current chart</span>
          <b className="report-name">{name}</b>
          <Diagram shape={shape} scan={scan} title={`Current chart: ${name}`} />
          <span className="small muted">{scan.setup?.summary || scan.trend?.summary}</span>
        </div>
        <div className="col report-next">
          <span className="label">Possible: {outcomes.map((_, i) => letters[i]).join(" and ")}</span>
          <div className="report-outcomes">
            {outcomes.map((o, i) => (
              <div key={o.name} className={`col report-outcome ${o.bias}`}>
                <div className="row between">
                  <b className="row">
                    <span className={`report-letter ${o.bias}`}>{letters[i]}</span>
                    {o.name}
                  </b>
                  <span className="tiny dim">{o.chance} chance</span>
                </div>
                <Diagram shape={shape} scan={scan} outcome={o} title={`${letters[i]}: ${o.name}`} />
                <span className="small">
                  {o.target ? (
                    <>
                      {o.bias === "sideways" ? "Around" : "Target"} <b className="mono">{priceText(o.target)}</b>{" "}
                      {o.bias !== "sideways" && (
                        <span className={o.bias === "up" ? "pos" : "neg"}>{pct(o.target)}</span>
                      )}
                    </>
                  ) : (
                    "No clear target"
                  )}
                  {o.invalidation ? (
                    <span className="dim">
                      {" "}
                      · wrong if <span className="mono">{priceText(o.invalidation)}</span>
                    </span>
                  ) : null}
                </span>
                {o.trigger && <span className="tiny muted">If {lower(o.trigger)}</span>}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
