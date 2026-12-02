import { DAY, Oops } from "./util.mjs";

const DAILY_CAP = 30;
const API = "https://api.resend.com/emails";

const mask = (email) => email.replace(/^(.).*?(@.*)$/, "$1***$2");
const money = (n) =>
  n >= 1 ? n.toLocaleString("en-US", { maximumFractionDigits: 2 }) : n.toPrecision(4).replace(/0+$/, "");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function createEmailAlerts({ db, apiKey, from, origin, fetchImpl = fetch }) {
  const live = !!(apiKey && from);
  const addressOf = (uid) =>
    db.q("SELECT email FROM identities WHERE uid=? AND email IS NOT NULL ORDER BY created LIMIT 1").get(uid)?.email ??
    null;
  const setting = (uid) => db.mine("mailalerts", uid)[0] ?? null;

  function status(uid) {
    const email = addressOf(uid);
    return {
      available: !!email,
      on: !!(email && setting(uid)),
      email: email ? mask(email) : null,
      live,
    };
  }

  function set(uid, on) {
    const current = setting(uid);
    if (on) {
      if (!addressOf(uid)) throw new Oops("Email alerts need an account signed in with Google, so we know your email.");
      if (!current) db.add("mailalerts", uid, { on: true });
    } else if (current) db.remove(current.id);
    return status(uid);
  }

  async function deliver(to, subject, lines, link) {
    const text = [...lines, "", `Open PaperEdge: ${link}`, "Turn off email alerts on the Alerts page."].join("\n");
    const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#111">
${lines.map((l) => (l ? `<p style="margin:0 0 6px">${esc(l)}</p>` : "<br>")).join("\n")}
<p style="margin:16px 0"><a href="${esc(link)}" style="color:#111;font-weight:600">Open PaperEdge</a></p>
<p style="margin:0;color:#666;font-size:12px">You get this because you turned on email alerts. Turn them off on the Alerts page.</p>
</div>`;
    if (!live) {
      console.log(`[mail] (not sent, no RESEND_API_KEY) to ${mask(to)}: ${subject}`);
      return;
    }
    const res = await fetchImpl(API, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, text, html }),
    });
    if (!res.ok) throw new Error(`resend ${res.status}`);
  }

  async function send(uid, a) {
    if (!setting(uid)) return;
    const to = addressOf(uid);
    if (!to) return;
    const key = `mail:${Math.floor(Date.now() / DAY)}:${uid}`;
    const sent = db.kvGet(key) ?? 0;
    if (sent >= DAILY_CAP) return;
    db.kvSet(key, sent + 1);
    const side = a.side === "long" ? "Long" : "Short";
    try {
      await deliver(
        to,
        `${a.symbol} ${side.toLowerCase()} entry: ${a.name}`,
        [
          `${side} entry on ${a.symbol} for "${a.name}".`,
          `${a.tf} close at $${money(a.price)}.`,
          `Stop $${money(a.stop)}${a.target ? `, target $${money(a.target)}` : ""}.`,
          sent + 1 === DAILY_CAP ? `That's ${DAILY_CAP} emails today, the most we send in a day.` : "",
          "Information only, not financial advice. Nothing was traded.",
        ].filter((l, i, all) => l || i < all.length - 1),
        `${origin}/#/alerts`,
      );
    } catch (err) {
      console.error("[mail] send", err.message);
    }
  }

  async function test(uid) {
    if (!setting(uid)) throw new Oops("Turn on email alerts first");
    await deliver(
      addressOf(uid),
      "PaperEdge test alert",
      ["This is a test. When a strategy you watch lines up, the alert will look like this.", "Nothing was traded."],
      `${origin}/#/alerts`,
    );
    return { ok: true, live };
  }

  return { status, set, send, test };
}
