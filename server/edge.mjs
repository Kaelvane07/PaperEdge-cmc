import { DAY, Oops } from "./util.mjs";

const HOUR = DAY / 24;
const MAX_TRADES = 200;
const MAX_COINS = 15;
const SIMS = 2000;
const CHASE_MOVE = 0.08;
const REVENGE_GAP = 2 * HOUR;
export const MIN_TRADES = 8;

const BUCKETS = [
  { id: "xfear", label: "Extreme fear", max: 25 },
  { id: "fear", label: "Fear", max: 45 },
  { id: "neutral", label: "Neutral", max: 55 },
  { id: "greed", label: "Greed", max: 75 },
  { id: "xgreed", label: "Extreme greed", max: 101 },
];

export function baseSymbol(raw) {
  const s = String(raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  return s.replace(/(USDT|USDC|BUSD|FDUSD|USD|PERP)+$/, "") || s;
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cleanTrades(list) {
  if (!Array.isArray(list)) throw new Oops("Send your trades");
  return list
    .slice(0, MAX_TRADES)
    .map((t) => ({
      symbol: baseSymbol(t?.s),
      side: t?.side === "short" ? "short" : "long",
      open: Number(t?.o),
      close: Number(t?.c),
      entry: Number(t?.e),
      exit: Number(t?.x),
      pnl: Number(t?.p) || 0,
    }))
    .filter(
      (t) =>
        t.symbol &&
        t.symbol.length <= 12 &&
        Number.isFinite(t.open) &&
        Number.isFinite(t.close) &&
        t.close >= t.open &&
        t.entry > 0 &&
        t.exit > 0,
    );
}

const dayOf = (t) => Math.floor(t / DAY) * DAY;
const pct = (x) => Math.round(x * 1000) / 10;
const stat = (list) => {
  const n = list.length;
  const wins = list.filter((t) => t.pnl > 0).length;
  return {
    n,
    winRate: n ? Math.round((wins / n) * 100) : null,
    pnl: Math.round(list.reduce((s, t) => s + t.pnl, 0) * 100) / 100,
    avgReturn: n ? pct(list.reduce((s, t) => s + t.ret, 0) / n) : null,
  };
};

function closeAt(bars, t) {
  let lo = 0;
  let hi = bars.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].t <= t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

function baseline(bars, side, holdMs) {
  const sign = side === "short" ? -1 : 1;
  const days = Math.round(holdMs / DAY);
  const out = [];
  if (days >= 1) {
    for (let i = 0; i + days < bars.length; i++) out.push((sign * (bars[i + days].c - bars[i].c)) / bars[i].c);
  } else {
    const scale = Math.sqrt(Math.max(holdMs, 15 * 60_000) / DAY);
    for (const b of bars) out.push(((sign * (b.c - b.o)) / b.o) * scale);
  }
  return out;
}

export function analyze({ trades, bars, fearGreed = [], btc = [] }) {
  const fg = new Map(fearGreed.map((r) => [dayOf(r.t), r.value]));
  const used = [];
  const skipped = new Map();
  for (const t of trades) {
    const series = bars.get(t.symbol);
    if (!series?.length || t.open < series[0].t) {
      skipped.set(t.symbol, (skipped.get(t.symbol) ?? 0) + 1);
      continue;
    }
    const sign = t.side === "short" ? -1 : 1;
    const ret = (sign * (t.exit - t.entry)) / t.entry;
    const i = closeAt(series, t.open - DAY);
    const before = i >= 3 ? (series[i].c - series[i - 3].c) / series[i - 3].c : null;
    const chased = before !== null && sign * before >= CHASE_MOVE;
    const mood = fg.get(dayOf(t.open)) ?? fg.get(dayOf(t.open) - DAY) ?? null;
    const pool = baseline(series, t.side, t.close - t.open);
    let btcRet = null;
    if (btc.length && t.close - t.open >= DAY) {
      const a = closeAt(btc, t.open);
      const b = closeAt(btc, t.close);
      if (a >= 0 && b > a) btcRet = (btc[b].c - btc[a].c) / btc[a].c;
    }
    const below = pool.filter((r) => r < ret).length;
    used.push({
      ...t,
      ret,
      before,
      chased,
      mood,
      pool,
      btcRet,
      percentile: pool.length ? Math.round((below / pool.length) * 100) : null,
    });
  }

  const n = used.length;
  const result = {
    n,
    sent: trades.length,
    skipped: [...skipped.entries()].map(([symbol, count]) => ({ symbol, count })),
    minTrades: MIN_TRADES,
  };
  if (n < MIN_TRADES)
    return {
      ...result,
      verdict: "few",
      headline: `Edge Check needs at least ${MIN_TRADES} closed crypto trades. It found ${n}.`,
      findings: [],
    };

  const mine = used.reduce((s, t) => s + t.ret, 0) / n;
  const rand = rng(n * 7919 + Math.round(Math.abs(mine) * 1e6));
  const means = new Float64Array(SIMS);
  const pools = used.map((t) => (t.pool.length ? t.pool : [0]));
  for (let k = 0; k < SIMS; k++) {
    let sum = 0;
    for (const pool of pools) sum += pool[Math.floor(rand() * pool.length)];
    means[k] = sum / n;
  }
  const sorted = [...means].sort((a, b) => a - b);
  const luck = means.filter((m) => m >= mine).length / SIMS;
  const randomAvg = sorted.reduce((s, x) => s + x, 0) / SIMS;
  const randomWin = pools.reduce((s, pool) => s + pool.filter((r) => r > 0).length / pool.length, 0) / pools.length;

  const sentiment = BUCKETS.map((b, i) => {
    const lo = i ? BUCKETS[i - 1].max : -1;
    const list = used.filter((t) => t.mood !== null && t.mood >= lo && t.mood < b.max);
    return { id: b.id, label: b.label, ...stat(list) };
  }).filter((b) => b.n);
  const chased = used.filter((t) => t.chased);
  const calm = used.filter((t) => !t.chased && t.before !== null);
  const byClose = [...used].sort((a, b) => a.close - b.close);
  const revenge = used.filter((t) =>
    byClose.some((p) => p !== t && p.pnl < 0 && p.close <= t.open && t.open - p.close <= REVENGE_GAP),
  );
  const others = used.filter((t) => !revenge.includes(t));
  const vsBtc = used.filter((t) => t.btcRet !== null && t.side === "long");
  const beat = vsBtc.filter((t) => t.ret > t.btcRet).length;

  const findings = [];
  const me = stat(used);
  const worst = [...sentiment].filter((b) => b.n >= 3).sort((a, b) => a.pnl - b.pnl)[0];
  const best = [...sentiment].filter((b) => b.n >= 3).sort((a, b) => b.pnl - a.pnl)[0];
  if (worst && worst.pnl < 0) {
    const share = Math.round((worst.n / n) * 100);
    findings.push({
      tone: "bad",
      title: `You lose most in ${worst.label.toLowerCase()}`,
      detail: `${worst.n} trades (${share}%) were opened when the CMC Fear & Greed Index read ${worst.label.toLowerCase()}. Win rate ${worst.winRate}%, total ${worst.pnl.toFixed(2)}.`,
    });
  }
  if (best && best.pnl > 0 && best !== worst)
    findings.push({
      tone: "good",
      title: `${best.label} is where you do best`,
      detail: `${best.n} trades, win rate ${best.winRate}%, total ${best.pnl.toFixed(2)}.`,
    });
  const ch = stat(chased);
  const ca = stat(calm);
  if (chased.length >= 3 && ch.winRate !== null && ca.winRate !== null && ch.winRate <= ca.winRate - 5)
    findings.push({
      tone: "bad",
      title: "You chase moves that already happened",
      detail: `${chased.length} trades followed a move of ${Math.round(CHASE_MOVE * 100)}% or more in the same direction over the 3 days before. They won ${ch.winRate}% of the time, against ${ca.winRate}% for the rest.`,
    });
  const rv = stat(revenge);
  const ot = stat(others);
  if (revenge.length >= 3 && rv.winRate !== null && ot.winRate !== null && rv.winRate <= ot.winRate - 5)
    findings.push({
      tone: "bad",
      title: "Trades right after a loss do worse",
      detail: `${revenge.length} trades opened within 2 hours of a losing trade. Win rate ${rv.winRate}% against ${ot.winRate}% otherwise.`,
    });
  if (vsBtc.length >= 3) {
    const share = Math.round((beat / vsBtc.length) * 100);
    findings.push({
      tone: share >= 50 ? "good" : "bad",
      title: share >= 50 ? "Your longs beat holding Bitcoin" : "Holding Bitcoin would have done better",
      detail: `${beat} of ${vsBtc.length} longs held a day or more beat BTC over the same days (${share}%).`,
    });
  }

  let verdict;
  let headline;
  if (luck < 0.05) {
    verdict = "edge";
    headline = `Random entries on the same coins and holding times did this well only ${pct(luck)}% of the time.`;
  } else if (luck < 0.2) {
    verdict = "promising";
    headline = `Not proven yet: random entries matched you ${pct(luck)}% of the time. Keep logging trades.`;
  } else if (mine <= randomAvg) {
    verdict = "gambling";
    headline = `Random entries on the same coins did as well or better ${pct(luck)}% of the time.`;
  } else {
    verdict = "luck";
    headline = `Random entries did as well ${pct(luck)}% of the time.`;
  }

  return {
    ...result,
    verdict,
    headline,
    luck: Math.round(luck * 1000) / 1000,
    you: { ...me, avgReturn: pct(mine) },
    random: {
      avgReturn: pct(randomAvg),
      winRate: Math.round(randomWin * 100),
      p5: pct(sorted[Math.floor(SIMS * 0.05)]),
      p95: pct(sorted[Math.floor(SIMS * 0.95)]),
    },
    spread: histogram(sorted, mine),
    sentiment,
    chase: { chased: ch, rest: ca, move: Math.round(CHASE_MOVE * 100) },
    revenge: { after: rv, rest: ot },
    btc: vsBtc.length ? { beat, n: vsBtc.length } : null,
    findings,
    trades: used
      .sort((a, b) => b.open - a.open)
      .slice(0, 50)
      .map((t) => ({
        symbol: t.symbol,
        side: t.side,
        open: t.open,
        ret: pct(t.ret),
        percentile: t.percentile,
        mood: t.mood,
        chased: t.chased,
      })),
  };
}

function histogram(sorted, mine) {
  const lo = Math.min(sorted[0], mine);
  const hi = Math.max(sorted.at(-1), mine);
  const bins = 24;
  const width = (hi - lo) / bins || 1;
  const counts = new Array(bins).fill(0);
  for (const x of sorted) counts[Math.min(bins - 1, Math.floor((x - lo) / width))]++;
  return {
    bins: counts.map((count, i) => ({ from: pct(lo + i * width), count })),
    you: Math.min(bins - 1, Math.floor((mine - lo) / width)),
  };
}

export function createEdge({ market }) {
  async function dailyBars(symbol) {
    const a = await market.asset(`c:${symbol}`);
    return market.candles(market.feed(a, "spot"), "1d");
  }

  async function check(body) {
    const trades = cleanTrades(body?.trades);
    const counts = new Map();
    for (const t of trades) counts.set(t.symbol, (counts.get(t.symbol) ?? 0) + 1);
    const coins = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_COINS)
      .map(([s]) => s);
    const bars = new Map();
    let planError = null;
    await Promise.all(
      coins.map(async (s) => {
        const list = await dailyBars(s).catch((err) => {
          if (err?.plan) planError = err;
          return null;
        });
        if (list?.length) bars.set(s, list);
      }),
    );
    if (coins.length && !bars.size && planError) throw planError;
    const btc = bars.get("BTC") ?? (await dailyBars("BTC").catch(() => []));
    const fearGreed = market.fearGreed ? await market.fearGreed(400).catch(() => []) : [];
    return {
      ...analyze({ trades, bars, fearGreed, btc }),
      data: {
        coins: bars.size,
        fearGreedDays: fearGreed.length,
        endpoints: [
          "/v2/cryptocurrency/ohlcv/historical",
          "/v5/cryptocurrency/ohlcv/historical",
          "/v3/fear-and-greed/historical",
          "/v1/cryptocurrency/listings/latest",
        ],
      },
    };
  }

  return { check };
}
