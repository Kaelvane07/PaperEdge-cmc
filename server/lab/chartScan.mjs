import { Oops } from "../util.mjs";

export const SCAN_RANGES = {
  "1h": { "3d": 72, "7d": 168, "14d": 336 },
  "4h": { "14d": 84, "30d": 180, "60d": 360 },
  "1d": { "3m": 90, "6m": 180, "1y": 365 },
};

const SHAPE_NAMES = {
  uptrend: "Uptrend",
  downtrend: "Downtrend",
  range: "Range",
  ascending_triangle: "Ascending triangle",
  descending_triangle: "Descending triangle",
  symmetrical_triangle: "Symmetrical triangle",
  bull_flag: "Bull flag",
  bear_flag: "Bear flag",
  rising_wedge: "Rising wedge",
  falling_wedge: "Falling wedge",
  double_top: "Double top",
  double_bottom: "Double bottom",
  channel_up: "Rising channel",
  channel_down: "Falling channel",
};

const SHAPE_LESSONS = {
  uptrend:
    "Higher highs and higher lows mean buyers are in control. Pullbacks to support are where trend traders look.",
  downtrend: "Lower highs and lower lows mean sellers are in control. Bounces often stall under resistance.",
  range: "Price is boxed between support and resistance. Breakouts from a range need a close outside it to count.",
  ascending_triangle:
    "A flat top with rising lows: buyers keep stepping in higher. A close above the top is the usual trigger.",
  descending_triangle:
    "A flat bottom with falling highs: sellers keep pressing lower. A close below the floor is the usual trigger.",
  symmetrical_triangle:
    "Highs falling and lows rising: the market is coiling. The breakout direction matters more than the shape.",
  bull_flag: "A sharp rise, then a small drift down. Often a pause before the trend continues, but not always.",
  bear_flag: "A sharp fall, then a small drift up. Often a pause before the drop continues, but not always.",
  rising_wedge:
    "Both lines rise but get closer. The rally is losing strength, and a break below the lower line is a warning.",
  falling_wedge:
    "Both lines fall but get closer. Selling is slowing, and a break above the upper line is a common turn.",
  double_top: "Two failed tries at the same high. A close below the dip between them confirms it.",
  double_bottom: "Two holds at the same low. A close above the bounce between them confirms it.",
  channel_up: "Price moves up between two parallel lines. Buys near the lower line, risk if it breaks.",
  channel_down: "Price moves down between two parallel lines. Rallies to the upper line tend to fade.",
};

const round = (n, d = 2) => Number(n.toFixed(d));
const pct = (a, b) => ((a - b) / b) * 100;

function regression(ys) {
  const n = ys.length;
  const mx = (n - 1) / 2;
  const my = ys.reduce((s, y) => s + y, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  ys.forEach((y, x) => {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
  });
  const slope = sxx ? sxy / sxx : 0;
  return { slope, intercept: my - slope * mx, r2: sxx && syy ? (sxy * sxy) / (sxx * syy) : 0 };
}

function pivots(bars, span) {
  const highs = [];
  const lows = [];
  for (let i = span; i < bars.length - span; i++) {
    const near = bars.slice(i - span, i + span + 1);
    if (bars[i].h === Math.max(...near.map((b) => b.h))) highs.push({ i, price: bars[i].h });
    if (bars[i].l === Math.min(...near.map((b) => b.l))) lows.push({ i, price: bars[i].l });
  }
  return { highs, lows };
}

function atrPct(bars) {
  const list = bars.slice(-Math.min(30, bars.length));
  let sum = 0;
  for (let i = 1; i < list.length; i++) {
    const p = list[i - 1].c;
    sum += Math.max(list[i].h - list[i].l, Math.abs(list[i].h - p), Math.abs(list[i].l - p)) / p;
  }
  return (sum / Math.max(1, list.length - 1)) * 100;
}

export function clusterLevels(points, tolPct) {
  const sorted = [...points].sort((a, b) => a.price - b.price);
  const groups = [];
  for (const p of sorted) {
    const g = groups.at(-1);
    if (g && pct(p.price, g.avg) <= tolPct) {
      g.items.push(p);
      g.avg = g.items.reduce((s, x) => s + x.price, 0) / g.items.length;
    } else groups.push({ avg: p.price, items: [p] });
  }
  return groups.map((g) => ({
    price: g.avg,
    touches: g.items.length,
    last: Math.max(...g.items.map((x) => x.i)),
  }));
}

function fitLine(points) {
  if (points.length < 2) return null;
  const xs = points.map((p) => p.i);
  const n = points.length;
  const mx = xs.reduce((s, x) => s + x, 0) / n;
  const my = points.reduce((s, p) => s + p.price, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (const p of points) {
    sxy += (p.i - mx) * (p.price - my);
    sxx += (p.i - mx) ** 2;
  }
  const slope = sxx ? sxy / sxx : 0;
  return { slope, at: (i) => my + slope * (i - mx), first: points[0].i };
}

function classify({ bars, highLine, lowLine, highs, lows, trend }) {
  const n = bars.length;
  const last = bars.at(-1).c;
  const total = (line) =>
    line ? (pct(line.at(n - 1), line.at(line.first)) * (n - 1)) / Math.max(1, n - 1 - line.first) : 0;
  const hs = total(highLine);
  const ls = total(lowLine);
  const flat = 3;
  const half = Math.floor(n / 2);
  const firstMove = pct(bars[half].c, bars[0].c);
  const tail = bars.slice(half);
  const tailRange = pct(Math.max(...tail.map((b) => b.h)), Math.min(...tail.map((b) => b.l)));
  const tailMove = pct(bars.at(-1).c, bars[half].c);

  const top2 = [...highs].sort((a, b) => b.price - a.price).slice(0, 2);
  if (
    top2.length === 2 &&
    Math.abs(top2[0].i - top2[1].i) >= n / 6 &&
    Math.abs(pct(top2[0].price, top2[1].price)) < 1.5
  ) {
    const [a, b] = [top2[0].i, top2[1].i].sort((x, y) => x - y);
    const dip = Math.min(...bars.slice(a, b + 1).map((x) => x.l));
    if (pct(top2[0].price, dip) > 4 && last < top2[1].price * 0.98) return "double_top";
  }
  const bottom2 = [...lows].sort((a, b) => a.price - b.price).slice(0, 2);
  if (
    bottom2.length === 2 &&
    Math.abs(bottom2[0].i - bottom2[1].i) >= n / 6 &&
    Math.abs(pct(bottom2[0].price, bottom2[1].price)) < 1.5
  ) {
    const [a, b] = [bottom2[0].i, bottom2[1].i].sort((x, y) => x - y);
    const peak = Math.max(...bars.slice(a, b + 1).map((x) => x.h));
    if (pct(peak, bottom2[0].price) > 4 && last > bottom2[1].price * 1.02) return "double_bottom";
  }
  if (firstMove > 12 && tailRange < firstMove * 0.5 && tailMove < 0 && tailMove > -firstMove * 0.5) return "bull_flag";
  if (firstMove < -12 && tailRange < -firstMove * 0.5 && tailMove > 0 && tailMove < -firstMove * 0.5)
    return "bear_flag";
  if (highLine && lowLine) {
    const up = (v) => v > flat;
    const down = (v) => v < -flat;
    const level = (v) => !up(v) && !down(v);
    if (level(hs) && up(ls)) return "ascending_triangle";
    if (down(hs) && level(ls)) return "descending_triangle";
    if (down(hs) && up(ls)) return "symmetrical_triangle";
    if (up(hs) && up(ls))
      return ls - hs > flat
        ? "rising_wedge"
        : trend === "up" && Math.abs(hs - ls) > flat * 2
          ? "uptrend"
          : "channel_up";
    if (down(hs) && down(ls))
      return hs - ls > flat
        ? "falling_wedge"
        : trend === "down" && Math.abs(hs - ls) > flat * 2
          ? "downtrend"
          : "channel_down";
  }
  return trend === "up" ? "uptrend" : trend === "down" ? "downtrend" : "range";
}

export function analyzeChart(bars, { tf = "1d" } = {}) {
  if (!Array.isArray(bars) || bars.length < 30)
    throw new Oops("Not enough candles to read this chart. Pick a longer range.");
  const n = bars.length;
  const last = bars.at(-1).c;
  const fit = regression(bars.map((b) => Math.log(b.c)));
  const fitted = (Math.exp(fit.slope * (n - 1)) - 1) * 100;
  const hi = Math.max(...bars.map((b) => b.h));
  const lo = Math.min(...bars.map((b) => b.l));
  const width = pct(hi, lo);
  const net = pct(last, bars[0].o);
  const direction =
    Math.abs(fitted) > Math.max(4, width * 0.3) && fit.r2 > 0.25 && Math.sign(net) === Math.sign(fitted)
      ? fitted > 0
        ? "up"
        : "down"
      : "sideways";
  const strength = fit.r2 > 0.7 ? "strong" : fit.r2 > 0.4 ? "moderate" : "weak";

  const atr = atrPct(bars);
  const span = Math.max(2, Math.round(n / 30));
  const { highs, lows } = pivots(bars, span);
  const tol = Math.max(0.6, atr * 0.6);
  const clusters = clusterLevels([...highs, ...lows], tol).filter((c) => Math.abs(pct(c.price, last)) > 0.3);
  const pickSide = (side) =>
    clusters
      .filter((c) => (side === "support" ? c.price < last : c.price > last))
      .sort((a, b) => Math.abs(a.price - last) - Math.abs(b.price - last))
      .slice(0, 3)
      .map((c) => ({
        kind: side,
        price: c.price,
        touches: c.touches,
        strength: c.touches >= 3 ? "strong" : c.touches === 2 ? "moderate" : "weak",
        note: `Price turned here ${c.touches} time${c.touches === 1 ? "" : "s"}, last ${n - 1 - c.last} candle${n - 1 - c.last === 1 ? "" : "s"} ago.`,
      }));
  let support = pickSide("support");
  let resistance = pickSide("resistance");
  if (!support.length && lo < last)
    support = [{ kind: "support", price: lo, touches: 1, strength: "weak", note: "The lowest price in this range." }];
  if (!resistance.length && hi > last)
    resistance = [
      { kind: "resistance", price: hi, touches: 1, strength: "weak", note: "The highest price in this range." },
    ];
  const levels = [...resistance, ...support].sort((a, b) => b.price - a.price);

  const recentHighs = highs.slice(-3);
  const recentLows = lows.slice(-3);
  const highLine = fitLine(recentHighs);
  const lowLine = fitLine(recentLows);
  const shape = classify({ bars, highLine, lowLine, highs, lows, trend: direction });
  const line = (l, kind) =>
    l && {
      kind,
      from: { t: bars[l.first].t, price: l.at(l.first) },
      to: { t: bars[n - 1].t, price: l.at(n - 1) },
    };
  const trendlines = [line(highLine, "resistance"), line(lowLine, "support")].filter(Boolean);

  const R = resistance[0]?.price ?? null;
  const R2 = resistance[1]?.price ?? null;
  const S = support[0]?.price ?? null;
  const S2 = support[1]?.price ?? null;
  const candle = tf === "1d" ? "daily" : tf;
  const bull = ["uptrend", "ascending_triangle", "bull_flag", "falling_wedge", "double_bottom", "channel_up"].includes(
    shape,
  );
  const bear = ["downtrend", "descending_triangle", "bear_flag", "rising_wedge", "double_top", "channel_down"].includes(
    shape,
  );
  const scenarios = [];
  if (R)
    scenarios.push({
      name: bull ? "Breakout higher" : "Bounce to resistance",
      bias: "up",
      chance: bull ? "high" : bear ? "low" : "medium",
      trigger: `a ${candle} close above ${price(R)}`,
      target: R2 && pct(R, last) < 1.5 ? R2 : R,
      invalidation: S,
      detail: `Buyers need to push through ${price(R)}. If they do, the next area sellers defended is ${price(R2 && pct(R, last) < 1.5 ? R2 : (R2 ?? R))}.`,
    });
  if (S)
    scenarios.push({
      name: bear ? "Breakdown lower" : "Pullback to support",
      bias: "down",
      chance: bear ? "high" : bull ? "low" : "medium",
      trigger: `a ${candle} close below ${price(S)}`,
      target: S2 && pct(last, S) < 1.5 ? S2 : S,
      invalidation: R,
      detail: `If ${price(S)} gives way, the next floor buyers defended is ${price(S2 ?? S)}.`,
    });
  if (R && S && !bull && !bear)
    scenarios.push({
      name: "Stays in the range",
      bias: "sideways",
      chance: "medium",
      trigger: `price keeps closing between ${price(S)} and ${price(R)}`,
      target: last,
      invalidation: null,
      detail: "No clear winner yet. Ranges often last longer than people expect.",
    });
  scenarios.sort((a, b) => ({ high: 3, medium: 2, low: 1 })[b.chance] - { high: 3, medium: 2, low: 1 }[a.chance]);

  const level = atr < 1.5 ? "low" : atr < 3 ? "medium" : atr < 6 ? "high" : "very high";
  const stopGap = S ? pct(last, S) : null;
  const risk = {
    level,
    atrPct: round(atr),
    warning: `A typical ${candle} candle here moves about ${round(atr, 1)}%.${stopGap !== null ? ` The nearest support is ${round(stopGap, 1)}% below the price, so a stop under it risks at least that much.` : ""} Size small enough that being wrong doesn't hurt.`,
    points: [
      `Decide your exit before you enter: below ${S ? price(S) : "the nearest support"} for a long, above ${R ? price(R) : "the nearest resistance"} for a short.`,
      "Wait for a candle to close beyond a level. Moves inside a candle often reverse.",
      direction === "sideways"
        ? "In a range, breakouts fail often. Expect fake moves both ways."
        : `The trend is ${direction}. Trading against it is harder.`,
    ],
  };

  return {
    tf,
    from: bars[0].t,
    to: bars[n - 1].t,
    count: n,
    lastPrice: last,
    changePct: round(net),
    high: hi,
    low: lo,
    trend: {
      direction,
      strength,
      summary:
        direction === "sideways"
          ? `Price ${net >= 0 ? "rose" : "fell"} ${round(Math.abs(net), 1)}% over these ${n} candles, but moved mostly sideways with no clear trend.`
          : `Price ${fitted >= 0 ? "rose" : "fell"} about ${round(Math.abs(fitted), 1)}% along its trend over these ${n} candles.`,
    },
    setup: { shape, name: SHAPE_NAMES[shape], summary: SHAPE_LESSONS[shape] },
    levels,
    trendlines,
    scenarios: scenarios.slice(0, 3),
    risk,
    beginner: [SHAPE_LESSONS[shape], "Support is where buyers stepped in before. Resistance is where sellers did."],
  };
}

function price(p) {
  if (p === null || p === undefined) return "";
  const d = p >= 1000 ? 0 : p >= 1 ? 2 : 6;
  return p.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}
