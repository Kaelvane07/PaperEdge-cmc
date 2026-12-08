import { useEffect, useMemo, useState } from "react";
import { Pause, Play, Shuffle, SkipForward } from "lucide-react";
import { money, NO_VALUE } from "../../lib/format";
import { nativePrice, toneOf, useLive, type Asset, type Bar, type Side } from "../../lib/api";
import {
  START_EQUITY,
  closeTrade,
  newReplay,
  openTrade,
  replayEquity,
  stepReplay,
  type Frame,
  type ReplayState,
} from "../../lib/lab";
import { useFees } from "../../lib/fees";
import { PriceChart, type ChartLine } from "../practice/PriceChart";
import { ChartSkeleton, LoadError } from "../Skeleton";

const SPEEDS = [1, 3, 8];
const RESULT: Record<string, string> = {
  stop: "Stopped",
  target: "Target hit",
  liquidated: "Liquidated",
  closed: "Closed",
};
const NUMBER = /^\d*\.?\d*$/;

export function Replay({ asset, tf }: { asset: string; tf: Frame }) {
  const { data, error } = useLive<{ asset: Asset; bars: Bar[] }>(
    `lab/history?id=${encodeURIComponent(asset)}&tf=${tf}`,
  );

  const [loaded, setLoaded] = useState<{ asset: Asset; bars: Bar[] } | null>(null);
  if (data && !loaded) setLoaded(data);
  if (!loaded)
    return error ? (
      <LoadError error={error} />
    ) : (
      <div className="card flush">
        <ChartSkeleton />
      </div>
    );
  if (loaded.bars.length < 160)
    return <div className="card empty">Not enough history to replay. Try a shorter timeframe.</div>;
  return <Session asset={loaded.asset} bars={loaded.bars} />;
}

function Session({ asset, bars }: { asset: Asset; bars: Bar[] }) {
  const [state, setState] = useState<ReplayState>(() => newReplay(bars));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(3);
  const [stop, setStop] = useState("2");
  const [target, setTarget] = useState("4");
  const [risk, setRisk] = useState("1");
  const { fees } = useFees("backtest");
  const ended = state.index >= bars.length - 1;

  useEffect(() => {
    if (!playing || ended) return;
    const timer = setInterval(() => setState((s) => stepReplay(s, bars)), 1000 / speed);
    return () => clearInterval(timer);
  }, [playing, ended, speed, bars]);

  const shown = useMemo(() => bars.slice(Math.max(0, state.index - 300), state.index + 1), [bars, state.index]);
  const { position } = state;
  const lines = useMemo(() => {
    if (!position) return [];
    const out: ChartLine[] = [
      { price: position.entry, label: "Entry", color: "#f4f4f6" },
      { price: position.sl, label: "SL", color: "#ff6b6b" },
    ];
    if (position.tp) out.push({ price: position.tp, label: "TP", color: "#5dd4a8" });
    return out;
  }, [position]);

  const equity = replayEquity(state, bars);
  const wins = state.trades.filter((t) => t.pnl > 0).length;
  const valid = Number(stop) >= 0.1 && Number(stop) < 50 && Number(risk) > 0 && Number(risk) <= 10;
  const trade = (side: Side) =>
    setState((s) =>
      openTrade(s, bars, {
        side,
        riskPct: Number(risk),
        stopPct: Number(stop),
        targetPct: Number(target),
        feePct: fees.rate,
      }),
    );
  const restart = () => {
    setPlaying(false);

    let next = newReplay(bars);
    for (let i = 0; i < 5 && next.index === state.index; i++) next = newReplay(bars);
    setState(next);
  };

  return (
    <div className="trade-grid replay">
      <div className="card flush chart-card">
        <div className="replay-bar">
          <button className="btn primary sm" disabled={ended} onClick={() => setPlaying(!playing)}>
            {playing && !ended ? (
              <>
                <Pause size={14} /> Pause
              </>
            ) : (
              <>
                <Play size={14} /> Play
              </>
            )}
          </button>
          <button className="btn sm" disabled={ended} onClick={() => setState((s) => stepReplay(s, bars))}>
            <SkipForward size={14} /> Next
          </button>
          <div className="seg">
            {SPEEDS.map((s) => (
              <button key={s} className={speed === s ? "on" : ""} onClick={() => setSpeed(s)}>
                {s}x
              </button>
            ))}
          </div>
          <button className="btn sm ghost" onClick={restart}>
            <Shuffle size={14} /> New chart
          </button>
        </div>
        <PriceChart bars={shown} lines={lines} />
      </div>
      <div className="card ticket-card col ticket">
        <div className="replay-score">
          <div>
            <small>Account</small>
            <b className={toneOf(equity - START_EQUITY)}>{money(equity)}</b>
          </div>
          <div>
            <small>Trades</small>
            <b>{state.trades.length}</b>
          </div>
          <div>
            <small>Wins</small>
            <b>{state.trades.length ? `${Math.round((wins / state.trades.length) * 100)}%` : NO_VALUE}</b>
          </div>
        </div>
        <div className="replay-price">
          <span>{asset.symbol}</span>
          <b className="mono">{nativePrice(bars[state.index].c, asset.currency)}</b>
        </div>
        {position ? (
          <button className="btn submit primary" onClick={() => setState((s) => closeTrade(s, bars))}>
            Close {position.side}
          </button>
        ) : (
          <>
            <div className="risk-fields compact">
              {(
                [
                  ["Stop %", stop, setStop],
                  ["Target %", target, setTarget],
                  ["Risk %", risk, setRisk],
                ] as const
              ).map(([label, value, set]) => (
                <label key={label}>
                  <span className="label">{label}</span>
                  <input
                    className="input mono"
                    inputMode="decimal"
                    value={value}
                    onChange={(e) => NUMBER.test(e.target.value) && set(e.target.value)}
                  />
                </label>
              ))}
            </div>
            <div className="dirs">
              <button className="btn submit up" disabled={!valid || ended} onClick={() => trade("long")}>
                Long
              </button>
              <button className="btn submit down" disabled={!valid || ended} onClick={() => trade("short")}>
                Short
              </button>
            </div>
          </>
        )}
        <div className="tiny dim center">
          {ended
            ? "That's the end of the history. Start a new chart."
            : "Real past candles. The future is hidden until you press play."}
        </div>
        {state.trades
          .slice(-6)
          .reverse()
          .map((t, i) => (
            <div className="replay-trade" key={`${state.trades.length - i}`}>
              <span className={`side-pill ${t.side}`}>{t.side}</span>
              <span className="grow muted">{RESULT[t.reason]}</span>
              <b className={`mono ${toneOf(t.pnl)}`}>{money(t.pnl, "USD", { sign: true })}</b>
            </div>
          ))}
      </div>
    </div>
  );
}
