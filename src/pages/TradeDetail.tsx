import { useMemo } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Pencil } from "lucide-react";
import { useStore } from "../lib/store";
import { computeFlags, emotionLabel, FLAG_META, strategyName, summarize } from "../lib/stats";
import { fmtDuration, holdMinutes, money, num, pct, rMult, tradeR } from "../lib/format";
import { reviewTrade } from "../lib/coach";
import { Markdown, Money, SymbolDot } from "../components/ui";
import { FlagIcon } from "../components/icons";
import { isInlineImage, safeLink } from "../lib/safety";

export default function TradeDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const trades = useStore((s) => s.trades);
  const settings = useStore((s) => s.settings);
  const accounts = useStore((s) => s.accounts);
  const strategies = useStore((s) => s.strategies);
  const open = useStore((s) => s.openTradeForm);
  const setFlow = useStore((s) => s.setFlow);
  const t = trades.find((x) => x.id === id);
  const flags = useMemo(() => computeFlags(trades, settings, accounts), [trades, settings, accounts]);
  if (!t)
    return (
      <div className="card empty">
        Trade not found.{" "}
        <button className="btn sm" onClick={() => nav("/journal")}>
          Back to journal
        </button>
      </div>
    );
  const f = flags.get(t.id) ?? [];
  const r = tradeR(t);
  const cur = settings.currency;
  const strat = strategies.find((s) => s.id === t.strategyId);
  const sameStrat = summarize(trades.filter((x) => x.strategyId === t.strategyId));
  const sameSym = summarize(trades.filter((x) => x.symbol === t.symbol));
  const quick = reviewTrade(t, { trades, settings, accounts, strategies }, f);
  const acc = accounts.find((x) => x.id === t.accountId);

  const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
    <div className="row between small" style={{ padding: "7px 0", borderBottom: "1px solid var(--line)" }}>
      <span className="muted">{k}</span>
      <span className="bold">{v}</span>
    </div>
  );

  return (
    <div className="col" style={{ gap: 18 }}>
      <div className="row between wrap">
        <button className="btn ghost sm" onClick={() => nav(-1)}>
          <ArrowLeft size={16} /> Back
        </button>
        <div className="row wrap">
          <button className="btn sm" onClick={() => open(t)}>
            <Pencil size={15} /> Edit
          </button>
          {t.status === "open" ? (
            <button className="btn primary sm" onClick={() => setFlow({ kind: "close", id: t.id })}>
              Close position
            </button>
          ) : (
            t.reviewed === false && (
              <button className="btn primary sm" onClick={() => setFlow({ kind: "review", id: t.id })}>
                Review
              </button>
            )
          )}
        </div>
      </div>

      <div className="card" style={{ overflow: "hidden" }}>
        <div className="row between wrap" style={{ position: "relative" }}>
          <div className="row" style={{ gap: 16 }}>
            <SymbolDot symbol={t.symbol} size={56} />
            <div>
              <div className="row">
                <span style={{ fontSize: 28, fontWeight: 600, letterSpacing: "-0.03em" }}>{t.symbol}</span>
                <span className={`side-pill ${t.side}`}>{t.side}</span>
              </div>
              <div className="muted small">
                {new Date(t.openTime).toLocaleString()} → {new Date(t.closeTime).toLocaleTimeString()} ·{" "}
                {fmtDuration(holdMinutes(t))} · {acc?.name}
              </div>
            </div>
          </div>
          <div style={{ textAlign: "right" }}>
            {t.status === "open" ? (
              <>
                <div className="row" style={{ justifyContent: "flex-end", gap: 8, fontSize: 22, fontWeight: 600 }}>
                  <span className="live-dot" /> Open
                </div>
                <div className="mono small muted">
                  {t.riskAmount ? `Risk ${money(t.riskAmount, cur)}` : "Risk not set"}
                </div>
              </>
            ) : (
              <>
                <div className="mono" style={{ fontSize: 40, letterSpacing: "-0.04em" }}>
                  <Money v={t.pnl} />
                </div>
                <div className={`mono ${r !== undefined ? (r >= 0 ? "pos" : "neg") : "dim"}`}>{rMult(r)}</div>
              </>
            )}
          </div>
        </div>
        <div className="chips" style={{ marginTop: 16, position: "relative" }}>
          {strat && <span className="chip on">{strat.name}</span>}
          {t.followedPlan === true && <span className="chip good">Followed plan</span>}
          {t.followedPlan === false && <span className="chip bad">Broke plan</span>}
          {t.tags.map((x) => (
            <span key={x} className="chip">
              {x}
            </span>
          ))}
          {f.map((x) => (
            <span key={x} className="chip bad" title={FLAG_META[x].desc}>
              <FlagIcon id={x} /> {FLAG_META[x].label}
            </span>
          ))}
          {t.mistakes
            .filter((m) => !f.some((x) => FLAG_META[x].label.toLowerCase() === m.toLowerCase()))
            .map((m) => (
              <span key={m} className="chip warn">
                {m}
              </span>
            ))}
          {!f.length && <span className="chip good">Clean execution</span>}
        </div>
      </div>

      <div className="grid g3">
        <div className="card">
          <div className="card-title">Execution</div>
          <Row k="Entry" v={<span className="mono">{t.entry}</span>} />
          <Row k="Exit" v={<span className="mono">{t.exit}</span>} />
          <Row k="Size" v={<span className="mono">{t.qty}</span>} />
          <Row
            k="Stop loss"
            v={t.stop !== undefined ? <span className="mono">{t.stop}</span> : <span className="neg">none</span>}
          />
          <Row k="Take profit" v={t.target !== undefined ? <span className="mono">{t.target}</span> : "-"} />
          <Row k="Risk" v={t.riskAmount ? money(t.riskAmount, cur) : "-"} />
          <Row k="Fees" v={money(t.fees, cur)} />
          <Row k="Source" v={t.source} />
        </div>
        <div className="card">
          <div className="card-title">Mindset</div>
          <Row k="Before" v={t.emotionBefore ? emotionLabel(t.emotionBefore) : "-"} />
          <Row k="After" v={t.emotionAfter ? emotionLabel(t.emotionAfter) : "-"} />
          <Row k="Confidence" v={t.confidence ? <span className="mono">{t.confidence}/5</span> : "-"} />
          <Row k="Execution grade" v={t.rating ? <span className="mono">{t.rating}/5</span> : "-"} />
          <div className="divider" style={{ margin: "12px 0" }} />
          <div className="label">Notes</div>
          <div className="small" style={{ whiteSpace: "pre-wrap" }}>
            {t.notes || <span className="dim">No notes</span>}
          </div>
          {t.lesson && (
            <>
              <div className="label" style={{ marginTop: 10 }}>
                Lesson
              </div>
              <div className="small" style={{ color: "var(--amber)" }}>
                {" "}
                {t.lesson}
              </div>
            </>
          )}
        </div>
        <div className="card">
          <div className="card-title">In context</div>
          <div className="label">{strategyName(strategies, t.strategyId)}</div>
          <Row k="Trades / win rate" v={`${sameStrat.count} · ${pct(sameStrat.winRate, 0)}`} />
          <Row k="Profit factor" v={num(sameStrat.profitFactor)} />
          <Row k="Expectancy" v={<Money v={sameStrat.expectancy} />} />
          <div className="label" style={{ marginTop: 12 }}>
            {t.symbol}
          </div>
          <Row k="Trades / win rate" v={`${sameSym.count} · ${pct(sameSym.winRate, 0)}`} />
          <Row k="Net on symbol" v={<Money v={sameSym.net} />} />
        </div>
      </div>

      {t.screenshots.length > 0 && (
        <div className="card">
          <div className="card-title">Charts</div>
          <div className="grid g2">
            {t.screenshots.map((s, i) => {
              if (isInlineImage(s)) return <img key={i} src={s} className="shot" alt="Trade chart" />;
              const link = safeLink(s);
              return (
                link && (
                  <a key={i} className="chip clip" href={link} target="_blank" rel="noopener noreferrer">
                    {link}
                  </a>
                )
              );
            })}
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-title">
          Vega's quick review <span className="muted">automatic and rule-based, not financial advice</span>
        </div>
        <Markdown text={quick} />
      </div>
    </div>
  );
}
