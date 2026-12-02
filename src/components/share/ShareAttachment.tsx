import { ArrowUpRight, LineChart, Wallet } from "lucide-react";
import { signed, toneOf, type ShareAttachment as Attachment } from "../../lib/api";
import { shareUrl } from "./ShareLink";

export function Sparkline({ values, tone, height = 44 }: { values: number[]; tone: string; height?: number }) {
  if (values.length < 2) return <div className="spark-empty" style={{ height }} />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values
    .map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(2)},${(((max - v) / span) * 36 + 2).toFixed(2)}`)
    .join(" ");
  return (
    <svg className={`spark ${tone}`} viewBox="0 0 100 40" preserveAspectRatio="none" style={{ height }} aria-hidden>
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function ShareAttachmentCard({ share }: { share: Attachment }) {
  if (share.gone || !share.id)
    return (
      <div className="attach-card gone tiny dim">The owner removed this snapshot or stopped showing it in posts.</div>
    );
  const ret = share.returnPct ?? 0;
  const Icon = share.kind === "portfolio" ? Wallet : LineChart;
  return (
    <a className="attach-card" href={shareUrl(share.id)} target="_blank" rel="noopener noreferrer">
      <div className="attach-head">
        <Icon size={15} />
        <span className="label">{share.kind === "portfolio" ? "Portfolio" : "Backtest"}</span>
        <span className="grow" />
        <span className="attach-open tiny">
          Open <ArrowUpRight size={13} />
        </span>
      </div>
      <div className="attach-main">
        <div className="attach-title">
          <b className="clip">{share.title}</b>
          <span className={`attach-ret mono ${toneOf(ret)}`}>{signed(ret, 1)}</span>
        </div>
        <Sparkline values={share.curve ?? []} tone={toneOf(ret)} />
      </div>
      <div className="attach-stats">
        {share.stats?.map((s) => (
          <div key={s.label}>
            <small>{s.label}</small>
            <b className="mono">{s.value}</b>
          </div>
        ))}
      </div>
      <span className="attach-foot tiny dim">
        {share.kind === "portfolio" ? "Practice money." : "Past data, not a prediction."} Not financial advice.
      </span>
    </a>
  );
}
