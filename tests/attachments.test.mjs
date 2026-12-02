import test from "node:test";
import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import { openDb } from "../server/db.mjs";
import { createShares } from "../server/shares.mjs";
import { createSocial } from "../server/social.mjs";
import { createApp } from "../server/app.mjs";
import { LEGAL_VERSION } from "../server/config.mjs";
import { TEMPLATES } from "./fixtures/strategies.mjs";

function setup(limits = {}) {
  const db = openDb(":memory:");
  const user = (handle) => {
    const id = `id-${handle}`;
    db.q("INSERT INTO users VALUES (?,?,?,?,?)").run(id, handle, "x", 100_000, Date.now());
    return id;
  };
  const paper = {
    portfolio: async () => ({
      start: 100_000,
      equity: 112_000,
      open: 0,
      positions: [],
      trades: [{ symbol: "ETH", kind: "spot", side: "long", entry: 1, exit: 2, pnl: 12_000, cost: 1, created: 5 }],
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
  const shares = createShares({ db, paper, lab, market });
  const social = createSocial({ db, market, limits });
  return { db, user, shares, social };
}

test("a post carries the server's snapshot of your own share link, never numbers from the request", async () => {
  const { user, shares, social } = setup();
  const alice = user("alice");
  const bob = user("bob");
  const { id } = await shares.create(alice, { kind: "portfolio", showAmounts: true });
  const post = await social.create(alice, { body: "My month", share: id, returnPct: 999, curve: [1, 2] });
  const { post: view } = social.thread(bob, post.id);
  assert.equal(view.share.id, id);
  assert.equal(view.share.kind, "portfolio");
  assert.equal(view.share.returnPct, 12);
  assert.ok(!JSON.stringify(view.share).includes("112000"), "amounts never reach the feed card");
  assert.equal(view.comments, true);

  const bt = await shares.create(alice, { kind: "backtest", asset: "c:TST", tf: "1h", strategy: TEMPLATES[0] });
  const withTest = await social.create(alice, { body: "Tested it", share: bt.id });
  const card = social.thread(bob, withTest.id).post.share;
  assert.equal(card.kind, "backtest");
  assert.ok(card.curve.length <= 48);
  assert.deepEqual(
    card.stats.map((s) => s.label),
    ["Trades", "Win rate", "Worst drop"],
  );

  await assert.rejects(social.create(bob, { body: "Look", share: id }), /your own share links/);
  await assert.rejects(social.create(bob, { body: "Look", share: "nope" }), /your own share links/);
  await assert.rejects(social.create(bob, { body: "Look", share: { id } }), /your own share links/);
});

test("the owner decides whether a link can be attached, and pulling it hides the card", async () => {
  const { user, shares, social } = setup();
  const alice = user("alice");
  const { id } = await shares.create(alice, { kind: "portfolio" });
  const post = await social.create(alice, { body: "Here it is", share: id });
  assert.deepEqual(shares.settings(alice, id, { attachable: false, comments: "yes" }), {
    comments: true,
    attachable: false,
  });
  assert.equal(social.thread(null, post.id).post.share.gone, true);
  await assert.rejects(social.create(alice, { body: "Again", share: id }), /not appear in posts/);
  assert.throws(() => shares.settings(user("mallory"), id, { attachable: true }), /not found/);
  shares.settings(alice, id, { attachable: true });
  assert.equal(social.thread(null, post.id).post.share.returnPct, 12);
  shares.remove(alice, id);
  assert.equal(social.thread(null, post.id).post.share.gone, true);
});

test("new share links default to comments on, attaching on and amounts hidden", async () => {
  const { user, shares } = setup();
  const alice = user("alice");
  const { id } = await shares.create(alice, { kind: "portfolio" });
  const view = shares.get(null, id);
  assert.equal(view.comments, true);
  assert.equal(view.attachable, true);
  assert.equal(view.showAmounts, false);
  assert.equal(view.snapshot.equity, undefined);
  const off = await shares.create(alice, { kind: "portfolio", comments: false, attachable: false });
  assert.equal(shares.get(null, off.id).comments, false);
  assert.equal(shares.mine(alice).find((s) => s.id === off.id).attachable, false);
});

test("authors can turn replies off on a post; nobody else can", async () => {
  const { user, social } = setup();
  const alice = user("alice");
  const bob = user("bob");
  const quiet = await social.create(alice, { body: "No replies please", comments: false });
  assert.equal(social.thread(bob, quiet.id).post.comments, false);
  assert.throws(() => social.reply(bob, quiet.id, { body: "hi" }), /turned off/);
  const post = await social.create(alice, { body: "Talk to me" });
  social.reply(bob, post.id, { body: "Nice" });
  assert.throws(() => social.postSettings(bob, post.id, { comments: false }), /Not your post/);
  social.postSettings(alice, post.id, { comments: false });
  assert.throws(() => social.reply(bob, post.id, { body: "again" }), /turned off/);

  assert.equal(social.thread(bob, post.id).replies.length, 1);
});

test("comments on share links: switch, blocks, hiding, daily cap and clean-up", async () => {
  const { db, user, shares, social } = setup({ repliesPerDay: 3 });
  const alice = user("alice");
  const bob = user("bob");
  const carol = user("carol");
  const { id } = await shares.create(alice, { kind: "portfolio" });
  const c = social.commentOnShare(bob, id, { body: "  How did you size these?‮ " });
  assert.equal(db.get("reply", c.id).body, "How did you size these?");
  assert.throws(() => social.commentOnShare(bob, id, { body: "   " }), /Write a comment/);
  assert.equal(social.shareComments(null, id).replies.length, 1);
  assert.equal(social.shareComments(bob, id).replies[0].mine, true);

  shares.settings(alice, id, { comments: false });
  assert.throws(() => social.commentOnShare(carol, id, { body: "hi" }), /turned off/);
  assert.equal(social.shareComments(null, id).comments, false);
  shares.settings(alice, id, { comments: true });

  db.toggle("block", alice, bob);
  assert.throws(() => social.commentOnShare(bob, id, { body: "hello?" }), /removed or never existed/);
  assert.equal(social.shareComments(alice, id).replies.length, 0);
  db.toggle("block", alice, bob);

  db.save({ ...db.get("reply", c.id), hidden: Date.now() });
  assert.equal(social.shareComments(null, id).replies.length, 0);

  const post = await social.create(alice, { body: "hi" });
  social.reply(carol, post.id, { body: "1" });
  social.commentOnShare(carol, id, { body: "2" });
  social.commentOnShare(carol, id, { body: "3" });
  assert.throws(() => social.commentOnShare(carol, id, { body: "4" }), /3 times a day/);
  assert.throws(() => social.reply(carol, post.id, { body: "4" }), /3 times a day/);

  shares.remove(alice, id);
  assert.equal(db.q("SELECT COUNT(*) n FROM items WHERE type='reply' AND json_extract(data,'$.share')=?").get(id).n, 0);
  const second = await shares.create(alice, { kind: "portfolio" });
  social.commentOnShare(bob, second.id, { body: "left behind?" });
  db.deleteUser(alice);
  assert.equal(
    db.q("SELECT COUNT(*) n FROM items WHERE type='reply' AND json_extract(data,'$.share')=?").get(second.id).n,
    0,
  );
});

async function http(t, options) {
  const app = createApp({ file: ":memory:", sources: new Set(), ...options });
  const server = createServer((req, res) => app.handle(req, res, () => res.writeHead(404).end()));
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => {
    app.stop();
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address();
  const client = () => {
    let cookie = "";
    return (path, body) =>
      new Promise((done, fail) => {
        const payload = body === undefined ? undefined : JSON.stringify(body);
        const req = request(
          {
            port,
            host: "127.0.0.1",
            path: `/api/${path}`,
            method: payload === undefined ? "GET" : "POST",
            headers: {
              ...(payload !== undefined && { "content-type": "application/json" }),
              ...(cookie && { cookie }),
            },
          },
          (res) => {
            let data = "";
            res.on("data", (c) => (data += c));
            res.on("end", () => {
              const set = res.headers["set-cookie"]?.[0];
              if (set) cookie = set.split(";")[0];
              done({ status: res.statusCode, body: JSON.parse(data || "null") });
            });
          },
        );
        req.on("error", fail);
        req.end(payload);
      });
  };
  const user = async (handle) => {
    const call = client();
    const res = await call("signup", {
      handle,
      password: "correct horse battery staple",
      adult: true,
      accept: LEGAL_VERSION,
    });
    assert.equal(res.status, 200, res.body?.error);
    return call;
  };
  return { client, user };
}

test("over HTTP: attach, comment, owner-only switches, and everything community is off with social", async (t) => {
  const { client, user } = await http(t, { social: true });
  const alice = await user("alice");
  const bob = await user("bob");
  const anon = client();
  const { body: made } = await alice("shares", { kind: "portfolio" });
  const post = await alice("posts", { body: "Month one", share: made.id });
  assert.equal(post.status, 200, post.body?.error);
  const feed = await anon("posts");
  assert.equal(feed.body[0].share.id, made.id);
  assert.equal((await bob(`shares/${made.id}/comments`, { body: "Nice" })).status, 200);
  assert.equal((await anon(`shares/${made.id}/comments`, { body: "drive-by" })).status, 401);
  assert.equal((await anon(`shares/${made.id}/comments`)).body.replies.length, 1);
  assert.equal((await bob(`shares/${made.id}/settings`, { comments: false })).status, 404);
  assert.equal((await bob(`posts/${post.body.id}/settings`, { comments: false })).status, 403);
  assert.equal((await alice(`shares/${made.id}/settings`, { comments: false })).status, 200);
  assert.equal((await bob(`shares/${made.id}/comments`, { body: "More" })).status, 403);

  const { client: offClient, user: offUser } = await http(t, { social: false });
  const owner = await offUser("owner");
  const { body: link } = await owner("shares", { kind: "portfolio" });

  assert.equal((await offClient()(`shares/${link.id}`)).status, 200);
  assert.equal((await offClient()(`shares/${link.id}/comments`)).status, 404);
  assert.equal((await owner(`shares/${link.id}/comments`, { body: "hi" })).status, 404);
  assert.equal((await owner(`shares/${link.id}/settings`, { attachable: false })).status, 200);
});
