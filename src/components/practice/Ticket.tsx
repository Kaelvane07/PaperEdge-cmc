import { useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight, ChevronDown, NotebookPen, SlidersHorizontal } from "lucide-react";
import { money, NO_VALUE } from "../../lib/format";
import { useStore } from "../../lib/store";
import {
  inPortfolio,
  usePortfolios,
  nativePrice,
  priceText,
  shortDate,
  toneOf,
  useAction,
  useLive,
  useSession,
  type Chain,
  type OptionType,
  type Portfolio,
  type Product,
  type Quote,
  type Side,
} from "../../lib/api";
import { crossLiquidationPrice, liquidationPrice, mmr, optionFee } from "../../../server/math.mjs";
import { pctText, useFees } from "../../lib/fees";
import { FeePen } from "../FeePen";
import { defaultPct, levelPct, levelPrice, type Level, type LevelKind } from "../../lib/levels";
import { Modal } from "../ui";
import { ExitField } from "./ExitField";
import { Bone } from "../Skeleton";
import { Select } from "../pickers/Select";
import { SuggestInput } from "../pickers/SuggestInput";
import { START_TEXT } from "../../lib/practice";
import { SAMPLE } from "../../lib/sample";

type OrderType = "market" | "limit" | "stop";
const ORDER_TYPES: { value: OrderType; label: string; hint: string }[] = [
  { value: "market", label: "Market", hint: "Fill now at the best price" },
  { value: "limit", label: "Limit", hint: "Fill at your price or better" },
  { value: "stop", label: "Stop", hint: "Fill once the price reaches it" },
];
const MARGIN_MODES: { value: "isolated" | "cross"; label: string; hint: string }[] = [
  { value: "isolated", label: "Isolated", hint: "Only this trade's margin is at risk" },
  { value: "cross", label: "Cross", hint: "Your whole free balance backs it" },
];

const qtyText = (n: number) =>
  n > 0 && Number.isFinite(n)
    ? Number(n.toPrecision(6))
        .toFixed(8)
        .replace(/\.?0+$/, "")
    : "";
const EXPIRY_LABELS = ["1D", "3D", "1W", "2W", "1M", "3M"];

function strikeDistance(strike: number, price: number) {
  const diff = (strike / price - 1) * 100;
  return Math.abs(diff) < 1.3 ? "at price" : `${Math.abs(diff).toFixed(1)}% ${diff > 0 ? "above" : "below"}`;
}

export function Ticket({ quote, product, account }: { quote: Quote; product: Product; account: Portfolio | null }) {
  const { asset, price, fx, currency, open } = quote;
  const { handle, askJoin } = useSession();
  const { busy, run } = useAction();
  const strategies = useStore((s) => s.strategies);

  const [side, setSide] = useState<Side>("long");
  const [amount, setAmount] = useState("100");

  const [by, setBy] = useState<"usd" | "qty">("usd");
  const [qty, setQty] = useState("");
  const [withExits, setWithExits] = useState(false);
  const [leverage, setLeverage] = useState(Math.min(5, asset.maxLeverage));
  const [type, setType] = useState<OrderType>("market");
  const [trigger, setTrigger] = useState("");
  const [mode, setMode] = useState<"isolated" | "cross">("isolated");

  const [exits, setExits] = useState<Partial<Record<LevelKind, Level | null>>>({});
  const [strategy, setStrategy] = useState("");
  const [note, setNote] = useState("");
  const [more, setMore] = useState(false);
  const [journal, setJournal] = useState(false);
  const [optType, setOptType] = useState<OptionType>("call");
  const [expiry, setExpiry] = useState<number | null>(null);
  const [strike, setStrike] = useState<number | null>(null);
  const [chainOpen, setChainOpen] = useState(false);

  const spotFee = useFees("spot").fees;
  const perpFee = useFees("perp").fees;
  const optionFees = useFees("option").fees;
  const spot = product === "spot";
  const perp = product === "perp";
  const option = product === "option";
  const selling = spot && side === "short";

  useEffect(() => {
    setSide("long");
    setType("market");
    setTrigger("");
    setExits({});
    setBy("usd");
  }, [product]);

  const { data: chain, error: chainError } = useLive<Chain>(
    option ? `options?id=${encodeURIComponent(asset.id)}${expiry ? `&expiry=${expiry}` : ""}` : null,
    5000,
  );
  useEffect(() => {
    if (chain && (strike === null || !chain.rows.some((r) => r.strike === strike))) {
      setStrike(
        chain.rows.reduce((a, b) => (Math.abs(b.strike - chain.price) < Math.abs(a.strike - chain.price) ? b : a))
          .strike,
      );
    }
  }, [chain, strike]);

  const owned =
    account?.positions.filter((p) => p.kind === "spot" && p.asset === asset.id).reduce((sum, p) => sum + p.qty, 0) ?? 0;

  const marketFill = (side === "long" ? quote.ask : quote.bid) ?? price;
  const entry = type === "market" ? marketFill : Number(trigger) || price;
  const ownedValue = owned * entry * fx;
  const spotRate = spotFee.rate / 100;

  const usdPerCoin = entry * fx * (perp ? 1 / leverage : spot && !selling ? 1 + spotRate : 1);
  const amt = by === "qty" && !option ? (Number(qty) || 0) * usdPerCoin : Number(amount) || 0;
  const usdShown = by === "usd" || option ? amount : amt ? amt.toFixed(2) : "";
  const qtyShown = by === "qty" ? qty : qtyText(amt / usdPerCoin);

  const taker = type !== "limit" || (open && (side === "long" ? entry >= price : entry <= price));
  const entryPct = taker ? perpFee.taker : perpFee.maker;
  const feeShare = perp ? (leverage * entryPct) / 100 : 0;

  const reserveShare = perp ? (leverage * Math.max(perpFee.taker, perpFee.maker)) / 100 : 0;
  const available = account?.available ?? 0;
  const max = selling ? ownedValue : available / (1 + reserveShare);
  const tooMuch = !!account && amt > max * (selling ? 1.02 : 1) + 0.01;

  const row = chain?.rows.find((r) => r.strike === strike);
  const premium = row ? row[optType][side === "long" ? "ask" : "bid"] : 0;
  const optFee = chain && premium ? (optionFee(chain.price, premium, optionFees.rate / 100) as number) : 0;
  let contracts = 0;
  let optMargin = 0;
  if (chain && row && premium) {
    if (side === "long") {
      contracts = amt / ((premium + optFee) * chain.fx);
      optMargin = premium * contracts * chain.fx;
    } else {
      const collateral = optType === "put" ? row.strike : Math.max(row.strike, chain.price);
      contracts = amt / (collateral * chain.fx);
      optMargin = amt - optFee * contracts * chain.fx;
    }
  }
  const payoff = (move: number) => {
    if (!chain || !row) return 0;
    const end = chain.price * (1 + move / 100);
    const worth = Math.max(0, optType === "call" ? end - row.strike : row.strike - end);
    return Math.max(0, optMargin + (worth - premium) * (side === "long" ? 1 : -1) * contracts * chain.fx) - amt;
  };

  let liq: number | null = null;
  if (perp && amt > 0) {
    const position = { side, entry, qty: (amt * leverage) / (entry * fx), margin: amt, leverage, fx };
    if (mode === "isolated") liq = liquidationPrice(position);
    else if (account) {
      const others = account.positions
        .filter((p) => p.mode === "cross" && p.mark)
        .map((p) => ({ margin: p.basis, upnl: p.pnl, maintenance: p.qty * p.mark! * p.fx * mmr(p.leverage) }));
      liq = crossLiquidationPrice(position, account.cash - amt * (1 + feeShare), others);
    }
  }

  const exitLevel = (kind: LevelKind): Level | null =>
    exits[kind] === undefined ? { by: "pct", value: defaultPct(kind, perp ? leverage : 1) } : exits[kind]!;
  const tp = exitLevel("tp");
  const sl = exitLevel("sl");
  const hasExits = !option && !selling && withExits;
  const badExit =
    hasExits &&
    (
      [
        ["tp", tp],
        ["sl", sl],
      ] as const
    ).some(
      ([kind, level]) =>
        level && !(Number(levelPct(level, kind, side, entry)) > 0 && Number(levelPrice(level, kind, side, entry)) > 0),
    );
  const pickSide = (next: Side) => {
    setSide(next);

    setExits((e) => ({ tp: e.tp?.by === "price" ? undefined : e.tp, sl: e.sl?.by === "price" ? undefined : e.sl }));
  };
  const outcome = (kind: LevelKind) => (exit: number) => {
    const d = side === "long" ? 1 : -1;
    if (spot) {
      const qty = amt / (1 + spotRate) / (entry * fx);
      return qty * exit * fx * (1 - spotRate) - amt;
    }
    const qty = (amt * leverage) / (entry * fx);

    const exitRate = (kind === "tp" ? perpFee.maker : perpFee.taker) / 100;
    const result = qty * (exit - entry) * d * fx - amt * feeShare - qty * exit * fx * exitRate;
    return mode === "isolated" ? Math.max(-amt * (1 + feeShare), result) : result;
  };

  const { data: portfolios, current } = usePortfolios();
  const submit = async () => {
    if (!handle) return askJoin();
    const body = {
      asset: asset.id,
      kind: product,
      side,
      amount: amt,
      fees: spot ? spotFee : perp ? perpFee : optionFees,
      strategy,
      note,
      type: option ? "market" : type,
      price: !option && type !== "market" ? trigger : undefined,
      leverage,
      mode,
      tp: hasExits && tp ? levelPrice(tp, "tp", side, entry) : undefined,
      sl: hasExits && sl ? levelPrice(sl, "sl", side, entry) : undefined,
      opt: option && chain ? { type: optType, strike, expiry: chain.expiry } : undefined,
    };
    const result = await run<{ status: string }>("orders", inPortfolio(body), (r) =>
      r.status === "filled"
        ? "Order filled"
        : open
          ? "Order placed. It fills at your price."
          : "Queued. It fills when the market opens.",
    );
    if (result) {
      setNote("");
      setExits({});
      setWithExits(false);
    }
  };

  let action: string;
  if (!handle) action = `Start with ${START_TEXT} practice money`;
  else if (tooMuch) action = selling ? `You have ${money(ownedValue)} to sell` : "Not enough practice cash";
  else if (option) action = `${side === "long" ? "Buy" : "Sell"} ${optType}`;
  else if (spot) action = `${selling ? "Sell" : "Buy"} ${asset.symbol}`;
  else action = `${side === "long" ? "Long" : "Short"} ${asset.symbol} ${leverage}x`;
  const ready =
    amt >= 1 && !tooMuch && !badExit && (option ? !!row && !!premium : type === "market" || Number(trigger) > 0);
  const bullish = option ? (optType === "call") === (side === "long") : side === "long";

  const pickType = (t: OrderType) => {
    setType(t);
    if (t !== "market" && !trigger) setTrigger(String(Number(price.toPrecision(6))));
  };

  const choice = (on: boolean, up: boolean, title: string, hint: string, pick: () => void) => (
    <button
      className={`dir ${up ? "up" : "down"} ${on ? "on" : ""}`}
      data-guide={`side-${title.toLowerCase()}`}
      aria-pressed={on}
      aria-label={`${title}: ${hint}`}
      onClick={pick}
    >
      <span>
        {title}
        {up ? <ArrowUpRight size={18} /> : <ArrowDownRight size={18} />}
      </span>
      <small>{hint}</small>
    </button>
  );

  return (
    <div className="col ticket">
      {option ? (
        <div className="dirs">
          {choice(optType === "call", true, "Call", side === "long" ? "Price goes up" : "Price stays below", () =>
            setOptType("call"),
          )}
          {choice(optType === "put", false, "Put", side === "long" ? "Price goes down" : "Price stays above", () =>
            setOptType("put"),
          )}
        </div>
      ) : (
        <div className="dirs">
          {choice(side === "long", true, spot ? "Buy" : "Long", spot ? "Own it" : "Profit if it goes up", () =>
            pickSide("long"),
          )}
          {choice(side === "short", false, spot ? "Sell" : "Short", spot ? "Cash out" : "Profit if it goes down", () =>
            pickSide("short"),
          )}
        </div>
      )}

      {option &&
        !chain &&
        (chainError ? (
          <div className="small neg" role="alert">
            {chainError}
          </div>
        ) : (
          <>
            <Bone h={34} />
            <Bone h={54} />
            <Bone h={54} />
          </>
        ))}
      {option && chain && (
        <>
          <div className="small muted">
            {side === "long"
              ? `You win if the price goes ${optType === "call" ? "up" : "down"} far enough before it expires. The most you can lose is what you pay.`
              : `You collect the premium and win if the price doesn't go too far ${optType === "call" ? "up" : "down"}. You can lose all your collateral.`}
          </div>
          <div>
            <span className="label">Expires {shortDate(chain.expiry)}</span>
            <div className="seg fill">
              {chain.expiries.map((e, i) => (
                <button key={e} className={e === chain.expiry ? "on" : ""} onClick={() => setExpiry(e)}>
                  {EXPIRY_LABELS[i]}
                </button>
              ))}
            </div>
          </div>
          <label>
            <span className="label">Strike price</span>
            <Select
              label="Strike price"
              className="mono"
              value={String(strike ?? "")}
              onChange={(v) => setStrike(Number(v))}
              options={chain.rows.map((r) => ({
                value: String(r.strike),
                label: priceText(r.strike),
                hint: strikeDistance(r.strike, chain.price),
              }))}
            />
          </label>
        </>
      )}

      {!option && (
        <>
          <div className={`order-row ${perp ? "two" : ""}`}>
            <Select label="Order type" value={type} onChange={pickType} options={ORDER_TYPES} />
            {perp && <Select label="Margin mode" value={mode} onChange={setMode} options={MARGIN_MODES} />}
          </div>
          <label className={`field-box ${type === "market" ? "off" : ""}`}>
            <span>{type === "stop" ? "Trigger price" : "Price"}</span>
            {type === "market" ? (
              <b>Market</b>
            ) : (
              <input
                aria-label={`${type === "stop" ? "Trigger price" : "Price"} in ${currency}`}
                inputMode="decimal"
                autoComplete="off"
                value={trigger}
                onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setTrigger(e.target.value)}
              />
            )}
            <em>{currency}</em>
          </label>
        </>
      )}

      {perp && (
        <label>
          <span className="row between label">
            <span>Leverage</span>
            <b className={`mono ${leverage > 10 ? "warn-text" : ""}`}>{leverage}x</b>
          </span>
          <input
            className="range"
            type="range"
            min={1}
            max={asset.maxLeverage}
            value={leverage}
            onChange={(e) => setLeverage(Number(e.target.value))}
          />
          {leverage > 10 && (
            <span className="tiny warn-text">
              At {leverage}x, a move of about{" "}
              {Math.max(0.1, 100 / leverage - (mmr(leverage) as number) * 100).toFixed(1)}% against you wipes this trade
              out.
            </span>
          )}
        </label>
      )}

      <div className="col amounts">
        {!option && (
          <label className="field-box">
            <span>{selling ? "Sell" : perp ? "Size" : "Amount"}</span>
            <input
              aria-label={`${selling ? "Sell" : perp ? "Size" : "Amount"} in ${asset.symbol}`}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              value={qtyShown}
              onChange={(e) => {
                if (!/^\d*\.?\d{0,8}$/.test(e.target.value)) return;
                setQty(e.target.value);
                setBy("qty");
              }}
            />
            <em>{asset.symbol}</em>
          </label>
        )}
        <label className="field-box">
          <span>
            {option ? (side === "long" ? "Pay" : "Collateral") : perp ? "Margin" : selling ? "You receive" : "Total"}
          </span>
          <input
            aria-label={`${option ? (side === "long" ? "Pay" : "Collateral") : perp ? "Margin" : selling ? "You receive" : "Total"} in ${currency}`}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={usdShown}
            onChange={(e) => {
              if (!/^\d*\.?\d{0,2}$/.test(e.target.value)) return;
              setAmount(e.target.value);
              setBy("usd");
            }}
          />
          <em>USD</em>
        </label>
        {account && (
          <span className="tiny dim row between">
            <span>{selling ? "You hold" : "Available"}</span>
            <span className="mono">
              {selling ? `${qtyText(owned) || "0"} ${asset.symbol} · ${money(ownedValue)}` : money(available)}
            </span>
          </span>
        )}
      </div>

      {!option && !selling && (
        <label className="check tpsl">
          <input type="checkbox" checked={withExits} onChange={(e) => setWithExits(e.target.checked)} />
          <span>Take profit / Stop loss</span>
        </label>
      )}
      {hasExits && (
        <div className="exits">
          <ExitField
            kind="tp"
            side={side}
            base={entry}
            currency={currency}
            level={tp}
            fallback={defaultPct("tp", perp ? leverage : 1)}
            outcome={outcome("tp")}
            onChange={(v) => setExits({ ...exits, tp: v })}
          />
          <ExitField
            kind="sl"
            side={side}
            base={entry}
            currency={currency}
            level={sl}
            fallback={defaultPct("sl", perp ? leverage : 1)}
            outcome={outcome("sl")}
            onChange={(v) => setExits({ ...exits, sl: v })}
            warning={
              sl && liq && (Number(levelPrice(sl, "sl", side, entry)) - liq) * (side === "long" ? 1 : -1) <= 0
                ? "You'd be liquidated before this stop."
                : undefined
            }
          />
        </div>
      )}

      {option && (
        <>
          <button className="more" aria-expanded={more} onClick={() => setMore(!more)}>
            <SlidersHorizontal size={15} />
            <span>
              Order settings
              <small>Buy or sell, option chain</small>
            </span>
            <ChevronDown size={16} className={more ? "flip" : ""} />
          </button>
          {more && (
            <div className="col more-body">
              <span className="label">You</span>
              <div className="seg fill">
                <button className={side === "long" ? "on" : ""} onClick={() => setSide("long")}>
                  Buy option
                </button>
                <button className={side === "short" ? "on" : ""} onClick={() => setSide("short")}>
                  Sell (write) option
                </button>
              </div>
              <button className="btn sm" disabled={!chain} onClick={() => setChainOpen(true)}>
                View option chain
              </button>
            </div>
          )}
        </>
      )}

      {!selling && (
        <>
          <button className="more journal-toggle" aria-expanded={journal} onClick={() => setJournal(!journal)}>
            <NotebookPen size={15} />
            <span>
              Journal this trade
              <small>
                {!journal && (strategy || note)
                  ? [strategy, note].filter(Boolean).join(" · ")
                  : "Strategy and reason, optional"}
              </small>
            </span>
            <ChevronDown size={16} className={journal ? "flip" : ""} />
          </button>
          {journal && (
            <div className="col more-body">
              <div>
                <span className="label">Strategy you're testing</span>
                <SuggestInput
                  label="Strategy you're testing"
                  maxLength={60}
                  placeholder="e.g. Breakout retest"
                  value={strategy}
                  onChange={setStrategy}
                  suggestions={[...new Set(strategies.map((s) => s.name))].map((name) => ({
                    value: name,
                    label: name,
                  }))}
                />
              </div>
              <label>
                <span className="label">Why this trade?</span>
                <input
                  className="input"
                  maxLength={300}
                  placeholder="Optional note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <span className="tiny dim">Results per strategy show up in Portfolio, Strategy results.</span>
            </div>
          )}
        </>
      )}

      <dl className="summary">
        {perp && (
          <>
            <div>
              <dt>Position size</dt>
              <dd>{money(amt * leverage)}</dd>
            </div>
            <div>
              <dt>If price moves 1%</dt>
              <dd>±{money(amt * leverage * 0.01)}</dd>
            </div>
            <div>
              <dt>Liquidation near</dt>
              <dd className="warn-text">{liq ? nativePrice(liq, currency) : NO_VALUE}</dd>
            </div>
            <div>
              <dt>
                {taker ? "Taker" : "Maker"} fee ({pctText(entryPct)})<FeePen product="perp" />
              </dt>
              <dd>{money(amt * feeShare)}</dd>
            </div>
          </>
        )}
        {spot && (
          <>
            <div>
              <dt>{selling ? "You sell" : "You get"}</dt>
              <dd>
                {priceText(amt / (selling ? 1 : 1 + spotRate) / (entry * fx))} {asset.symbol}
              </dd>
            </div>
            <div>
              <dt>
                Fee ({pctText(spotFee.rate)})<FeePen product="spot" />
              </dt>
              <dd>{money(selling ? amt * spotRate : amt - amt / (1 + spotRate))}</dd>
            </div>
          </>
        )}
        {option && chain && row && (
          <>
            <div>
              <dt>Breakeven at expiry</dt>
              <dd>{nativePrice(optType === "call" ? row.strike + premium : row.strike - premium, currency)}</dd>
            </div>
            <div>
              <dt>Most you can lose</dt>
              <dd>{money(amt)}</dd>
            </div>
            <div>
              <dt>Price per option</dt>
              <dd>{nativePrice(premium, currency)}</dd>
            </div>
            <div>
              <dt>
                Fee ({pctText(optionFees.rate)})<FeePen product="option" />
              </dt>
              <dd>{money(optFee * contracts * chain.fx)}</dd>
            </div>
            <div className="scenarios">
              {[-10, -5, 0, 5, 10].map((m) => {
                const result = payoff(m);
                return (
                  <span key={m}>
                    <small>
                      {m > 0 ? "+" : ""}
                      {m}%
                    </small>
                    <b className={toneOf(result)}>
                      {result > 0 ? "+" : result < 0 ? "-" : ""}$
                      {Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 0 }).format(
                        Math.abs(result),
                      )}
                    </b>
                  </span>
                );
              })}
            </div>
          </>
        )}
      </dl>

      <button
        className={`btn submit ${handle ? (bullish ? "up" : "down") : "primary"}`}
        data-guide="place-order"
        disabled={busy || (!!handle && !ready)}
        onClick={submit}
      >
        {busy ? "Placing..." : action}
      </button>
      {handle && portfolios && portfolios.length > 1 && (
        <div className="tiny dim center">
          Trading in <b>{current?.name}</b>. Switch on the Portfolio page.
        </div>
      )}
      <div className="tiny dim center">
        {SAMPLE
          ? "Demo: fills at the recorded CoinMarketCap price, saved in this browser."
          : open
            ? "Practice money only. Live market prices."
            : "Market closed. Your order waits for the open."}
        {option && " Option premiums are simulated from recent volatility."}
      </div>

      {chain && (
        <Modal
          open={chainOpen}
          onClose={() => setChainOpen(false)}
          title={`${asset.symbol} options, ${shortDate(chain.expiry)}`}
          width={680}
        >
          <div className="table-wrap">
            <table className="table chain">
              <thead>
                <tr>
                  <th>Call bid</th>
                  <th>Call ask</th>
                  <th>Strike</th>
                  <th>Put bid</th>
                  <th>Put ask</th>
                </tr>
              </thead>
              <tbody>
                {chain.rows.map((r) => {
                  const cell = (t: OptionType, k: "bid" | "ask") => (
                    <td>
                      <button
                        onClick={() => {
                          setOptType(t);
                          setSide(k === "ask" ? "long" : "short");
                          setStrike(r.strike);
                          setChainOpen(false);
                        }}
                      >
                        {priceText(r[t][k])}
                      </button>
                    </td>
                  );
                  return (
                    <tr key={r.strike} className={r.strike === strike ? "sel" : ""}>
                      {cell("call", "bid")}
                      {cell("call", "ask")}
                      <td className="bold">{priceText(r.strike)}</td>
                      {cell("put", "bid")}
                      {cell("put", "ask")}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="tiny dim">
            Tap an ask to buy, a bid to sell. Implied volatility {(chain.iv * 100).toFixed(0)}%, taken from recent daily
            moves.
          </div>
        </Modal>
      )}
    </div>
  );
}
