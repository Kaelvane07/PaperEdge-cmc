import type { Account, Settings, Strategy, Trade } from "./types";
import {
  FLAG_META,
  WEEKDAYS,
  computeFlags,
  discipline,
  emotionLabel,
  groupBy,
  leaks,
  sessionOf,
  strategyName,
  summarize,
  type FlagId,
  type Group,
} from "./stats";
import { dayKey, money, num, pct, rMult, tradeR } from "./format";

interface Insight {
  id: string;
  tone: "good" | "bad" | "warn" | "info";
  title: string;
  body: string;
}

interface Ctx {
  trades: Trade[];
  settings: Settings;
  accounts: Account[];
  strategies: Strategy[];
}

const MIN = 5;

function bestWorst(groups: Group[], min = MIN) {
  const g = groups.filter((x) => x.s.count >= min);
  if (!g.length) return { best: undefined, worst: undefined };
  const sorted = [...g].sort((a, b) => b.s.expectancy - a.s.expectancy);
  return { best: sorted[0], worst: sorted[sorted.length - 1] };
}

export function analyze(ctx: Ctx) {
  const { trades, settings, accounts, strategies } = ctx;
  const flags = computeFlags(trades, settings, accounts);
  const s = summarize(trades);
  const disc = discipline(trades, flags);
  const lk = leaks(trades, flags);
  const byStrategy = groupBy(
    trades,
    (t) => t.strategyId ?? "none",
    (k) => (k === "none" ? "No strategy" : strategyName(strategies, k)),
  );
  const byTag = groupBy(trades, (t) => t.tags);
  const byMistake = groupBy(trades, (t) => t.mistakes);
  const byEmotion = groupBy(trades, (t) => t.emotionBefore, emotionLabel);
  const byWeekday = groupBy(
    trades,
    (t) => String(new Date(t.openTime).getDay()),
    (k) => WEEKDAYS[+k],
  );
  const byHour = groupBy(
    trades,
    (t) => String(new Date(t.openTime).getHours()),
    (k) => `${k.padStart(2, "0")}:00`,
  );
  const bySession = groupBy(trades, (t) => sessionOf(t.openTime));
  const bySymbol = groupBy(trades, (t) => t.symbol);
  const bySide = groupBy(
    trades,
    (t) => t.side,
    (k) => (k === "long" ? "Long" : "Short"),
  );
  const byPlan = groupBy(
    trades.filter((t) => t.followedPlan !== null),
    (t) => (t.followedPlan ? "yes" : "no"),
    (k) => (k === "yes" ? "Followed plan" : "Broke plan"),
  );
  return {
    flags,
    s,
    disc,
    lk,
    byStrategy,
    byTag,
    byMistake,
    byEmotion,
    byWeekday,
    byHour,
    bySession,
    bySymbol,
    bySide,
    byPlan,
  };
}
type Analysis = ReturnType<typeof analyze>;

export function insights(ctx: Ctx, a: Analysis = analyze(ctx)): Insight[] {
  const cur = ctx.settings.currency;
  const out: Insight[] = [];
  if (ctx.trades.length < 3) {
    return [
      {
        id: "start",
        tone: "info",
        title: "Log a few trades",
        body: "Once you have ~10 trades, I'll start spotting what makes you win and what makes you bleed.",
      },
    ];
  }
  const { s, disc, lk } = a;

  if (disc.dirtyCount > 0 && disc.cleanCount > 0) {
    out.push({
      id: "clean-vs-dirty",
      tone: disc.cleanNet > disc.dirtyNet ? "warn" : "info",

      title: `Clean trades: ${money(disc.cleanNet, cur, { sign: true, compact: true })} · Rule-breaking: ${money(disc.dirtyNet, cur, { sign: true, compact: true })}`,
      body: `${disc.dirtyCount} of ${ctx.trades.length} trades broke at least one rule. ${disc.dirtyNet < 0 ? `Without them you'd be ${money(s.net - disc.dirtyNet, cur, { sign: true })} instead of ${money(s.net, cur, { sign: true })}.` : "Keep tracking. The rule-breakers haven't hurt yet, but they will."}`,
    });
  }
  const worstLeak = lk[0];
  if (worstLeak && worstLeak.net < 0) {
    const m = FLAG_META[worstLeak.id];
    out.push({
      id: "leak",
      tone: "bad",
      title: `Biggest leak: ${m.label} (${money(worstLeak.net, cur, { sign: true, compact: true })})`,
      body: `${worstLeak.count} trades, ${pct(worstLeak.winRate, 0)} win rate. ${m.desc}`,
    });
  }
  const { best, worst } = bestWorst(a.byStrategy);
  if (best && best.s.expectancy > 0) {
    out.push({
      id: "best-strat",
      tone: "good",
      title: `${best.label} is your edge`,
      body: `${best.s.count} trades · ${pct(best.s.winRate, 0)} win rate · PF ${num(best.s.profitFactor)} · ${money(best.s.expectancy, cur, { sign: true })} per trade. This is past performance in your own journal.`,
    });
  }
  if (worst && worst !== best && worst.s.expectancy < 0) {
    out.push({
      id: "worst-strat",
      tone: "bad",
      title: `${worst.label} is bleeding`,
      body: `${worst.s.count} trades for ${money(worst.s.net, cur, { sign: true })}. Review its rules in your Playbook.`,
    });
  }
  const plan = a.byPlan.find((g) => g.key === "yes");
  const noPlan = a.byPlan.find((g) => g.key === "no");
  if (plan && noPlan && plan.s.count >= 3 && noPlan.s.count >= 3) {
    out.push({
      id: "plan",
      tone: plan.s.expectancy > noPlan.s.expectancy ? "good" : "info",
      title: `Following your plan: ${pct(plan.s.winRate, 0)} vs ${pct(noPlan.s.winRate, 0)} win rate`,
      body: `Plan trades average ${money(plan.s.expectancy, cur, { sign: true })}; off-plan trades average ${money(noPlan.s.expectancy, cur, { sign: true })}. The plan is the edge.`,
    });
  }
  const emo = bestWorst(a.byEmotion, 4);
  if (emo.worst && emo.worst.s.expectancy < 0) {
    out.push({
      id: "emotion",
      tone: "warn",
      title: `Trading while ${emo.worst.label.toLowerCase()} costs you`,
      body: `${emo.worst.s.count} trades, ${pct(emo.worst.s.winRate, 0)} win rate, ${money(emo.worst.s.net, cur, { sign: true })}. When you feel this, step away.`,
    });
  }
  const day = bestWorst(a.byWeekday, 4);
  if (day.worst && day.worst.s.net < 0 && day.best && day.best !== day.worst) {
    out.push({
      id: "weekday",
      tone: "info",
      title: `${day.best.label} best, ${day.worst.label} worst`,
      body: `${day.best.label}: ${money(day.best.s.net, cur, { sign: true })} · ${day.worst.label}: ${money(day.worst.s.net, cur, { sign: true })}. Consider trading lighter on ${day.worst.label}.`,
    });
  }
  const sess = bestWorst(a.bySession, 4);
  if (sess.best && sess.worst && sess.best !== sess.worst && sess.worst.s.net < 0) {
    out.push({
      id: "session",
      tone: "info",
      title: `${sess.best.label} session is your zone`,
      body: `${sess.best.label}: ${money(sess.best.s.net, cur, { sign: true })}. ${sess.worst.label}: ${money(sess.worst.s.net, cur, { sign: true })}.`,
    });
  }
  if (s.payoff < 1 && s.winRate > 0.5) {
    out.push({
      id: "payoff",
      tone: "warn",
      title: "You cut winners short",
      body: `Avg win ${money(s.avgWin, cur)} vs avg loss ${money(s.avgLoss, cur)} (payoff ${num(s.payoff)}). Let winners reach target.`,
    });
  }
  if (s.avgR !== undefined) {
    out.push({
      id: "r",
      tone: s.avgR > 0 ? "good" : "bad",
      title: `Average ${rMult(s.avgR)} per trade`,
      body: `Across ${s.rCount} trades with defined risk. ${s.avgR > 0.2 ? "Solid positive expectancy." : s.avgR > 0 ? "Positive, but thin." : "Negative. Risk:reward or entries need work."}`,
    });
  }
  return out;
}

function fixFor(id: FlagId) {
  return {
    revenge: "Hard rule: after any loss, close the platform for 30 minutes. No exceptions.",
    noStop: "Never enter without a stop. Set it in the order ticket before you click buy/sell.",
    oversized: "Calculate size from your stop every trade so a loss = exactly your max risk.",
    overtrading: "Set a max trades per day and stop when you hit it, win or lose.",
    pastLimit: "When you hit your daily loss limit, you are done for the day. Log off.",
    brokePlan: "Write a pre-trade checklist and only enter when every box is ticked.",
    tilt: "Never increase size after a loss. Size stays the same or goes down.",
  }[id];
}

export function reviewTrade(t: Trade, ctx: Ctx, flags: FlagId[]) {
  const cur = ctx.settings.currency;
  const r = tradeR(t);
  const strat = strategyName(ctx.strategies, t.strategyId);
  const sameStrat = ctx.trades.filter((x) => x.strategyId === t.strategyId);
  const ss = summarize(sameStrat);
  let score = 100;
  score -= flags.length * 18;
  if (!t.strategyId) score -= 15;
  if (t.rating) score += (t.rating - 3) * 5;
  const grade = score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : score >= 45 ? "D" : "F";
  const good: string[] = [];
  if (t.stop !== undefined) good.push("Defined stop loss");
  if (t.followedPlan) good.push("Followed the plan");
  if (t.strategyId && t.strategyId !== "st-yolo") good.push(`Traded a playbook setup (${strat})`);
  if (r !== undefined && r >= 1.5) good.push(`Let it run to ${rMult(r)}`);
  if (t.emotionBefore && ["calm", "focused", "confident"].includes(t.emotionBefore))
    good.push(`Entered in a good state (${emotionLabel(t.emotionBefore)})`);
  return `### Trade review: ${t.symbol} ${t.side.toUpperCase()} · ${dayKey(t.openTime)}
**Process grade: ${grade}** · Result ${money(t.pnl, cur, { sign: true })} ${r !== undefined ? `(${rMult(r)})` : ""}

${good.length ? `**What you did right**\n${good.map((g) => `-  ${g}`).join("\n")}` : ""}

${
  flags.length || t.mistakes.length
    ? `**What went wrong**\n${flags.map((f) => `-  ${FLAG_META[f].label}: ${FLAG_META[f].desc}`).join("\n")}${t.mistakes
        .filter((x) => !flags.some((f) => FLAG_META[f].label.toLowerCase() === x.toLowerCase()))
        .map((x) => `\n-  ${x}`)
        .join("")}`
    : "**No rule breaks detected.** "
}

**Context:** ${strat} has ${ss.count} trades, ${pct(ss.winRate, 0)} win rate, ${money(ss.expectancy, cur, { sign: true })}/trade.
${t.pnl > 0 && flags.length ? "\n>This was a **lucky win**: good outcome, bad process. These train bad habits." : ""}${t.pnl < 0 && !flags.length ? "\n>A **good loss**: you followed process. Losses like this are the cost of doing business." : ""}

**One fix:** ${flags[0] ? fixFor(flags[0]) : t.pnl < 0 ? "Nothing to fix in process. Keep executing the same way." : "Repeat exactly this. Screenshot it as an A+ example."}`;
}
