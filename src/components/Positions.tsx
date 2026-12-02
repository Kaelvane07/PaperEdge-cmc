import { useNavigate } from "react-router-dom";
import { ClipboardCheck, Plus } from "lucide-react";
import { useOpenTrades, useReviewQueue, useStore } from "../lib/store";
import { money, rMult, tradeR } from "../lib/format";
import { Money, SymbolDot } from "./ui";

function ago(iso: string) {
  const m = Math.max(0, (Date.now() - +new Date(iso)) / 60000);
  if (m < 60) return `${Math.round(m)}m`;
  if (m < 1440) return `${Math.floor(m / 60)}h ${Math.round(m % 60)}m`;
  return `${Math.floor(m / 1440)}d`;
}

export function PositionsPanel({ compact = false }: { compact?: boolean }) {
  const open = useOpenTrades();
  const queue = useReviewQueue();
  const setFlow = useStore((s) => s.setFlow);
  const cur = useStore((s) => s.settings.currency);
  const nav = useNavigate();

  if (!open.length && !queue.length) {
    if (compact) return null;
    return (
      <div className="card row between wrap" style={{ padding: "14px 18px" }}>
        <div>
          <div className="bold">No open positions</div>
          <div className="small muted">Trades start in Markets. Close them there, then review them here.</div>
        </div>
        <button className="btn primary sm" onClick={() => nav("/markets")}>
          Go to Markets
        </button>
      </div>
    );
  }

  return (
    <div className={`grid ${open.length && queue.length ? "g2" : ""}`}>
      {open.length > 0 && (
        <div className="card" style={{ padding: "16px 18px" }}>
          <div className="card-title row between" style={{ marginBottom: 8 }}>
            <span className="row" style={{ gap: 8 }}>
              <span className="live-dot" /> Open positions <span className="mono dim">{open.length}</span>
            </span>
            <button className="btn ghost sm" onClick={() => nav("/markets")}>
              <Plus size={14} /> New
            </button>
          </div>
          {open.map((t) => (
            <div key={t.id} className="pos-row">
              <div className="pos-main" onClick={() => nav(`/trade/${t.id}`)}>
                <SymbolDot symbol={t.symbol} />
                <div className="grow">
                  <div className="pos-title">
                    <span className="bold">{t.symbol}</span>
                    <span className={`side-pill ${t.side}`}>{t.side}</span>
                  </div>
                  <div className="tiny dim mono">
                    @ {t.entry} · {t.stop !== undefined ? `SL ${t.stop}` : <span className="neg">no stop</span>} ·{" "}
                    {t.riskAmount ? `risk ${money(t.riskAmount, cur, { compact: true })}` : ""} · {ago(t.openTime)}
                  </div>
                </div>
              </div>
              <button className="btn sm" onClick={() => setFlow({ kind: "close", id: t.id })}>
                Close
              </button>
            </div>
          ))}
        </div>
      )}
      {queue.length > 0 && (
        <div className="card" style={{ padding: "16px 18px" }}>
          <div className="card-title row between" style={{ marginBottom: 8 }}>
            <span className="row" style={{ gap: 8 }}>
              <ClipboardCheck size={15} /> To review <span className="mono dim">{queue.length}</span>
            </span>
            <button className="btn ghost sm" onClick={() => setFlow({ kind: "review", id: queue[0].id })}>
              Start
            </button>
          </div>
          {queue.slice(0, compact ? 3 : 5).map((t) => (
            <div key={t.id} className="pos-row">
              <div className="pos-main" onClick={() => nav(`/trade/${t.id}`)}>
                <SymbolDot symbol={t.symbol} />
                <div className="grow">
                  <div className="pos-title">
                    <span className="bold">{t.symbol}</span>
                    <span className={`side-pill ${t.side}`}>{t.side}</span>
                  </div>
                  <div className="tiny dim">
                    {new Date(t.closeTime).toLocaleString(undefined, {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </div>
                </div>
                <div className="pos-pnl">
                  <Money v={t.pnl} />
                  <div className="tiny mono dim">{rMult(tradeR(t))}</div>
                </div>
              </div>
              <button className="btn sm" onClick={() => setFlow({ kind: "review", id: t.id })}>
                Review
              </button>
            </div>
          ))}
          {queue.length > (compact ? 3 : 5) && (
            <div className="tiny dim" style={{ paddingTop: 8 }}>
              +{queue.length - (compact ? 3 : 5)} more
            </div>
          )}
        </div>
      )}
    </div>
  );
}
