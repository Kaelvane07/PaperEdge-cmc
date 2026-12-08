import { useMemo, useState } from "react";
import { useAnalysis } from "../lib/useAnalysis";
import { FLAG_META, emotionLabel, groupBy } from "../lib/stats";
import { fmtDuration, NO_VALUE, num, pct, tradeR } from "../lib/format";
import { useStore } from "../lib/store";
import { BreakdownTable, PnlBars, RHistogram } from "../components/charts";
import { GlobalFilters, Kpi, Money, PageHead } from "../components/ui";
import { FlagIcon } from "../components/icons";

const TABS = ["Leaks", "Overview", "Strategies", "Tags & Mistakes", "Psychology", "Time", "Symbols"] as const;

export default function Analytics() {
  const { a, trades } = useAnalysis();
  const cur = useStore((s) => s.settings.currency);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Leaks");
  const { s, disc, lk } = a;
  const rs = useMemo(
    () =>
      trades
        .map((t) => ({ r: tradeR(t) }))
        .filter((x): x is { r: number } => x.r !== undefined && Number.isFinite(x.r)),
    [trades],
  );
  const byHold = useMemo(
    () =>
      groupBy(
        trades,
        (t) => {
          const m = (+new Date(t.closeTime) - +new Date(t.openTime)) / 60000;
          return m < 15 ? "a" : m < 60 ? "b" : m < 240 ? "c" : m < 1440 ? "d" : "e";
        },
        (k) => ({ a: "< 15m", b: "15m to 1h", c: "1h to 4h", d: "4h to 1 day", e: "> 1 day" })[k]!,
      ).sort((x, y) => x.key.localeCompare(y.key)),
    [trades],
  );
  const byConfidence = useMemo(
    () =>
      groupBy(
        trades,
        (t) => (t.confidence ? String(t.confidence) : undefined),
        (k) => `${k}/5`,
      ).sort((x, y) => +x.key - +y.key),
    [trades],
  );
  const byEmotionAfter = useMemo(() => groupBy(trades, (t) => t.emotionAfter, emotionLabel), [trades]);

  return (
    <div className="col" style={{ gap: 18 }}>
      <PageHead
        title="Analytics"
        sub="Find out what makes you win, and what makes you bleed."
        right={<GlobalFilters />}
      />
      <div className="tabs" data-guide="analytics-tabs">
        {TABS.map((t) => (
          <button
            key={t}
            className={`tab ${tab === t ? "on" : ""}`}
            data-guide={`analytics-${t.toLowerCase()}`}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "Leaks" && (
        <>
          <div className="grid g4" data-guide="analytics-kpis">
            <Kpi label="Discipline score" value={`${disc.score}/100`} sub={disc.verdict} />
            <Kpi
              label="Clean trades net"
              value={<Money v={disc.cleanNet} compact />}
              sub={`${disc.cleanCount} trades with no rule broken`}
            />
            <Kpi
              label="Rule-breaking net"
              value={<Money v={disc.dirtyNet} compact />}
              sub={`${disc.dirtyCount} trades broke ≥1 rule`}
            />
            <Kpi
              label="Cost of gambling"
              value={<Money v={Math.min(0, disc.dirtyNet)} compact />}
              sub="money lost to bad behaviour"
            />
          </div>
          <div className="grid g2">
            <div className="card">
              <div className="card-title">
                Gambling detector <span className="muted">auto-flagged from your rules in Settings</span>
              </div>
              <div className="col" style={{ gap: 14 }}>
                {lk.map((l) => (
                  <div key={l.id}>
                    <div className="row between">
                      <div className="row">
                        <span className="ic bad">
                          <FlagIcon id={l.id} size={15} />
                        </span>
                        <div>
                          <div className="bold">{FLAG_META[l.id].label}</div>
                          <div className="tiny muted">{FLAG_META[l.id].desc}</div>
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <Money v={l.net} className="bold" />
                        <div className="tiny dim">
                          {l.count} trades · {pct(l.winRate, 0)} win
                        </div>
                      </div>
                    </div>
                    <div className="bar" style={{ marginTop: 8 }}>
                      <i
                        style={{ width: `${l.share * 100}%`, background: l.net < 0 ? "var(--coral)" : "var(--mint)" }}
                      />
                    </div>
                  </div>
                ))}
                {!lk.length && <div className="muted">No rule-breaking detected </div>}
              </div>
            </div>
            <div className="card">
              <div className="card-title">Discipline breakdown</div>
              <div className="col" style={{ gap: 14 }}>
                {disc.parts.map((p) => (
                  <div key={p.label}>
                    <div className="row between small">
                      <span className="bold">{p.label}</span>
                      <span className="mono">
                        {pct(p.value, 0)} <span className="dim">· {p.weight}pts</span>
                      </span>
                    </div>
                    <div className="bar" style={{ marginTop: 6 }}>
                      <i
                        style={{
                          width: `${p.value * 100}%`,
                          background: p.value > 0.8 ? "var(--mint)" : p.value > 0.6 ? "var(--amber)" : "var(--coral)",
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="divider" style={{ margin: "16px 0" }} />
              <div className="card-title">Plan vs no plan</div>
              <BreakdownTable compact groups={a.byPlan} empty="Mark trades as followed / broke plan to see this" />
            </div>
          </div>
          <div className="card">
            <div className="card-title">What your mistakes cost</div>
            <PnlBars groups={[...a.byMistake].sort((x, y) => x.s.net - y.s.net)} height={260} />
          </div>
        </>
      )}

      {tab === "Overview" && (
        <>
          <div className="grid g4">
            <Kpi label="Avg win" value={<Money v={s.avgWin} />} sub={`Largest ${num(s.largestWin, 0)}`} />
            <Kpi label="Avg loss" value={<Money v={-s.avgLoss} />} sub={`Largest ${num(s.largestLoss, 0)}`} />
            <Kpi label="Avg hold" value={fmtDuration(s.avgHoldMin)} sub={`${s.maxWinStreak} best streak`} />
            <Kpi
              label="Total R"
              value={s.totalR !== undefined ? `${s.totalR.toFixed(1)}R` : NO_VALUE}
              sub={`${s.rCount} trades with a stop`}
            />
          </div>
          <div className="grid g2">
            <div className="card">
              <div className="card-title">R-multiple distribution</div>
              <RHistogram trades={rs} />
            </div>
            <div className="card">
              <div className="card-title">By hold time</div>
              <PnlBars groups={byHold} />
            </div>
            <div className="card">
              <div className="card-title">Long vs short</div>
              <BreakdownTable compact groups={a.bySide} />
            </div>
            <div className="card">
              <div className="card-title">The math</div>
              <div className="small muted" style={{ lineHeight: 1.7 }}>
                Expectancy = (win% × avg win) − (loss% × avg loss)
                <br />= ({pct(s.winRate, 0)} × {num(s.avgWin, 0)}) − ({pct(1 - s.winRate, 0)} × {num(s.avgLoss, 0)})
                <br />
                = <Money v={s.winRate * s.avgWin - (1 - s.winRate) * s.avgLoss} className="bold" /> per decided trade.
                <br />
                <br />
                Break-even win rate at your payoff ratio of {num(s.payoff)}:{" "}
                <b className="mono">
                  {s.payoff > 0 && Number.isFinite(s.payoff) ? pct(1 / (1 + s.payoff), 0) : NO_VALUE}
                </b>
                . You're at <b className="mono">{pct(s.winRate, 0)}</b>.
              </div>
            </div>
          </div>
        </>
      )}

      {tab === "Strategies" && (
        <>
          <div className="card">
            <div className="card-title">Strategy performance</div>
            <BreakdownTable groups={a.byStrategy} showEdge />
          </div>
          <div className="card">
            <div className="card-title">Expectancy per trade</div>
            <PnlBars groups={a.byStrategy} metric="expectancy" />
          </div>
        </>
      )}

      {tab === "Tags & Mistakes" && (
        <div className="grid g2">
          <div className="card">
            <div className="card-title">Setup tags</div>
            <BreakdownTable compact groups={a.byTag} showEdge empty="Tag your trades to see which setups work" />
          </div>
          <div className="card">
            <div className="card-title">Mistakes</div>
            <BreakdownTable
              compact
              groups={[...a.byMistake].sort((x, y) => x.s.net - y.s.net)}
              empty="No mistakes logged"
            />
          </div>
        </div>
      )}

      {tab === "Psychology" && (
        <>
          <div className="grid g2">
            <div className="card">
              <div className="card-title">Emotion before entry</div>
              <PnlBars groups={a.byEmotion} />
            </div>
            <div className="card">
              <div className="card-title">By confidence</div>
              <PnlBars groups={byConfidence} metric="winRate" />
            </div>
          </div>
          <div className="grid g2">
            <div className="card">
              <div className="card-title">Before entry: detail</div>
              <BreakdownTable compact groups={a.byEmotion} empty="Log emotions on your trades" />
            </div>
            <div className="card">
              <div className="card-title">After exit: detail</div>
              <BreakdownTable compact groups={byEmotionAfter} empty="Log emotions on your trades" />
            </div>
          </div>
        </>
      )}

      {tab === "Time" && (
        <>
          <div className="grid g2">
            <div className="card">
              <div className="card-title">
                By session <span className="muted">UTC-based</span>
              </div>
              <PnlBars groups={a.bySession} />
            </div>
            <div className="card">
              <div className="card-title">By weekday</div>
              <PnlBars groups={[...a.byWeekday].sort((x, y) => +x.key - +y.key)} />
            </div>
          </div>
          <div className="card">
            <div className="card-title">
              By hour of entry <span className="muted">your local time</span>
            </div>
            <PnlBars groups={[...a.byHour].sort((x, y) => +x.key - +y.key)} height={260} />
          </div>
        </>
      )}

      {tab === "Symbols" && (
        <>
          <div className="card">
            <div className="card-title">By symbol</div>
            <PnlBars groups={a.bySymbol} />
          </div>
          <div className="card">
            <BreakdownTable groups={a.bySymbol} />
          </div>
        </>
      )}
      <div className="tiny dim center">
        {trades.length} trades analysed · amounts in {cur}
      </div>
    </div>
  );
}
