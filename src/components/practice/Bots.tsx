import { useState } from "react";
import { Link } from "react-router-dom";
import { Bot as BotIcon, Pause, Play, Trash2 } from "lucide-react";
import { money, NO_VALUE } from "../../lib/format";
import { assetPath, priceText, timeAgo, toneOf, useAction, useLive, type Bot } from "../../lib/api";
import { describeStrategy } from "../../lib/lab";
import { Modal, SymbolDot } from "../ui";
import { LoadError, RowsSkeleton } from "../Skeleton";

const LOG_LABEL: Record<string, string> = {
  start: "Started",
  open: "Opened",
  close: "Closed",
  skip: "Skipped",
  pause: "Paused",
  resume: "Resumed",
  example: "Example",
};

function BotCard({ bot, onDelete }: { bot: Bot; onDelete: () => void }) {
  const { busy, run } = useAction();
  const [all, setAll] = useState(false);
  const rules = describeStrategy(bot.strategy).filter((r) => !r.startsWith("Risk"));
  const winRate = bot.stats.trades ? Math.round((bot.stats.wins / bot.stats.trades) * 100) : null;
  const log = all ? bot.log : bot.log.slice(0, 4);
  const p = bot.position;
  return (
    <div className="card col bot-card" data-guide="bot-card">
      <div className="row between wrap">
        <Link to={assetPath(bot.asset.id, bot.product)} className="row bot-head">
          <SymbolDot asset={bot.asset.id} symbol={bot.asset.symbol} size={32} />
          <span className="col">
            <b>{bot.name}</b>
            <span className="tiny dim">
              {bot.asset.symbol} {bot.product === "perp" ? "perp" : "spot"} · {bot.tf} candles ·{" "}
              {bot.strategy.side === "long" ? "long" : "short"} · {money(bot.amount)} a trade
              {bot.product === "perp" && bot.strategy.leverage > 1 ? ` · ${bot.strategy.leverage}x` : ""}
            </span>
          </span>
        </Link>
        <div className="row">
          <span className={`chip ${bot.active ? "good" : ""}`}>{bot.active ? "Running" : "Paused"}</span>
          <button
            type="button"
            className="btn sm"
            disabled={busy}
            onClick={() => run(`bots/${bot.id}`, { active: !bot.active }, bot.active ? "Bot paused" : "Bot resumed")}
          >
            {bot.active ? <Pause size={14} /> : <Play size={14} />} {bot.active ? "Pause" : "Resume"}
          </button>
          <button type="button" className="btn sm icon" aria-label={`Delete ${bot.name}`} onClick={onDelete}>
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      <div className="bot-stats">
        <div>
          <small>Trades</small>
          <b className="mono">{bot.stats.trades}</b>
        </div>
        <div>
          <small>Win rate</small>
          <b className="mono">{winRate === null ? NO_VALUE : `${winRate}%`}</b>
        </div>
        <div>
          <small>Bot profit</small>
          <b className={`mono ${toneOf(bot.stats.pnl)}`}>
            {bot.stats.trades ? money(bot.stats.pnl, "USD", { sign: true }) : NO_VALUE}
          </b>
        </div>
        <div>
          <small>Now</small>
          <b>{p ? `In a ${p.side}` : "Waiting for a signal"}</b>
        </div>
      </div>

      {p && (
        <div className="bot-position small">
          <span>
            Entry <b className="mono">{priceText(p.entry)}</b>
          </span>
          <span>
            Stop <b className="mono neg">{p.sl ? priceText(p.sl) : "Not set"}</b>
          </span>
          <span>
            Target <b className="mono pos">{p.tp ? priceText(p.tp) : "Exit rule"}</b>
          </span>
          <span className="dim">opened {timeAgo(p.opened)}</span>
        </div>
      )}

      <ul className="bot-rules small muted">
        {rules.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>

      {bot.log.length > 0 && (
        <div className="bot-log">
          {log.map((l, i) => (
            <div key={`${l.at}-${i}`} className={`bot-log-row ${l.kind}`}>
              <span className={`chip ${l.kind === "example" ? "" : l.kind === "skip" ? "warn" : ""}`}>
                {LOG_LABEL[l.kind] ?? l.kind}
              </span>
              <span className="grow">
                {l.text}
                {l.price ? <span className="mono dim"> at {priceText(l.price)}</span> : null}
              </span>
              {typeof l.pnl === "number" && (
                <span className={`mono ${toneOf(l.pnl)}`}>{money(l.pnl, "USD", { sign: true })}</span>
              )}
              <span className="tiny dim">
                {l.kind === "example"
                  ? new Date(l.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })
                  : timeAgo(l.at)}
              </span>
            </div>
          ))}
          {bot.log.length > 4 && (
            <button type="button" className="btn ghost sm" onClick={() => setAll(!all)}>
              {all ? "Show less" : `Show all ${bot.log.length}`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function BotList({ portfolio }: { portfolio?: string }) {
  const { data, error } = useLive<Bot[]>("bots", 15000);
  const { busy, run } = useAction();
  const [deleting, setDeleting] = useState<Bot | null>(null);
  if (!data) return error ? <LoadError error={error} /> : <RowsSkeleton rows={2} size={32} />;
  const list = portfolio ? data.filter((b) => b.portfolio === portfolio) : data;
  return (
    <div className="col bot-list">
      {!list.length ? (
        <div className="empty col bot-empty">
          <BotIcon size={28} />
          <p className="small muted">
            Bots trade a tested strategy for you with practice money. They open when the entry rules fire on a closed
            candle and close on the exit rules, stop or target. Set one up by asking the AI on the Test page, for
            example "run the 50-day trend on BTC as a bot".
          </p>
          <Link className="btn primary" to="/backtest">
            Set up a bot
          </Link>
        </div>
      ) : (
        list.map((b) => <BotCard key={b.id} bot={b} onDelete={() => setDeleting(b)} />)
      )}
      <p className="tiny dim">
        Bots trade practice money only and check after every candle closes, even with this tab closed. A strategy that
        worked in a backtest can stop working.
      </p>
      <Modal open={!!deleting} onClose={() => setDeleting(null)} title="Delete this bot?" width={400}>
        {deleting && (
          <div className="col">
            <span className="small muted">
              {deleting.name} stops trading.{" "}
              {deleting.position ? "Its open position stays in your portfolio for you to manage." : ""}
            </span>
            <button
              className="btn danger"
              disabled={busy}
              onClick={async () => {
                if (await run(`bots/${deleting.id}/delete`, {}, "Bot deleted")) setDeleting(null);
              }}
            >
              Delete bot
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}
