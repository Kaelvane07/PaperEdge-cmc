import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { useAnalysis, greeting } from "../lib/useAnalysis";
import { useStore } from "../lib/store";
import { useSession } from "../lib/api";
import { FLAG_META, edgeVerdict, sortByClose } from "../lib/stats";
import { money, num, pct, rMult, tradeR } from "../lib/format";
import { Pip } from "../components/Pip";
import { GlobalFilters, Money, PageHead, SymbolDot } from "../components/ui";
import { CalendarHeat, EquityChart } from "../components/charts";
import { FlagIcon, InsightIcon } from "../components/icons";
import { PositionsPanel } from "../components/Positions";

const VERDICT = {
  Trader: { word: "Trading", color: "var(--pos)", line: "You're executing a process, not gambling." },
  Developing: { word: "Developing", color: "var(--warn)", line: "Edge is there. Discipline isn't consistent yet." },
  Gambler: { word: "Gambling", color: "var(--neg)", line: "Rule-breaking trades are driving your results." },
  "Too early": { word: "Too early", color: "var(--muted)", line: "Close at least 5 trades for a fair read." },
  "No data": { word: "-", color: "var(--muted)", line: "Close a trade in Markets to get a score." },
} as const;

export default function Dashboard() {
  const { a, ins, trades, ctx } = useAnalysis();
  const traderName = useStore((s) => s.settings.traderName);
  const handle = useSession((s) => s.handle);
  const demo = useSession((s) => s.config?.demo);

  const name = traderName && traderName !== "Trader" ? traderName : handle ? `@${handle}` : "Trader";
  const cur = useStore((s) => s.settings.currency);
  const accounts = useStore((s) => s.accounts);
  const filters = useStore((s) => s.filters);
  const nav = useNavigate();
  const { s, disc, lk } = a;
  const start =
    filters.accountId === "all" ? 0 : (accounts.find((x) => x.id === filters.accountId)?.startingBalance ?? 0);
  const recent = useMemo(() => sortByClose(trades).slice(-6).reverse(), [trades]);
  const v = VERDICT[disc.verdict];
  const top = ins[0];
  const strategies = a.byStrategy.filter((g) => g.s.count > 0).slice(0, 5);
  const today = new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });

  return (
    <div className="col" style={{ gap: 14 }}>
      <PageHead title={`${greeting()}, ${name}`} sub={today} right={<GlobalFilters />} />

      <PositionsPanel compact />

      <div className="grid g3">
        <div className="card span2" style={{ padding: 0, overflow: "hidden" }}>
          <div className="row between wrap" style={{ padding: "22px 24px 0", alignItems: "flex-start" }}>
            <div>
              <div className="eyebrow">Net P&L</div>
              <div
                className={`mono ${s.net >= 0 ? "pos" : "neg"}`}
                style={{ fontSize: 44, fontWeight: 500, letterSpacing: "-0.04em", lineHeight: 1.1, marginTop: 6 }}
              >
                {money(s.net, cur, { sign: true })}
              </div>
              <div className="row small muted" style={{ marginTop: 6, gap: 14 }}>
                <span>{s.count} trades</span>
                <span>{rMult(s.totalR)} total</span>
                <span>Fees {money(s.fees, cur, { compact: true })}</span>
              </div>
            </div>
            <div className="row" style={{ gap: 28 }}>
              <Stat label="Win rate" value={pct(s.winRate)} />
              <Stat label="Profit factor" value={num(s.profitFactor)} tone={s.profitFactor >= 1 ? "pos" : "neg"} />
              <Stat
                label="Expectancy"
                value={money(s.expectancy, cur, { sign: true })}
                tone={s.expectancy >= 0 ? "pos" : "neg"}
              />
            </div>
          </div>
          <div style={{ padding: "12px 8px 6px" }}>
            {trades.length ? (
              <EquityChart trades={trades} start={start} height={250} />
            ) : (
              <div className="empty">No trades in this range</div>
            )}
          </div>
        </div>

        <div className="card col" style={{ gap: 16 }}>
          <div className="row between">
            <div className="eyebrow">Discipline score</div>
            <Link to="/analytics" className="tiny muted row" style={{ gap: 4 }}>
              Details <ArrowUpRight size={13} />
            </Link>
          </div>
          <div className="row" style={{ alignItems: "baseline", gap: 10 }}>
            <span className="mono" style={{ fontSize: 56, fontWeight: 500, letterSpacing: "-0.05em", lineHeight: 1 }}>
              {disc.score}
            </span>
            <span className="mono dim">/100</span>
          </div>
          <div>
            <div style={{ fontSize: 20, fontWeight: 600, color: v.color, letterSpacing: "-0.02em" }}>{v.word}</div>
            <div className="small muted" style={{ marginTop: 2 }}>
              {v.line}
            </div>
          </div>
          <div className="col" style={{ gap: 9, marginTop: "auto" }}>
            {disc.parts.map((p) => (
              <div key={p.label}>
                <div className="row between tiny">
                  <span className="muted">{p.label}</span>
                  <span className="mono">{Math.round(p.value * 100)}</span>
                </div>
                <div className="bar" style={{ height: 3, marginTop: 4 }}>
                  <i
                    style={{
                      width: `${p.value * 100}%`,
                      background: p.value >= 0.85 ? "var(--pos)" : p.value >= 0.65 ? "var(--text)" : "var(--neg)",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card row wrap" style={{ gap: 18, padding: "16px 20px" }}>
        <Pip size={40} />
        <div className="grow" style={{ minWidth: 220 }}>
          <div className="row" style={{ gap: 8 }}>
            <span className="eyebrow">Vega</span>
            <span className="tiny dim">read {trades.length} trades</span>
          </div>
          <div className="bold" style={{ marginTop: 3 }}>
            {top ? top.title : "Log your first trade and Vega will start reviewing."}
          </div>
          {top && (
            <div className="small muted" style={{ marginTop: 2 }}>
              {top.body}
            </div>
          )}
        </div>
        {trades.length > 0 && (
          <button className="btn sm" onClick={() => nav("/analytics")}>
            See analytics <ArrowRight size={14} />
          </button>
        )}
      </div>

      <div className="grid g2">
        <div className="card">
          <div className="card-title">Daily P&L</div>
          <CalendarHeat trades={trades} onDay={(d) => nav(`/journal?day=${d}`)} />
        </div>
        <div className="card">
          <div className="card-title row between">
            <span>Where the money leaks</span>
            <span className="tiny dim">auto-detected</span>
          </div>
          <div className="col" style={{ gap: 0 }}>
            {lk
              .filter((l) => l.net < 0)
              .slice(0, 6)
              .map((l) => (
                <div
                  key={l.id}
                  className="row between"
                  style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}
                >
                  <div className="row">
                    <span className="ic bad">
                      <FlagIcon id={l.id} size={15} />
                    </span>
                    <div>
                      <div className="bold small">{FLAG_META[l.id].label}</div>
                      <div className="tiny dim">
                        {l.count} trades · {pct(l.winRate, 0)} win
                      </div>
                    </div>
                  </div>
                  <Money v={l.net} />
                </div>
              ))}
            {!lk.some((l) => l.net < 0) && <div className="muted small">No leaks detected.</div>}
            <div className="row between small" style={{ paddingTop: 14 }}>
              <span className="muted">Clean trades only</span>
              <span className="row" style={{ gap: 10 }}>
                <span className="dim mono tiny">{disc.cleanCount} trades</span>
                <Money v={disc.cleanNet} className="bold" />
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid g2">
        <div className="card">
          <div className="card-title">Insights</div>
          <div className="col" style={{ gap: 0 }}>
            {ins.length < 2 && <div className="muted small">More insights appear as you log trades.</div>}
            {ins.slice(1, 5).map((i) => (
              <div key={i.id} className={`insight ${i.tone}`}>
                <div className="ic">
                  <InsightIcon id={i.id} />
                </div>
                <div>
                  <div className="insight-t">{i.title}</div>
                  <div className="insight-b">{i.body}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <div className="card-title row between">
            <span>Strategies</span>
            <Link to="/playbook" className="tiny muted row" style={{ gap: 4 }}>
              Playbook <ArrowUpRight size={13} />
            </Link>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Strategy</th>
                  <th className="r">Trades</th>
                  <th className="r">Win</th>
                  <th className="r">Net</th>
                  <th className="r">Status</th>
                </tr>
              </thead>
              <tbody>
                {strategies.map((g) => {
                  const e = edgeVerdict(g.s);
                  const color = ctx.strategies.find((x) => x.id === g.key)?.color ?? "var(--dim)";
                  return (
                    <tr key={g.key}>
                      <td>
                        <div className="row" style={{ gap: 8 }}>
                          <span className="dot" style={{ background: color }} />
                          <span className="bold">{g.label}</span>
                        </div>
                      </td>
                      <td className="r mono">{g.s.count}</td>
                      <td className="r mono">{pct(g.s.winRate, 0)}</td>
                      <td className="r">
                        <Money v={g.s.net} compact />
                      </td>
                      <td className="r">
                        <span className={`chip ${e.tone}`}>{e.label}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!strategies.length && (
            <div className="muted small">Add strategies in your Playbook and tag trades with them.</div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-title row between">
          <span>Recent trades</span>
          <Link to="/journal" className="tiny muted row" style={{ gap: 4 }}>
            Journal <ArrowUpRight size={13} />
          </Link>
        </div>
        <div className="table-wrap">
          <table className="table trade-rows">
            <tbody>
              {recent.map((t) => {
                const flags = a.flags.get(t.id) ?? [];
                return (
                  <tr key={t.id} className="click" onClick={() => nav(`/trade/${t.id}`)}>
                    <td>
                      <div className="row">
                        <SymbolDot symbol={t.symbol} />
                        <div>
                          <div className="bold">{t.symbol}</div>
                          <div className="tiny dim">
                            {new Date(t.closeTime).toLocaleString(undefined, {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className={`side-pill ${t.side}`}>{t.side}</span>
                    </td>
                    <td className="small muted hide-mobile">
                      {ctx.strategies.find((x) => x.id === t.strategyId)?.name ?? "-"}
                    </td>
                    <td className="hide-mobile">
                      <div className="chips">
                        {flags.slice(0, 2).map((f) => (
                          <span key={f} className="chip bad">
                            <FlagIcon id={f} /> {FLAG_META[f].label}
                          </span>
                        ))}
                        {!flags.length && <span className="chip good">Clean</span>}
                      </div>
                    </td>
                    <td className="r mono small muted">{rMult(tradeR(t))}</td>
                    <td className="r">
                      <Money v={t.pnl} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!recent.length && (
            <div className="empty">
              {demo ? (
                <>
                  No trades yet. Practice in{" "}
                  <Link to="/markets" style={{ textDecoration: "underline" }}>
                    Markets
                  </Link>{" "}
                  or load the demo journal in{" "}
                  <Link to="/edge-check" style={{ textDecoration: "underline" }}>
                    Edge Check
                  </Link>
                  .
                </>
              ) : (
                <>
                  No trades yet. Log one, or import from{" "}
                  <Link to="/connections" style={{ textDecoration: "underline" }}>
                    Import
                  </Link>
                  .
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "pos" | "neg" }) {
  return (
    <div>
      <div className="eyebrow">{label}</div>
      <div className={`mono ${tone ?? ""}`} style={{ fontSize: 18, marginTop: 6 }}>
        {value}
      </div>
    </div>
  );
}
