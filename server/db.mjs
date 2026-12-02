import { DatabaseSync } from "node:sqlite";
import { chmodSync, existsSync, mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname } from "node:path";

export { START_CASH } from "./practice.mjs";

export function openDb(file) {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA busy_timeout = 3000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, handle TEXT UNIQUE NOT NULL, pass TEXT NOT NULL, cash REAL NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, uid TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, uid TEXT NOT NULL, type TEXT NOT NULL, created INTEGER NOT NULL, data TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS items_user ON items (uid, type, created);
    CREATE INDEX IF NOT EXISTS items_type ON items (type, created);
    CREATE TABLE IF NOT EXISTS links (type TEXT NOT NULL, uid TEXT NOT NULL, target TEXT NOT NULL, PRIMARY KEY (type, uid, target));
    CREATE INDEX IF NOT EXISTS links_target ON links (type, target);
    CREATE INDEX IF NOT EXISTS links_user ON links (uid, type);
    CREATE INDEX IF NOT EXISTS items_reply ON items (json_extract(data,'$.post')) WHERE type='reply';
    CREATE INDEX IF NOT EXISTS items_share_reply ON items (json_extract(data,'$.share')) WHERE type='reply';
    CREATE TABLE IF NOT EXISTS consents (uid TEXT NOT NULL, version TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS suspended (uid TEXT PRIMARY KEY, at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions (uid);
    CREATE TABLE IF NOT EXISTS messages (seq INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, convo TEXT NOT NULL, sender TEXT NOT NULL, recipient TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER);
    CREATE INDEX IF NOT EXISTS messages_convo ON messages (convo, seq);
    CREATE INDEX IF NOT EXISTS messages_to ON messages (recipient, seen);
    CREATE INDEX IF NOT EXISTS messages_from ON messages (sender);
    CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS identities (provider TEXT NOT NULL, sub TEXT NOT NULL, uid TEXT NOT NULL, email TEXT, created INTEGER NOT NULL, PRIMARY KEY (provider, sub));
    CREATE INDEX IF NOT EXISTS identities_user ON identities (uid);
    CREATE TABLE IF NOT EXISTS candles (sym TEXT NOT NULL, tf TEXT NOT NULL, t INTEGER NOT NULL, o REAL NOT NULL, h REAL NOT NULL, l REAL NOT NULL, c REAL NOT NULL, v REAL NOT NULL, PRIMARY KEY (sym, tf, t)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS series (name TEXT NOT NULL, t INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (name, t)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS portfolios (id TEXT PRIMARY KEY, uid TEXT NOT NULL, name TEXT NOT NULL, cash REAL NOT NULL, created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS portfolios_user ON portfolios (uid);
  `);

  if (file !== ":memory:") {
    for (const path of [file, `${file}-wal`, `${file}-shm`]) if (existsSync(path)) chmodSync(path, 0o600);
  }
  const read = (row) => row && { ...JSON.parse(row.data), id: row.id, uid: row.uid, created: row.created };
  const q = (sql) => db.prepare(sql);

  return {
    q,
    close: () => db.close(),

    tx(work) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const out = work();
        db.exec("COMMIT");
        return out;
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
    add(type, uid, data, created = Date.now()) {
      const id = randomUUID();
      q("INSERT INTO items VALUES (?,?,?,?,?)").run(id, uid, type, created, JSON.stringify(data));
      return { ...data, id, uid, created };
    },
    get: (type, id) => read(q("SELECT * FROM items WHERE type=? AND id=?").get(type, String(id))),
    save({ id, uid: _uid, created: _created, ...data }) {
      q("UPDATE items SET data=? WHERE id=?").run(JSON.stringify(data), id);
    },
    remove: (id) => q("DELETE FROM items WHERE id=?").run(id),
    all: (type) => q("SELECT * FROM items WHERE type=? ORDER BY created DESC").all(type).map(read),
    mine: (type, uid) => q("SELECT * FROM items WHERE type=? AND uid=? ORDER BY created DESC").all(type, uid).map(read),
    user: (id) => q("SELECT * FROM users WHERE id=?").get(id),

    cash: (acct) =>
      (q("SELECT cash FROM portfolios WHERE id=?").get(acct) ?? q("SELECT cash FROM users WHERE id=?").get(acct)).cash,
    addCash(acct, amount) {
      if (!q("UPDATE portfolios SET cash=cash+? WHERE id=?").run(amount, acct).changes)
        q("UPDATE users SET cash=cash+? WHERE id=?").run(amount, acct);
    },
    setCash(acct, value) {
      if (!q("UPDATE portfolios SET cash=? WHERE id=?").run(value, acct).changes)
        q("UPDATE users SET cash=? WHERE id=?").run(value, acct);
    },
    count: (type, target) => q("SELECT COUNT(*) n FROM links WHERE type=? AND target=?").get(type, target).n,
    total: (type, uid) => q("SELECT COUNT(*) n FROM items WHERE type=? AND uid=?").get(type, uid).n,
    linked: (type, uid, target) =>
      !!uid && !!q("SELECT 1 FROM links WHERE type=? AND uid=? AND target=?").get(type, uid, target),
    blocked: (a, b) =>
      !!a &&
      !!q("SELECT 1 FROM links WHERE type='block' AND ((uid=? AND target=?) OR (uid=? AND target=?))").get(a, b, b, a),
    toggle(type, uid, target) {
      if (q("DELETE FROM links WHERE type=? AND uid=? AND target=?").run(type, uid, target).changes) return false;
      q("INSERT INTO links VALUES (?,?,?)").run(type, uid, target);
      return true;
    },
    deleteUser(uid) {
      this.tx(() => {
        const posts = "SELECT id FROM items WHERE type='post' AND uid=?";
        q(`DELETE FROM links WHERE type='like' AND target IN (${posts})`).run(uid);
        q(`DELETE FROM items WHERE type='reply' AND json_extract(data,'$.post') IN (${posts})`).run(uid);
        const shares = "SELECT id FROM items WHERE type='share' AND uid=?";
        q(`DELETE FROM items WHERE type='reply' AND json_extract(data,'$.share') IN (${shares})`).run(uid);
        q("DELETE FROM items WHERE uid IN (SELECT id FROM portfolios WHERE uid=?)").run(uid);
        q("DELETE FROM portfolios WHERE uid=?").run(uid);
        q("DELETE FROM items WHERE uid=?").run(uid);
        q("DELETE FROM links WHERE uid=? OR target=?").run(uid, uid);
        q("DELETE FROM messages WHERE sender=? OR recipient=?").run(uid, uid);
        for (const table of ["sessions", "consents", "suspended", "identities"])
          q(`DELETE FROM ${table} WHERE uid=?`).run(uid);
        q("DELETE FROM users WHERE id=?").run(uid);
      });
    },
    exportUser(uid) {
      const { pass: _pass, ...account } = this.user(uid);
      return {
        exportedAt: new Date().toISOString(),
        account,
        consents: q("SELECT version, at FROM consents WHERE uid=?").all(uid),
        signIn: q("SELECT provider, email, created FROM identities WHERE uid=?").all(uid),
        portfolios: q("SELECT id, name, cash, created FROM portfolios WHERE uid=?").all(uid),
        items: q("SELECT * FROM items WHERE uid=? OR uid IN (SELECT id FROM portfolios WHERE uid=?) ORDER BY created")
          .all(uid, uid)
          .map(read),
        links: q("SELECT type, target FROM links WHERE uid=?").all(uid),
        messages: q(
          "SELECT id, sender, recipient, body, created, seen FROM messages WHERE sender=? OR recipient=? ORDER BY seq",
        ).all(uid, uid),
      };
    },
    kvGet(key) {
      const row = q("SELECT value FROM kv WHERE key=?").get(key);
      return row && JSON.parse(row.value);
    },
    kvSet: (key, value) => q("INSERT OR REPLACE INTO kv VALUES (?,?)").run(key, JSON.stringify(value)),
    kvDel: (key) => q("DELETE FROM kv WHERE key=?").run(key),
  };
}
