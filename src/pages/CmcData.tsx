import { useState } from "react";
import { Radio } from "lucide-react";
import { SAMPLE } from "../lib/sample";
import { api, timeAgo, useLive } from "../lib/api";
import { Kpi, PageHead } from "../components/ui";
import { LoadError, RowsSkeleton } from "../components/Skeleton";

interface Call {
  at: number;
  path: string;
  ms: number;
  ok: boolean;
  credits: number;
  error?: string;
}
interface Totals {
  calls: number;
  credits: number;
  errors: number;
  ms: number;
  last: number;
}
interface StreamStatus {
  on: boolean;
  connected: boolean;
  subscribed: number[];
  max: number;
  messages: number;
  credits: number;
  connects: number;
  since: number | null;
  lastMessage: number | null;
  error: string | null;
  paused?: boolean;
}
interface Log {
  recent: Call[];
  endpoints: Record<string, Totals>;
  refused?: string[];
  stream: StreamStatus | null;
}

const USES: [string, string][] = [
  ["/v1/cryptocurrency/listings/latest", "Top 500 coins with live quotes: markets list, prices, paper fills"],
  ["/v2/cryptocurrency/quotes/latest", "Tokenized stocks and gold (RWA tokens) by CMC id"],
  ["/v5/cryptocurrency/ohlcv/historical", "Charts, backtests, Edge Check and the saved candle archive"],
  ["/v3/cryptocurrency/quotes/historical", "Short-interval charts and option settlement"],
  ["/v5/cryptocurrency/derivatives/market-pairs/list/latest", "Real funding rate and open interest for paper perps"],
  ["/v5/derivatives/liquidations/cryptocurrency/list/latest", "24h long and short liquidations per coin"],
  ["/v5/derivatives/liquidations/quotes/latest", "Market-wide liquidations on the Markets page"],
  ["/v5/real-world-assets/quotes/latest", "Underlying asset, issuers and price gap for tokenized stocks"],
  ["/v3/fear-and-greed/latest", "Market mood on the Markets page"],
  ["/v3/fear-and-greed/historical", "Edge Check mood at entry, AI research, backtest rules"],
  ["/v1/global-metrics/quotes/latest", "Total market cap, volume, BTC dominance"],
  ["/v1/global-metrics/quotes/historical", "Market history for the AI research assistant"],
  ["/v1/cryptocurrency/categories", "Sectors"],
  ["/v1/cryptocurrency/category", "Coins in a sector"],
  ["/v2/tools/price-conversion", "Convert tool, 12 currencies"],
  ["/v1/key/info", "Reads the plan's credit limit to set daily budgets"],
  [
    "wss://pro-stream.coinmarketcap.com/v1",
    "market@crypto_latest_price: live prices for open positions and the market on screen",
  ],
];

const USE = new Map(USES);

function Sample({ at }: { at: number }) {
  const [text, setText] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  async function toggle() {
    if (!open && text === null) {
      const r = await api<{ sample: string | null }>(`cmc/sample?at=${at}`).catch(() => ({ sample: null }));
      setText(r.sample ?? "Response no longer in memory");
    }
    setOpen(!open);
  }
  return (
    <div>
      <button className="chip" data-guide="show-response" onClick={toggle}>
        {open ? "Hide response" : "Show response"}
      </button>
      {open && (
        <pre className="cmc-sample" data-guide="cmc-response">
          {text ?? "Loading"}
        </pre>
      )}
    </div>
  );
}

export default function CmcData() {
  const { data, error } = useLive<Log>("cmc/log", 5000);
  const ends = Object.entries(data?.endpoints ?? {}).sort((a, b) => b[1].calls - a[1].calls);
  const totalCalls = ends.reduce((s, [, t]) => s + t.calls, 0);
  const totalCredits = ends.reduce((s, [, t]) => s + t.credits, 0);
  const s = data?.stream;

  return (
    <div className="col" style={{ gap: 18 }}>
      <PageHead
        title="CMC data"
        sub="Every CoinMarketCap request this server makes: endpoint, credits, speed and a sample of the response. The API key never leaves the server."
      />
      {error && <LoadError error={error} />}
      {!data && !error && <RowsSkeleton rows={6} />}
      {data && (
        <>
          {(!!data.refused?.length || s?.paused) && (
            <div className="card col cmc-plan" role="status" style={{ gap: 8 }}>
              <b>Some CoinMarketCap data isn't included in this server's API plan right now</b>
              <span className="small muted">
                CoinMarketCap refused these requests, so the parts of the app that use them show a message instead of
                data. They come back when the plan includes them.
              </span>
              <ul className="small muted" style={{ margin: 0, paddingLeft: 18 }}>
                {(data.refused ?? []).map((e) => (
                  <li key={e}>
                    <span className="mono">{e}</span>
                    {USE.has(e) && <>: {USE.get(e)}</>}
                  </li>
                ))}
                {s?.paused && (
                  <li>
                    <span className="mono">Live stream</span>: prices refresh every few seconds instead
                  </li>
                )}
              </ul>
            </div>
          )}
          <div className="grid g4" data-guide="cmc-kpis">
            <Kpi label="REST calls" value={totalCalls.toLocaleString()} sub="since the log started" />
            <Kpi label="REST credits" value={totalCredits.toLocaleString()} sub="as reported by CMC" />
            <Kpi label="Endpoints used" value={ends.length} sub={`of ${USES.length} wired in`} />
            <Kpi
              label="Live stream"
              value={
                <span className="row" style={{ gap: 6 }}>
                  <Radio size={16} className={s?.connected ? "pos" : "dim"} />{" "}
                  {s?.connected ? "Connected" : s?.paused ? "Paused" : s?.on ? "Connecting" : "Off"}
                </span>
              }
              sub={
                s
                  ? `${s.subscribed.length}/${s.max} coins · ${s.messages.toLocaleString()} updates · ${s.credits} credits`
                  : SAMPLE
                    ? "Runs on the live server, not in this sample"
                    : "Needs a paid CMC plan"
              }
            />
          </div>

          <div className="card">
            <div className="card-title">Calls by endpoint</div>
            <div className="table-wrap">
              <table className="table cmc-ends">
                <thead>
                  <tr>
                    <th>Endpoint</th>
                    <th className="r">Calls</th>
                    <th className="r">Credits</th>
                    <th className="r hide-mobile">Avg ms</th>
                    <th className="r hide-mobile">Errors</th>
                    <th className="r">Last</th>
                  </tr>
                </thead>
                <tbody>
                  {ends.map(([path, t]) => (
                    <tr key={path}>
                      <td className="mono small">{path}</td>
                      <td className="r mono">{t.calls}</td>
                      <td className="r mono">{t.credits}</td>
                      <td className="r mono hide-mobile">{Math.round(t.ms / t.calls)}</td>
                      <td className={`r mono hide-mobile ${t.errors ? "neg" : ""}`}>{t.errors}</td>
                      <td className="r small muted">{timeAgo(t.last)}</td>
                    </tr>
                  ))}
                  {!ends.length && (
                    <tr>
                      <td colSpan={6} className="muted small">
                        No calls yet. Open Markets or a coin to start.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="card-title">Latest calls (live)</div>
            <div className="col cmc-calls">
              {data.recent.slice(0, 30).map((c) => (
                <div key={`${c.at}${c.path}`} className="cmc-call">
                  <div className="row between">
                    <span className={`chip ${c.ok ? "good" : "bad"}`}>{c.ok ? "200" : "Error"}</span>
                    <span className="tiny dim mono">
                      {c.credits} cr · {c.ms} ms · {timeAgo(c.at)}
                    </span>
                  </div>
                  <div className="mono small cmc-path">GET {c.path}</div>
                  {c.error && <div className="tiny neg">{c.error}</div>}
                  {c.ok && <Sample at={c.at} />}
                </div>
              ))}
              {!data.recent.length && (
                <div className="muted small">
                  Nothing since the server started. Responses come from cache until they expire.
                </div>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-title">What each endpoint powers</div>
            <div className="table-wrap">
              <table className="table cmc-ends">
                <tbody>
                  {USES.map(([path, use]) => (
                    <tr key={path}>
                      <td className="mono small">{path}</td>
                      <td className="small muted">{use}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
