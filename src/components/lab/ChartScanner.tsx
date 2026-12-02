import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, Bot, ScanLine } from "lucide-react";
import { api, assetPath, priceText, useSession, type ChartScan, type Found } from "../../lib/api";
import { SCAN_RANGES } from "../../../server/lab/chartScan.mjs";
import { SymbolDot } from "../ui";
import { SearchBox } from "../practice/shared";
import { ScanReport, lower } from "./ScanReport";
import { ScanChart, type Layer } from "./ScanChart";

type Market = Pick<Found, "id" | "symbol">;
type Frame = "1h" | "4h" | "1d";

const POPULAR: Market[] = [
  { id: "c:BTC", symbol: "BTC" },
  { id: "c:ETH", symbol: "ETH" },
  { id: "c:SOL", symbol: "SOL" },
  { id: "c:XRP", symbol: "XRP" },
  { id: "c:DOGE", symbol: "DOGE" },
];
const FRAMES: Record<Frame, string> = { "1h": "1H", "4h": "4H", "1d": "1D" };
const RANGE_TEXT: Record<string, string> = {
  "3d": "3 days",
  "7d": "1 week",
  "14d": "2 weeks",
  "30d": "1 month",
  "60d": "2 months",
  "3m": "3 months",
  "6m": "6 months",
  "1y": "1 year",
};
const LAYERS: Record<Layer, string> = {
  levels: "Support and resistance",
  trendlines: "Trendlines",
  outcomes: "Possible outcomes",
};
const RANK = { high: 3, medium: 2, low: 1 } as const;

const pctFrom = (price: number, last: number) =>
  `${price >= last ? "+" : ""}${(((price - last) / last) * 100).toFixed(1)}%`;

function Chance({ value }: { value: "low" | "medium" | "high" }) {
  const n = RANK[value];
  return (
    <span className="chance" aria-label={`${value} chance`}>
      {[1, 2, 3].map((i) => (
        <i key={i} className={i <= n ? "on" : ""} />
      ))}
      <span className="tiny dim">{value}</span>
    </span>
  );
}

function botMessage(scan: ChartScan) {
  const sup = scan.levels.filter((l) => l.kind === "support").map((l) => priceText(l.price));
  const res = scan.levels.filter((l) => l.kind === "resistance").map((l) => priceText(l.price));
  const main = [...scan.scenarios].sort((a, b) => RANK[b.chance] - RANK[a.chance])[0];
  return [
    `Set up a bot for ${scan.asset.symbol} on ${scan.tf} candles from this chart scan.`,
    `The chart is a ${scan.setup.name.toLowerCase()}, last price about ${priceText(scan.lastPrice)}.`,
    sup.length ? `Support: ${sup.join(", ")}.` : "",
    res.length ? `Resistance: ${res.join(", ")}.` : "",
    main ? `Main scenario: ${main.name}, when ${main.trigger}.` : "",
    "Test a rule for it, then propose a bot with $1,000 a trade in my main portfolio.",
  ]
    .filter(Boolean)
    .join(" ");
}

function Result({ scan, onBot }: { scan: ChartScan; onBot?: (text: string, market: Market) => void }) {
  const [layers, setLayers] = useState<Set<Layer>>(new Set(Object.keys(LAYERS) as Layer[]));
  const toggle = (l: Layer) =>
    setLayers((all) => {
      const next = new Set(all);
      if (next.has(l)) next.delete(l);
      else next.add(l);
      return next;
    });
  const dir = scan.trend.direction;
  const DirIcon = dir === "up" ? ArrowUpRight : dir === "down" ? ArrowDownRight : ArrowRight;
  const scenarios = [...scan.scenarios].sort((a, b) => RANK[b.chance] - RANK[a.chance]);

  return (
    <div className="col scan-result">
      <div className="row between wrap">
        <div className="row wrap">
          <b className="scan-title">
            {scan.asset.symbol} · {FRAMES[scan.tf as Frame] ?? scan.tf} · {RANGE_TEXT[scan.range] ?? scan.range}
          </b>
          <span className={`chip trend-${dir}`}>
            <DirIcon size={14} /> {dir === "sideways" ? "Sideways" : dir === "up" ? "Uptrend" : "Downtrend"},{" "}
            {scan.trend.strength}
          </span>
          <span className="chip mono">
            {priceText(scan.lastPrice)}{" "}
            <span className={scan.changePct >= 0 ? "pos" : "neg"}>
              {scan.changePct >= 0 ? "+" : ""}
              {scan.changePct.toFixed(1)}%
            </span>
          </span>
        </div>
        <Link className="btn sm" to={assetPath(scan.asset.id)}>
          Trade {scan.asset.symbol}
        </Link>
      </div>

      <ScanReport scan={scan} />

      <div className="card col scan-chart-card" data-guide="scan-chart">
        <div className="row between wrap">
          <span className="card-title">On the real chart</span>
          <div className="chips scan-layers" role="group" aria-label="What to draw">
            {(Object.keys(LAYERS) as Layer[]).map((l) => (
              <button
                key={l}
                type="button"
                className={`chip ${layers.has(l) ? "on" : ""}`}
                aria-pressed={layers.has(l)}
                onClick={() => toggle(l)}
              >
                {LAYERS[l]}
              </button>
            ))}
          </div>
        </div>
        <ScanChart scan={scan} layers={layers} />
        <span className="tiny dim">{scan.trend.summary}</span>
      </div>

      <div className={`card col scan-risk ${scan.risk.level === "low" ? "" : "warn"}`} role="note">
        <div className="row">
          <AlertTriangle size={18} />
          <b>Risk: {scan.risk.level}</b>
        </div>
        <span>{scan.risk.warning}</span>
        <ul className="small">
          {scan.risk.points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </div>

      <div className="col">
        <span className="label">Possible outcomes</span>
        <div className="scan-outcomes">
          {scenarios.map((s) => {
            const Icon = s.bias === "up" ? ArrowUpRight : s.bias === "down" ? ArrowDownRight : ArrowRight;
            return (
              <div key={s.name} className={`card col scan-outcome-card ${s.bias}`}>
                <div className="row between">
                  <b className="row">
                    <Icon size={16} className={s.bias === "up" ? "pos" : s.bias === "down" ? "neg" : "dim"} />
                    {s.name}
                  </b>
                  <Chance value={s.chance} />
                </div>
                <span className="small">
                  <span className="dim">If </span>
                  {lower(s.trigger)}
                </span>
                <div className="scan-outcome-nums small">
                  {s.target !== null && (
                    <span>
                      {s.bias === "sideways" ? "Around" : "Target"} <b className="mono">{priceText(s.target)}</b>{" "}
                      {s.bias !== "sideways" && <span className="dim">{pctFrom(s.target, scan.lastPrice)}</span>}
                    </span>
                  )}
                  {s.invalidation !== null && (
                    <span>
                      Wrong if <b className="mono">{priceText(s.invalidation)}</b>
                    </span>
                  )}
                </div>
                <span className="small muted">{s.detail}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="card">
        <div className="card-title">Support and resistance</div>
        <div className="table-wrap">
          <table className="table scan-levels">
            <thead>
              <tr>
                <th>Level</th>
                <th className="r">Price</th>
                <th className="r">From now</th>
                <th>Strength</th>
                <th>Why</th>
              </tr>
            </thead>
            <tbody>
              {scan.levels.map((l) => (
                <tr key={`${l.kind}${l.price}`}>
                  <td>
                    <span className={`chip ${l.kind}`}>{l.kind === "support" ? "Support" : "Resistance"}</span>
                  </td>
                  <td className="r mono">{priceText(l.price)}</td>
                  <td className="r mono dim">{pctFrom(l.price, scan.lastPrice)}</td>
                  <td className="small">{l.strength}</td>
                  <td className="small muted">{l.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card col">
        <div className="card-title">What this chart teaches</div>
        <ul className="scan-lessons small">
          {scan.beginner.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
      </div>

      {onBot && (
        <div className="card row between wrap scan-bot">
          <span className="col">
            <b>Let a bot trade this setup</b>
            <span className="small muted">
              The AI turns these levels into rules, backtests them, and proposes a bot that trades practice money.
            </span>
          </span>
          <button type="button" className="btn primary" onClick={() => onBot(botMessage(scan), scan.asset)}>
            <Bot size={15} /> Set up a bot from this chart
          </button>
        </div>
      )}
      <p className="tiny dim">
        Read from real CoinMarketCap candles: levels are where price actually turned. Outcomes are possibilities, not
        predictions, and nothing here is financial advice.
      </p>
    </div>
  );
}

export function ChartScanner({ onBot }: { onBot?: (text: string, market: Market) => void }) {
  const say = useSession((s) => s.say);
  const [market, setMarket] = useState<Market>(POPULAR[0]);
  const [tf, setTf] = useState<Frame>("1d");
  const [range, setRange] = useState("6m");
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState<ChartScan | null>(null);
  const ranges = Object.keys((SCAN_RANGES as Record<Frame, Record<string, number>>)[tf]);

  const run = async (m = market, f = tf, r = range) => {
    setBusy(true);
    try {
      setScan(await api<ChartScan>(`lab/scan?id=${encodeURIComponent(m.id)}&tf=${f}&range=${r}`));
    } catch (e) {
      say((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };
  const pickFrame = (f: Frame) => {
    const r = Object.keys((SCAN_RANGES as Record<Frame, Record<string, number>>)[f])[1];
    setTf(f);
    setRange(r);
    if (scan) void run(market, f, r);
  };
  const pickRange = (r: string) => {
    setRange(r);
    if (scan) void run(market, tf, r);
  };
  const pickMarket = (m: Market) => {
    setMarket(m);
    if (scan) void run(m, tf, range);
  };

  return (
    <div className="col scanner">
      <div className="card col scan-controls">
        <div className="col scan-row">
          <span className="label">Market</span>
          <div className="chips scan-markets">
            {POPULAR.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`chip market-chip ${market.id === m.id ? "on" : ""}`}
                data-guide={`scan-coin-${m.symbol.toLowerCase()}`}
                onClick={() => pickMarket(m)}
              >
                <SymbolDot asset={m.id} symbol={m.symbol} size={18} />
                {m.symbol}
              </button>
            ))}
            {!POPULAR.some((m) => m.id === market.id) && (
              <span className="chip market-chip on">
                <SymbolDot asset={market.id} symbol={market.symbol} size={18} />
                {market.symbol}
              </span>
            )}
          </div>
          <SearchBox placeholder="Or search any coin, stock token or gold" onPick={(f) => pickMarket(f)} />
        </div>
        <div className="row wrap scan-row">
          <div className="col">
            <span className="label">Candle size</span>
            <div className="seg" role="group" aria-label="Candle size">
              {(Object.keys(FRAMES) as Frame[]).map((f) => (
                <button key={f} type="button" className={tf === f ? "on" : ""} onClick={() => pickFrame(f)}>
                  {FRAMES[f]}
                </button>
              ))}
            </div>
          </div>
          <div className="col">
            <span className="label">From now back</span>
            <div className="seg" role="group" aria-label="Range">
              {ranges.map((r) => (
                <button key={r} type="button" className={range === r ? "on" : ""} onClick={() => pickRange(r)}>
                  {RANGE_TEXT[r] ?? r}
                </button>
              ))}
            </div>
          </div>
        </div>
        <button
          type="button"
          className="btn primary scan-go"
          data-guide="scan-run"
          disabled={busy}
          onClick={() => void run()}
        >
          <ScanLine size={16} /> {busy ? "Reading the chart" : scan ? "Scan again" : `Scan ${market.symbol}`}
        </button>
      </div>

      {busy && !scan && (
        <div className="card scan-wait">
          <ScanLine size={22} />
          <b>Reading {market.symbol} candles</b>
        </div>
      )}
      {scan && (
        <div className={busy ? "scan-busy-dim" : ""}>
          <Result scan={scan} onBot={onBot} />
        </div>
      )}
    </div>
  );
}
