import { randomUUID } from "node:crypto";
import { DAY, MIN, Oops, text } from "./util.mjs";

const REQUEST_LIMIT = 3;
const REASONS = new Set(["scam", "harassment", "illegal", "impersonation", "advice", "copyright", "other"]);
const pair = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);

export function createPeople({ db, limit }) {
  function byHandle(handle) {
    const user = db
      .q("SELECT id, handle, created FROM users WHERE handle=? AND id NOT IN (SELECT uid FROM suspended)")
      .get(String(handle).toLowerCase());
    if (!user) throw new Oops("User not found", 404);
    return user;
  }

  function reachable(uid, handle) {
    const other = byHandle(handle);
    if (other.id === uid) throw new Oops("You can't do that to yourself");
    if (db.blocked(uid, other.id)) throw new Oops("You can't interact with this account", 403);
    return other;
  }

  const card = (viewer, u) => ({
    handle: u.handle,
    followers: db.count("follow", u.id),
    calls: db
      .q(
        "SELECT COUNT(*) n FROM items WHERE type='post' AND uid=? AND json_type(data,'$.call')='object' AND json_extract(data,'$.hidden') IS NULL",
      )
      .get(u.id).n,
    following: db.linked("follow", viewer, u.id),
    me: u.id === viewer,
  });

  function search(viewer, input) {
    const term = text(input, 20)
      .toLowerCase()
      .replace(/^@/, "")
      .replace(/[^a-z0-9_]/g, "");

    const like = `%${term.replace(/_/g, "\\_")}%`;
    const rows = db
      .q(
        `
      SELECT u.id, u.handle FROM users u
      WHERE u.handle LIKE ? ESCAPE '\\' AND u.id != ?
        AND u.id NOT IN (SELECT uid FROM suspended)
        AND NOT EXISTS (SELECT 1 FROM links l WHERE l.type='block' AND ((l.uid=u.id AND l.target=?) OR (l.uid=? AND l.target=u.id)))
      ORDER BY (u.handle = ?) DESC, (SELECT COUNT(*) FROM links f WHERE f.type='follow' AND f.target=u.id) DESC, u.created DESC
      LIMIT 30`,
      )
      .all(like, viewer, viewer, viewer, term);
    return rows.map((u) => card(viewer, u));
  }

  function connections(viewer, handle, kind) {
    const owner = byHandle(handle);
    if (db.blocked(viewer, owner.id)) throw new Oops("User not found", 404);
    const [match, pick] = kind === "followers" ? ["target", "uid"] : ["uid", "target"];
    const rows = db
      .q(
        `SELECT u.id, u.handle FROM links l JOIN users u ON u.id=l.${pick} WHERE l.type='follow' AND l.${match}=? AND u.id NOT IN (SELECT uid FROM suspended) LIMIT 200`,
      )
      .all(owner.id);
    return rows.filter((u) => !db.blocked(viewer, u.id)).map((u) => card(viewer, u));
  }

  function follow(uid, handle) {
    const other = reachable(uid, handle);
    limit(`follow:${uid}`, 60, 10 * MIN);
    return { on: db.toggle("follow", uid, other.id) };
  }

  function block(uid, handle) {
    const other = byHandle(handle);
    if (other.id === uid) throw new Oops("You can't block yourself");
    return db.tx(() => {
      const on = db.toggle("block", uid, other.id);
      if (on)
        db.q("DELETE FROM links WHERE type='follow' AND ((uid=? AND target=?) OR (uid=? AND target=?))").run(
          uid,
          other.id,
          other.id,
          uid,
        );
      return { on };
    });
  }

  function blockedList(uid) {
    return db
      .q(
        "SELECT u.handle FROM links l JOIN users u ON u.id=l.target WHERE l.type='block' AND l.uid=? ORDER BY u.handle",
      )
      .all(uid);
  }

  function report(uid, { kind, id, reason, details }) {
    limit(`report:${uid}`, 20, DAY);
    if (!REASONS.has(reason)) throw new Oops("Pick a reason");
    let target;
    if (kind === "user") target = byHandle(id).id;
    else if (kind === "post" || kind === "reply" || kind === "share") target = db.get(kind, id)?.id;
    else if (kind === "message")
      target = db.q("SELECT id FROM messages WHERE id=? AND recipient=?").get(String(id), uid)?.id;
    if (!target) throw new Oops("Nothing to report", 404);
    db.add("report", uid, { kind, target, reason, details: text(details, 500), status: "open" });
    return { ok: true };
  }

  function inbox(uid) {
    const rows = db
      .q(
        `
      SELECT m.* FROM messages m
      JOIN (SELECT convo, MAX(seq) seq FROM messages WHERE sender=? OR recipient=? GROUP BY convo) last ON last.seq=m.seq
      ORDER BY m.seq DESC LIMIT 100`,
      )
      .all(uid, uid);
    return rows.flatMap((m) => {
      const other = db.user(m.sender === uid ? m.recipient : m.sender);
      if (!other || db.blocked(uid, other.id)) return [];
      const unread = db
        .q("SELECT COUNT(*) n FROM messages WHERE convo=? AND recipient=? AND seen IS NULL")
        .get(m.convo, uid).n;
      const answered = !!db.q("SELECT 1 FROM messages WHERE convo=? AND sender=?").get(m.convo, uid);
      return [
        {
          handle: other.handle,
          last: m.body.slice(0, 120),
          mine: m.sender === uid,
          created: m.created,
          unread,
          request: !answered && !db.linked("follow", uid, other.id),
        },
      ];
    });
  }

  function unread(uid) {
    return db
      .q(
        `
      SELECT COUNT(DISTINCT convo) n FROM messages m
      WHERE m.recipient=? AND m.seen IS NULL
        AND NOT EXISTS (SELECT 1 FROM links l WHERE l.type='block' AND ((l.uid=m.sender AND l.target=m.recipient) OR (l.uid=m.recipient AND l.target=m.sender)))`,
      )
      .get(uid).n;
  }

  function requestLeft(uid, other) {
    if (db.linked("follow", other, uid)) return null;
    const convo = pair(uid, other);
    if (db.q("SELECT 1 FROM messages WHERE convo=? AND sender=?").get(convo, other)) return null;
    return Math.max(
      0,
      REQUEST_LIMIT - db.q("SELECT COUNT(*) n FROM messages WHERE convo=? AND sender=?").get(convo, uid).n,
    );
  }

  function conversation(uid, handle) {
    const other = reachable(uid, handle);
    const convo = pair(uid, other.id);
    const rows = db
      .q("SELECT id, sender, body, created, seen FROM messages WHERE convo=? ORDER BY seq DESC LIMIT 200")
      .all(convo)
      .reverse();
    return {
      handle: other.handle,
      left: requestLeft(uid, other.id),
      messages: rows.map((m) => ({
        id: m.id,
        body: m.body,
        created: m.created,
        mine: m.sender === uid,
        seen: m.sender === uid && !!m.seen,
      })),
    };
  }

  function markRead(uid, handle) {
    const other = reachable(uid, handle);
    return {
      changed: Number(
        db
          .q("UPDATE messages SET seen=? WHERE convo=? AND recipient=? AND seen IS NULL")
          .run(Date.now(), pair(uid, other.id), uid).changes,
      ),
    };
  }

  function send(uid, handle, input) {
    const other = reachable(uid, handle);
    const body = text(input.body, 1000);
    if (!body) throw new Oops("Write a message first");
    limit(`dm:${uid}`, 30);
    const convo = pair(uid, other.id);
    if (!db.q("SELECT 1 FROM messages WHERE convo=? LIMIT 1").get(convo)) limit(`dm-new:${uid}`, 20, DAY);
    if (requestLeft(uid, other.id) === 0) throw new Oops("You can send more when they reply or follow you", 403);
    const id = randomUUID();
    db.q("INSERT INTO messages (id,convo,sender,recipient,body,created) VALUES (?,?,?,?,?,?)").run(
      id,
      convo,
      uid,
      other.id,
      body,
      Date.now(),
    );
    return { id };
  }

  return {
    byHandle,
    search,
    connections,
    follow,
    block,
    blockedList,
    report,
    inbox,
    unread,
    conversation,
    markRead,
    send,
  };
}
