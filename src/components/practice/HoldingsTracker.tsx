import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Trash2, X } from "lucide-react";
import { money, NO_VALUE } from "../../lib/format";
import {
  api,
  assetPath,
  priceText,
  signed,
  toneOf,
  useAction,
  useLive,
  type Found,
  type HoldingLot,
  type HoldingsView,
} from "../../lib/api";
import { Kpi, Modal, SymbolDot } from "../ui";
import { LoadError, RowsSkeleton } from "../Skeleton";
import { SearchBox } from "./shared";
import { useGuideFill } from "../../lib/tour";

const today = () => new Date().toISOString().slice(0, 10);
const QUICK: Pick<Found, "id" | "symbol" | "name">[] = [
  { id: "c:BTC", symbol: "BTC", name: "Bitcoin" },
  { id: "c:ETH", symbol: "ETH", name: "Ethereum" },
  { id: "c:SOL", symbol: "SOL", name: "Solana" },
  { id: "m:5176", symbol: "XAUT", name: "Tether Gold" },
];
const SHADES = ["#f4f4f6", "#b9b9c2", "#85858f", "#5c5c66", "#3d3d45", "#2a2a30"];
const qtyText = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: n < 1 ? 8 : 4 });
const dayText = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

function useClose(asset: string | null, date: string) {
  const [state, setState] = useState<{ price: number; date: string; source: string } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setState(null);
    setError("");
    if (!asset || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    let live = true;
    api<{ price: number; date: string; source: string }>(
      `holdings/price?id=${encodeURIComponent(asset)}&date=${date}`,
    ).then(
      (r) => live && setState(r),
      (e) => live && setError((e as Error).message),
    );
    return () => {
      live = false;
    };
  }, [asset, date]);
  return { close: state, error };
}

function AddBuy({ onClose }: { onClose: () => void }) {
  const { busy, run } = useAction();
  const [asset, setAsset] = useState<Pick<Found, "id" | "symbol" | "name"> | null>(null);
  const [date, setDate] = useState(today());
  const [qty, setQty] = useState("");
  const [price, setPrice] = useState("");
  const [touched, setTouched] = useState(false);
  useGuideFill(
    "buy-qty",
    useCallback((value: string) => setQty((q) => q || value), []),
  );
  const [fees, setFees] = useState("");
  const [note, setNote] = useState("");
  const { close, error } = useClose(asset?.id ?? null, date);
  useEffect(() => {
    if (close && !touched) setPrice(String(Number(close.price.toPrecision(6))));
  }, [close, touched]);
  const total = Number(qty) * Number(price) + (Number(fees) || 0);
  const ready = !!asset && Number(qty) > 0 && Number(price) > 0 && !!date;

  const submit = async () => {
    if (!ready || !asset) return;
    const ok = await run(
      "holdings",
      { asset: asset.id, qty: Number(qty), price: Number(price), date, fees: Number(fees) || 0, note },
      `Added ${qtyText(Number(qty))} ${asset.symbol}`,
    );
    if (ok) onClose();
  };

  return (
    <Modal open onClose={onClose} title="Add a buy" width={460}>
      <form
        className="col hold-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="field">
          <span className="label">What you bought</span>
          {asset ? (
            <span className="setting-chip hold-picked">
              <SymbolDot asset={asset.id} symbol={asset.symbol} size={18} />
              {asset.symbol} <span className="dim">{asset.name}</span>
              <button type="button" className="setting-x" aria-label="Change asset" onClick={() => setAsset(null)}>
                <X size={12} />
              </button>
            </span>
          ) : (
            <>
              <div className="chips">
                {QUICK.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    className="chip market-chip"
                    data-guide={`buy-coin-${q.symbol.toLowerCase()}`}
                    onClick={() => setAsset(q)}
                  >
                    <SymbolDot asset={q.id} symbol={q.symbol} size={18} />
                    {q.symbol}
                  </button>
                ))}
              </div>
              <SearchBox placeholder="Or search any coin, stock token or gold" onPick={(f) => setAsset(f)} />
            </>
          )}
        </div>
        <div className="hold-grid">
          <label className="field">
            <span className="label">Buy date</span>
            <input
              className="input"
              type="date"
              data-guide="buy-date"
              value={date}
              max={today()}
              onChange={(e) => {
                setDate(e.target.value);
                setTouched(false);
              }}
            />
          </label>
          <label className="field">
            <span className="label">Price per unit (USD)</span>
            <input
              className="input mono"
              inputMode="decimal"
              value={price}
              placeholder={asset ? "Loading" : "0.00"}
              onChange={(e) => {
                setPrice(e.target.value);
                setTouched(true);
              }}
            />
          </label>
          <label className="field">
            <span className="label">Quantity</span>
            <input
              className="input mono"
              inputMode="decimal"
              value={qty}
              placeholder="0.5"
              data-guide="buy-qty"
              onChange={(e) => setQty(e.target.value)}
            />
          </label>
          <label className="field">
            <span className="label">Fees paid (USD, optional)</span>
            <input
              className="input mono"
              inputMode="decimal"
              value={fees}
              placeholder="0"
              onChange={(e) => setFees(e.target.value)}
            />
          </label>
        </div>
        <span className="tiny dim">
          {error
            ? error
            : close
              ? close.source === "now"
                ? "Price filled in with the current CoinMarketCap price. Change it to what you paid."
                : `Price filled in with the CoinMarketCap close on ${dayText(close.date)}. Change it to what you paid.`
              : asset
                ? "Looking up the price on that day"
                : "Pick what you bought and the price fills in with that day's close."}
        </span>
        <label className="field">
          <span className="label">Note (optional)</span>
          <input
            className="input"
            maxLength={200}
            value={note}
            placeholder="e.g. long-term savings"
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <div className="row between">
          <span className="small muted">
            Total cost <b className="mono">{Number.isFinite(total) && total > 0 ? money(total) : NO_VALUE}</b>
          </span>
          <button className="btn primary" data-guide="buy-save" disabled={busy || !ready}>
            {busy ? "Adding" : "Add buy"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function SellLot({ lot, onClose }: { lot: HoldingLot; onClose: () => void }) {
  const { busy, run } = useAction();
  const [qty, setQty] = useState(String(lot.qty));
  const [price, setPrice] = useState(lot.now ? String(Number(lot.now.toPrecision(6))) : "");
  const [date, setDate] = useState(today());
  const [fees, setFees] = useState("");
  const proceeds = Number(qty) * Number(price) - (Number(fees) || 0);
  const basis = (Number(qty) / lot.qty) * lot.cost;
  const pnl = proceeds - basis;
  const ready = Number(qty) > 0 && Number(qty) <= lot.qty && Number(price) > 0 && date >= lot.date;
  return (
    <Modal open onClose={onClose} title={`Sell ${lot.symbol}`} width={440}>
      <form
        className="col hold-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!ready) return;
          const ok = await run(
            `holdings/${lot.id}/sell`,
            { qty: Number(qty), price: Number(price), date, fees: Number(fees) || 0 },
            `Sold ${qtyText(Number(qty))} ${lot.symbol}`,
          );
          if (ok) onClose();
        }}
      >
        <span className="small muted">
          Bought {qtyText(lot.qty)} {lot.symbol} on {dayText(lot.date)} at {priceText(lot.price)}.
        </span>
        <div className="hold-grid">
          <label className="field">
            <span className="label">Quantity sold</span>
            <input className="input mono" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} />
          </label>
          <label className="field">
            <span className="label">Sell price (USD)</span>
            <input
              className="input mono"
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </label>
          <label className="field">
            <span className="label">Sell date</span>
            <input
              className="input"
              type="date"
              value={date}
              min={lot.date}
              max={today()}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label className="field">
            <span className="label">Fees (USD, optional)</span>
            <input
              className="input mono"
              inputMode="decimal"
              value={fees}
              placeholder="0"
              onChange={(e) => setFees(e.target.value)}
            />
          </label>
        </div>
        <div className="row between">
          <span className="small muted">
            Profit{" "}
            <b className={`mono ${Number.isFinite(pnl) ? toneOf(pnl) : ""}`}>
              {Number.isFinite(pnl) && ready ? money(pnl, "USD", { sign: true }) : NO_VALUE}
            </b>
          </span>
          <button className="btn primary" disabled={busy || !ready}>
            {busy ? "Saving" : "Record sell"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Allocation({ items }: { items: HoldingsView["allocation"] }) {
  if (!items.length) return null;
  return (
    <div className="card col hold-alloc">
      <div className="card-title">Allocation</div>
      <div className="alloc-bar" role="img" aria-label="Allocation by asset">
        {items.map((a, i) => (
          <i key={a.asset} style={{ width: `${a.share}%`, background: SHADES[Math.min(i, SHADES.length - 1)] }} />
        ))}
      </div>
      <div className="alloc-legend">
        {items.map((a, i) => (
          <Link key={a.asset} to={assetPath(a.asset)} className="alloc-item">
            <i style={{ background: SHADES[Math.min(i, SHADES.length - 1)] }} />
            <b>{a.symbol}</b>
            <span className="mono">{a.share.toFixed(1)}%</span>
            <span className="tiny dim mono">avg {priceText(a.avgPrice)}</span>
            <span className={`tiny mono ${toneOf(a.pnl)}`}>{money(a.pnl, "USD", { sign: true })}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function LotRow({ lot, onSell, onDelete }: { lot: HoldingLot; onSell: () => void; onDelete: () => void }) {
  const sold = lot.sold;
  return (
    <tr>
      <td>
        <Link to={assetPath(lot.asset)} className="row hold-asset">
          <SymbolDot asset={lot.asset} symbol={lot.symbol} size={28} />
          <span className="col">
            <b>{lot.symbol}</b>
            <span className="tiny dim">
              {dayText(lot.date)}
              {sold ? ` to ${dayText(sold.date)}` : ` · ${lot.days} day${lot.days === 1 ? "" : "s"}`}
            </span>
          </span>
        </Link>
      </td>
      <td className="r mono">
        {qtyText(lot.qty)}
        <div className="tiny dim">at {priceText(lot.price)}</div>
      </td>
      <td className="r mono">
        {lot.value === null ? NO_VALUE : money(lot.value)}
        <div className="tiny dim">
          {sold ? `sold at ${priceText(sold.price)}` : lot.now ? `now ${priceText(lot.now)}` : "no price"}
        </div>
      </td>
      <td className={`r mono ${lot.pnl === null ? "" : toneOf(lot.pnl)}`}>
        {lot.pnl === null ? NO_VALUE : money(lot.pnl, "USD", { sign: true })}
        {lot.pnlPct !== null && <div className="tiny">{signed(lot.pnlPct)}</div>}
      </td>
      <td className="r">
        <div className="row hold-actions">
          {!sold && (
            <button type="button" className="btn sm" onClick={onSell}>
              Sell
            </button>
          )}
          <button type="button" className="btn sm icon" aria-label={`Delete ${lot.symbol} buy`} onClick={onDelete}>
            <Trash2 size={14} />
          </button>
        </div>
      </td>
    </tr>
  );
}

function LotTable({
  lots,
  onSell,
  onDelete,
}: {
  lots: HoldingLot[];
  onSell: (l: HoldingLot) => void;
  onDelete: (l: HoldingLot) => void;
}) {
  return (
    <div className="table-wrap">
      <table className="table hold-table">
        <thead>
          <tr>
            <th>Asset</th>
            <th className="r">Quantity</th>
            <th className="r">Value</th>
            <th className="r">Profit</th>
            <th className="r" aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {lots.map((l) => (
            <LotRow key={l.id} lot={l} onSell={() => onSell(l)} onDelete={() => onDelete(l)} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function HoldingsTracker() {
  const { data, error } = useLive<HoldingsView>("holdings", 30000);
  const { busy, run } = useAction();
  const [adding, setAdding] = useState(false);
  const [selling, setSelling] = useState<HoldingLot | null>(null);
  const [deleting, setDeleting] = useState<HoldingLot | null>(null);
  const open = useMemo(() => data?.lots.filter((l) => !l.sold) ?? [], [data]);
  const sold = useMemo(() => data?.lots.filter((l) => l.sold) ?? [], [data]);

  if (!data) return error ? <LoadError error={error} /> : <RowsSkeleton rows={4} size={28} />;
  const t = data.totals;

  return (
    <div className="col hold">
      <div className="row between wrap">
        <span className="small muted">
          What you really own, at the price and date you bought. Valued at live CoinMarketCap prices.
        </span>
        <button className="btn primary" data-guide="add-buy" onClick={() => setAdding(true)}>
          <Plus size={15} /> Add a buy
        </button>
      </div>

      {!data.lots.length ? (
        <div className="card empty col hold-empty">
          <h3>Track your real portfolio</h3>
          <p className="small muted">
            Add each buy with its date and price. PaperEdge fills in the CoinMarketCap close for that day, then shows
            your value, profit and allocation at live prices.
          </p>
          <button className="btn primary" onClick={() => setAdding(true)}>
            <Plus size={15} /> Add your first buy
          </button>
        </div>
      ) : (
        <>
          <div className="grid g4 portfolio-kpis">
            <Kpi label="Value now" value={money(t.value)} sub={`${t.open} open buy${t.open === 1 ? "" : "s"}`} />
            <Kpi
              label="Unrealized profit"
              value={<span className={toneOf(t.pnl)}>{money(t.pnl, "USD", { sign: true })}</span>}
              sub={t.pnlPct === null ? NO_VALUE : <span className={toneOf(t.pnl)}>{signed(t.pnlPct)} on cost</span>}
            />
            <Kpi label="Cost basis" value={money(t.cost)} sub="What you paid, with fees" />
            <Kpi
              label="Realized profit"
              value={<span className={toneOf(t.realized)}>{money(t.realized, "USD", { sign: true })}</span>}
              sub={`${t.closed} sold`}
            />
          </div>
          {t.unpriced > 0 && (
            <div className="tiny warn-text">
              {t.unpriced} buy{t.unpriced === 1 ? " has" : "s have"} no live price right now and{" "}
              {t.unpriced === 1 ? "is" : "are"} left out of the totals.
            </div>
          )}
          <Allocation items={data.allocation} />
          {open.length > 0 && (
            <div className="card" data-guide="holdings-open">
              <div className="card-title">Open</div>
              <LotTable lots={open} onSell={setSelling} onDelete={setDeleting} />
            </div>
          )}
          {sold.length > 0 && (
            <div className="card">
              <div className="card-title">Sold</div>
              <LotTable lots={sold} onSell={setSelling} onDelete={setDeleting} />
            </div>
          )}
        </>
      )}
      {adding && <AddBuy onClose={() => setAdding(false)} />}
      {selling && <SellLot lot={selling} onClose={() => setSelling(null)} />}
      <Modal open={!!deleting} onClose={() => setDeleting(null)} title="Delete this buy?" width={400}>
        {deleting && (
          <div className="col">
            <span className="small muted">
              {qtyText(deleting.qty)} {deleting.symbol} bought on {dayText(deleting.date)}. This only removes it from
              your tracker. It can't be undone.
            </span>
            <button
              className="btn danger"
              disabled={busy}
              onClick={async () => {
                if (await run(`holdings/${deleting.id}/delete`, {}, `Deleted the ${deleting.symbol} buy`))
                  setDeleting(null);
              }}
            >
              Delete
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}
