import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, BellOff, Mail, Pause, Play, Send, Trash2 } from "lucide-react";
import { api, assetPath, priceText, timeAgo, useAction, useLive, useSession } from "../../lib/api";
import { describeStrategy } from "../../lib/lab";
import { PageHead, SymbolDot } from "../../components/ui";
import { RowsSkeleton } from "../../components/Skeleton";
import { MarketPicker, type Watched } from "../../components/lab/WatchButton";
import { popupsOn, turnOnPopups } from "../../lib/alerts";
import { SAMPLE } from "../../lib/sample";

export interface StrategyAlert {
  id: string;
  created: number;
  watch: string;
  name: string;
  asset: string;
  symbol: string;
  tf: string;
  side: "long" | "short";
  price: number;
  stop: number;
  target: number | null;
  bar: number;
  read?: number;
  example?: boolean;
}

export default function Alerts() {
  const { handle, askJoin, alerts: unread, load, config } = useSession();
  const list = useLive<StrategyAlert[]>(handle ? "alerts" : null, 30000);
  const watches = useLive<Watched[]>(handle ? "watches" : null);

  useEffect(() => {
    if (unread > 0 && list.data) void api("alerts/read", {}).then(load, () => null);
  }, [unread, list.data, load]);

  if (!handle)
    return (
      <div className="col page">
        <PageHead title="Alerts" sub="Get told when a strategy you tested lines up on the markets you pick." />
        <div className="card empty col alert-empty">
          <p className="small muted">
            {config?.demo
              ? "Start the demo to see two watched strategies and the alerts they raised on real CMC prices."
              : "Log in to save strategies and get alerts."}
          </p>
          <button className="btn primary" onClick={() => askJoin()}>
            {config?.demo ? "Start the demo" : "Log in"}
          </button>
        </div>
      </div>
    );

  return (
    <div className="col page">
      <PageHead
        title="Alerts"
        sub={
          SAMPLE
            ? "Example signals from two watched strategies on real CMC prices. On a live server they're checked after every candle closes."
            : "Checked on the server after every candle closes, even with this tab closed."
        }
        right={
          <div className="row wrap">
            <TelegramConnect />
            <EmailToggle />
            <PopupToggle />
          </div>
        }
      />

      <section className="col">
        <span className="label">Latest</span>
        {!list.data ? (
          <RowsSkeleton rows={3} />
        ) : !list.data.length ? (
          <div className="card empty small">
            No alerts yet. They appear here when a watched strategy's entry rules start holding.
          </div>
        ) : (
          <div className="card alert-list" data-guide="alert-list">
            {list.data.map((a) => (
              <AlertRow key={a.id} a={a} />
            ))}
          </div>
        )}
      </section>

      <section className="col">
        <span className="label">Watched strategies</span>
        {!watches.data ? (
          <RowsSkeleton rows={2} />
        ) : !watches.data.length ? (
          <div className="card empty col alert-empty">
            <p className="small muted">
              Test a strategy in Backtest, then press Watch on the result to pick the coins it should watch.
            </p>
            <Link className="btn primary" to="/backtest">
              Go to Backtest
            </Link>
          </div>
        ) : (
          watches.data.map((w) => <WatchCard key={w.id} w={w} />)
        )}
      </section>
      <p className="tiny dim">
        Alerts are information, not advice or a signal service. A rule that worked in a backtest can stop working, and
        nothing is traded for you.
      </p>
    </div>
  );
}

function AlertRow({ a }: { a: StrategyAlert }) {
  const long = a.side === "long";
  return (
    <div className={`alert-row ${a.read ? "" : "new"}`}>
      <SymbolDot asset={a.asset} symbol={a.symbol} size={28} />
      <div className="alert-main">
        <b>
          {a.symbol} <span className={long ? "pos" : "neg"}>{long ? "Long" : "Short"} entry</span>
        </b>
        <span className="tiny dim">
          {a.example ? (
            <>
              <span className="chip">Example</span> {a.name} · past signal on the{" "}
              {new Date(a.bar).toLocaleDateString(undefined, { month: "short", day: "numeric" })} {a.tf} close
            </>
          ) : (
            <>
              {a.name} · {a.tf} close · {timeAgo(a.created)}
            </>
          )}
        </span>
      </div>
      <div className="alert-levels mono small">
        <span>
          <small>Price</small> {priceText(a.price)}
        </span>
        <span>
          <small>Stop</small> {priceText(a.stop)}
        </span>
        {a.target != null && (
          <span>
            <small>Target</small> {priceText(a.target)}
          </span>
        )}
      </div>
      <Link className="btn sm" to={assetPath(a.asset, "perp")}>
        Open chart
      </Link>
    </div>
  );
}

function WatchCard({ w }: { w: Watched }) {
  const { busy, run } = useAction();
  const [confirm, setConfirm] = useState(false);
  const rules = describeStrategy(w.strategy);
  return (
    <div className={`card watch-card ${w.active ? "" : "paused"}`}>
      <div className="watch-head">
        <div>
          <b>{w.name}</b>
          <span className="tiny dim">
            {" "}
            · every {w.tf} close · {w.strategy.side === "long" ? "long" : "short"}
            {w.active ? "" : " · paused"}
          </span>
        </div>
        <div className="row">
          <button
            className="btn sm"
            disabled={busy}
            onClick={() => run(`watches/${w.id}`, { active: !w.active }, w.active ? "Paused" : "Watching again")}
          >
            {w.active ? <Pause size={14} /> : <Play size={14} />} {w.active ? "Pause" : "Resume"}
          </button>
          {confirm ? (
            <button
              className="btn sm danger"
              disabled={busy}
              onClick={() => run(`watches/${w.id}/delete`, {}, "Deleted")}
            >
              Delete for good
            </button>
          ) : (
            <button className="btn sm" aria-label="Delete" onClick={() => setConfirm(true)}>
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>
      <p className="small muted">{rules[0]}</p>
      <p className="tiny dim">{rules.slice(1).join(" · ")}</p>
      <MarketPicker
        value={w.assets}
        onChange={(next) => run(`watches/${w.id}`, { assets: next.map((m) => m.id) }, "Markets updated")}
      />
    </div>
  );
}

function PopupToggle() {
  const [on, setOn] = useState(popupsOn());
  if (typeof Notification === "undefined") return null;
  if (on)
    return (
      <span className="chip">
        <Bell size={13} /> Pop-ups on
      </span>
    );
  return (
    <button className="btn sm" onClick={async () => setOn(await turnOnPopups())}>
      <BellOff size={14} /> Turn on pop-ups
    </button>
  );
}

interface EmailStatus {
  available: boolean;
  on: boolean;
  email: string | null;
  live: boolean;
}

function EmailToggle() {
  const { data } = useLive<EmailStatus>("alerts/email");
  const { busy, run } = useAction();
  if (!data?.available) return null;
  const flip = async (on: boolean) => {
    await run("alerts/email", { on }, on ? `Email alerts on: ${data.email}` : "Email alerts off");
  };
  if (!data.on)
    return (
      <button className="btn sm" disabled={busy} onClick={() => flip(true)}>
        <Mail size={14} /> Email alerts
      </button>
    );
  return (
    <span className="row tg-on">
      <span className="chip" title={data.email ?? ""}>
        <Mail size={13} /> Email: {data.email}
      </span>
      <button
        className="btn sm"
        disabled={busy}
        onClick={() =>
          run(
            "alerts/email/test",
            {},
            data.live ? "Test email sent" : "Test logged (email isn't set up on this server yet)",
          )
        }
      >
        Send test
      </button>
      <button className="btn sm" disabled={busy} onClick={() => flip(false)}>
        Turn off
      </button>
    </span>
  );
}

interface TelegramStatus {
  enabled: boolean;
  linked: boolean;
  name?: string | null;
}

function TelegramConnect() {
  const [waiting, setWaiting] = useState(false);
  const { data } = useLive<TelegramStatus>("telegram", waiting ? 3000 : 0);
  const { busy, run } = useAction();
  const say = useSession((s) => s.say);
  useEffect(() => {
    if (!waiting || !data?.linked) return;
    setWaiting(false);
    say("Telegram connected");
  }, [waiting, data?.linked, say]);

  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => setWaiting(false), 15 * 60 * 1000);
    return () => clearTimeout(t);
  }, [waiting]);
  if (!data?.enabled) return null;
  if (data.linked)
    return (
      <span className="row tg-on">
        <span className="chip">
          <Send size={13} /> Telegram{data.name ? `: ${data.name}` : ""}
        </span>
        <button className="btn sm" disabled={busy} onClick={() => run("telegram/unlink", {}, "Telegram disconnected")}>
          Disconnect
        </button>
      </span>
    );
  const connect = async () => {
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    const out = await run<{ url: string }>("telegram/link", {});
    if (!out) return tab?.close();
    if (tab) tab.location.href = out.url;
    else window.location.href = out.url;
    setWaiting(true);
  };
  return (
    <button className="btn sm" disabled={busy} onClick={connect}>
      <Send size={14} /> {waiting ? "Press Start in Telegram..." : "Connect Telegram"}
    </button>
  );
}
