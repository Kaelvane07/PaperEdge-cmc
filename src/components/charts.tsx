import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Trade } from "../lib/types";
import { dailyPnl, edgeVerdict, equityCurve, type Group } from "../lib/stats";
import { dayKey, money, NO_VALUE, num, pct } from "../lib/format";
import { useStore } from "../lib/store";
import { Money } from "./ui";
import { MONO } from "../lib/fonts";

const tooltipStyle = {
  contentStyle: {
    background: "#111113",
    border: "1px solid #2e2e33",
    borderRadius: 10,
    fontWeight: 500,
    fontSize: 12.5,
    fontFamily: MONO,
  },
  labelStyle: { color: "#a0a0ab" },
  itemStyle: { color: "#f4f4f6" },
};

export function EquityChart({ trades, height = 260, start = 0 }: { trades: Trade[]; height?: number; start?: number }) {
  const cur = useStore((s) => s.settings.currency);
  const data = useMemo(
    () => [{ i: 0, date: "", equity: start, pnl: 0, symbol: "" }, ...equityCurve(trades, start)],
    [trades, start],
  );
  const last = data[data.length - 1]?.equity ?? 0;
  const up = last >= start;
  const color = up ? "#5dd4a8" : "#ff6b6b";
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 10, right: 6, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="eqfill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity={0.18} />
            <stop offset="1" stopColor={color} stopOpacity={0} />
          </linearGradient>
          <linearGradient id="eqline" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ab9ff2" />
            <stop offset="1" stopColor={color} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="#1f1f23" strokeDasharray="3 6" vertical={false} />
        <XAxis dataKey="i" tick={false} axisLine={false} tickLine={false} />
        <YAxis
          tickFormatter={(v) => money(v, cur, { compact: true })}
          tick={{ fill: "#8c8c96", fontSize: 11, fontWeight: 700 }}
          axisLine={false}
          tickLine={false}
          width={64}
          domain={["auto", "auto"]}
        />
        <ReferenceLine y={start} stroke="#2e2e33" strokeDasharray="4 4" />
        <Tooltip
          {...tooltipStyle}
          formatter={(v) => [money(Number(v), cur), "Equity"]}
          labelFormatter={(_, p) =>
            p?.[0]?.payload ? `#${p[0].payload.i} · ${p[0].payload.symbol} · ${p[0].payload.date}` : ""
          }
        />
        <Area
          type="monotone"
          dataKey="equity"
          stroke={color}
          strokeWidth={2}
          fill="url(#eqfill)"
          animationDuration={1200}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

const cellValue = (n: number) =>
  `${n > 0 ? "+" : n < 0 ? "-" : ""}${new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(Math.abs(n)).toLowerCase()}`;

export function CalendarHeat({ trades, onDay }: { trades: Trade[]; onDay?: (day: string) => void }) {
  const cur = useStore((s) => s.settings.currency);
  const [offset, setOffset] = useState(0);
  const map = useMemo(() => dailyPnl(trades), [trades]);
  const base = new Date();
  const month = new Date(base.getFullYear(), base.getMonth() + offset, 1);
  const daysIn = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const lead = month.getDay();
  const max = Math.max(1, ...[...map.values()].map((d) => Math.abs(d.pnl)));
  let monthNet = 0,
    green = 0,
    red = 0;
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(<div key={"e" + i} className="cal-d empty" />);
  for (let d = 1; d <= daysIn; d++) {
    const k = dayKey(new Date(month.getFullYear(), month.getMonth(), d).toISOString());
    const v = map.get(k);
    if (v) {
      monthNet += v.pnl;
      if (v.pnl > 0) green++;
      else if (v.pnl < 0) red++;
    }
    const a = v ? 0.1 + 0.24 * Math.min(1, Math.abs(v.pnl) / max) : 0;
    const bg = v ? (v.pnl >= 0 ? `rgba(93,212,168,${a})` : `rgba(255,107,107,${a})`) : undefined;
    const isToday = k === dayKey(new Date().toISOString());
    cells.push(
      <div
        key={k}
        className={`cal-d ${v ? "traded" : ""} ${isToday ? "today" : ""}`}
        style={{ background: bg, cursor: v && onDay ? "pointer" : "default" }}
        onClick={() => v && onDay?.(k)}
        title={v ? `${v.count} trades · ${money(v.pnl, cur)}` : ""}
      >
        <span className="n">{d}</span>
        {v && (
          <span className="v" style={{ color: v.pnl >= 0 ? "#d5fff0" : "#ffe0e3" }}>
            {cellValue(v.pnl)}
          </span>
        )}
      </div>,
    );
  }
  return (
    <div>
      <div className="row between wrap" style={{ marginBottom: 12 }}>
        <div className="row">
          <button className="btn icon ghost sm" onClick={() => setOffset(offset - 1)} aria-label="Previous month">
            <ChevronLeft size={18} />
          </button>
          <div className="bold" style={{ minWidth: 130, textAlign: "center" }}>
            {month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
          </div>
          <button
            className="btn icon ghost sm"
            onClick={() => setOffset(Math.min(0, offset + 1))}
            disabled={offset >= 0}
            aria-label="Next month"
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="row small">
          <span className="chip good">{green} green</span>
          <span className="chip bad">{red} red</span>
          <Money v={monthNet} className="bold" />
        </div>
      </div>
      <div className="cal">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
          <div key={d} className="cal-h">
            {d}
          </div>
        ))}
        {cells}
      </div>
    </div>
  );
}

export function PnlBars({
  groups,
  height = 220,
  metric = "net",
}: {
  groups: Group[];
  height?: number;
  metric?: "net" | "expectancy" | "winRate";
}) {
  const cur = useStore((s) => s.settings.currency);
  const data = groups.map((g) => ({
    name: g.label,
    v: metric === "winRate" ? g.s.winRate * 100 : g.s[metric],
    n: g.s.count,
  }));
  return (
    <ResponsiveContainer width="100%" height={Math.max(height, data.length * 30 + 34)}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="#1f1f23" strokeDasharray="3 6" horizontal={false} />
        <XAxis
          type="number"
          tick={{ fill: "#8c8c96", fontSize: 11 }}
          axisLine={false}
          tickLine={false}
          minTickGap={14}
          tickFormatter={(v) =>
            metric === "winRate"
              ? `${v}%`
              : money(v, cur, { compact: true }).replace(/\.0+(?=k?$)|(?<=\.\d)0(?=k)/g, "")
          }
        />
        <YAxis
          type="category"
          dataKey="name"
          width={104}
          interval={0}
          tick={{ fill: "#a0a0ab", fontSize: 11 }}
          axisLine={false}
          tickLine={false}
          tickFormatter={(name: string) => (name.length > 16 ? `${name.slice(0, 15)}…` : name)}
        />
        <ReferenceLine x={metric === "winRate" ? 50 : 0} stroke="#2e2e33" />
        <Tooltip
          {...tooltipStyle}
          cursor={{ fill: "rgba(255,255,255,0.04)" }}
          formatter={(v, _n, p) => [
            metric === "winRate" ? `${num(Number(v), 1)}%` : money(Number(v), cur),
            `${p.payload.n} trades`,
          ]}
        />
        <Bar dataKey="v" radius={[8, 8, 8, 8]} maxBarSize={38} animationDuration={900}>
          {data.map((d, i) => (
            <Cell key={i} fill={(metric === "winRate" ? d.v >= 50 : d.v >= 0) ? "#5dd4a8" : "#ff6b6b"} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function RHistogram({ trades }: { trades: { r: number }[] }) {
  const buckets = [
    { name: "≤-2R", min: -Infinity, max: -2 },
    { name: "-2..-1", min: -2, max: -1 },
    { name: "-1..0", min: -1, max: 0 },
    { name: "0..1", min: 0, max: 1 },
    { name: "1..2", min: 1, max: 2 },
    { name: "2..3", min: 2, max: 3 },
    { name: "≥3R", min: 3, max: Infinity },
  ];
  const data = buckets.map((b) => ({
    name: b.name,
    v: trades.filter((t) => t.r > b.min && t.r <= b.max).length,
    pos: b.min >= 0,
  }));
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 8, right: 4, left: -20, bottom: 0 }}>
        <CartesianGrid stroke="#1f1f23" strokeDasharray="3 6" vertical={false} />
        <XAxis
          dataKey="name"
          tick={{ fill: "#a0a0ab", fontSize: 11, fontWeight: 700 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis tick={{ fill: "#8c8c96", fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
        <Tooltip {...tooltipStyle} cursor={{ fill: "rgba(255,255,255,0.04)" }} formatter={(v) => [v, "trades"]} />
        <Bar dataKey="v" radius={[8, 8, 8, 8]} maxBarSize={44}>
          {data.map((d, i) => (
            <Cell key={i} fill={d.pos ? "#5dd4a8" : "#ff6b6b"} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function BreakdownTable({
  groups,
  showEdge = false,
  empty = "No data yet",
  compact = false,
}: {
  groups: Group[];
  showEdge?: boolean;
  empty?: string;
  compact?: boolean;
}) {
  if (!groups.length) return <div className="empty small">{empty}</div>;
  const maxAbs = Math.max(1, ...groups.map((g) => Math.abs(g.s.net)));
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Name</th>
            <th className="r">Trades</th>
            <th className="r">Win %</th>
            {!compact && <th className="r">PF</th>}
            <th className="r">Avg R</th>
            {!compact && <th className="r">Exp / trade</th>}
            <th className="r">Net</th>
            {!compact && <th className="hide-mobile" style={{ width: 140 }} />}
            {showEdge && <th>Verdict</th>}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => {
            const v = edgeVerdict(g.s);
            return (
              <tr key={g.key}>
                <td className="bold">{g.label}</td>
                <td className="r mono">{g.s.count}</td>
                <td className="r mono">{pct(g.s.winRate, 0)}</td>
                {!compact && <td className="r mono">{num(g.s.profitFactor)}</td>}
                <td className="r mono">{g.s.avgR !== undefined ? g.s.avgR.toFixed(2) : NO_VALUE}</td>
                {!compact && (
                  <td className="r">
                    <Money v={g.s.expectancy} />
                  </td>
                )}
                <td className="r bold">
                  <Money v={g.s.net} />
                </td>
                {!compact && (
                  <td className="hide-mobile">
                    <div className="bar" style={{ background: "transparent" }}>
                      <i
                        style={{
                          width: `${(Math.abs(g.s.net) / maxAbs) * 100}%`,
                          background: g.s.net >= 0 ? "var(--mint)" : "var(--coral)",
                        }}
                      />
                    </div>
                  </td>
                )}
                {showEdge && (
                  <td>
                    <span className={`chip ${v.tone}`} title={v.hint}>
                      {v.label}
                    </span>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
