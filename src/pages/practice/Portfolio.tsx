import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip, YAxis } from "recharts";
import { money, NO_VALUE } from "../../lib/format";
import {
  dateTime,
  inPortfolio,
  signed,
  toneOf,
  useAction,
  usePortfolio,
  usePortfolioPick,
  useSession,
  type PaperTrade,
} from "../../lib/api";
import { PortfolioSwitcher } from "../../components/practice/PortfolioSwitcher";
import { Kpi, Modal, PageHead } from "../../components/ui";
import { ShareButton } from "../../components/share/ShareLink";
import { LoadError, PortfolioSkeleton } from "../../components/Skeleton";
import { OrderList, PositionList, TradeList } from "../../components/practice/Holdings";
import { AccountButton } from "../../components/practice/shared";
import { START_TEXT } from "../../lib/practice";
import { HoldingsTracker } from "../../components/practice/HoldingsTracker";
import { BotList } from "../../components/practice/Bots";
import { useLive, type Bot } from "../../lib/api";

function KindSwitch({
  view,
  setView,
}: {
  view: "practice" | "holdings";
  setView: (v: "practice" | "holdings") => void;
}) {
  return (
    <div className="seg kind-switch" role="tablist" aria-label="Portfolio kind">
      <button
        role="tab"
        aria-selected={view === "practice"}
        className={view === "practice" ? "on" : ""}
        onClick={() => setView("practice")}
      >
        Practice trading
      </button>
      <button
        role="tab"
        aria-selected={view === "holdings"}
        className={view === "holdings" ? "on" : ""}
        data-guide="kind-holdings"
        onClick={() => setView("holdings")}
      >
        Holdings
      </button>
    </div>
  );
}

function score(trades: PaperTrade[], start: number) {
  let wins = 0,
    won = 0,
    lost = 0,
    net = 0,
    peak = start,
    drawdown = 0;
  const curve = [{ label: "Start", value: start }];
  for (const t of [...trades].sort((a, b) => a.created - b.created)) {
    net += t.pnl;
    if (t.pnl > 0) {
      wins++;
      won += t.pnl;
    } else lost -= t.pnl;
    const value = start + net;
    peak = Math.max(peak, value);
    drawdown = Math.max(drawdown, (peak - value) / peak);
    curve.push({ label: `${t.symbol}, ${dateTime(t.created)}`, value });
  }
  const n = trades.length;
  return {
    n,
    net,
    curve,
    drawdown: drawdown * 100,
    winRate: n ? (wins / n) * 100 : null,
    factor: lost ? won / lost : null,
    average: n ? net / n : 0,
  };
}

function verdict(n: number, net: number, factor: number | null) {
  if (n < 20) return <span className="chip">Too early, {20 - n} more trades</span>;
  if (net <= 0) return <span className="chip bad">Losing money</span>;
  return factor === null || factor >= 1.3 ? (
    <span className="chip good">Working</span>
  ) : (
    <span className="chip warn">Thin edge</span>
  );
}

function Results({ trades, start }: { trades: PaperTrade[]; start: number }) {
  const all = useMemo(() => score(trades, start), [trades, start]);
  const groups = useMemo(() => {
    const map = new Map<string, PaperTrade[]>();
    for (const t of trades) {
      const key = t.strategy || "No strategy";
      map.set(key, [...(map.get(key) ?? []), t]);
    }
    return [...map].map(([name, list]) => ({ name, ...score(list, start) })).sort((a, b) => b.net - a.net);
  }, [trades, start]);

  if (!trades.length)
    return (
      <div className="empty">
        Close a trade to see your results. Name a strategy under "More" when you trade to test it.
      </div>
    );
  return (
    <div className="col" style={{ gap: 18 }}>
      <div className="stats-strip">
        <div>
          <small>Closed profit</small>
          <b className={toneOf(all.net)}>{money(all.net, "USD", { sign: true })}</b>
        </div>
        <div>
          <small>Win rate</small>
          <b>{all.winRate?.toFixed(0)}%</b>
        </div>
        <div>
          <small>Profit factor</small>
          <b>{all.factor?.toFixed(2) ?? "No losses"}</b>
        </div>
        <div>
          <small>Max drawdown</small>
          <b>{all.drawdown.toFixed(1)}%</b>
        </div>
      </div>
      <ResponsiveContainer width="100%" height={200}>
        <AreaChart data={all.curve}>
          <YAxis
            domain={["auto", "auto"]}
            width={64}
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#85858f", fontSize: 11 }}
            tickFormatter={(v) => `$${Math.round(v).toLocaleString("en-US")}`}
          />
          <ReferenceLine y={start} stroke="#2e2e33" strokeDasharray="4 4" />
          <Tooltip
            contentStyle={{ background: "#111113", border: "1px solid #2e2e33", borderRadius: 10 }}
            formatter={(v) => [money(Number(v)), "Balance"]}
            labelFormatter={(_, p) => p?.[0]?.payload?.label ?? ""}
          />
          <Area dataKey="value" stroke={all.net >= 0 ? "#5dd4a8" : "#ff6b6b"} strokeWidth={2} fill="transparent" />
        </AreaChart>
      </ResponsiveContainer>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Strategy</th>
              <th className="r">Trades</th>
              <th className="r">Win rate</th>
              <th className="r">Per trade</th>
              <th className="r">Profit factor</th>
              <th className="r">Total</th>
              <th>Verdict</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.name}>
                <td className="bold">{g.name}</td>
                <td className="r mono">{g.n}</td>
                <td className="r mono">{g.winRate?.toFixed(0)}%</td>
                <td className="r mono">{money(g.average, "USD", { sign: true })}</td>
                <td className="r mono">{g.factor?.toFixed(2) ?? NO_VALUE}</td>
                <td className={`r mono ${toneOf(g.net)}`}>{money(g.net, "USD", { sign: true })}</td>
                <td>{verdict(g.n, g.net, g.factor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const TABS = {
  positions: "Positions",
  orders: "Orders",
  bots: "Bots",
  history: "History",
  results: "Strategy results",
};
type Tab = keyof typeof TABS;

export default function PortfolioPage() {
  const { handle, ready } = useSession();
  const { busy, run } = useAction();
  const { data, error } = usePortfolio();
  const pf = usePortfolioPick((s) => s.pf);
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "holdings" ? "holdings" : "practice";
  const setView = (v: "practice" | "holdings") => setParams(v === "holdings" ? { view: v } : {}, { replace: true });
  const asked = params.get("tab");
  const [tab, setTab] = useState<Tab>(asked && asked in TABS ? (asked as Tab) : "positions");
  useEffect(() => {
    if (asked && asked in TABS) setTab(asked as Tab);
  }, [asked]);
  const [resetting, setResetting] = useState(false);
  const { data: bots } = useLive<Bot[]>(handle && view === "practice" ? "bots" : null, 15000);

  if (!ready)
    return (
      <>
        <PageHead title="Portfolio" sub="Your practice account." />
        <PortfolioSkeleton />
      </>
    );
  if (!handle) {
    return (
      <>
        <PageHead title="Portfolio" sub="Test your strategy with fake money before you risk real money." />
        <div className="card empty start">
          <h2>{START_TEXT} to practice with</h2>
          <p>Spot, perps, calls and puts on live prices.</p>
          <AccountButton />
        </div>
      </>
    );
  }
  if (view === "holdings")
    return (
      <div className="col page">
        <PageHead title="Portfolio" sub="Your real holdings, tracked at live CoinMarketCap prices." />
        <KindSwitch view={view} setView={setView} />
        <HoldingsTracker />
      </div>
    );
  if (!data)
    return (
      <>
        <PageHead title="Portfolio" sub="Your practice accounts. Each one has its own money and history." />
        <KindSwitch view={view} setView={setView} />
        <PortfolioSwitcher />
        {error ? <LoadError error={error} /> : <PortfolioSkeleton />}
      </>
    );
  const total = data.equity - data.start;
  const invested = data.positions.reduce((sum, p) => sum + p.basis, 0);
  const wins = data.trades.filter((t) => t.pnl > 0).length;
  const closed = data.trades.length;
  const counts: Partial<Record<Tab, number>> = {
    positions: data.positions.length,
    orders: data.orders.length,
    history: data.trades.length,
    bots: bots?.filter((b) => b.portfolio === pf).length,
  };

  return (
    <div className="col page">
      <PageHead
        title="Portfolio"
        sub="Your practice accounts. Each one has its own money and history."
        right={
          <>
            <AccountButton />
            <ShareButton request={{ kind: "portfolio", portfolio: pf }} />
            <Link className="btn primary" to="/markets">
              New trade
            </Link>
          </>
        }
      />
      <KindSwitch view={view} setView={setView} />
      <PortfolioSwitcher />
      <div className="grid g4 portfolio-kpis">
        <Kpi
          label="Total value"
          value={money(data.equity)}
          sub={
            <span className={toneOf(total)}>
              {signed((total / data.start) * 100)} ({money(total, "USD", { sign: true })}) since start
            </span>
          }
        />
        <Kpi
          label="Open profit"
          value={<span className={toneOf(data.open)}>{money(data.open, "USD", { sign: true })}</span>}
          sub={
            invested ? (
              <span className={toneOf(data.open)}>{signed((data.open / invested) * 100)} on open positions</span>
            ) : (
              "No open positions"
            )
          }
        />
        <Kpi
          label="Win rate"
          value={closed ? `${Math.round((wins / closed) * 100)}%` : NO_VALUE}
          sub={closed ? `${wins} won, ${closed - wins} lost of ${closed} closed` : "Close a trade to see it"}
        />
        <Kpi label="Free cash" value={money(data.available)} sub={`Started with ${START_TEXT}`} />
      </div>
      <div className="card" data-guide="pf-tabs">
        <div className="tabs">
          {(Object.keys(TABS) as Tab[]).map((t) => (
            <button
              key={t}
              className={`tab ${tab === t ? "on" : ""}`}
              data-guide={`tab-${t}`}
              onClick={() => setTab(t)}
            >
              {TABS[t]} {!!counts[t] && <span className="dim">{counts[t]}</span>}
            </button>
          ))}
        </div>
        {tab === "positions" && <PositionList items={data.positions} />}
        {tab === "orders" && <OrderList items={data.orders} />}
        {tab === "bots" && <BotList portfolio={pf} />}
        {tab === "history" && <TradeList items={data.trades} />}
        {tab === "results" && <Results trades={data.trades} start={data.start} />}
      </div>
      <button className="btn ghost sm danger reset" onClick={() => setResetting(true)}>
        Reset this portfolio
      </button>
      <Modal open={resetting} onClose={() => setResetting(false)} title={`Start over with ${START_TEXT}?`} width={420}>
        <div className="small muted">
          This permanently deletes this portfolio's positions, orders and history. Your other portfolios, theses and the
          trades you logged yourself stay.
        </div>
        <button
          className="btn danger"
          disabled={busy}
          onClick={async () => {
            if (await run("reset", inPortfolio({}), "Portfolio reset")) setResetting(false);
          }}
        >
          Delete and start over
        </button>
      </Modal>
    </div>
  );
}
