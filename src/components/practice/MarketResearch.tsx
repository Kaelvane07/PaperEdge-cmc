import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeftRight, ChevronDown, ChevronRight } from "lucide-react";
import { assetPath, bigUsd, nativePrice, signed, toneOf, useLive, type Overview } from "../../lib/api";
import { Sparkline } from "../share/ShareAttachment";
import { Modal, SymbolDot } from "../ui";
import { Bone, LoadError, RowsSkeleton } from "../Skeleton";
import { Select } from "../pickers/Select";
import { NO_VALUE } from "../../lib/format";

interface FngPoint {
  t: number;
  value: number;
  label: string;
}
interface GlobalPoint {
  t: number;
  cap: number;
  btcDominance: number | null;
}
interface Category {
  id: string;
  name: string;
  coins: number;
  cap: number;
  capChangePct: number | null;
}
interface CategoryCoin {
  id: string | null;
  symbol: string;
  name: string;
  rank: number;
  price: number;
  change24hPct: number;
  change7dPct: number;
}

const zone = (v: number) =>
  v <= 25 ? "Extreme fear" : v <= 45 ? "Fear" : v <= 55 ? "Neutral" : v <= 75 ? "Greed" : "Extreme greed";

export function MarketTrends({ now }: { now?: Overview | null }) {
  const { data: fng } = useLive<FngPoint[]>("market/fear-greed?days=90", 30 * 60_000);
  const { data: global } = useLive<GlobalPoint[]>("market/global?days=90", 30 * 60_000);
  if (!fng && !global)
    return (
      <div className="trend-grid">
        <Bone h={96} />
        <Bone h={96} />
      </div>
    );
  const capFirst = global?.[0]?.cap;
  const capLast = now?.cap ?? global?.at(-1)?.cap;
  const caps = global ? [...global.map((g) => g.cap), ...(now?.cap ? [now.cap] : [])] : [];
  const moods = fng ? [...fng.map((f) => f.value), ...(now?.mood ? [now.mood.value] : [])] : [];
  const dominance = now?.btcDominance ?? global?.at(-1)?.btcDominance;
  const capMove = capFirst && capLast && global!.length > 1 ? (capLast / capFirst - 1) * 100 : null;
  const latest = now?.mood ? { value: now.mood.value } : fng?.at(-1);
  if (!latest && !(global && global.length > 1)) return null;
  return (
    <div className="trend-grid">
      {latest && (
        <div className="card trend">
          <div className="trend-head">
            <small>Fear & Greed, {fng!.length} days</small>
            <b>
              {latest.value} <span className="muted">{zone(latest.value)}</span>
            </b>
          </div>
          <Sparkline values={moods} tone="" height={40} />
          <div className="tiny dim">
            30-day average {Math.round(fng!.slice(-30).reduce((s, f) => s + f.value, 0) / Math.min(30, fng!.length))}
          </div>
        </div>
      )}
      {global && global.length > 1 && (
        <div className="card trend">
          <div className="trend-head">
            <small>Total market cap, {global.length} days</small>
            <b>
              {bigUsd(capLast)} <span className={toneOf(capMove)}>{signed(capMove)}</span>
            </b>
          </div>
          <Sparkline values={caps} tone={toneOf(capMove)} height={40} />
          <div className="tiny dim">BTC dominance {dominance?.toFixed(1) ?? NO_VALUE}%</div>
        </div>
      )}
    </div>
  );
}

export function Sectors() {
  const { data, error } = useLive<Category[]>("categories", 10 * 60_000);
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(30);
  if (error) return <LoadError error={error} />;
  if (!data) return <RowsSkeleton rows={10} />;
  return (
    <>
      <table className="table market-table sectors">
        <thead>
          <tr>
            <th>Sector</th>
            <th className="r">Market cap</th>
            <th className="r">24h</th>
            <th className="r hide-mobile">Coins</th>
          </tr>
        </thead>
        <tbody>
          {data.slice(0, limit).map((c) => (
            <SectorRow key={c.id} c={c} open={open === c.id} onToggle={() => setOpen(open === c.id ? null : c.id)} />
          ))}
        </tbody>
      </table>
      {data.length > limit && (
        <button className="show-more" onClick={() => setLimit(limit + 50)}>
          Show more ({data.length - limit} left)
        </button>
      )}
    </>
  );
}

function SectorRow({ c, open, onToggle }: { c: Category; open: boolean; onToggle: () => void }) {
  return (
    <>
      <tr className="click" onClick={onToggle} aria-expanded={open}>
        <td>
          <span className="row sector-name">
            {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            <b className="clip">{c.name}</b>
          </span>
        </td>
        <td className="r mono">{bigUsd(c.cap)}</td>
        <td className={`r mono ${toneOf(c.capChangePct)}`}>{signed(c.capChangePct)}</td>
        <td className="r mono muted hide-mobile">{c.coins}</td>
      </tr>
      {open && (
        <tr className="sector-open">
          <td colSpan={4}>
            <SectorCoins id={c.id} total={c.coins} />
          </td>
        </tr>
      )}
    </>
  );
}

const SECTOR_PAGE = 12;

function SectorCoins({ id, total }: { id: string; total: number }) {
  const { data, error } = useLive<{ list: CategoryCoin[] }>(`categories/${encodeURIComponent(id)}`);
  const [shown, setShown] = useState(SECTOR_PAGE);
  if (error) return <div className="small dim">{error}</div>;
  if (!data) return <RowsSkeleton rows={4} size={28} />;
  if (!data.list.length) return <div className="small dim">No coin prices for this sector.</div>;
  return (
    <>
      <div className="sector-coins">
        {data.list.slice(0, shown).map((x) => {
          const body = (
            <>
              <SymbolDot asset={x.id ?? undefined} symbol={x.symbol} size={24} />
              <span className="market-name grow">
                <b>{x.symbol}</b>
                <small>{x.name}</small>
              </span>
              <span className="mono small">{nativePrice(x.price, "USD")}</span>
              <span className={`mono small sector-chg ${toneOf(x.change24hPct)}`}>{signed(x.change24hPct)}</span>
            </>
          );
          return x.id ? (
            <Link key={x.symbol} to={assetPath(x.id)} className="sector-coin">
              {body}
            </Link>
          ) : (
            <div key={x.symbol} className="sector-coin off" title="Not tradable here">
              {body}
            </div>
          );
        })}
      </div>
      {data.list.length > shown ? (
        <button type="button" className="show-more" onClick={() => setShown(shown + 24)}>
          Show more ({data.list.length - shown} left)
        </button>
      ) : (
        total > data.list.length && (
          <div className="tiny dim sector-more">
            Showing the largest {data.list.length} of {total} coins in this sector by market cap.
          </div>
        )
      )}
    </>
  );
}

export function ConvertButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}>
        <ArrowLeftRight size={14} /> Convert
      </button>
      {open && <Converter onClose={() => setOpen(false)} />}
    </>
  );
}

const COINS = ["BTC", "ETH", "SOL", "BNB", "XRP", "DOGE", "ADA", "USDT"];

function Converter({ onClose }: { onClose: () => void }) {
  const { data: fiats } = useLive<string[]>("market/fiats");
  const [amount, setAmount] = useState("1");
  const [from, setFrom] = useState("BTC");
  const [to, setTo] = useState("USD");
  const n = Number(amount);
  const valid = amount.trim() !== "" && Number.isFinite(n) && n >= 0;
  const { data, error } = useLive<{ result: number; rate: number; from: { code: string }; to: { code: string } }>(
    valid ? `convert?amount=${n}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}` : null,
    60_000,
  );
  const options = [...COINS, ...(fiats ?? ["USD"])].map((c) => ({ value: c, label: c }));
  const fmt = (x: number) => x.toLocaleString("en-US", { maximumFractionDigits: x >= 1000 ? 2 : x >= 1 ? 4 : 8 });
  return (
    <Modal open onClose={onClose} title="Convert" width={420}>
      <label>
        <span className="label">Amount</span>
        <input
          className="input mono"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          autoFocus
        />
      </label>
      <div className="convert-pair">
        <Select label="From" value={from} onChange={setFrom} options={options} />
        <button
          className="btn icon ghost"
          aria-label="Swap"
          onClick={() => {
            setFrom(to);
            setTo(from);
          }}
        >
          <ArrowLeftRight size={15} />
        </button>
        <Select label="To" value={to} onChange={setTo} options={options} />
      </div>
      <div className="convert-result">
        {!valid ? (
          <span className="small dim">Enter an amount</span>
        ) : error ? (
          <span className="small neg">{error}</span>
        ) : !data ? (
          <Bone h={34} w="70%" />
        ) : (
          <>
            <b className="mono">
              {fmt(data.result)} {data.to.code}
            </b>
            <span className="tiny dim">
              1 {data.from.code} = {fmt(data.rate)} {data.to.code}
            </span>
          </>
        )}
      </div>
      <span className="tiny dim">CoinMarketCap prices. Currency rates refresh every few hours.</span>
    </Modal>
  );
}
