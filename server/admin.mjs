import { resolve } from "node:path";
import { openDb } from "./db.mjs";
import { loadConfig } from "./config.mjs";

const { file } = loadConfig(resolve(import.meta.dirname, ".."));
const db = openDb(file);
const [command, a, b, ...rest] = process.argv.slice(2);
const reason = rest.join(" ").trim();

const show = (value) => console.log(JSON.stringify(value, null, 2));
const fail = (message) => {
  console.error(message);
  process.exitCode = 1;
};
const find = (type, id) => db.get(type, id ?? "") ?? fail(`No ${type} with that id`);

if (command === "reports") {
  show(
    db
      .all("report")
      .filter((r) => r.status === "open")
      .map((r) => {
        const content =
          r.kind === "user"
            ? db.user(r.target)?.handle
            : r.kind === "message"
              ? db.q("SELECT body, sender FROM messages WHERE id=?").get(r.target)
              : db.get(r.kind, r.target);
        return { ...r, content };
      }),
  );
} else if (command === "resolve") {
  const report = find("report", a);
  if (report) db.save({ ...report, status: "resolved", resolved: Date.now() });
} else if (command === "hide" && ["post", "reply", "share"].includes(a)) {
  if (!reason)
    fail(
      'Give the reason shown to the author, e.g. hide post <id> "Paid promotion without disclosure (Community rules)"',
    );
  const item = reason && find(a, b);
  if (item) {
    db.save({ ...item, hidden: Date.now(), hiddenReason: reason });
    db.add("notice", item.uid, { kind: a, target: item.id, reason: reason.slice(0, 500) });
  }
} else if (command === "suspend" || command === "unsuspend") {
  const user = db.q("SELECT id FROM users WHERE handle=?").get(a ?? "");
  if (!user) fail("User not found");
  else if (command === "suspend") {
    db.q("INSERT OR IGNORE INTO suspended VALUES (?,?)").run(user.id, Date.now());
    db.q("DELETE FROM sessions WHERE uid=?").run(user.id);
  } else db.q("DELETE FROM suspended WHERE uid=?").run(user.id);
} else if (command === "purge-market-data") {
  show({
    candles: Number(db.q("DELETE FROM candles").run().changes),
    series: Number(db.q("DELETE FROM series").run().changes),
    cached: Number(db.q("DELETE FROM kv WHERE key LIKE 'cmc:%'").run().changes),
  });
} else {
  fail("Commands: reports | resolve <id> | hide <post|reply|share> <id> <reason> | suspend <user> | unsuspend <user>");
}
db.close();
