import { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, CandlestickChart, ChartLine as LineIcon, PenLine } from "lucide-react";
import {
  assetPath,
  bigUsd,
  nativePrice,
  priceText,
  signed,
  toneOf,
  useLive,
  usePortfolio,
  useSession,
  type Bar,
  type Post,
  type Product,
  type Quote,
} from "../../lib/api";
import { SymbolDot } from "../../components/ui";
import { PriceChart, type ChartLine } from "../../components/practice/PriceChart";
import { OrderList, PositionList } from "../../components/practice/Holdings";
import { AccountButton, SearchBox } from "../../components/practice/shared";
import { Ticket } from "../../components/practice/Ticket";
import { PostCard } from "../../components/practice/PostCard";
import { PerpInsights, RwaInsights } from "../../components/practice/CmcInsights";
import { ChartSkeleton, LoadError, MarketSkeleton, TicketSkeleton } from "../../components/Skeleton";

const PRODUCTS: Record<Product, [string, string]> = {
  spot: ["Spot", "Buy and own"],
  perp: ["Perp", "Leverage"],
  option: ["Options", "Calls and puts"],
};
const FRAMES = ["1m", "5m", "15m", "1h", "4h", "1d", "1w"];

export default function TradeMarket() {
  const { id = "" } = useParams();

  return <Screen key={id} id={id} />;
}

function Screen({ id }: { id: string }) {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const asked = (params.get("product") ?? "spot") as Product;
  const { data: quote, error } = useLive<Quote>(`quote?id=${encodeURIComponent(id)}&product=${asked}`, 3000);

  const [last, setLast] = useState<Quote | null>(null);
  if (quote && quote !== last) setLast(quote);
  const q = quote ?? last;
  const product = quote?.product ?? asked;

  const [tf, setTf] = useState("1h");
  const [ema, setEma] = useState(false);
  const [chartKind, setChartKind] = useState<"candles" | "line">(() => {
    try {
      return localStorage.getItem("pe:chart-kind") === "line" ? "line" : "candles";
    } catch {
      return "candles";
    }
  });
  const pickKind = (k: "candles" | "line") => {
    setChartKind(k);
    try {
      localStorage.setItem("pe:chart-kind", k);
    } catch {}
  };
  const feedPath = `id=${encodeURIComponent(id)}&product=${product}`;
  const candles = useLive<Bar[]>(quote ? `candles?${feedPath}&tf=${tf}` : null, 5000);
  const { data: account } = usePortfolio();
  const social = useSession((s) => s.config?.social);
  const { data: posts } = useLive<Post[]>(social ? `posts?asset=${encodeURIComponent(id)}` : null, 20000);

  const mine = account?.positions.filter((p) => p.asset === id) ?? [];
  const orders = account?.orders.filter((o) => o.asset === id) ?? [];
  const lines = useMemo(() => {
    const out: ChartLine[] = [];
    for (const p of account?.positions ?? []) {
      if (p.asset !== id || p.kind !== product) continue;
      if (p.opt) {
        out.push({ price: p.opt.strike, label: `${p.opt.type} strike`, color: "#a0a0ab" });
        continue;
      }
      out.push({ price: p.entry, label: "Entry", color: "#f4f4f6" });
      if (p.tp) out.push({ price: p.tp, label: "TP", color: "#5dd4a8" });
      if (p.sl) out.push({ price: p.sl, label: "SL", color: "#ff6b6b" });
      if (p.liq) out.push({ price: p.liq, label: "Liquidation", color: "#f5c842" });
    }
    for (const o of account?.orders ?? [])
      if (o.asset === id && o.kind === product && o.price)
        out.push({ price: o.price, label: o.type, color: "#a0a0ab" });
    return out;
  }, [account, id, product]);

  if (!q)
    return (
      <>
        <Link to="/markets" className="btn ghost sm">
          <ArrowLeft size={14} /> Markets
        </Link>
        {error ? <LoadError error={error} /> : <MarketSkeleton />}
      </>
    );
  const { asset } = q;

  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="row between wrap">
        <Link to="/markets" className="btn ghost sm">
          <ArrowLeft size={14} /> Markets
        </Link>
        <div className="row wrap">
          <AccountButton equity={account?.equity} />
        </div>
      </div>
      <div className="market-head">
        <div className="row grow">
          <SymbolDot asset={asset.id} symbol={asset.symbol} size={42} />
          <div className="market-name">
            <h1 className="page-title">{asset.symbol}</h1>
            <small>
              {asset.rwa
                ? `Tracks ${asset.rwa.tracks} · tokenized${asset.rwa.issuer ? ` by ${asset.rwa.issuer}` : ""}, trades 24/7`
                : asset.name}
            </small>
          </div>
        </div>
        <div className="head-price">
          <b className="mono">{nativePrice(q.price, q.currency)}</b>
          <span className={`mono ${toneOf(q.change)}`}>{signed(q.change)}</span>
          {!q.open && <span className="chip warn">Market closed</span>}
          {q.live && (
            <span className="chip live" title="Price from CoinMarketCap's WebSocket stream, updated every few seconds">
              <i className="live-dot" /> Live
            </span>
          )}
        </div>
      </div>
      {error && (
        <div className="small neg" role="alert">
          {error}
        </div>
      )}

      <div className="trade-grid">
        <div className="card flush chart-card">
          <div className="chart-bar">
            <div className="seg scroll">
              {FRAMES.map((f) => (
                <button key={f} className={tf === f ? "on" : ""} onClick={() => setTf(f)}>
                  {f}
                </button>
              ))}
            </div>
            <div className="row">
              <div className="seg chart-kind" role="group" aria-label="Chart type">
                <button
                  className={chartKind === "candles" ? "on" : ""}
                  aria-pressed={chartKind === "candles"}
                  title="Candles: green when price closed higher, red when lower"
                  onClick={() => pickKind("candles")}
                >
                  <CandlestickChart size={14} /> Candles
                </button>
                <button
                  className={chartKind === "line" ? "on" : ""}
                  aria-pressed={chartKind === "line"}
                  title="Line: closing prices only"
                  onClick={() => pickKind("line")}
                >
                  <LineIcon size={14} /> Line
                </button>
              </div>
              <button className={`chip ${ema ? "on" : ""}`} onClick={() => setEma(!ema)}>
                EMA 20/50
              </button>
            </div>
          </div>
          {candles.data?.length ? (
            <PriceChart key={`${tf}${product}`} bars={candles.data} lines={lines} ema={ema} kind={chartKind} />
          ) : candles.error ? (
            <div className="chart-wait">
              <LoadError error={candles.error} />
            </div>
          ) : candles.data ? (
            <div className="chart-wait">
              <div className="empty">No candles for this timeframe</div>
            </div>
          ) : (
            <ChartSkeleton />
          )}
          <div className="market-facts">
            <div>
              <small>24h high</small>
              <span>{priceText(q.high)}</span>
            </div>
            <div>
              <small>24h low</small>
              <span>{priceText(q.low)}</span>
            </div>
            <div>
              <small>Volume</small>
              <span>{bigUsd(q.volume)}</span>
            </div>
            {q.funding && product === "perp" ? (
              <div
                title={
                  q.funding.simulated
                    ? "Simulated: a fixed 0.01% every 8 hours, longs pay shorts. Real exchanges vary."
                    : "Open-interest weighted funding across perpetual markets, from CoinMarketCap. Charged every 8 hours."
                }
              >
                <small>{q.funding.simulated ? "Funding (simulated)" : "Funding rate"}</small>
                <span>{(q.funding.rate * 100).toFixed(4)}%</span>
              </div>
            ) : (
              <div>
                <small>Market cap</small>
                <span>{bigUsd(asset.cap)}</span>
              </div>
            )}
          </div>
        </div>

        <div className="card ticket-card">
          <div className="products">
            {asset.products.map((p) => (
              <button
                key={p}
                data-product={p}
                data-guide={`product-${p}`}
                className={product === p ? "on" : ""}
                aria-pressed={product === p}
                onClick={() => setParams({ product: p }, { replace: true })}
              >
                <b>{PRODUCTS[p][0]}</b>
                <small>{PRODUCTS[p][1]}</small>
              </button>
            ))}
          </div>
          {quote ? (
            <Ticket quote={quote} product={product} account={account} />
          ) : error ? (
            <LoadError error={error} />
          ) : (
            <TicketSkeleton />
          )}
        </div>

        <div className="col trade-below">
          {product === "perp" && <PerpInsights q={q} />}
          <RwaInsights q={q} />
          {mine.length > 0 && (
            <div className="card">
              <div className="card-title">Your {asset.symbol} positions</div>
              <PositionList items={mine} />
            </div>
          )}
          {orders.length > 0 && (
            <div className="card">
              <div className="card-title">Waiting orders</div>
              <OrderList items={orders} />
            </div>
          )}
          {social && (
            <div className="row between wrap">
              <b>{asset.symbol} theses</b>
              <Link className="btn sm" to={`/feed?asset=${encodeURIComponent(id)}`}>
                <PenLine size={14} /> Post your thesis
              </Link>
            </div>
          )}
          {posts?.slice(0, 3).map((p) => (
            <PostCard key={p.id} post={p} />
          ))}
          <SearchBox placeholder="Switch to another market" onPick={(f) => nav(assetPath(f.id))} />
        </div>
      </div>
    </div>
  );
}
