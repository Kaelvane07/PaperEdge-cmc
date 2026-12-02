import { useState } from "react";
import { Link } from "react-router-dom";
import { money } from "../../lib/format";
import {
  inPortfolio,
  assetPath,
  dateTime,
  nativePrice,
  priceText,
  shortDate,
  signed,
  toneOf,
  useAction,
  type Order,
  type PaperTrade,
  type Position,
} from "../../lib/api";
import { defaultPct, levelPct, levelPrice, type Level, type LevelKind } from "../../lib/levels";
import { ratesOf } from "../../lib/fees";
import { Modal, SymbolDot } from "../ui";
import { ExitField } from "./ExitField";

const REASON: Record<string, string> = {
  closed: "Closed",
  sold: "Sold",
  market: "Sold",
  target: "Take profit",
  stop: "Stopped",
  liquidated: "Liquidated",
  expired: "Expired",
  limit: "Limit sell",
};

function What({ item, sub }: { item: Position | Order | PaperTrade; sub?: string }) {
  let tag: string;
  if (item.kind === "spot") tag = "Spot";
  else if (item.kind === "perp") tag = `${item.side} ${item.leverage}x`;
  else tag = `${item.side === "short" ? "Sold " : ""}${item.opt?.type}`;

  const detail = [item.strategy, sub].filter(Boolean).join(" · ");
  return (
    <Link to={assetPath(item.asset, item.kind)} className="row what">
      <SymbolDot asset={item.asset} symbol={item.symbol} />
      <span className="what-text">
        <span className="what-title">
          <b>{item.symbol}</b>
          <span className={`side-pill ${item.kind === "spot" ? "plain" : item.side}`}>{tag}</span>
        </span>
        {detail && (
          <span className="tiny dim" title={detail}>
            {detail}
          </span>
        )}
      </span>
    </Link>
  );
}

const Figure = ({ label, value, tone = "" }: { label: string; value: string; tone?: string }) => (
  <div>
    <small>{label}</small>
    <span className={tone}>{value}</span>
  </div>
);

export function PositionList({ items }: { items: Position[] }) {
  const { busy, run } = useAction();
  const [editing, setEditing] = useState<Position | null>(null);
  const [closing, setClosing] = useState<Position | null>(null);
  if (!items.length) return <div className="empty">No open positions yet.</div>;
  return (
    <div className="holdings">
      {items.map((p) => {
        const cur = p.feed.currency;
        const exits = p.tp || p.sl ? `${priceText(p.tp)} / ${priceText(p.sl)}` : "Not set";
        return (
          <div className="holding" key={p.id}>
            <What item={p} sub={p.mode === "cross" ? "Cross margin" : !p.marketOpen ? "Market closed" : undefined} />
            <div className={`result mono ${toneOf(p.pnl)}`}>
              <b>{money(p.pnl, "USD", { sign: true })}</b>
              <small>{signed(p.pnlPct)}</small>
            </div>
            <div className="figures">
              <Figure
                label={
                  p.kind === "spot"
                    ? "Cost"
                    : p.kind === "option"
                      ? p.side === "long"
                        ? "Paid"
                        : "Collateral"
                      : "Margin"
                }
                value={money(p.basis)}
              />
              <Figure label="Entry" value={nativePrice(p.entry, cur)} />
              <Figure label={p.opt ? "Premium now" : "Now"} value={nativePrice(p.mark, cur)} />
              {p.kind === "spot" && <Figure label="Amount" value={priceText(p.qty)} />}
              {p.opt && <Figure label="Strike" value={nativePrice(p.opt.strike, cur)} />}
              {p.kind === "perp" && <Figure label="Liquidation" value={nativePrice(p.liq, cur)} tone="warn-text" />}
              {p.opt ? (
                <Figure label="Expires" value={shortDate(p.opt.expiry)} />
              ) : (
                <Figure label="TP / SL" value={exits} />
              )}
            </div>
            <div className="holding-actions">
              {!p.opt && (
                <button className="btn sm ghost" onClick={() => setEditing(p)}>
                  TP / SL
                </button>
              )}
              <button className="btn sm" data-guide="position-close" onClick={() => setClosing(p)}>
                {p.kind === "spot" ? "Sell" : "Close"}
              </button>
            </div>
          </div>
        );
      })}

      {editing && <LevelsModal position={editing} onClose={() => setEditing(null)} />}
      <Modal open={!!closing} onClose={() => setClosing(null)} title={`Close ${closing?.symbol ?? ""}`} width={420}>
        {closing && (
          <>
            <div className="small muted">How much do you want to close at the market price?</div>
            <div className="dirs four">
              {[25, 50, 75, 100].map((n) => (
                <button
                  key={n}
                  className={`btn ${n === 100 ? "primary" : ""}`}
                  data-guide={n === 100 ? "close-all" : undefined}
                  disabled={busy}
                  onClick={async () => {
                    if (
                      await run(
                        `positions/${closing.id}/close`,
                        inPortfolio({ fraction: n / 100 }),
                        n === 100 ? "Position closed" : `Closed ${n}%`,
                      )
                    )
                      setClosing(null);
                  }}
                >
                  {n}%
                </button>
              ))}
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}

function LevelsModal({ position: p, onClose }: { position: Position; onClose: () => void }) {
  const { busy, run } = useAction();
  const base = p.mark ?? p.entry;
  const saved = (value: number | null, kind: "tp" | "sl"): Level =>
    value ? { by: "price", value: String(value) } : { by: "pct", value: defaultPct(kind, p.leverage) };
  const [tp, setTp] = useState<Level | null>(() => saved(p.tp, "tp"));
  const [sl, setSl] = useState<Level | null>(() => saved(p.sl, "sl"));
  const rates = ratesOf(p);
  const outcome = (kind: LevelKind) => (price: number) => {
    const worth = p.qty * price * p.fx;
    if (p.kind === "spot") return worth * (1 - rates.rate) - p.cost;
    const raw = (price - p.entry) * p.qty * p.fx * (p.side === "long" ? 1 : -1) + (p.funding ?? 0);
    return p.basis + raw - worth * (kind === "tp" ? rates.maker : rates.taker) - p.cost;
  };
  const invalid = (level: Level | null, kind: "tp" | "sl") =>
    !!level && !(Number(levelPct(level, kind, p.side, base)) > 0);
  const values = { tp: tp ? levelPrice(tp, "tp", p.side, base) : "", sl: sl ? levelPrice(sl, "sl", p.side, base) : "" };
  return (
    <Modal open onClose={onClose} title={`${p.symbol} exits`} width={420}>
      <div className="exit-now">
        <span>Price now</span>
        <b className="mono">{nativePrice(base, p.feed.currency)}</b>
      </div>
      <div className="exits">
        <ExitField
          kind="tp"
          side={p.side}
          base={base}
          currency={p.feed.currency}
          level={tp}
          fallback={defaultPct("tp", p.leverage)}
          outcome={outcome("tp")}
          onChange={setTp}
        />
        <ExitField
          kind="sl"
          side={p.side}
          base={base}
          currency={p.feed.currency}
          level={sl}
          fallback={defaultPct("sl", p.leverage)}
          outcome={outcome("sl")}
          onChange={setSl}
        />
      </div>
      <button
        className="btn primary"
        disabled={busy || invalid(tp, "tp") || invalid(sl, "sl")}
        onClick={async () => {
          if (await run(`positions/${p.id}/edit`, inPortfolio(values), "Exits saved")) onClose();
        }}
      >
        Save exits
      </button>
    </Modal>
  );
}

export function OrderList({ items }: { items: Order[] }) {
  const { busy, run } = useAction();
  if (!items.length) return <div className="empty">No waiting orders.</div>;
  return (
    <div className="holdings">
      {items.map((o) => (
        <div className="holding" key={o.id}>
          <What item={o} sub={dateTime(o.created)} />
          <div className="figures">
            <Figure
              label="Order"
              value={
                o.type === "market"
                  ? "At next open"
                  : `${o.type === "limit" ? "Limit" : "Stop"}${o.sellOf ? " sell" : ""}`
              }
            />
            <Figure label="Price" value={o.price ? nativePrice(o.price, o.feed.currency) : "Market"} />
            <Figure label="Amount" value={money(o.amount)} />
          </div>
          <div className="holding-actions">
            <button
              className="btn sm"
              disabled={busy}
              onClick={() => run(`orders/${o.id}/cancel`, inPortfolio({}), "Order cancelled")}
            >
              Cancel
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

export function TradeList({ items }: { items: PaperTrade[] }) {
  if (!items.length) return <div className="empty">Closed trades show up here.</div>;
  return (
    <div className="holdings">
      {items.map((t) => (
        <div className="holding" key={t.id}>
          <What item={t} sub={t.note || dateTime(t.created)} />
          <div className={`result mono ${toneOf(t.pnl)}`}>
            <b>{money(t.pnl, "USD", { sign: true })}</b>
            <small>{signed((t.pnl / t.cost) * 100)}</small>
          </div>
          <div className="figures">
            <Figure label="Result" value={REASON[t.reason] ?? t.reason} />
            <Figure label="Entry" value={nativePrice(t.entry, t.currency)} />
            <Figure label="Exit" value={nativePrice(t.exit, t.currency)} />
          </div>
        </div>
      ))}
    </div>
  );
}
