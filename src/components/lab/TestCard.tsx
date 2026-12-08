import { useState, type ReactNode } from "react";
import { Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BookmarkCheck, BookmarkPlus, ChevronDown, RotateCcw, SlidersHorizontal } from "lucide-react";
import { NO_VALUE, uid } from "../../lib/format";
import { useStore } from "../../lib/store";
import { pctText } from "../../lib/fees";
import { dateTime, priceText, shortDate, signed, toneOf, useSession } from "../../lib/api";
import {
  START_EQUITY,
  describeStrategy,
  sameTest,
  summary,
  type Frame,
  type Period,
  type Tested,
  type TestResult,
} from "../../lib/lab";

const VERDICT: Record<TestResult["verdict"], [string, string]> = {
  none: ["Never triggered", ""],
  few: ["Too few trades", "warn"],
  losing: ["Lost money", "bad"],
  fragile: ["Failed recently", "warn"],
  held: ["Held up recently", "good"],
};
const REASON: Record<string, string> = {
  rule: "Exit rule",
  stop: "Stop",
  target: "Target",
  liquidated: "Liquidated",
  end: "Test ended",
};
const axis = { axisLine: false, tickLine: false, tick: { fill: "#85858f", fontSize: 11 } } as const;

function PeriodRow({ label, period }: { label: string; period: Period }) {
  return (
    <tr>
      <td>{label}</td>
      <td className="r mono">{period.trades}</td>
      <td className="r mono">{period.winRate === null ? NO_VALUE : `${period.winRate.toFixed(0)}%`}</td>
      <td className={`r mono ${toneOf(period.returnPct)}`}>{signed(period.returnPct, 1)}</td>
    </tr>
  );
}

const pct = (v: number | undefined, sign = true) => {
  if (v === undefined || !Number.isFinite(v)) return "-";
  const body = Math.abs(v) >= 1000 ? Math.round(Math.abs(v)).toLocaleString("en-US") : Math.abs(v).toFixed(1);
  return `${sign ? (v > 0 ? "+" : v < 0 ? "-" : "") : ""}${body}%`;
};
const YEAR = 365.25 * 86_400_000;

function VsHolding({ result: r }: { result: TestResult }) {
  const long = r.to - r.from > YEAR;
  const rows: [string, string, string, string, string][] = [
    ["Return", pct(r.total.returnPct), pct(r.holdPct), toneOf(r.total.returnPct), toneOf(r.holdPct)],
    ...(long && r.perYearPct !== undefined
      ? [
          [
            "Per year",
            pct(r.perYearPct),
            pct(r.holdPerYearPct),
            toneOf(r.perYearPct),
            toneOf(r.holdPerYearPct ?? 0),
          ] as [string, string, string, string, string],
        ]
      : []),
    [
      "Worst drop",
      pct(-r.drawdownPct, true),
      pct(r.holdDrawdownPct === undefined ? undefined : -r.holdDrawdownPct),
      "",
      "",
    ],
    ["Time in market", pct(r.exposurePct, false), r.exposurePct === undefined ? "-" : "100%", "", ""],
  ];
  return (
    <table className="vs-hold">
      <thead>
        <tr>
          <th />
          <th className="r">This strategy</th>
          <th className="r">Buy and hold</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([k, mine, hold, mineTone, holdTone]) => (
          <tr key={k}>
            <td>{k}</td>
            <td className={`r mono strong ${mineTone}`}>{mine}</td>
            <td className={`r mono ${holdTone}`}>{hold}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function GrowthChart({ result: r, color }: { result: TestResult; color: string }) {
  const data = r.curve.map((p) => ({
    t: p.t,
    mine: Math.max(p.value / START_EQUITY, 0.001),
    hold: p.hold === undefined ? undefined : Math.max(p.hold / START_EQUITY, 0.001),
  }));
  const all = data.flatMap((d) => (d.hold === undefined ? [d.mine] : [d.mine, d.hold]));
  const log = Math.max(...all) / Math.min(...all) > 8;
  const long = r.to - r.from > YEAR;
  const when = (t: number) =>
    new Date(t).toLocaleDateString(
      "en-US",
      long ? { month: "short", year: "numeric" } : { month: "short", day: "numeric" },
    );
  return (
    <div className="growth">
      <div className="growth-key tiny dim">
        <span>
          <i style={{ background: color }} /> This strategy
        </span>
        {data[0]?.hold !== undefined && (
          <span>
            <i className="dashed" /> Buy and hold
          </span>
        )}
        {log && <span>log scale</span>}
      </div>
      <ResponsiveContainer width="100%" height={170}>
        <AreaChart data={data} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
          <XAxis
            dataKey="t"
            type="number"
            domain={["dataMin", "dataMax"]}
            tickFormatter={when}
            minTickGap={48}
            {...axis}
          />
          <YAxis
            width={58}
            scale={log ? "log" : "auto"}
            domain={["auto", "auto"]}
            allowDataOverflow
            tickFormatter={(v) => pct((Number(v) - 1) * 100)}
            {...axis}
          />
          <ReferenceLine y={1} stroke="#2e2e33" strokeDasharray="4 4" />
          <ReferenceLine
            x={r.splitAt}
            stroke="#83838d"
            strokeDasharray="4 4"
            label={{ value: "Recent 30%", position: "insideTopLeft", fill: "#83838d", fontSize: 10 }}
          />
          <Tooltip
            contentStyle={{ background: "#111113", border: "1px solid #2e2e33", borderRadius: 10 }}
            labelFormatter={(t) => dateTime(Number(t))}
            formatter={(v, name) => [pct((Number(v) - 1) * 100), name === "mine" ? "This strategy" : "Buy and hold"]}
          />
          <Area
            dataKey="hold"
            stroke="#6b6b75"
            strokeDasharray="4 3"
            strokeWidth={1.4}
            fill="transparent"
            isAnimationActive={false}
          />
          <Area dataKey="mine" stroke={color} strokeWidth={1.8} fill="transparent" isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

interface Actions {
  saveAs?: { asset: string; symbol: string; tf: Frame };
  share?: ReactNode;
  edited?: boolean;
  editing?: boolean;
  onCustomize?: () => void;
  onUndo?: () => void;
}

export function TestCard({ strategy, result, saveAs, share, edited, editing, onCustomize, onUndo }: Tested & Actions) {
  const [open, setOpen] = useState(false);
  const save = useStore((s) => s.upsertStrategy);
  const saved = useStore((s) =>
    saveAs ? s.strategies.find((x) => x.backtest && sameTest(x.backtest, { ...saveAs, strategy })) : undefined,
  );
  const say = useSession((s) => s.say);
  const [label, tone] = VERDICT[result.verdict];
  const rules = describeStrategy(strategy);
  const color = result.total.returnPct >= 0 ? "#5dd4a8" : "#ff6b6b";
  const year = (t: number) => `${shortDate(t)}, ${new Date(t).getFullYear()}`;

  const keep = () => {
    if (!saveAs) return;
    if (saved) return say(`Already saved as "${saved.name}" under Strategies.`);
    save({
      id: uid(),
      name: strategy.name,
      color: "#7cc4ff",
      rules,
      description: "",
      backtest: { strategy, ...saveAs, ...summary(result), testedAt: Date.now() },
    });
    say("Saved. Find it under Strategies.");
  };

  return (
    <article className="card test-card">
      <header>
        <div className="grow">
          <h3>{strategy.name}</h3>
          {edited && <span className="chip info">Customized</span>}
          <span className="tiny dim">
            {year(result.from)} to {year(result.to)}
          </span>
        </div>
        <span className={`chip ${tone}`}>{label}</span>
      </header>
      <VsHolding result={result} />
      <GrowthChart result={result} color={color} />
      <div className="test-mini">
        <span>
          <small>Trades</small> <b className="mono">{result.total.trades}</b>
        </span>
        <span>
          <small>Winners</small>{" "}
          <b className="mono">{result.total.winRate === null ? "-" : `${result.total.winRate.toFixed(0)}%`}</b>
        </span>
        <span>
          <small>Profit factor</small> <b className="mono">{result.total.profitFactor?.toFixed(2) ?? "-"}</b>
        </span>
      </div>
      <table className="table periods">
        <thead>
          <tr>
            <th>Period</th>
            <th className="r">Trades</th>
            <th className="r">Wins</th>
            <th className="r">Return</th>
          </tr>
        </thead>
        <tbody>
          <PeriodRow label="Earlier 70%" period={result.earlier} />
          <PeriodRow label="Recent 30%" period={result.recent} />
        </tbody>
      </table>
      <ul className="rule-text">
        {rules.map((r) => (
          <li key={r}>{r}</li>
        ))}
        <li>Fee {pctText(result.feePct)} a side, plus 0.02% slippage</li>
      </ul>
      <div className="test-actions">
        {saveAs && (
          <button className={`btn sm ${saved ? "done" : ""}`} onClick={keep} aria-pressed={!!saved}>
            {saved ? <BookmarkCheck size={14} /> : <BookmarkPlus size={14} />} {saved ? "Saved" : "Save"}
          </button>
        )}
        {share}
        {onCustomize && (
          <button className={`btn sm ${editing ? "primary" : ""}`} aria-expanded={editing} onClick={onCustomize}>
            <SlidersHorizontal size={14} /> {editing ? "Close config" : "Customize"}
          </button>
        )}
        {onUndo && (
          <button className="btn sm ghost" onClick={onUndo}>
            <RotateCcw size={14} /> AI's version
          </button>
        )}
        {result.trades.length > 0 && (
          <button className="btn sm ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
            Trades <ChevronDown size={14} className={open ? "flip" : ""} />
          </button>
        )}
      </div>
      {open && (
        <div className="table-wrap test-trades">
          <table className="table">
            <thead>
              <tr>
                <th>Closed</th>
                <th className="r">Entry</th>
                <th className="r">Exit</th>
                <th>Reason</th>
                <th className="r">Result</th>
              </tr>
            </thead>
            <tbody>
              {result.trades.map((t, i) => (
                <tr key={i}>
                  <td>{dateTime(t.closedAt)}</td>
                  <td className="r mono">{priceText(t.entry)}</td>
                  <td className="r mono">{priceText(t.exit)}</td>
                  <td>{REASON[t.reason]}</td>
                  <td className={`r mono ${toneOf(t.pnl)}`}>{signed(t.pct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}

export function TestSkeleton() {
  return (
    <div className="card test-card skeleton" role="status" aria-label="Running the test">
      <span className="bone" style={{ width: "45%", height: 18 }} />
      <span className="bone" style={{ height: 48, marginTop: 18 }} />
      <span className="bone" style={{ height: 150, marginTop: 14 }} />
      <span className="bone" style={{ height: 70, marginTop: 14 }} />
    </div>
  );
}
