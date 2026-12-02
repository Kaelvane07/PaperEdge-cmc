import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Minus, Plus } from "lucide-react";
import { priceText, type Bar } from "../../lib/api";
import { MONO } from "../../lib/fonts";

export interface ChartLine {
  price: number;
  label: string;
  color: string;
}
interface Props {
  bars: Bar[];
  height?: number;
  kind?: "candles" | "line";
  lines?: ChartLine[];
  posted?: { t: number; price: number };
  interactive?: boolean;
  ema?: boolean;
}

const COLORS = {
  up: "#5dd4a8",
  down: "#ff6b6b",
  grid: "#19191c",
  text: "#85858f",
  line: "#f4f4f6",
  fast: "#a0a0ab",
  slow: "#55555e",
  ink: "#000",
};
const FONT = `11px ${MONO}`;

function emaOf(bars: Bar[], n: number) {
  const k = 2 / (n + 1);
  let v = bars[0]?.c ?? 0;
  return bars.map((b) => (v += (b.c - v) * k));
}

export function PriceChart({
  bars,
  height = 380,
  kind = "candles",
  lines = [],
  posted,
  interactive = true,
  ema = false,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [view, setView] = useState({ count: 0, offset: 0 });
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ x: number; offset: number } | null>(null);

  useEffect(() => {
    const el = canvas.current!.parentElement!;
    const observer = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const right = Math.max(
    52,
    10 +
      6.8 *
        priceText(
          Math.max(
            0,
            ...bars.map((b) => b.h),
            ...lines.map((l) => (l.price < (bars[bars.length - 1]?.c ?? 0) * 3 ? l.price : 0)),
          ),
        ).length,
  );
  const plot = Math.max(1, width - right);
  const wanted = interactive ? view.count || Math.max(30, Math.round(plot / 7)) : bars.length;
  const count = Math.max(1, Math.min(wanted, bars.length));
  const offset = Math.max(0, Math.min(view.offset, bars.length - count));
  const step = plot / count;

  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!el || !g || !width) return;
    const dpr = window.devicePixelRatio || 1;
    el.width = width * dpr;
    el.height = height * dpr;
    g.scale(dpr, dpr);
    g.clearRect(0, 0, width, height);
    if (!bars.length) return;

    const first = bars.length - count - offset;
    const shown = bars.slice(first, first + count);
    let hi = Math.max(...shown.map((b) => (kind === "line" ? b.c : b.h)));
    let lo = Math.min(...shown.map((b) => (kind === "line" ? b.c : b.l)));
    const natural = hi - lo || hi * 0.01;

    const reach = natural * (kind === "line" ? 6 : 0.8);
    for (const l of lines) {
      if (l.price > lo - reach && l.price < hi + reach) {
        hi = Math.max(hi, l.price);
        lo = Math.min(lo, l.price);
      }
    }
    if (posted) {
      hi = Math.max(hi, posted.price);
      lo = Math.min(lo, posted.price);
    }
    const pad = (hi - lo || hi * 0.01) * 0.1;
    hi += pad;
    lo -= pad;

    const bottom = height - 22;
    const x = (i: number) => (i + 0.5) * step;
    const y = (p: number) => ((hi - p) / (hi - lo)) * bottom;
    const intraday = bars.length > 1 && bars[1].t - bars[0].t < 86_400_000;
    const span = shown[shown.length - 1].t - shown[0].t;
    const label = (t: number) =>
      new Date(t).toLocaleString(
        undefined,
        intraday && span < 2.5 * 86_400_000
          ? { hour: "2-digit", minute: "2-digit" }
          : { month: "short", day: "numeric" },
      );

    g.font = FONT;
    g.textBaseline = "middle";
    const rows = height < 220 ? 2 : 5;

    const tagged = lines.map((l) => y(l.price));
    if (interactive) tagged.push(y(bars[bars.length - 1].c));
    for (let i = 0; i < rows; i++) {
      const at = ((i + 0.5) / rows) * bottom;
      g.fillStyle = COLORS.grid;
      g.fillRect(0, at, plot, 1);
      g.fillStyle = COLORS.text;
      if (tagged.every((t) => Math.abs(t - at) >= 16))
        g.fillText(priceText(hi - (at / bottom) * (hi - lo)), plot + 6, at);
    }
    g.textAlign = "center";
    const ticks = Math.max(2, Math.floor(plot / 120));
    let previous = "";
    for (let i = 0; i < ticks; i++) {
      const at = Math.min(count - 1, Math.floor(((i + 0.5) / ticks) * count));
      const tick = label(shown[at].t);
      if (tick !== previous) g.fillText(tick, x(at), height - 9);
      previous = tick;
    }
    g.textAlign = "left";

    const path = (values: number[], color: string, w: number) => {
      g.beginPath();
      values.forEach((v, i) => g.lineTo(x(i), y(v)));
      g.strokeStyle = color;
      g.lineWidth = w;
      g.stroke();
    };

    g.save();
    g.beginPath();
    g.rect(0, 0, plot, bottom);
    g.clip();
    if (kind === "line")
      path(
        shown.map((b) => b.c),
        COLORS.line,
        1.6,
      );
    else {
      const body = Math.max(1, step * 0.68);
      const maxVolume = Math.max(...shown.map((b) => b.v));
      shown.forEach((b, i) => {
        const color = b.c >= b.o ? COLORS.up : COLORS.down;
        g.fillStyle = color;
        if (maxVolume) {
          const h = (b.v / maxVolume) * bottom * 0.14;
          g.globalAlpha = 0.2;
          g.fillRect(x(i) - body / 2, bottom - h, body, h);
          g.globalAlpha = 1;
        }
        g.fillRect(x(i) - 0.5, y(b.h), 1, Math.max(1, y(b.l) - y(b.h)));
        g.fillRect(x(i) - body / 2, y(Math.max(b.o, b.c)), body, Math.max(1, Math.abs(y(b.o) - y(b.c))));
      });
    }
    if (ema) {
      path(emaOf(bars, 20).slice(first, first + count), COLORS.fast, 1.2);
      path(emaOf(bars, 50).slice(first, first + count), COLORS.slow, 1.2);
    }
    g.restore();

    const tag = (price: number, color: string) => {
      g.fillStyle = color;
      g.fillRect(plot, y(price) - 9, right, 18);
      g.fillStyle = COLORS.ink;
      g.fillText(priceText(price), plot + 6, y(price));
    };
    const last = bars[bars.length - 1];
    const levels = [...lines];

    if (interactive) levels.push({ price: last.c, label: "", color: last.c >= last.o ? COLORS.up : COLORS.down });
    for (const l of levels) {
      if (l.price < lo || l.price > hi) continue;
      g.setLineDash([3, 4]);
      g.strokeStyle = l.color;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(0, y(l.price));
      g.lineTo(plot, y(l.price));
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = l.color;
      g.fillText(l.label, 6, y(l.price) + (y(l.price) < 18 ? 9 : -8));
      tag(l.price, l.color);
    }

    if (posted) {
      let at = shown.findIndex((b) => b.t > posted.t) - 1;
      if (at === -2) at = count - 1;
      if (at >= 0) {
        g.fillStyle = "#2e2e33";
        g.fillRect(x(at), 0, 1, bottom);
        g.beginPath();
        g.arc(x(at), y(posted.price), 5, 0, 7);
        g.fillStyle = COLORS.line;
        g.fill();
        g.strokeStyle = COLORS.ink;
        g.lineWidth = 2;
        g.stroke();
      }
    }

    if (hover && hover.x < plot && hover.y < bottom) {
      const i = Math.min(count - 1, Math.floor(hover.x / step));
      const b = shown[i];
      g.fillStyle = "#3a3a40";
      g.fillRect(x(i), 0, 1, bottom);
      g.fillRect(0, hover.y, plot, 1);
      tag(hi - (hover.y / bottom) * (hi - lo), COLORS.line);
      const info = [
        new Date(b.t).toLocaleString(),
        `O ${priceText(b.o)}  H ${priceText(b.h)}`,
        `L ${priceText(b.l)}  C ${priceText(b.c)}`,
      ];
      const w = Math.max(...info.map((s) => g.measureText(s).width)) + 12;
      g.fillStyle = "rgba(0,0,0,.88)";
      g.fillRect(4, 4, w, 52);
      g.fillStyle = COLORS.line;
      info.forEach((s, n) => g.fillText(s, 10, 15 + n * 15));
    }
  }, [bars, width, height, kind, lines, posted, hover, count, offset, step, plot, right, ema]);

  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - box.left;
    if (drag.current)
      setView((v) => ({
        ...v,
        offset: Math.max(
          0,
          Math.min(bars.length - count, drag.current!.offset + Math.round((x - drag.current!.x) / step)),
        ),
      }));
    setHover({ x, y: e.clientY - box.top });
  };
  const zoom = (factor: number) =>
    setView((v) => ({ ...v, count: Math.max(20, Math.min(bars.length, Math.round(count * factor))) }));

  return (
    <div className="chart-box" style={{ height }}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={bars.length ? `Price chart, last ${priceText(bars[bars.length - 1].c)}` : "Price chart"}
        style={{ width: "100%", height, touchAction: "pan-y", cursor: interactive ? "crosshair" : undefined }}
        {...(interactive && {
          onPointerDown: (e: PointerEvent<HTMLCanvasElement>) => {
            drag.current = { x: e.clientX - e.currentTarget.getBoundingClientRect().left, offset };
            e.currentTarget.setPointerCapture(e.pointerId);
          },
          onPointerMove: move,
          onPointerUp: () => {
            drag.current = null;
          },
          onPointerCancel: () => {
            drag.current = null;
          },
          onPointerLeave: () => setHover(null),
        })}
      />
      {interactive && bars.length > 20 && (
        <div className="chart-zoom">
          <button onClick={() => zoom(0.7)} aria-label="Zoom in">
            <Plus size={14} />
          </button>
          <button onClick={() => zoom(1.4)} aria-label="Zoom out">
            <Minus size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
