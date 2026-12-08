import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Info, Play, RotateCcw } from "lucide-react";
import { useAnalysis } from "../lib/useAnalysis";
import { api, useSession } from "../lib/api";
import { useStore } from "../lib/store";
import { DEMO_TRADERS, loadDemoJournal, type DemoTrader } from "../lib/demoJournal";
import { GlobalFilters, Kpi, PageHead } from "../components/ui";
import { StatsSkeleton } from "../components/Skeleton";
import { NO_VALUE } from "../lib/format";

interface Group {
  n: number;
  winRate: number | null;
  pnl: number;
  avgReturn: number | null;
}
interface EdgeResult {
  verdict: "edge" | "promising" | "luck" | "gambling" | "few";
  headline: string;
  n: number;
  sent: number;
  minTrades: number;
  skipped: { symbol: string; count: number }[];
  luck?: number;
  you?: Group;
  random?: { avgReturn: number; winRate: number; p5: number; p95: number };
  spread?: { bins: { from: number; count: number }[]; you: number };
  sentiment?: (Group & { id: string; label: string })[];
  chase?: { chased: Group; rest: Group; move: number };
  revenge?: { after: Group; rest: Group };
  btc?: { beat: number; n: number } | null;
  findings: { tone: "good" | "bad" | "info"; title: string; detail: string }[];
  trades?: {
    symbol: string;
    side: string;
    open: number;
    ret: number;
    percentile: number | null;
    mood: number | null;
    chased: boolean;
  }[];
  data?: { coins: number; fearGreedDays: number; endpoints: string[] };
}

const MAX_SEND = 130;
const VERDICT: Record<EdgeResult["verdict"], { label: string; tone: string }> = {
  edge: { label: "Real edge", tone: "good" },
  promising: { label: "Promising", tone: "info" },
  luck: { label: "Could be luck", tone: "warn" },
  gambling: { label: "No edge yet", tone: "bad" },
  few: { label: "Not enough trades", tone: "info" },
};

const signedPct = (n: number | null | undefined) => (n == null ? NO_VALUE : `${n > 0 ? "+" : ""}${n.toFixed(1)}%`);

function Spread({ r }: { r: EdgeResult }) {
  if (!r.spread) return null;
  const most = Math.max(...r.spread.bins.map((b) => b.count), 1);
  return (
    <div className="edge-spread" role="img" aria-label="Average return of 2,000 random traders, with yours marked">
      {r.spread.bins.map((b, i) => (
        <div key={i} className={`edge-bin ${i === r.spread!.you ? "you" : ""}`}>
          <i style={{ height: `${Math.max(3, (b.count / most) * 100)}%` }} />
        </div>
      ))}
      <div className="edge-axis tiny dim">
        <span>{signedPct(r.spread.bins[0].from)}</span>
        <span>Average return per trade, 2,000 random traders</span>
        <span>{signedPct(r.spread.bins.at(-1)!.from)}</span>
      </div>
    </div>
  );
}

function Compare({
  title,
  a,
  b,
  aLabel,
  bLabel,
}: {
  title: string;
  a: Group;
  b: Group;
  aLabel: string;
  bLabel: string;
}) {
  return (
    <div className="card">
      <div className="card-title">{title}</div>
      <table className="table">
        <thead>
          <tr>
            <th />
            <th className="r">Trades</th>
            <th className="r">Win rate</th>
            <th className="r">Avg move</th>
          </tr>
        </thead>
        <tbody>
          {[
            [aLabel, a],
            [bLabel, b],
          ].map(([label, g]) => {
            const x = g as Group;
            return (
              <tr key={label as string}>
                <td>{label as string}</td>
                <td className="r mono">{x.n}</td>
                <td className="r mono">{x.winRate == null ? NO_VALUE : `${x.winRate}%`}</td>
                <td className={`r mono ${x.avgReturn && x.avgReturn > 0 ? "pos" : x.avgReturn ? "neg" : ""}`}>
                  {signedPct(x.avgReturn)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function EdgeCheck() {
  const { trades } = useAnalysis();
  const [result, setResult] = useState<EdgeResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const demoMode = useSession((s) => s.config?.demo);
  const accountId = useStore((s) => s.filters.accountId);
  const location = useLocation();
  const navigate = useNavigate();
  const asked = location.state as { run?: boolean; trader?: DemoTrader } | null;
  const started = useRef<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [scores, setScores] = useState<Record<string, EdgeResult>>({});

  async function pickTrader(trader: DemoTrader) {
    setLoading(true);
    setError("");
    setResult(null);
    try {
      await loadDemoJournal(trader);
      setTarget(DEMO_TRADERS[trader].account);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const closed = useMemo(
    () =>
      trades
        .filter((t) => t.status !== "open" && t.entry > 0 && t.exit > 0 && t.closeTime)
        .sort((a, b) => +new Date(b.closeTime) - +new Date(a.closeTime))
        .slice(0, MAX_SEND),
    [trades],
  );

  async function run() {
    setBusy(true);
    setError("");
    try {
      const body = {
        trades: closed.map((t) => ({
          s: t.symbol,
          side: t.side,
          o: +new Date(t.openTime),
          c: +new Date(t.closeTime),
          e: t.entry,
          x: t.exit,
          p: Math.round(t.pnl * 100) / 100,
        })),
      };
      const out = await api<EdgeResult>("edge-check", body);
      setResult(out);
      setScores((all) => ({ ...all, [accountId]: out }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!asked?.run || started.current === location.key) return;
    started.current = location.key;
    navigate(location.pathname, { replace: true, state: null });
    void pickTrader(asked.trader ?? "chaser");
  }, [asked]);

  useEffect(() => {
    if (!target || accountId !== target || !closed.length || busy) return;
    setTarget(null);
    void run();
  }, [target, accountId, closed.length, busy]);

  const v = result && VERDICT[result.verdict];

  return (
    <div className="col" style={{ gap: 18 }}>
      <PageHead
        title="Edge Check"
        sub="Did you have an edge, or were you lucky? Your trades against 2,000 random traders on the same coins, on real CoinMarketCap history."
        right={<GlobalFilters />}
      />

      <div className="card edge-traders">
        <div className="col" style={{ gap: 2 }}>
          <b>Try a demo trader</b>
          <span className="small muted">Two styles on the same coins and real CMC prices. Run both and compare.</span>
        </div>
        <div className="edge-trader-list">
          {(Object.keys(DEMO_TRADERS) as DemoTrader[]).map((t) => {
            const d = DEMO_TRADERS[t];
            const score = scores[d.account];
            const on = accountId === d.account;
            return (
              <button
                key={t}
                type="button"
                className={`edge-trader ${on ? "on" : ""}`}
                data-guide={`trader-${t}`}
                disabled={loading || busy}
                aria-pressed={on}
                onClick={() => void pickTrader(t)}
              >
                <span className="row between">
                  <b>{d.name}</b>
                  {score && <span className="chip">{VERDICT[score.verdict].label}</span>}
                </span>
                <span className="tiny muted">{d.blurb}</span>
                {score?.luck != null && (
                  <span className="tiny dim">Luck probability {(score.luck * 100).toFixed(1)}%</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {!result && !busy && (
        <div className="card col edge-start">
          <div className="row between wrap">
            <div className="col" style={{ gap: 4 }}>
              <b>{closed.length} closed trades ready</b>
              <span className="small muted">
                Crypto and tokenized assets are checked. Other markets are skipped. Up to {MAX_SEND} of your latest
                trades are sent.
              </span>
            </div>
            <div className="row wrap">
              <button className="btn primary" onClick={run} disabled={!closed.length || loading}>
                <Play size={15} /> Run Edge Check
              </button>
            </div>
          </div>
          {!closed.length && (
            <div className="small muted">
              No closed trades yet. <Link to="/markets">Practice trade</Link>
              {demoMode ? (
                " "
              ) : (
                <>
                  , <Link to="/connections">import your history</Link>,{" "}
                </>
              )}
              or pick a demo trader above.
            </div>
          )}
          <ul className="edge-how small muted">
            <li>
              For each trade, every other entry on that coin with the same holding time and direction becomes a "random
              trade".
            </li>
            <li>
              2,000 random traders each take one random trade per trade you made. If many of them beat you, your result
              could be luck.
            </li>
            <li>
              Each entry is matched to the CMC Fear & Greed reading that day and the coin's move in the 3 days before.
            </li>
          </ul>
          {error && (
            <div className="small neg" role="alert">
              {error}
            </div>
          )}
        </div>
      )}

      {busy && (
        <div className="card col">
          <div className="edge-progress" role="progressbar" aria-label="Running the Edge Check">
            <i />
          </div>
          <div className="small muted">
            Matching the trades to CoinMarketCap coins, loading daily candles and Fear &amp; Greed, then simulating
            2,000 random traders.
          </div>
          <StatsSkeleton count={4} />
        </div>
      )}

      {result && v && !busy && (
        <>
          <div className={`card edge-verdict ${v.tone}`} data-guide="edge-verdict">
            <div className="row between wrap">
              <div className="row" style={{ gap: 12 }}>
                <div className={`ic ${v.tone}`}>
                  {v.tone === "good" ? <CheckCircle2 /> : v.tone === "bad" ? <AlertTriangle /> : <Info />}
                </div>
                <div className="col" style={{ gap: 2 }}>
                  <span className="eyebrow">Verdict</span>
                  <b className="edge-label">{v.label}</b>
                </div>
              </div>
              <button className="btn ghost sm" onClick={run}>
                <RotateCcw size={14} /> Run again
              </button>
            </div>
            <p className="edge-headline">{result.headline}</p>
            <div className="tiny dim">
              {result.n} of {result.sent} trades checked
              {result.skipped.length > 0 &&
                ` · skipped ${result.skipped
                  .slice(0, 6)
                  .map((s) => s.symbol)
                  .join(", ")} (not on CoinMarketCap's top list, or older than the history)`}
            </div>
          </div>

          {result.you && result.random && (
            <div className="grid g4" data-guide="edge-kpis">
              <Kpi
                label="Luck probability"
                value={`${((result.luck ?? 0) * 100).toFixed(1)}%`}
                sub="random traders who did as well"
              />
              <Kpi
                label="Your avg move"
                value={signedPct(result.you.avgReturn)}
                sub={`win rate ${result.you.winRate}%`}
              />
              <Kpi
                label="Random avg move"
                value={signedPct(result.random.avgReturn)}
                sub={`90% between ${signedPct(result.random.p5)} and ${signedPct(result.random.p95)}`}
              />
              <Kpi
                label="Beat holding BTC"
                value={result.btc ? `${Math.round((result.btc.beat / result.btc.n) * 100)}%` : NO_VALUE}
                sub={result.btc ? `${result.btc.beat} of ${result.btc.n} longs` : "needs longs held 1 day+"}
              />
            </div>
          )}

          {result.spread && (
            <div className="card">
              <div className="card-title row between">
                <span>You against 2,000 random traders</span>
                <span className="tiny dim">white bar: you</span>
              </div>
              <Spread r={result} />
            </div>
          )}

          {result.findings.length > 0 && (
            <div className="card" data-guide="edge-findings">
              <div className="card-title">What the data says</div>
              {result.findings.map((f) => (
                <div key={f.title} className={`insight ${f.tone}`}>
                  <div className="ic">{f.tone === "good" ? <CheckCircle2 /> : <AlertTriangle />}</div>
                  <div>
                    <div className="insight-t">{f.title}</div>
                    <div className="insight-b">{f.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {result.sentiment && result.sentiment.length > 0 && (
            <div className="card">
              <div className="card-title">By market mood at entry (CMC Fear & Greed)</div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Mood</th>
                      <th className="r">Trades</th>
                      <th className="r">Win rate</th>
                      <th className="r">Avg move</th>
                      <th className="r">P&L</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.sentiment.map((b) => (
                      <tr key={b.id}>
                        <td>{b.label}</td>
                        <td className="r mono">{b.n}</td>
                        <td className="r mono">{b.winRate}%</td>
                        <td className="r mono">{signedPct(b.avgReturn)}</td>
                        <td className={`r mono ${b.pnl > 0 ? "pos" : b.pnl < 0 ? "neg" : ""}`}>{b.pnl.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="grid g2">
            {result.chase && (
              <Compare
                title="Chasing moves"
                a={result.chase.chased}
                b={result.chase.rest}
                aLabel={`After a ${result.chase.move}%+ move, same way`}
                bLabel="Everything else"
              />
            )}
            {result.revenge && result.revenge.after.n > 0 && (
              <Compare
                title="Right after a loss"
                a={result.revenge.after}
                b={result.revenge.rest}
                aLabel="Within 2h of a loss"
                bLabel="Everything else"
              />
            )}
          </div>

          {result.trades && result.trades.length > 0 && (
            <div className="card">
              <div className="card-title">Trade by trade (latest 50)</div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Coin</th>
                      <th>Opened</th>
                      <th className="r">Move</th>
                      <th className="r">Beat random</th>
                      <th className="r">F&G</th>
                      <th className="r hide-mobile">Chased</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.trades.map((t, i) => (
                      <tr key={i}>
                        <td>
                          <b>{t.symbol}</b> <span className="tiny dim">{t.side}</span>
                        </td>
                        <td className="mono small">{new Date(t.open).toLocaleDateString()}</td>
                        <td className={`r mono ${t.ret > 0 ? "pos" : t.ret < 0 ? "neg" : ""}`}>{signedPct(t.ret)}</td>
                        <td className="r mono">{t.percentile == null ? NO_VALUE : `${t.percentile}%`}</td>
                        <td className="r mono">{t.mood ?? NO_VALUE}</td>
                        <td className="r hide-mobile">{t.chased ? <span className="chip warn">Yes</span> : "No"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {result.data && (
            <div className="tiny dim">
              Data: {result.data.coins} coins of daily candles and {result.data.fearGreedDays} days of Fear & Greed from
              CoinMarketCap ({result.data.endpoints.join(", ")}; v5 candles only reach back 30 days on the Startup plan,
              so a year of daily candles comes from v2). Moves are price moves, before leverage and fees. Past results
              don't predict future ones. <Link to="/cmc">See every CMC call</Link>
            </div>
          )}
        </>
      )}
    </div>
  );
}
