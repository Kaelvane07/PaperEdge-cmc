import { useState } from "react";
import { useStore } from "../../lib/store";
import type { Trade } from "../../lib/types";
import { grossPnl, money, rMult, toLocalInput, tradeR } from "../../lib/format";
import { Modal } from "../ui";
import { Q, field } from "./shared";
import { DateTimePicker } from "../pickers/DateTimePicker";

export function CloseFlow({ t, onClose }: { t: Trade; onClose: () => void }) {
  const upsert = useStore((s) => s.upsertTrade);
  const setFlow = useStore((s) => s.setFlow);
  const cur = useStore((s) => s.settings.currency);
  const [exit, setExit] = useState("");
  const [fees, setFees] = useState("");
  const [pnlOverride, setPnlOverride] = useState("");
  const [time, setTime] = useState(toLocalInput(new Date().toISOString()));
  const [done, setDone] = useState<Trade | null>(null);

  const ex = parseFloat(exit);
  const auto = Number.isFinite(ex) ? grossPnl({ ...t, exit: ex }) - (parseFloat(fees) || 0) : NaN;
  const pnl = pnlOverride.trim() !== "" ? parseFloat(pnlOverride) : auto;
  const r = t.riskAmount && Number.isFinite(pnl) ? pnl / t.riskAmount : undefined;
  const closeAt = new Date(time);
  const valid = Number.isFinite(ex) && Number.isFinite(pnl) && +closeAt + 60000 > +new Date(t.openTime);

  const submit = () => {
    if (!valid) return;
    const out: Trade = {
      ...t,
      exit: ex,
      fees: parseFloat(fees) || 0,
      pnl: +pnl.toFixed(2),
      closeTime: new Date(Math.max(+closeAt, +new Date(t.openTime))).toISOString(),
      status: "closed",
      reviewed: false,
    };
    upsert(out);
    setDone(out);
  };

  if (done) {
    const dr = tradeR(done);
    return (
      <Modal
        open
        onClose={onClose}
        title="Position closed"
        width={480}
        footer={
          <>
            <button className="btn ghost" onClick={onClose}>
              Review later
            </button>
            <button className="btn primary" onClick={() => setFlow({ kind: "review", id: done.id })}>
              Review now
            </button>
          </>
        }
      >
        <div className="col" style={{ alignItems: "center", textAlign: "center", gap: 6, padding: "10px 0" }}>
          <div className="eyebrow">
            {done.symbol} · {done.side}
          </div>
          <div className={`mono ${done.pnl >= 0 ? "pos" : "neg"}`} style={{ fontSize: 44, letterSpacing: "-0.04em" }}>
            {money(done.pnl, cur, { sign: true })}
          </div>
          <div className="mono muted">{rMult(dr)}</div>
          <div className="small muted" style={{ marginTop: 10, maxWidth: 340 }}>
            Logged. A 30-second review now (plan, feelings, mistakes) is what turns this trade into data Vega can coach
            you on.
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Close ${t.symbol} ${t.side}`}
      width={480}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!valid} onClick={submit}>
            Close position
          </button>
        </>
      }
    >
      <div className="row tiny muted" style={{ gap: 16 }}>
        <span>
          Entry{" "}
          <b className="mono" style={{ color: "var(--text)" }}>
            {t.entry}
          </b>
        </span>
        <span>
          Size{" "}
          <b className="mono" style={{ color: "var(--text)" }}>
            {t.qty}
          </b>
        </span>
        {t.stop !== undefined && (
          <span>
            Stop{" "}
            <b className="mono" style={{ color: "var(--text)" }}>
              {t.stop}
            </b>
          </span>
        )}
        {t.target !== undefined && (
          <span>
            Target{" "}
            <b className="mono" style={{ color: "var(--text)" }}>
              {t.target}
            </b>
          </span>
        )}
      </div>
      <Q title="Where did you get out?">
        <input
          autoFocus
          className="input mono"
          inputMode="decimal"
          placeholder="Exit price"
          style={{ fontSize: 22, padding: "12px 14px" }}
          value={exit}
          onChange={(e) => setExit(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
        />
        <div className="chips">
          {t.stop !== undefined && (
            <button className="chip" onClick={() => setExit(String(t.stop))}>
              Hit stop
            </button>
          )}
          {t.target !== undefined && (
            <button className="chip" onClick={() => setExit(String(t.target))}>
              Hit target
            </button>
          )}
          <button className="chip" onClick={() => setExit(String(t.entry))}>
            Breakeven
          </button>
        </div>
      </Q>
      <div className="card" style={{ background: "var(--bg2)", padding: 16, textAlign: "center" }}>
        <div className="eyebrow">Result</div>
        <div
          className={`mono ${pnl > 0 ? "pos" : pnl < 0 ? "neg" : "dim"}`}
          style={{ fontSize: 30, marginTop: 6, letterSpacing: "-0.03em" }}
        >
          {Number.isFinite(pnl) ? money(pnl, cur, { sign: true }) : "-"}
        </div>
        <div className="mono small muted">{rMult(r)}</div>
      </div>
      <div className="two">
        {field(
          "Fees",
          <input
            className="input mono"
            inputMode="decimal"
            value={fees}
            onChange={(e) => setFees(e.target.value)}
            placeholder="0"
          />,
        )}
        {field(
          "P&L override",
          <input
            className="input mono"
            inputMode="decimal"
            value={pnlOverride}
            onChange={(e) => setPnlOverride(e.target.value)}
            placeholder="auto"
          />,
        )}
      </div>
      {field("Closed at", <DateTimePicker label="Closed at" value={time} onChange={setTime} />)}
    </Modal>
  );
}
