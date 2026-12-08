import { DAY, NO_VALUE, Oops, text } from "./util.mjs";

const SHARE_LIMITS = { perDay: 20, total: 50 };
const KINDS = new Set(["portfolio", "backtest"]);
const round = (n, d = 2) => (Number.isFinite(n) ? Number(n.toFixed(d)) : null);

export const shareFlags = (s) => ({ comments: s.comments !== false, attachable: s.attachable !== false });

function thin(values, max = 48) {
  if (values.length <= max) return values;
  const step = (values.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => values[Math.round(i * step)]);
}

function nameOf(s) {
  if (s.title) return s.title;
  const x = s.snapshot;
  if (s.kind === "portfolio") return x.name ? `${x.name} portfolio` : "Portfolio";
  return `${x.strategy.name} on ${x.symbol} ${x.tf}`;
}

export function compactPreview(s) {
  const x = s.snapshot;
  if (s.kind === "portfolio")
    return {
      id: s.id,
      kind: "portfolio",
      title: nameOf(s),
      returnPct: x.returnPct,
      curve: thin(x.curve.map((c) => c.pct)),
      stats: [
        { label: "Win rate", value: x.winRate === null ? NO_VALUE : `${Math.round(x.winRate)}%` },
        { label: "Closed trades", value: String(x.closedTrades) },
        { label: "Open positions", value: String(x.positions.length) },
      ],
    };
  const r = x.result;
  return {
    id: s.id,
    kind: "backtest",
    title: `${x.strategy.name} on ${x.symbol} ${x.tf}`,
    returnPct: round(r.total.returnPct, 2),
    curve: thin(r.curve.map((c) => round(c.value, 2))),
    stats: [
      { label: "Trades", value: String(r.total.trades) },
      { label: "Win rate", value: r.total.winRate === null ? NO_VALUE : `${Math.round(r.total.winRate)}%` },
      { label: "Worst drop", value: `${round(r.drawdownPct, 1)}%` },
    ],
  };
}

export function createShares({ db, paper, lab, market, limits = {} }) {
  const caps = { ...SHARE_LIMITS, ...limits };
  const suspended = (uid) => !!db.q("SELECT 1 FROM suspended WHERE uid=?").get(uid);

  async function portfolioSnapshot(uid, showAmounts, pf) {
    const p = await paper.portfolio(paper.accounts ? paper.accounts.resolve(uid, pf) : uid);
    const money = (n) => (showAmounts ? round(n) : undefined);
    const closed = [...p.trades].sort((a, b) => a.created - b.created);

    let realized = p.start;
    const curve = [{ t: closed[0]?.opened ?? Date.now(), pct: 0 }];
    for (const t of closed) {
      realized += t.pnl;
      curve.push({ t: t.created, pct: round((realized / p.start - 1) * 100) });
    }
    curve.push({ t: Date.now(), pct: round((p.equity / p.start - 1) * 100) });
    const wins = closed.filter((t) => t.pnl > 0).length;
    return {
      returnPct: round((p.equity / p.start - 1) * 100),
      openPct: round(
        p.positions.reduce((s, x) => s + x.basis, 0)
          ? (p.open / p.positions.reduce((s, x) => s + x.basis, 0)) * 100
          : 0,
      ),
      winRate: closed.length ? round((wins / closed.length) * 100, 1) : null,
      closedTrades: closed.length,
      equity: money(p.equity),
      start: money(p.start),
      positions: p.positions.slice(0, 30).map((x) => ({
        symbol: x.symbol,
        name: x.name,
        kind: x.kind,
        side: x.side,
        leverage: x.leverage ?? 1,
        entry: x.entry,
        mark: x.mark,
        pnlPct: round(x.pnlPct),
        weightPct: round(p.equity ? (x.value / p.equity) * 100 : 0, 1),
        pnl: money(x.pnl),
        opened: x.opened,
      })),
      trades: closed
        .slice(-30)
        .reverse()
        .map((t) => ({
          symbol: t.symbol,
          kind: t.kind,
          side: t.side,
          leverage: t.leverage ?? 1,
          entry: t.entry,
          exit: t.exit,
          pnlPct: round(t.cost ? (t.pnl / t.cost) * 100 : 0),
          pnl: money(t.pnl),
          strategy: t.strategy ? text(t.strategy, 60) : undefined,
          opened: t.opened,
          closed: t.created,
        })),
      curve:
        curve.length > 300
          ? curve.filter((_, i) => i % Math.ceil(curve.length / 300) === 0 || i === curve.length - 1)
          : curve,
    };
  }

  async function backtestSnapshot(input) {
    const { strategy, result } = await lab.run(input);
    const asset = await market.asset(input.asset);
    return {
      asset: asset.id,
      symbol: asset.symbol,
      name: asset.name,
      tf: input.tf,
      strategy,
      result: { ...result, trades: result.trades.slice(0, 30) },
    };
  }

  async function create(uid, input) {
    if (!KINDS.has(input.kind)) throw new Oops("Share a portfolio or a backtest");
    const recent = db
      .q("SELECT COUNT(*) n FROM items WHERE type='share' AND uid=? AND created > ?")
      .get(uid, Date.now() - DAY).n;
    if (recent >= caps.perDay) throw new Oops(`You can create ${caps.perDay} share links a day.`, 429);
    if (db.total("share", uid) >= caps.total)
      throw new Oops(`You have ${caps.total} share links. Delete an old one first.`);
    const note = text(input.note, 500);
    const title = text(input.title, 60);
    const showAmounts = input.kind === "portfolio" && input.showAmounts === true;
    const snapshot =
      input.kind === "portfolio"
        ? { ...(await portfolioSnapshot(uid, showAmounts, input.portfolio)), name: portfolioName(uid, input.portfolio) }
        : await backtestSnapshot(input);

    const share = db.add("share", uid, {
      kind: input.kind,
      title,
      note,
      showAmounts,
      comments: input.comments !== false,
      attachable: input.attachable !== false,
      snapshot,
    });
    return { id: share.id };
  }

  function portfolioName(uid, pf) {
    const list = paper.accounts?.list(uid) ?? [];
    const found = pf ? list.find((p) => p.id === pf) : list.find((p) => p.main);
    return text(found?.name ?? "", 40) || undefined;
  }

  function owned(uid, id) {
    const s = db.get("share", id);
    if (!s || s.uid !== uid) throw new Oops("Share not found", 404);
    return s;
  }

  return {
    create,

    get(viewer, id) {
      const s = db.get("share", id);
      if (!s || s.hidden || suspended(s.uid)) throw new Oops("This link was removed or never existed", 404);
      return {
        id: s.id,
        kind: s.kind,
        handle: db.user(s.uid)?.handle ?? "unknown",
        title: nameOf(s),
        custom: !!s.title,
        note: s.note,
        showAmounts: s.showAmounts,
        created: s.created,
        edited: s.edited ?? null,
        mine: viewer === s.uid,
        ...shareFlags(s),
        snapshot: s.snapshot,
      };
    },
    mine: (uid) =>
      db.mine("share", uid).map((s) => ({
        id: s.id,
        kind: s.kind,
        note: s.note,
        created: s.created,
        ...shareFlags(s),
        returnPct: s.kind === "portfolio" ? s.snapshot.returnPct : round(s.snapshot.result.total.returnPct, 2),
        title: nameOf(s),
      })),
    edit(uid, id, input) {
      const s = owned(uid, id);
      db.save({
        ...s,
        note: text(input.note, 500),
        ...(input.title !== undefined && { title: text(input.title, 60) }),
        edited: Date.now(),
      });
      return { ok: true };
    },

    settings(uid, id, input) {
      const s = owned(uid, id);
      const next = { ...s };
      for (const key of ["comments", "attachable"]) if (typeof input[key] === "boolean") next[key] = input[key];
      db.save(next);
      return shareFlags(next);
    },
    remove(uid, id) {
      const s = owned(uid, id);
      db.tx(() => {
        db.q("DELETE FROM items WHERE type='reply' AND json_extract(data,'$.share')=?").run(s.id);
        db.remove(s.id);
      });
      return { ok: true };
    },

    preview(id) {
      const s = db.get("share", id);
      if (!s || s.hidden || suspended(s.uid)) return null;
      const handle = db.user(s.uid)?.handle ?? "someone";
      const sign = (n) => (n > 0 ? "+" : "") + n;
      if (s.kind === "portfolio") {
        const x = s.snapshot;
        return {
          kind: "portfolio",
          title: `${nameOf(s)}: ${sign(x.returnPct)}%`,
          description:
            s.note ||
            `${x.closedTrades} closed trades${x.winRate !== null ? `, ${x.winRate}% won` : ""}. Practice money on PaperEdge.`,
          returnPct: x.returnPct,
          curve: x.curve.map((c) => c.pct),
        };
      }
      const x = s.snapshot;
      return {
        kind: "backtest",
        title: `${nameOf(s)}: ${sign(round(x.result.total.returnPct, 1))}%`,
        description:
          s.note ||
          `Backtest by @${handle}: ${x.result.total.trades} trades, ${round(x.result.drawdownPct, 0)}% worst drop. Past results don't predict future results.`,
        returnPct: x.result.total.returnPct,
        curve: x.result.curve.map((c) => c.value),
      };
    },
  };
}
