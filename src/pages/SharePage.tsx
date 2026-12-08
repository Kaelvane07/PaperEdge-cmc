import { useState } from "react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Check, Copy, Flag, Pencil, Trash2 } from "lucide-react";
import { priceText, shortDate, signed, toneOf, useAction, useLive, useSession, type Reply } from "../lib/api";
import type { Tested } from "../lib/lab";
import { Pip } from "../components/Pip";
import { Kpi } from "../components/ui";
import { Bone, RowsSkeleton } from "../components/Skeleton";
import { TestCard } from "../components/lab/TestCard";
import { ReportModal } from "../components/ReportModal";
import { SessionHost } from "../components/practice/shared";
import { postOnX, shareUrl } from "../components/share/ShareLink";
import { Replies } from "../components/practice/Replies";
import { NO_VALUE } from "../lib/format";

interface PortfolioSnapshot {
  returnPct: number;
  openPct: number;
  winRate: number | null;
  closedTrades: number;
  equity?: number;
  start?: number;
  positions: {
    symbol: string;
    name: string;
    kind: string;
    side: string;
    leverage: number;
    entry: number;
    mark: number | null;
    pnlPct: number;
    weightPct: number;
    pnl?: number;
  }[];
  trades: {
    symbol: string;
    kind: string;
    side: string;
    leverage: number;
    entry: number;
    exit: number;
    pnlPct: number;
    pnl?: number;
    strategy?: string;
    closed: number;
  }[];
  curve: { t: number; pct: number }[];
}
type BacktestSnapshot = Tested & { asset: string; symbol: string; name: string; tf: string };
interface Share {
  id: string;
  kind: "portfolio" | "backtest";
  handle: string;
  title?: string;
  custom?: boolean;
  note: string;
  showAmounts: boolean;
  created: number;
  edited: number | null;
  mine: boolean;

  comments: boolean;

  attachable: boolean;
  snapshot: PortfolioSnapshot | BacktestSnapshot;
}

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const axis = { axisLine: false, tickLine: false, tick: { fill: "#85858f", fontSize: 11 } } as const;

export default function SharePage({ id }: { id: string }) {
  const { data, error } = useLive<Share>(`shares/${id}`);
  const { handle } = useSession();
  return (
    <div className="share-page">
      <header className="share-top">
        <a href="/" className="share-brand">
          <Pip size={26} /> PaperEdge
        </a>
        <a href="/" className="btn sm primary">
          {handle ? "Open PaperEdge" : "Try it free"}
        </a>
      </header>
      <main className="col share-main">
        {error ? (
          <div className="card empty">
            <h3>This link was removed or never existed</h3>
            <p className="muted">The owner may have deleted it.</p>
            <a className="btn primary" href="/">
              Go to PaperEdge
            </a>
          </div>
        ) : !data ? (
          <div className="card col">
            <Bone h={22} w="40%" />
            <Bone h={56} w="55%" />
            <RowsSkeleton rows={4} />
          </div>
        ) : (
          <ShareView share={data} />
        )}
        <p className="tiny dim center">
          Practice money and backtests on past data. Not financial advice. Past results don't predict future results.
        </p>
      </main>
      <SessionHost />
    </div>
  );
}

function ShareView({ share }: { share: Share }) {
  const { handle, config } = useSession();
  const [copied, setCopied] = useState(false);
  const [reporting, setReporting] = useState(false);
  const isPortfolio = share.kind === "portfolio";
  const p = share.snapshot as PortfolioSnapshot;
  const b = share.snapshot as BacktestSnapshot;
  const returnPct = isPortfolio ? p.returnPct : b.result.total.returnPct;
  const headline = share.title ?? (isPortfolio ? "Portfolio" : `${b.strategy.name} on ${b.symbol} ${b.tf}`);

  const copy = () =>
    navigator.clipboard.writeText(shareUrl(share.id)).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      },
      () => undefined,
    );

  return (
    <>
      <section className="card col share-hero">
        <div className="row between wrap">
          <span className="label">{isPortfolio ? "Portfolio" : "Backtest"}</span>
          <span className="tiny dim">
            {config?.social ? <a href={`/#/u/${share.handle}`}>@{share.handle}</a> : `@${share.handle}`} ·{" "}
            {shortDate(share.created)}
          </span>
        </div>
        <h1 className="share-title">{headline}</h1>
        <div className={`share-big mono ${toneOf(returnPct)}`}>{signed(returnPct, 1)}</div>
        {share.note && <Note share={share} />}
        {!share.note && share.mine && <Note share={share} />}
        <div className="row wrap">
          <a
            className="btn primary"
            href={postOnX(share.id, share.note || headline)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Post on X
          </a>
          <button className="btn" onClick={copy}>
            {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy link"}
          </button>
          {handle && !share.mine && (
            <button className="btn ghost" onClick={() => setReporting(true)}>
              <Flag size={14} /> Report
            </button>
          )}
          {share.mine && <DeleteShare id={share.id} />}
        </div>
        {share.mine && config?.social && <OwnerSettings share={share} />}
      </section>
      {isPortfolio ? (
        <PortfolioView p={p} amounts={share.showAmounts} />
      ) : (
        <TestCard strategy={b.strategy} result={b.result} />
      )}
      {config?.social && <ShareComments id={share.id} />}
      {reporting && <ReportModal target={{ kind: "share", id: share.id }} onClose={() => setReporting(false)} />}
    </>
  );
}

function OwnerSettings({ share }: { share: Share }) {
  const { busy, run } = useAction();
  const set = (key: "comments" | "attachable", on: boolean) =>
    run(`shares/${share.id}/settings`, { [key]: on }, "Saved");
  return (
    <div className="share-settings">
      <label className="check">
        <input
          type="checkbox"
          disabled={busy}
          checked={share.comments}
          onChange={(e) => void set("comments", e.target.checked)}
        />
        <span>Allow comments</span>
      </label>
      <label className="check">
        <input
          type="checkbox"
          disabled={busy}
          checked={share.attachable}
          onChange={(e) => void set("attachable", e.target.checked)}
        />
        <span>Show in my Thesis posts</span>
      </label>
    </div>
  );
}

function ShareComments({ id }: { id: string }) {
  const { data, error } = useLive<{ comments: boolean; replies: Reply[] }>(`shares/${id}/comments`, 15000);
  if (error) return null;
  return (
    <section className="card col share-comments">
      <span className="label">Comments{data?.replies.length ? ` (${data.replies.length})` : ""}</span>
      {!data ? (
        <RowsSkeleton rows={2} />
      ) : (
        <Replies
          replies={data.replies}
          open={data.comments}
          sendPath={`shares/${id}/comments`}
          noun="comment"
          linkAuthors={false}
        />
      )}
    </section>
  );
}

function Note({ share }: { share: Share }) {
  const { busy, run } = useAction();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(share.note);
  if (editing)
    return (
      <div className="col">
        <textarea
          className="textarea"
          rows={4}
          maxLength={500}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="row">
          <button
            className="btn primary sm"
            disabled={busy}
            onClick={async () => {
              if (await run(`shares/${share.id}/edit`, { note: text }, "Saved")) setEditing(false);
            }}
          >
            Save
          </button>
          <button className="btn sm ghost" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </div>
      </div>
    );
  return (
    <blockquote className="share-note">
      {share.note ? (
        <>
          <span className="label">@{share.handle}'s take</span>
          <p>{share.note}</p>
        </>
      ) : (
        <p className="dim">Add your take so people know what you think.</p>
      )}
      {share.mine && (
        <button className="btn sm ghost" onClick={() => setEditing(true)}>
          <Pencil size={13} /> {share.note ? "Edit" : "Add your take"}
        </button>
      )}
      {share.edited && <span className="tiny dim">Edited {shortDate(share.edited)}</span>}
    </blockquote>
  );
}

function DeleteShare({ id }: { id: string }) {
  const { busy, run } = useAction();
  const [sure, setSure] = useState(false);
  return sure ? (
    <button
      className="btn danger"
      disabled={busy}
      onClick={async () => {
        if (await run(`shares/${id}/delete`, {}, "Link deleted")) location.href = "/";
      }}
    >
      Delete this link for everyone
    </button>
  ) : (
    <button className="btn ghost danger" onClick={() => setSure(true)}>
      <Trash2 size={14} /> Delete
    </button>
  );
}

function PortfolioView({ p, amounts }: { p: PortfolioSnapshot; amounts: boolean }) {
  const color = p.returnPct >= 0 ? "#5dd4a8" : "#ff6b6b";
  return (
    <>
      <div className="grid g4 portfolio-kpis">
        <Kpi
          label="Since start"
          value={<span className={toneOf(p.returnPct)}>{signed(p.returnPct, 1)}</span>}
          sub={amounts && p.equity !== undefined ? `${usd(p.equity)} from ${usd(p.start ?? 0)}` : "Practice money"}
        />
        <Kpi
          label="Win rate"
          value={p.winRate === null ? NO_VALUE : `${Math.round(p.winRate)}%`}
          sub={`${p.closedTrades} closed trades`}
        />
        <Kpi
          label="Open positions"
          value={p.positions.length}
          sub={
            p.positions.length ? (
              <span className={toneOf(p.openPct)}>{signed(p.openPct, 1)} open profit</span>
            ) : (
              "None right now"
            )
          }
        />
        <Kpi label="Recent trades" value={p.trades.length} sub="Shown below" />
      </div>
      {p.curve.length > 2 && (
        <section className="card">
          <span className="label">Result over time (closed trades)</span>
          <div style={{ height: 220 }}>
            <ResponsiveContainer>
              <AreaChart data={p.curve} margin={{ top: 10, right: 6, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="share-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={color} stopOpacity={0.25} />
                    <stop offset="100%" stopColor={color} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="t"
                  type="number"
                  domain={["dataMin", "dataMax"]}
                  tickFormatter={(t) => shortDate(t)}
                  {...axis}
                />
                <YAxis width={48} tickFormatter={(v) => `${v}%`} {...axis} />
                <Tooltip
                  contentStyle={{ background: "#121215", border: "1px solid #26262b", borderRadius: 10 }}
                  labelFormatter={(t) => shortDate(Number(t))}
                  formatter={(v) => [`${signed(Number(v), 2)}`, "Result"]}
                />
                <Area dataKey="pct" stroke={color} strokeWidth={2} fill="url(#share-fill)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
      {p.positions.length > 0 && (
        <section className="card">
          <span className="label">Open positions</span>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Market</th>
                  <th>Side</th>
                  <th className="r">Entry</th>
                  <th className="r">Now</th>
                  <th className="r">Result</th>
                  <th className="r">Of portfolio</th>
                </tr>
              </thead>
              <tbody>
                {p.positions.map((x, i) => (
                  <tr key={i}>
                    <td>
                      <b>{x.symbol}</b>{" "}
                      <span className="dim">
                        {x.kind === "perp" ? `Perp ${x.leverage}x` : x.kind === "option" ? "Option" : "Spot"}
                      </span>
                    </td>
                    <td>{x.side === "long" ? (x.kind === "spot" ? "Buy" : "Long") : "Short"}</td>
                    <td className="r mono">{priceText(x.entry)}</td>
                    <td className="r mono">{x.mark === null ? NO_VALUE : priceText(x.mark)}</td>
                    <td className={`r mono ${toneOf(x.pnlPct)}`}>
                      {signed(x.pnlPct, 1)}
                      {amounts && x.pnl !== undefined && <span className="dim"> {usd(x.pnl)}</span>}
                    </td>
                    <td className="r mono">{x.weightPct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {p.trades.length > 0 && (
        <section className="card">
          <span className="label">Recent closed trades</span>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Closed</th>
                  <th>Market</th>
                  <th>Strategy</th>
                  <th className="r">Entry</th>
                  <th className="r">Exit</th>
                  <th className="r">Result</th>
                </tr>
              </thead>
              <tbody>
                {p.trades.map((t, i) => (
                  <tr key={i}>
                    <td>{shortDate(t.closed)}</td>
                    <td>
                      <b>{t.symbol}</b>{" "}
                      <span className="dim">
                        {t.side === "long" ? "Long" : "Short"}
                        {t.kind === "perp" ? ` ${t.leverage}x` : ""}
                      </span>
                    </td>
                    <td className="dim">{t.strategy ?? NO_VALUE}</td>
                    <td className="r mono">{priceText(t.entry)}</td>
                    <td className="r mono">{priceText(t.exit)}</td>
                    <td className={`r mono ${toneOf(t.pnlPct)}`}>
                      {signed(t.pnlPct, 1)}
                      {amounts && t.pnl !== undefined && <span className="dim"> {usd(t.pnl)}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
