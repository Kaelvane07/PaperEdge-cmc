import { exitHit, liquidationPrice, sign } from "../math.mjs";
import { FEE_DEFAULTS, validPct } from "../fees.mjs";
import { SLIPPAGE, START_EQUITY } from "./backtest.mjs";

export const WARMUP = 120;

export function newReplay(bars, random = Math.random()) {
  const warm = Math.min(WARMUP, Math.floor(bars.length * 0.4));
  const ahead = Math.min(200, Math.floor((bars.length - warm) / 2));
  const latest = Math.max(warm, bars.length - ahead);
  return {
    index: Math.min(bars.length - 1, warm + Math.floor(random * (latest - warm))),
    cash: START_EQUITY,
    position: null,
    trades: [],
  };
}

function settle(state, bars, price, reason) {
  const p = state.position;
  const d = sign(p.side);
  const fill = price * (1 - d * SLIPPAGE);
  const change = Math.max(-state.cash, p.qty * (fill - p.entry) * d - p.qty * fill * p.feeRate);
  const trade = {
    side: p.side,
    entry: p.entry,
    exit: fill,
    pnl: change - p.fee,
    reason,
    closedAt: bars[state.index].t,
  };
  return { ...state, cash: state.cash + change, position: null, trades: [...state.trades, trade] };
}

export function openTrade(state, bars, { side, riskPct, stopPct, targetPct, feePct = FEE_DEFAULTS.backtest.rate }) {
  if (
    state.position ||
    state.cash <= 1 ||
    !(riskPct > 0 && riskPct <= 10) ||
    !(stopPct >= 0.1 && stopPct < 50) ||
    !(targetPct >= 0) ||
    !validPct(feePct)
  )
    return state;
  const d = sign(side);
  const feeRate = feePct / 100;
  const entry = bars[state.index].c * (1 + d * SLIPPAGE);
  const leverage = Math.min(20, Math.max(1, Math.floor(80 / stopPct)));
  const qty = Math.min(
    (state.cash * riskPct) / 100 / ((entry * stopPct) / 100),
    (state.cash * leverage) / (entry * (1 + leverage * feeRate)),
  );
  const fee = qty * entry * feeRate;
  const cash = state.cash - fee;
  const position = {
    side,
    entry,
    qty,
    fee,
    feeRate,
    sl: entry * (1 - (d * stopPct) / 100),
    tp: targetPct && (side === "long" || targetPct < 100) ? entry * (1 + (d * targetPct) / 100) : null,
    liq: liquidationPrice({ side, entry, qty, margin: cash, leverage }),
  };
  return { ...state, cash, position };
}

export const closeTrade = (state, bars) =>
  state.position ? settle(state, bars, bars[state.index].c, "closed") : state;

export function stepReplay(state, bars) {
  if (state.index >= bars.length - 1) return state;
  const next = { ...state, index: state.index + 1 };
  if (!next.position) return next;
  const hit = exitHit(next.position, bars[next.index]);
  return hit ? settle(next, bars, hit.price, hit.reason) : next;
}

export function replayEquity(state, bars) {
  const p = state.position;
  return p ? Math.max(0, state.cash + p.qty * (bars[state.index].c - p.entry) * sign(p.side)) : state.cash;
}
