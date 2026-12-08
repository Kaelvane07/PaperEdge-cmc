import { useState } from "react";
import { Link } from "react-router-dom";
import { FlaskConical, RotateCw, Trash2 } from "lucide-react";
import { useStore } from "../lib/store";
import { api, shortDate, signed, toneOf, useSession } from "../lib/api";
import { useFees } from "../lib/fees";
import { describeStrategy, summary, type Tested } from "../lib/lab";
import type { SavedTest, Strategy } from "../lib/types";
import { PageHead, SymbolDot } from "../components/ui";
import { WatchButton } from "../components/lab/WatchButton";
import { NO_VALUE } from "../lib/format";

const VERDICT: Record<SavedTest["verdict"], [string, string]> = {
  none: ["Never triggered", ""],
  few: ["Too few trades", "warn"],
  losing: ["Lost money", "bad"],
  fragile: ["Failed recently", "warn"],
  held: ["Held up recently", "good"],
};

export default function Strategies() {
  const strategies = useStore((s) => s.strategies);
  const saved = strategies.filter((s) => s.backtest);
  const notes = strategies.filter((s) => !s.backtest);

  return (
    <div className="col page">
      <PageHead
        title="Saved strategies"
        sub="Strategies you saved from Backtest. Test them again on the latest prices, or watch them for alerts."
        right={
          <Link className="btn" to="/backtest">
            <FlaskConical size={15} /> Backtest
          </Link>
        }
      />
      {saved.length ? (
        <div className="saved-grid">
          {saved.map((st) => (
            <SavedCard key={st.id} st={st} />
          ))}
        </div>
      ) : (
        <div className="card empty col saved-empty">
          <p className="small muted">
            Nothing saved yet. Test an idea in Backtest, then press Save on a result you want to come back to.
          </p>
          <Link className="btn primary" to="/backtest">
            Go to Backtest
          </Link>
        </div>
      )}
      {notes.length > 0 && <OlderNotes notes={notes} />}
      <p className="tiny dim">
        Saved in this browser. Past results don't predict future results, and testing many versions finds lucky ones.
      </p>
    </div>
  );
}

function SavedCard({ st }: { st: Strategy & { backtest?: SavedTest } }) {
  const b = st.backtest!;
  const upsert = useStore((s) => s.upsertStrategy);
  const del = useStore((s) => s.deleteStrategy);
  const say = useSession((s) => s.say);
  const { fees } = useFees("backtest");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [change, setChange] = useState<{ text: string; tone: string } | null>(null);
  const [label, tone] = VERDICT[b.verdict];
  const rules = describeStrategy(b.strategy);

  const retest = async () => {
    setBusy(true);
    setChange(null);
    try {
      const { result } = await api<Tested>("lab/run", { asset: b.asset, tf: b.tf, fees, strategy: b.strategy });
      const next = summary(result);
      upsert({ ...st, backtest: { ...b, ...next, testedAt: Date.now() } });
      const days = Math.max(0, Math.round((next.to - b.to) / 86_400_000));
      const moved = next.returnPct - b.returnPct;
      const newCandles =
        next.to > b.to
          ? b.tf === "1d"
            ? `${days} new day${days === 1 ? "" : "s"} of prices`
            : `prices up to ${shortDate(next.to)}`
          : "no new candles";
      setChange(
        Math.abs(moved) < 0.05 && next.trades === b.trades
          ? { text: `Tested again just now: ${newCandles}, results unchanged.`, tone: "dim" }
          : {
              text: `Tested again just now: ${newCandles}. Return ${signed(b.returnPct, 1)} → ${signed(next.returnPct, 1)}, trades ${b.trades} → ${next.trades}.`,
              tone: moved >= 0 ? "pos" : "neg",
            },
      );
    } catch (e) {
      say((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="card saved-card">
      <header>
        <SymbolDot asset={b.asset} symbol={b.symbol} size={28} />
        <div className="grow">
          <h3 title={st.name}>{st.name}</h3>
          <span className="tiny dim">
            {b.symbol} · {b.tf} · {b.strategy.side} · tested {shortDate(b.testedAt)}
          </span>
        </div>
        <span className={`chip ${tone}`}>{label}</span>
      </header>
      {busy && <div className="retest-bar" role="progressbar" aria-label="Testing again" />}
      <div className={`saved-stats ${busy ? "is-testing" : ""}`} aria-busy={busy}>
        <div>
          <small>Return</small>
          <b className={`mono ${toneOf(b.returnPct)}`}>{signed(b.returnPct, 1)}</b>
        </div>
        <div>
          <small>Trades</small>
          <b className="mono">{b.trades}</b>
        </div>
        <div>
          <small>Win rate</small>
          <b className="mono">{b.winRate === null ? NO_VALUE : `${b.winRate.toFixed(0)}%`}</b>
        </div>
        <div>
          <small>Worst drop</small>
          <b className="mono">{b.drawdownPct.toFixed(1)}%</b>
        </div>
      </div>
      <span className="tiny dim">
        {shortDate(b.from)}, {new Date(b.from).getFullYear()} to {shortDate(b.to)}, {new Date(b.to).getFullYear()}
      </span>
      {change && (
        <p className={`tiny retest-note ${change.tone}`} role="status">
          {change.text}
        </p>
      )}
      <ul className="rule-text">
        {rules.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <div className="saved-actions">
        <button className="btn sm" disabled={busy} onClick={retest}>
          <RotateCw size={14} className={busy ? "spin" : ""} /> {busy ? "Testing..." : "Test again"}
        </button>
        <WatchButton strategy={b.strategy} asset={b.asset} symbol={b.symbol} tf={b.tf} />
        {confirm ? (
          <button className="btn sm danger" onClick={() => del(st.id)}>
            Delete for good
          </button>
        ) : (
          <button className="btn sm ghost" aria-label={`Delete ${st.name}`} onClick={() => setConfirm(true)}>
            <Trash2 size={14} />
          </button>
        )}
      </div>
    </article>
  );
}

function OlderNotes({ notes }: { notes: Strategy[] }) {
  const del = useStore((s) => s.deleteStrategy);
  return (
    <section className="col">
      <span className="label">Older notes</span>
      <div className="card older-notes">
        {notes.map((n) => (
          <div key={n.id} className="older-note">
            <div className="grow">
              <b>{n.name}</b>
              {n.description && <p className="tiny dim">{n.description}</p>}
            </div>
            <button className="btn sm ghost" aria-label={`Delete ${n.name}`} onClick={() => del(n.id)}>
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
