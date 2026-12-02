import test from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../server/db.mjs";
import { createShares } from "../server/shares.mjs";
import { createSocial } from "../server/social.mjs";
import { shareCard } from "../server/card.mjs";
import { shareHtml } from "../server/sharepage.mjs";
import { TEMPLATES } from "./fixtures/strategies.mjs";

function setup() {
  const db = openDb(":memory:");
  const user = (handle) => {
    const id = `id-${handle}`;
    db.q("INSERT INTO users VALUES (?,?,?,?,?)").run(id, handle, "x", 100_000, Date.now());
    return id;
  };
  const paper = {
    portfolio: async () => ({
      start: 100_000,
      cash: 90_000,
      equity: 112_000,
      open: 2_000,
      positions: [
        {
          symbol: "BTC",
          name: "Bitcoin",
          kind: "spot",
          side: "long",
          entry: 50_000,
          mark: 60_000,
          pnl: 2_000,
          pnlPct: 20,
          basis: 10_000,
          value: 12_000,
          opened: 1,
          note: "secret position note",
        },
      ],
      trades: [
        {
          symbol: "ETH",
          kind: "perp",
          side: "short",
          leverage: 3,
          entry: 3000,
          exit: 2700,
          pnl: 10_000,
          cost: 20_000,
          created: 5,
          opened: 2,
          strategy: "Fade",
          note: "my private journal note",
        },
      ],
    }),
  };
  const bars = Array.from({ length: 300 }, (_, i) => ({
    t: i * 3_600_000,
    o: 100 + Math.sin(i / 8) * 8,
    h: 110,
    l: 90,
    c: 100 + Math.sin(i / 8) * 8,
    v: 1,
  }));
  const lab = {
    run: async (input) => {
      const { backtest } = await import("../server/lab/backtest.mjs");
      const { parseStrategy } = await import("../server/lab/strategy.mjs");
      const strategy = parseStrategy(input.strategy);
      return { strategy, result: backtest(bars, strategy, 0.05) };
    },
  };
  const market = { asset: async (id) => ({ id, symbol: "TST", name: "Test" }) };
  return { db, user, shares: createShares({ db, paper, lab, market, limits: { perDay: 3, total: 4 } }) };
}

test("portfolio shares use the server's numbers, hide amounts by default and never include notes", async () => {
  const { user, shares } = setup();
  const alice = user("alice");
  const { id } = await shares.create(alice, {
    kind: "portfolio",
    note: "Trend paid off",
    snapshot: { returnPct: 9999 },
    returnPct: 9999,
  });
  const view = shares.get(null, id);
  assert.equal(view.snapshot.returnPct, 12);
  assert.equal(view.snapshot.winRate, 100);
  assert.equal(view.snapshot.equity, undefined);
  assert.equal(view.snapshot.positions[0].pnl, undefined);
  assert.equal(view.handle, "alice");
  assert.equal(view.mine, false);
  assert.ok(!JSON.stringify(view).includes("private"));
  assert.ok(!JSON.stringify(view).includes("secret"));
  const shown = await shares.create(alice, { kind: "portfolio", showAmounts: true });
  assert.equal(shares.get(alice, shown.id).snapshot.equity, 112_000);
  assert.equal(shares.get(alice, shown.id).mine, true);
});

test("backtest shares are re-run on the server", async () => {
  const { user, shares } = setup();
  const { id } = await shares.create(user("bob"), {
    kind: "backtest",
    asset: "c:TST",
    tf: "1h",
    strategy: TEMPLATES[0],
    result: { total: { returnPct: 5000 } },
  });
  const s = shares.get(null, id).snapshot;
  assert.notEqual(s.result.total.returnPct, 5000);
  assert.equal(s.symbol, "TST");
  await assert.rejects(
    shares.create(user("eve"), {
      kind: "backtest",
      asset: "c:TST",
      tf: "1h",
      strategy: { ...TEMPLATES[0], riskPct: 900 },
    }),
  );
});

test("only the owner edits or deletes; removed and hidden shares disappear", async () => {
  const { db, user, shares } = setup();
  const [owner, other] = [user("owner"), user("other")];
  const { id } = await shares.create(owner, { kind: "portfolio" });
  assert.throws(() => shares.edit(other, id, { note: "hijacked" }), /not found/);
  assert.throws(() => shares.remove(other, id), /not found/);
  shares.edit(owner, id, { note: "  <b>mine</b>  " });
  assert.equal(shares.get(null, id).note, "<b>mine</b>");
  const item = db.get("share", id);
  db.save({ ...item, hidden: Date.now() });
  assert.throws(() => shares.get(null, id), /removed/);
  assert.equal(shares.preview(id), null);
  const second = await shares.create(owner, { kind: "portfolio" });
  shares.remove(owner, second.id);
  assert.throws(() => shares.get(null, second.id), /removed/);
});

test("share links are capped per day", async () => {
  const { user, shares } = setup();
  const a = user("spammer");
  for (let i = 0; i < 3; i++) await shares.create(a, { kind: "portfolio" });
  await assert.rejects(shares.create(a, { kind: "portfolio" }), /3 share links a day/);
});

test("preview tags are escaped and the card is a real PNG", () => {
  const html = shareHtml('<head><title>PaperEdge</title><meta name="description" content="x" /></head>', {
    id: "abcdefgh",
    origin: "https://app.example",
    preview: { title: '"><script>alert(1)</script>', description: "a & b" },
  });
  assert.ok(!html.includes("<script>"));
  assert.match(html, /og:image" content="https:\/\/app.example\/api\/shares\/abcdefgh\/card"/);
  const png = shareCard({ kind: "portfolio", returnPct: -12.5, curve: [1, 3, 2] });
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
});

test("theses and posts are capped per day, and the cap survives a restart", async () => {
  const db = openDb(":memory:");
  db.q("INSERT INTO users VALUES (?,?,?,?,?)").run("u1", "poster", "x", 0, Date.now());
  const market = {
    asset: async (id) => ({ id, symbol: "TST", name: "Test" }),
    feed: () => ({ src: "spot", sym: "TST", currency: "USD" }),
    price: async () => ({ price: 100 }),
  };
  const thesis = { body: "Up from here", asset: "c:TST", side: "long", purpose: "education", interest: "none" };
  const social = createSocial({ db, market, limits: { thesesPerDay: 2, postsPerDay: 4 } });
  await social.create("u1", thesis);
  await social.create("u1", thesis);
  await assert.rejects(social.create("u1", thesis), /2 theses a day/);

  const again = createSocial({ db, market, limits: { thesesPerDay: 2, postsPerDay: 4 } });
  await assert.rejects(again.create("u1", thesis), /2 theses a day/);
  await again.create("u1", { body: "plain post" });
  await again.create("u1", { body: "plain post" });
  await assert.rejects(again.create("u1", { body: "one more" }), /4 times a day/);
});

test("theses: no paid promotion, only established coins, only in allowed countries", async () => {
  const db = openDb(":memory:");
  db.q("INSERT INTO users VALUES (?,?,?,?,?)").run("u2", "writer", "x", 0, Date.now());
  const coin = { id: "c:BIG", symbol: "BIG", name: "Big", kind: "crypto", rank: 10, cap: 5e9 };
  const market = {
    asset: async (id) => (id === "c:TINY" ? { ...coin, id, symbol: "TINY", rank: 2400, cap: 3e6 } : coin),
    feed: () => ({ src: "spot", sym: "BIG", currency: "USD" }),
    price: async () => ({ price: 100 }),
  };
  const base = { body: "Looks strong", asset: "c:BIG", side: "long", purpose: "opinion", interest: "none" };
  const social = createSocial({ db, market, thesisCountries: new Set(["ID", "SG"]) });
  await assert.rejects(social.create("u2", { ...base, interest: "paid" }, { country: "ID" }), /Paid or sponsored/);
  await assert.rejects(social.create("u2", { ...base, asset: "c:TINY" }, { country: "ID" }), /established coins/);
  await assert.rejects(social.create("u2", base, { country: "IN" }), /aren't available in your country/);
  await assert.rejects(social.create("u2", base, {}), /aren't available in your country/);
  await social.create("u2", base, { country: "ID" });
});
