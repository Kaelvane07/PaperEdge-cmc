import { randomUUID } from "node:crypto";
import { Oops, text } from "../util.mjs";
import { START_CASH } from "../db.mjs";

export const MAX_PORTFOLIOS = 5;
const MAIN = "main";

export function createAccounts({ db }) {
  const extra = (uid) => db.q("SELECT id, name, created FROM portfolios WHERE uid=? ORDER BY created").all(uid);
  const mainName = (uid) => db.kvGet(`pfname:${uid}`) ?? "Main";
  const cleanName = (value) => {
    const name = text(value, 40);
    if (!name) throw new Oops("Give the portfolio a name");
    return name;
  };

  function resolve(uid, pf) {
    if (pf === undefined || pf === null || pf === "" || pf === MAIN) return uid;
    const row = typeof pf === "string" && db.q("SELECT id FROM portfolios WHERE id=? AND uid=?").get(pf, uid);
    if (!row) throw new Oops("Portfolio not found", 404);
    return row.id;
  }

  return {
    resolve,
    list: (uid) => [
      { id: MAIN, name: mainName(uid), main: true },
      ...extra(uid).map((p) => ({ id: p.id, name: p.name, main: false, created: p.created })),
    ],
    create(uid, input) {
      const name = cleanName(input.name);
      return db.tx(() => {
        if (extra(uid).length + 1 >= MAX_PORTFOLIOS)
          throw new Oops(`You can have ${MAX_PORTFOLIOS} portfolios. Delete one first.`);
        const id = randomUUID();
        db.q("INSERT INTO portfolios VALUES (?,?,?,?,?)").run(id, uid, name, START_CASH, Date.now());
        return { id, name };
      });
    },
    rename(uid, pf, input) {
      const name = cleanName(input.name);
      const acct = resolve(uid, pf);
      if (acct === uid) db.kvSet(`pfname:${uid}`, name);
      else db.q("UPDATE portfolios SET name=? WHERE id=?").run(name, acct);
      return { ok: true };
    },
    remove(uid, pf) {
      const acct = resolve(uid, pf);
      if (acct === uid) throw new Oops("The main portfolio can't be deleted. Reset it instead.");
      db.tx(() => {
        db.q("DELETE FROM items WHERE uid=? AND type IN ('pos','order','trade')").run(acct);
        db.q("DELETE FROM portfolios WHERE id=?").run(acct);
      });
      return { ok: true };
    },

    trades: (uid, pf) =>
      db
        .mine("trade", resolve(uid, pf))
        .slice(0, 2000)
        .map((t) => ({
          id: t.id,
          symbol: t.symbol,
          kind: t.kind,
          side: t.side,
          leverage: t.leverage ?? 1,
          entry: t.entry,
          exit: t.exit,
          qty: t.qty,
          cost: t.cost,
          pnl: t.pnl,
          strategy: t.strategy || undefined,
          note: t.note || undefined,
          reason: t.reason,
          opened: t.opened,
          closed: t.created,
        })),
  };
}
