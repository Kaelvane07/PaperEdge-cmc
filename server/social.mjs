import { DAY, MIN, Oops, eachLimit, nextMinute, optional, text } from "./util.mjs";
import { exitHit, sign } from "./math.mjs";
import { compactPreview, shareFlags } from "./shares.mjs";

const DELETE_WINDOW = 2 * MIN;

const POST_LIMITS = { thesesPerDay: 5, postsPerDay: 20, openCalls: 10, repliesPerDay: 100 };

const THESIS_COINS = { maxRank: 300, minCap: 250_000_000 };
const INTEREST = new Set(["none", "holding", "paid"]);
const KIND = new Set(["education", "opinion"]);
const pctMove = (side, from, to) => (to / from - 1) * 100 * sign(side);

export function createSocial({ db, market, limits = {}, thesisCountries = null }) {
  const caps = { ...POST_LIMITS, ...limits };

  const postedSince = (uid, theses) =>
    db
      .q(
        `SELECT COUNT(*) n FROM items WHERE type='post' AND uid=? AND created > ?${theses ? " AND json_extract(data,'$.call') IS NOT NULL" : ""}`,
      )
      .get(uid, Date.now() - DAY).n;
  const { count, linked } = db;
  const suspended = (uid) => !!db.q("SELECT 1 FROM suspended WHERE uid=?").get(uid);
  const visible = (viewer, item) => !item.hidden && !suspended(item.uid) && !db.blocked(viewer, item.uid);
  const handleOf = (uid) => db.user(uid)?.handle ?? "unknown";
  const repliesToday = (uid) =>
    db.q("SELECT COUNT(*) n FROM items WHERE type='reply' AND uid=? AND created > ?").get(uid, Date.now() - DAY).n;
  const replyCap = (uid) => {
    if (repliesToday(uid) >= caps.repliesPerDay)
      throw new Oops(`You can reply ${caps.repliesPerDay} times a day. Try again tomorrow.`, 429);
  };
  const shown = (s) => s && !s.hidden && !suspended(s.uid);

  function attachment(uid, id) {
    if (id === undefined || id === null || id === "") return null;
    const s = typeof id === "string" ? db.get("share", id) : null;
    if (!s || s.uid !== uid || !shown(s)) throw new Oops("Pick one of your own share links");
    if (!shareFlags(s).attachable) throw new Oops("That link is set to not appear in posts. Change it on the link.");
    return s.id;
  }

  function attached(id) {
    const s = db.get("share", id);
    return shown(s) && shareFlags(s).attachable ? compactPreview(s) : { id: null, gone: true };
  }
  const replyView = (viewer) => (r) => ({
    id: r.id,
    created: r.created,
    author: handleOf(r.uid),
    body: r.body,
    mine: r.uid === viewer,
  });

  async function create(uid, input, { country = null } = {}) {
    const body = text(input.body, 600);
    if (!body) throw new Oops("Write your thesis first");
    if (postedSince(uid, false) >= caps.postsPerDay)
      throw new Oops(`You can post ${caps.postsPerDay} times a day. Try again tomorrow.`, 429);
    const share = attachment(uid, input.share);
    const extra = { ...(share && { share }), comments: input.comments !== false };
    if (!input.asset) return db.add("post", uid, { body, ...extra });
    if (postedSince(uid, true) >= caps.thesesPerDay)
      throw new Oops(
        `You can post ${caps.thesesPerDay} theses a day. Quality beats quantity: try again tomorrow.`,
        429,
      );
    const { side } = input;
    if (side !== "long" && side !== "short") throw new Oops("Pick up or down");
    if (!KIND.has(input.purpose)) throw new Oops("Say whether this is education or your personal opinion");
    if (!INTEREST.has(input.interest)) throw new Oops("Disclose whether you hold it");
    if (input.interest === "paid")
      throw new Oops("Paid or sponsored theses aren't allowed on PaperEdge. See the Community rules.", 403);
    if (thesisCountries && !thesisCountries.has(country ?? ""))
      throw new Oops("Theses aren't available in your country yet. You can still trade, test and journal.", 403);
    if (
      db
        .q("SELECT COUNT(*) n FROM items WHERE type='post' AND uid=? AND json_extract(data,'$.call.status')='open'")
        .get(uid).n >= caps.openCalls
    )
      throw new Oops(`You can have ${caps.openCalls} open calls. Close one first.`);
    const a = await market.asset(input.asset);
    if (a.kind === "crypto" && !(a.rank <= THESIS_COINS.maxRank || a.cap >= THESIS_COINS.minCap))
      throw new Oops(
        `Theses are limited to established coins (top ${THESIS_COINS.maxRank} by market cap) to keep pump schemes out.`,
        403,
      );
    const feed = market.feed(a, "spot");
    const q = await market.price(feed, { fresh: true });
    const target = optional(input.target, "target");
    const stop = optional(input.stop, "invalidation");
    if (target && pctMove(side, q.price, target) <= 0)
      throw new Oops(`Your target must be ${side === "long" ? "above" : "below"} the current price`);
    if (stop && pctMove(side, q.price, stop) >= 0)
      throw new Oops(`Invalidation must be ${side === "long" ? "below" : "above"} the current price`);

    const call = {
      asset: a.id,
      symbol: a.symbol,
      name: a.name,
      side,
      purpose: input.purpose,
      interest: input.interest,
      feed,
      entry: q.price,
      afterHours: !q.open,
      target,
      stop,
      last: q.price,
      high: q.price,
      low: q.price,
      status: "open",
      seen: nextMinute(),
    };
    return db.add("post", uid, { body, call, ...extra });
  }

  function view(post, viewer) {
    const out = { id: post.id, created: post.created, body: post.body, author: handleOf(post.uid) };
    const c = post.call;
    if (c) {
      const now = c.exit ?? c.last;
      out.call = {
        ...c,
        now,
        move: pctMove(c.side, c.entry, now),
        best: Math.max(0, pctMove(c.side, c.entry, c.side === "long" ? c.high : c.low)),
        upside: c.target ? pctMove(c.side, c.entry, c.target) : null,
        left: c.target && c.status === "open" ? (c.target / now - 1) * 100 * sign(c.side) : null,
      };
    }
    out.likes = count("like", post.id);
    out.liked = linked("like", viewer, post.id);
    out.replies = db
      .q("SELECT COUNT(*) n FROM items WHERE type='reply' AND json_extract(data,'$.post')=?")
      .get(post.id).n;
    out.comments = post.comments !== false;
    if (post.share) out.share = attached(post.share);
    out.mine = post.uid === viewer;
    out.canDelete = out.mine && (!c || Date.now() - post.created < DELETE_WINDOW);
    return out;
  }

  function feed(viewer, { tab, asset }) {
    const recent = db.q("SELECT id FROM items WHERE type='post' ORDER BY created DESC LIMIT 1000").all();
    let posts = recent.map((r) => db.get("post", r.id)).filter((p) => p && visible(viewer, p));
    if (asset) posts = posts.filter((p) => p.call?.asset === asset);
    if (tab === "following") posts = posts.filter((p) => p.uid === viewer || linked("follow", viewer, p.uid));
    if (tab !== "top") return posts.slice(0, 50).map((p) => view(p, viewer));
    return posts
      .filter((p) => p.call)
      .map((p) => view(p, viewer))
      .sort((a, b) => b.call.move - a.call.move)
      .slice(0, 50);
  }

  function post(id, viewer) {
    const found = db.get("post", id);
    if (!found || !visible(viewer, found)) throw new Oops("Post not found", 404);
    return found;
  }

  function thread(viewer, id) {
    const p = post(id, viewer);
    const replies = db
      .q("SELECT * FROM items WHERE type='reply' AND json_extract(data,'$.post')=? ORDER BY created LIMIT 300")
      .all(p.id);
    return {
      post: view(p, viewer),
      replies: replies
        .map((r) => ({ ...JSON.parse(r.data), id: r.id, uid: r.uid, created: r.created }))
        .filter((r) => visible(viewer, r))
        .map(replyView(viewer)),
    };
  }

  function reply(uid, id, input) {
    const body = text(input.body, 400);
    if (!body) throw new Oops("Write a reply first");
    const p = post(id, uid);
    if (p.comments === false) throw new Oops("Replies are turned off for this post", 403);
    replyCap(uid);
    return db.add("reply", uid, { post: p.id, body });
  }

  function postSettings(uid, id, input) {
    const p = post(id, uid);
    if (p.uid !== uid) throw new Oops("Not your post", 403);
    if (typeof input.comments === "boolean") db.save({ ...p, comments: input.comments });
    return { comments: typeof input.comments === "boolean" ? input.comments : p.comments !== false };
  }

  function shareFor(viewer, id) {
    const s = db.get("share", id);
    if (!shown(s) || db.blocked(viewer, s.uid)) throw new Oops("This link was removed or never existed", 404);
    return s;
  }

  function shareComments(viewer, id) {
    const s = shareFor(viewer, id);
    const rows = db
      .q("SELECT * FROM items WHERE type='reply' AND json_extract(data,'$.share')=? ORDER BY created LIMIT 300")
      .all(s.id)
      .map((r) => ({ ...JSON.parse(r.data), id: r.id, uid: r.uid, created: r.created }))
      .filter((r) => visible(viewer, r));
    return { comments: shareFlags(s).comments, mine: s.uid === viewer, replies: rows.map(replyView(viewer)) };
  }

  function commentOnShare(uid, id, input) {
    const body = text(input.body, 400);
    if (!body) throw new Oops("Write a comment first");
    const s = shareFor(uid, id);
    if (!shareFlags(s).comments) throw new Oops("Comments are turned off for this link", 403);
    replyCap(uid);
    return db.add("reply", uid, { share: s.id, body });
  }

  function removeReply(uid, id) {
    const r = db.get("reply", id);
    if (r?.uid !== uid) throw new Oops("Reply not found", 404);
    db.remove(r.id);
    return { ok: true };
  }

  async function closeCall(uid, id) {
    const before = post(id);
    if (before.uid !== uid) throw new Oops("Not your post", 403);
    if (before.call?.status !== "open") throw new Oops("This call is already closed");
    const q = await market.price(before.call.feed, { fresh: true });
    return db.tx(() => {
      const p = post(id);
      if (p.call.status === "open") {
        Object.assign(p.call, {
          status: "closed",
          exit: q.price,
          closedAt: Date.now(),
          high: Math.max(p.call.high, q.price),
          low: Math.min(p.call.low, q.price),
        });
        db.save(p);
      }
      return { ok: true };
    });
  }

  function remove(uid, id) {
    return db.tx(() => {
      const p = post(id);
      if (p.uid !== uid) throw new Oops("Not your post", 403);
      if (p.call && Date.now() - p.created >= DELETE_WINDOW)
        throw new Oops("Calls can't be deleted after 2 minutes. That keeps track records honest.");
      db.q("DELETE FROM items WHERE type='reply' AND json_extract(data,'$.post')=?").run(p.id);
      db.q("DELETE FROM links WHERE type='like' AND target=?").run(p.id);
      db.remove(p.id);
      return { ok: true };
    });
  }

  function profile(viewer, handle) {
    const user = db.q("SELECT id, handle, created FROM users WHERE handle=?").get(handle);
    if (!user || suspended(user.id) || db.linked("block", user.id, viewer)) throw new Oops("User not found", 404);
    const blocked = linked("block", viewer, user.id);
    const posts = blocked
      ? []
      : db
          .mine("post", user.id)
          .filter((p) => !p.hidden)
          .map((p) => view(p, viewer));
    const calls = posts.flatMap((p) => (p.call ? [p.call] : []));
    return {
      handle: user.handle,
      joined: user.created,
      me: user.id === viewer,
      following: linked("follow", viewer, user.id),
      blocked,
      followers: count("follow", user.id),
      follows: db.q("SELECT COUNT(*) n FROM links WHERE type='follow' AND uid=?").get(user.id).n,
      calls: calls.length,
      average: calls.length ? calls.reduce((s, c) => s + c.move, 0) / calls.length : null,
      inProfit: calls.length ? (calls.filter((c) => c.move > 0).length / calls.length) * 100 : null,
      best: calls.length ? Math.max(...calls.map((c) => c.best)) : null,
      targets: calls.filter((c) => c.status === "target").length,
      posts: posts.slice(0, 100),
    };
  }

  function advance(c, b, at) {
    const hit = exitHit({ side: c.side, tp: c.target, sl: c.stop }, b);
    if (!hit) {
      c.high = Math.max(c.high, b.h);
      c.low = Math.min(c.low, b.l);
      c.last = b.c;
      return false;
    }

    c.high = Math.max(c.high, hit.price);
    c.low = Math.min(c.low, hit.price);
    Object.assign(c, { status: hit.reason, exit: hit.price, closedAt: at });
    return true;
  }

  const openCalls = () => db.all("post").filter((p) => p.call?.status === "open");

  async function replay() {
    await eachLimit(
      openCalls().filter((p) => p.call.seen + MIN <= Date.now()),
      8,
      async (old) => {
        try {
          const { bars, until } = await market.history(old.call.feed, old.call.seen);
          if (until === old.call.seen) return;
          db.tx(() => {
            const p = db.get("post", old.id);
            if (p?.call.status !== "open") return;
            for (const b of bars) if (advance(p.call, b, b.t + MIN)) break;
            p.call.seen = until;
            db.save(p);
          });
        } catch (err) {
          console.error(`[social] replay ${old.call.symbol}: ${err.message}`);
        }
      },
    );
  }

  async function check() {
    await eachLimit(openCalls(), 12, async (old) => {
      try {
        const q = await market.price(old.call.feed);
        if (!q.open || q.at < old.created || q.price === old.call.last) return;
        db.tx(() => {
          const p = db.get("post", old.id);
          if (p?.call.status !== "open") return;
          advance(p.call, { o: q.price, h: q.price, l: q.price, c: q.price }, Date.now());
          db.save(p);
        });
      } catch {}
    });
  }

  return {
    create,
    feed,
    thread,
    reply,
    like: (uid, id) => ({ on: db.toggle("like", uid, post(id, uid).id) }),
    removeReply,
    postSettings,
    shareComments,
    commentOnShare,
    closeCall,
    remove,
    profile,
    replay,
    check,
  };
}
