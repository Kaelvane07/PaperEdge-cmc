import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  assetPath,
  bigUsd,
  nativePrice,
  signed,
  toneOf,
  useLive,
  usePortfolio,
  type MarketRow,
  type Overview,
} from "../../lib/api";
import { PageHead, SymbolDot } from "../../components/ui";
import { Bone, LoadError, StatsSkeleton } from "../../components/Skeleton";
import { AccountButton, SearchBox } from "../../components/practice/shared";
import { ConvertButton, MarketTrends, Sectors } from "../../components/practice/MarketResearch";

const KINDS = {
  crypto: "Crypto",
  rwa: "RWA",
  sectors: "Sectors",
};
const RWA_TYPE = { stock: "Stock", etf: "ETF", gold: "Gold" };
type Kind = keyof typeof KINDS;

function MarketHead({ caps }: { caps: boolean }) {
  return (
    <thead>
      <tr>
        <th>Market</th>
        <th className="r">Price</th>
        <th className="r">24h</th>
        {caps && (
          <>
            <th className="r hide-mobile">Market cap</th>
            <th className="r hide-mobile">Volume</th>
          </>
        )}
        <th className="hide-mobile" />
      </tr>
    </thead>
  );
}

function MarketTableSkeleton({ caps, rwa, rows = 12 }: { caps: boolean; rwa: boolean; rows?: number }) {
  const right = { marginLeft: "auto" };
  return (
    <table className="table market-table" role="status" aria-busy="true" aria-label="Loading">
      <MarketHead caps={caps} />
      <tbody>
        {Array.from({ length: rows }, (_, i) => (
          <tr key={i}>
            <td>
              <span className="row">
                <Bone w={32} h={32} round />
                <span className="market-name" style={{ flex: 1 }}>
                  <b style={{ height: "1lh", display: "flex", alignItems: "center" }}>
                    <Bone w={rwa ? 54 + ((i * 13) % 22) : 34 + ((i * 11) % 20)} h={13} />
                  </b>
                  <small style={{ height: "1lh", display: "flex", alignItems: "center" }}>
                    <Bone w={rwa ? 130 + ((i * 29) % 70) : 56 + ((i * 17) % 40)} h={10} />
                  </small>
                </span>
              </span>
            </td>
            <td className="r">
              <Bone w={64 + ((i * 7) % 16)} h={13} style={right} />
            </td>
            <td className="r">
              <Bone w={44} h={13} style={right} />
            </td>
            {caps && (
              <>
                <td className="r hide-mobile">
                  <Bone w={54} h={13} style={right} />
                </td>
                <td className="r hide-mobile">
                  <Bone w={50} h={13} style={right} />
                </td>
              </>
            )}
            <td className="r hide-mobile">
              <Bone w={58} h={30} style={{ ...right, borderRadius: 9 }} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
type Sort = "top" | "up" | "down";

export default function Markets() {
  const nav = useNavigate();
  const [kind, setKind] = useState<Kind>("crypto");
  const [sort, setSort] = useState<Sort>("top");
  const [limit, setLimit] = useState(50);
  const { data: account } = usePortfolio();
  const sectors = kind === "sectors";
  const { data, error } = useLive<MarketRow[]>(sectors ? null : `markets?kind=${kind}`, 20000);
  const { data: world, error: worldError } = useLive<Overview>("overview", 300000);

  const rows = useMemo(() => {
    if (!data || sort === "top") return data ?? [];

    const pool = data.filter((r) => r.change !== null && (kind !== "crypto" || (r.volume ?? 0) > 1e6));
    return pool.sort((a, b) => (sort === "up" ? b.change! - a.change! : a.change! - b.change!));
  }, [data, sort, kind]);
  const crypto = kind === "crypto";
  const rwa = kind === "rwa";

  const caps = crypto || rwa;

  const kinds = Object.keys(KINDS) as Kind[];
  return (
    <div className="col page">
      <PageHead
        title="Markets"
        sub="Pick anything. Practice it with fake money and real prices."
        right={
          <>
            <ConvertButton />
            <AccountButton equity={account?.equity} />
          </>
        }
      />
      <SearchBox onPick={(f) => nav(assetPath(f.id))} />
      {crypto && !world && !worldError && <StatsSkeleton />}
      {crypto && world?.cap && (
        <div className="stats-strip">
          <div>
            <small>Crypto market</small>
            <b>
              {bigUsd(world.cap)} <span className={toneOf(world.capChange)}>{signed(world.capChange)}</span>
            </b>
          </div>
          <div>
            <small>24h volume</small>
            <b>{bigUsd(world.volume)}</b>
          </div>
          <div>
            <small>BTC dominance</small>
            <b>{world.btcDominance?.toFixed(1)}%</b>
          </div>
          {world.mood && (
            <div>
              <small>Fear and greed</small>
              <b>
                {world.mood.value} <span className="muted">{world.mood.label}</span>
              </b>
            </div>
          )}
          {world.liquidations && (
            <div title="Long and short positions force-closed in the last 24 hours, all exchanges (CoinMarketCap)">
              <small>
                Liquidated 24h,{" "}
                {Math.round(
                  (world.liquidations.h24.long / (world.liquidations.h24.long + world.liquidations.h24.short || 1)) *
                    100,
                )}
                % longs
              </small>
              <b>{bigUsd(world.liquidations.h24.long + world.liquidations.h24.short)}</b>
            </div>
          )}
        </div>
      )}
      {crypto && <MarketTrends now={world} />}
      <div className="row between wrap">
        <div className="seg scroll">
          {kinds.map((k) => (
            <button
              key={k}
              className={kind === k ? "on" : ""}
              onClick={() => {
                setKind(k);
                setLimit(50);
              }}
            >
              {KINDS[k]}
            </button>
          ))}
        </div>
        <div className="seg" hidden={sectors}>
          {(["top", "up", "down"] as const).map((s) => (
            <button key={s} className={sort === s ? "on" : ""} onClick={() => setSort(s)}>
              {s === "top" ? "Top" : s === "up" ? "Gainers" : "Losers"}
            </button>
          ))}
        </div>
      </div>
      {rwa && (
        <p className="small muted rwa-note">
          Tokens that track a stock, ETF or gold, priced on CoinMarketCap. They trade around the clock, so while the
          real market is closed their price can drift from it. Leverage is capped at 10x (gold 20x, leveraged ETFs 2x).
        </p>
      )}
      <div className="card flush">
        {sectors ? (
          <Sectors />
        ) : !data ? (
          error ? (
            <LoadError error={error} />
          ) : (
            <MarketTableSkeleton caps={caps} rwa={rwa} />
          )
        ) : (
          <table className="table market-table">
            <MarketHead caps={caps} />
            <tbody>
              {rows.slice(0, limit).map((r) => (
                <tr key={r.id} className="click" data-asset={r.id} onClick={() => nav(assetPath(r.id))}>
                  <td>
                    <Link to={assetPath(r.id)} className="row" onClick={(e) => e.stopPropagation()}>
                      <SymbolDot asset={r.id} symbol={r.symbol} />
                      <span className="market-name">
                        <b>{r.symbol}</b>
                        <small>
                          {r.name}
                          {r.type && ` · ${RWA_TYPE[r.type]}${r.issuer ? `, ${r.issuer}` : ""}`}
                        </small>
                      </span>
                    </Link>
                  </td>
                  <td className="r mono">{nativePrice(r.price, r.currency)}</td>
                  <td className={`r mono ${toneOf(r.change)}`}>{signed(r.change)}</td>
                  {caps && (
                    <>
                      <td className="r mono muted hide-mobile">{bigUsd(r.cap)}</td>
                      <td className="r mono muted hide-mobile">{bigUsd(r.volume)}</td>
                    </>
                  )}
                  <td className="r hide-mobile">
                    <span className="btn sm">Trade</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!sectors && data && !rows.length && <div className="empty">No prices right now. Try again in a moment.</div>}
        {!sectors && rows.length > limit && (
          <button className="show-more" onClick={() => setLimit(limit + 100)}>
            Show more ({rows.length - limit} left)
          </button>
        )}
      </div>
      <div className="tiny dim">
        Data provided by{" "}
        <a className="link" href="https://coinmarketcap.com" target="_blank" rel="noopener noreferrer">
          CoinMarketCap.com
        </a>
        . Prices update every few seconds to minutes and may be delayed or wrong. Not affiliated with CoinMarketCap.
      </div>
    </div>
  );
}
