import { randomBytes } from "node:crypto";
import { MIN, Oops } from "./util.mjs";

const CODE_TTL = 15 * MIN;

export function createTelegram({ db, token, api = "https://api.telegram.org", fetchImpl = fetch }) {
  if (!token) {
    const off = () => {
      throw new Oops("Telegram alerts aren't set up on this server", 503);
    };
    return {
      enabled: false,
      status: () => ({ enabled: false, linked: false }),
      link: off,
      unlink: off,
      send: async () => {},
      poll: async () => {},
      stop: () => {},
    };
  }

  let bot = null;
  let offset = 0;
  let stopped = false;
  let controller = null;

  async function call(method, body, signal) {
    const res = await fetchImpl(`${api}/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
      signal,
    });
    const out = await res.json().catch(() => null);

    if (!out?.ok) throw new Error(`telegram ${method}: ${out?.description ?? res.status}`);
    return out.result;
  }

  async function username() {
    if (!bot) bot = (await call("getMe")).username;
    return bot;
  }

  const linkOf = (uid) => db.mine("telegram", uid)[0] ?? null;

  function status(uid) {
    const l = linkOf(uid);
    return { enabled: true, linked: !!l, name: l?.name ?? null, since: l?.created ?? null };
  }

  async function link(uid) {
    const code = randomBytes(12).toString("base64url");
    db.kvSet(`tg:code:${code}`, { uid, at: Date.now() });
    return { url: `https://t.me/${await username()}?start=${code}` };
  }

  function unlink(uid) {
    const l = linkOf(uid);
    if (l) {
      db.remove(l.id);
      void call("sendMessage", { chat_id: l.chat, text: "PaperEdge alerts are off for this chat." }).catch(() => {});
    }
    return { ok: true };
  }

  const plain = (chat, text) => call("sendMessage", { chat_id: chat, text, disable_web_page_preview: true });

  async function handle(update) {
    const m = update.message;
    if (!m?.chat || m.chat.type !== "private" || typeof m.text !== "string") return;
    const chat = m.chat.id;
    const [cmd, code] = m.text.trim().split(/\s+/);
    if (cmd === "/start" && code && /^[A-Za-z0-9_-]{8,64}$/.test(code)) {
      const key = `tg:code:${code}`;
      const pending = db.kvGet(key);
      db.kvDel(key);
      if (!pending || Date.now() - pending.at > CODE_TTL || !db.user(pending.uid))
        return plain(chat, "That link has expired. Open Alerts in PaperEdge and press Connect Telegram again.");
      db.tx(() => {
        for (const l of db.mine("telegram", pending.uid)) db.remove(l.id);
        for (const l of db.all("telegram")) if (l.chat === chat) db.remove(l.id);
        db.add("telegram", pending.uid, { chat, name: String(m.from?.first_name ?? "").slice(0, 40) });
      });
      return plain(
        chat,
        "Linked. You'll get a message here when a strategy you watch in PaperEdge fires. Send /stop to turn this off.",
      );
    }
    if (cmd === "/stop") {
      for (const l of db.all("telegram")) if (l.chat === chat) db.remove(l.id);
      return plain(chat, "Alerts are off for this chat. Connect again from the Alerts page in PaperEdge.");
    }
    return plain(chat, "This bot only sends PaperEdge strategy alerts. Connect it from the Alerts page in the app.");
  }

  async function poll(wait = 25) {
    if (stopped) return;
    controller = new AbortController();
    const updates = await call(
      "getUpdates",
      { offset, timeout: wait, allowed_updates: ["message"] },
      controller.signal,
    );
    for (const u of updates) {
      offset = Math.max(offset, u.update_id + 1);
      await handle(u).catch((err) => console.error("[telegram]", err.message));
    }
  }

  async function run() {
    while (!stopped) {
      try {
        await poll();
      } catch (err) {
        if (stopped) return;
        console.error("[telegram]", err.message);
        await new Promise((r) => setTimeout(r, 10_000).unref?.());
      }
    }
  }

  const money = (n) =>
    n >= 1 ? n.toLocaleString("en-US", { maximumFractionDigits: 2 }) : n.toPrecision(4).replace(/0+$/, "");

  async function send(uid, a) {
    const l = linkOf(uid);
    if (!l) return;
    const lines = [
      `${a.symbol} ${a.side === "long" ? "LONG" : "SHORT"} entry: ${a.name}`,
      `${a.tf} close at $${money(a.price)}`,
      `Stop $${money(a.stop)}${a.target ? ` · Target $${money(a.target)}` : ""}`,
      "",
      "Information only, not financial advice. Nothing was traded.",
    ];
    try {
      await plain(l.chat, lines.join("\n"));
    } catch (err) {
      console.error("[telegram] send", err.message);

      if (/blocked|chat not found|deactivated/i.test(err.message)) db.remove(l.id);
    }
  }

  return {
    enabled: true,
    status,
    link,
    unlink,
    send,
    poll,
    start: () => void run(),
    stop() {
      stopped = true;
      controller?.abort();
    },
  };
}
