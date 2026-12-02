import { useEffect, useMemo, useRef, useState } from "react";
import { priceText, type ChartScan } from "../../lib/api";
import { spread } from "./ScanReport";

export type Layer = "levels" | "trendlines" | "outcomes";

const RANK = { high: 3, medium: 2, low: 1 } as const;
const AXIS = 74;
const ZONE = 0.2;
const TOP = 16;
const BOTTOM = 26;

const short = (p: number) =>
  p >= 1000
    ? p.toLocaleString("en-US", { maximumFractionDigits: 0 })
    : p >= 1
      ? p.toLocaleString("en-US", { maximumFractionDigits: 2 })
      : priceText(p);

function niceTicks(lo: number, hi: number, count = 5) {
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

const dateText = (t: number, tf: string) =>
  new Date(t).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    ...(tf !== "1d" && { hour: "2-digit", minute: "2-digit", hour12: false }),
  });

export function ScanChart({ scan, layers }: { scan: ChartScan; layers: Set<Layer> }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const narrow = width < 560;
  const height = Math.round(Math.min(460, Math.max(260, width * 0.52)));
  const bars = scan.bars;
  const n = bars.length;
  const plotRight = (width - AXIS) * (1 - ZONE);
  const zoneRight = width - AXIS;
  const step = plotRight / n;
  const outcomes = useMemo(
    () =>
      [...scan.scenarios]
        .filter((s) => s.target !== null)
        .sort((a, b) => RANK[b.chance] - RANK[a.chance])
        .slice(0, 2),
    [scan.scenarios],
  );

  const prices = [
    scan.low,
    scan.high,
    ...scan.levels.map((l) => l.price),
    ...(layers.has("outcomes") ? outcomes.map((o) => o.target!) : []),
  ];
  const pad = (Math.max(...prices) - Math.min(...prices)) * 0.06;
  const lo = Math.min(...prices) - pad;
  const hi = Math.max(...prices) + pad;
  const y = (p: number) => TOP + ((hi - p) / (hi - lo)) * (height - TOP - BOTTOM);
  const x = (i: number) => i * step + step / 2;
  const indexOf = (t: number) => {
    let best = 0;
    for (let i = 0; i < n; i++) if (Math.abs(bars[i].t - t) < Math.abs(bars[best].t - t)) best = i;
    return best;
  };
  const last = bars[n - 1];
  const lastX = x(n - 1);
  const lastY = y(last.c);

  const levelTags = layers.has("levels") ? scan.levels.map((l) => ({ l, y: y(l.price) })) : [];
  const tagYs = spread(
    [...levelTags.map((t) => t.y), lastY].map((v) => v / height),
    18 / height,
    0.03,
    0.97,
  ).map((v) => v * height);
  const lastTagY = tagYs.at(-1)!;
  const endX = plotRight + (zoneRight - plotRight) * 0.55;
  const outcomeYs = spread(
    outcomes.map((o) => y(o.target!) / height),
    34 / height,
    0.05,
    0.95,
  ).map((v) => v * height);
  const ticks = niceTicks(lo, hi, narrow ? 4 : 6);
  const body = Math.max(1, Math.min(10, step * 0.7));
  const h = hover !== null ? bars[hover] : null;

  return (
    <div className="scan-chart" ref={box}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${scan.asset.symbol} ${scan.tf} candles with support, resistance and possible outcomes`}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const i = Math.floor((e.clientX - r.left) / step);
          setHover(i >= 0 && i < n ? i : null);
        }}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((p) => (
          <g key={p}>
            <line className="sc-grid" x1={0} x2={zoneRight} y1={y(p)} y2={y(p)} />
            <text className="sc-tick" x={zoneRight + 8} y={y(p) + 4}>
              {short(p)}
            </text>
          </g>
        ))}
        <rect className="sc-zone" x={plotRight} y={0} width={zoneRight - plotRight} height={height - BOTTOM} />
        <text className="sc-zone-label" x={plotRight + 8} y={12}>
          If
        </text>

        {bars.map((b, i) => {
          const up = b.c >= b.o;
          const top = y(Math.max(b.o, b.c));
          return (
            <g key={b.t} className={up ? "sc-up" : "sc-down"}>
              <line x1={x(i)} x2={x(i)} y1={y(b.h)} y2={y(b.l)} />
              <rect x={x(i) - body / 2} y={top} width={body} height={Math.max(1, y(Math.min(b.o, b.c)) - top)} />
            </g>
          );
        })}

        <defs>
          <clipPath id="sc-clip">
            <rect x={0} y={0} width={zoneRight} height={height - BOTTOM} />
          </clipPath>
        </defs>
        {layers.has("trendlines") &&
          scan.trendlines.map((t) => {
            const i1 = indexOf(t.from.t);
            const i2 = indexOf(t.to.t);
            const slope = i2 === i1 ? 0 : (t.to.price - t.from.price) / (i2 - i1);
            const extra = (zoneRight - plotRight) / step;
            return (
              <line
                key={t.kind}
                clipPath="url(#sc-clip)"
                className={`sc-trend ${t.kind}`}
                x1={x(i1)}
                y1={y(t.from.price)}
                x2={x(i2) + extra * step}
                y2={y(t.to.price + slope * extra)}
              />
            );
          })}

        {levelTags.map(({ l }, k) => (
          <g key={`${l.kind}${l.price}`} className={`sc-level ${l.kind} ${l.strength}`}>
            <line x1={0} x2={zoneRight} y1={y(l.price)} y2={y(l.price)} />
            <rect x={zoneRight + 2} y={tagYs[k] - 9} width={AXIS - 4} height={18} rx={4} />
            <text x={zoneRight + 7} y={tagYs[k] + 4}>
              {l.kind === "support" ? "S" : "R"} {short(l.price)}
            </text>
          </g>
        ))}

        {layers.has("outcomes") &&
          outcomes.map((o, k) => {
            const ty = y(o.target!);
            const mid = (lastX + endX) / 2;
            return (
              <g key={o.name} className={`sc-outcome ${o.bias}`}>
                <path d={`M ${lastX} ${lastY} C ${mid} ${lastY}, ${mid} ${ty}, ${endX} ${ty}`} />
                <circle cx={endX} cy={ty} r={4.5} />
                {!narrow && (
                  <text x={endX + 8} y={outcomeYs[k] + 4}>
                    {["X", "Y"][k]} {short(o.target!)}
                  </text>
                )}
              </g>
            );
          })}

        <line className="sc-last" x1={0} x2={zoneRight} y1={lastY} y2={lastY} />
        <circle className="sc-last-dot" cx={lastX} cy={lastY} r={4} />
        <g className="sc-last-tag">
          <rect x={zoneRight + 2} y={lastTagY - 9} width={AXIS - 4} height={18} rx={4} />
          <text x={zoneRight + 7} y={lastTagY + 4}>
            {short(last.c)}
          </text>
        </g>

        {[0, Math.floor(n / 2), n - 1].map((i, k) => (
          <text
            key={i}
            className="sc-date"
            x={k === 0 ? 2 : k === 2 ? plotRight - 2 : x(i)}
            y={height - 8}
            textAnchor={k === 0 ? "start" : k === 2 ? "end" : "middle"}
          >
            {dateText(bars[i].t, scan.tf)}
          </text>
        ))}

        {h && hover !== null && <line className="sc-cross" x1={x(hover)} x2={x(hover)} y1={0} y2={height - BOTTOM} />}
      </svg>
      {h && (
        <div className="sc-hover mono">
          <span>{dateText(h.t, scan.tf)}</span>
          <span>O {short(h.o)}</span>
          <span>H {short(h.h)}</span>
          <span>L {short(h.l)}</span>
          <span className={h.c >= h.o ? "pos" : "neg"}>C {short(h.c)}</span>
        </div>
      )}
    </div>
  );
}
