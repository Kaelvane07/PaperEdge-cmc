import { useEffect, useState } from "react";
import { bigUsd, priceText, useSession, type Quote } from "../../lib/api";
import { sampleGet } from "../../lib/sample";
import { NO_VALUE } from "../../lib/format";

function useBackup(q: Quote, need: boolean) {
  const [backup, setBackup] = useState<Quote | null>(null);
  const path = `quote?id=${encodeURIComponent(q.asset.id)}&product=${q.product}`;
  useEffect(() => {
    if (!need) return setBackup(null);
    let live = true;
    void sampleGet<Quote>(path).then((b) => {
      if (!live) return;
      setBackup(b);
      if (b && !useSession.getState().sampled) useSession.setState({ sampled: "plan" });
    });
    return () => {
      live = false;
    };
  }, [need, path]);
  return backup;
}

const rate = (r: number | null | undefined) => (r == null ? NO_VALUE : `${r >= 0 ? "+" : ""}${(r * 100).toFixed(4)}%`);
const gap = (g: number | null | undefined) => (g == null ? NO_VALUE : `${g >= 0 ? "+" : ""}${g.toFixed(2)}%`);

function Unavailable({ title, source, message }: { title: string; source: string; message: string }) {
  return (
    <div className="card">
      <div className="card-title row between">
        <span>{title}</span>
        <span className="tiny dim">{source}</span>
      </div>
      <div className="small muted" role="status">
        {message}
      </div>
    </div>
  );
}

function LiqBar({ long, short }: { long: number; short: number }) {
  const total = long + short || 1;
  return (
    <div className="liq-bar" aria-hidden>
      <i className="neg" style={{ width: `${(long / total) * 100}%` }} />
      <i className="pos" style={{ width: `${(short / total) * 100}%` }} />
    </div>
  );
}

export function PerpInsights({ q }: { q: Quote }) {
  const backup = useBackup(q, !q.derivatives && !!q.unavailable?.derivatives);
  if (backup?.derivatives) return <PerpCard q={backup} sample />;
  return <PerpCard q={q} />;
}

function PerpCard({ q, sample = false }: { q: Quote; sample?: boolean }) {
  const d = q.derivatives;
  if (!d && q.unavailable?.derivatives)
    return (
      <Unavailable
        title="Real perp market"
        source="CoinMarketCap derivatives data"
        message={`${q.unavailable.derivatives} Funding shown on this page is an estimate.`}
      />
    );
  if (!d) return null;
  const l = d.liquidations;
  return (
    <div className="card" data-guide="perp-insights">
      <div className="card-title row between">
        <span>Real perp market</span>
        <span className="tiny dim">CoinMarketCap derivatives data{sample ? ", recorded sample" : ""}</span>
      </div>
      <div className="market-facts">
        <div>
          <small>Funding, OI weighted</small>
          <span className={q.funding && q.funding.rate < 0 ? "pos" : ""}>{rate(q.funding?.rate)}</span>
        </div>
        <div>
          <small>Open interest</small>
          <span>{bigUsd(d.openInterest)}</span>
        </div>
        <div>
          <small>Perp markets</small>
          <span>{d.pairs}</span>
        </div>
      </div>
      <p className="tiny dim" style={{ margin: "10px 0" }}>
        Your paper perp pays or earns this rate every 8 hours.{" "}
        {q.funding && q.funding.rate >= 0 ? "Positive: longs pay shorts." : "Negative: shorts pay longs."}
      </p>
      <table className="table">
        <thead>
          <tr>
            <th>Largest venues</th>
            <th className="r">Funding</th>
            <th className="r">Open interest</th>
          </tr>
        </thead>
        <tbody>
          {d.venues.map((v) => (
            <tr key={v.exchange + v.pair}>
              <td>
                {v.exchange} <span className="tiny dim">{v.pair}</span>
              </td>
              <td className="r mono">{rate(v.funding)}</td>
              <td className="r mono">{bigUsd(v.oi)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {l && (
        <div className="col" style={{ gap: 8, marginTop: 14 }}>
          <div className="row between small">
            <span>Liquidations, 24h</span>
            <span className="mono">{bigUsd(l.h24.long + l.h24.short)}</span>
          </div>
          <LiqBar long={l.h24.long} short={l.h24.short} />
          <div className="row between tiny">
            <span className="neg">Longs {bigUsd(l.h24.long)}</span>
            <span className="muted">1h {bigUsd(l.h1.long + l.h1.short)}</span>
            <span className="pos">Shorts {bigUsd(l.h24.short)}</span>
          </div>
        </div>
      )}
    </div>
  );
}

export function RwaInsights({ q }: { q: Quote }) {
  const backup = useBackup(q, !q.underlying && !!q.unavailable?.rwa);
  if (backup?.underlying) return <RwaCard q={backup} sample />;
  return <RwaCard q={q} />;
}

function RwaCard({ q, sample = false }: { q: Quote; sample?: boolean }) {
  const u = q.underlying;
  if (!u && q.unavailable?.rwa)
    return <Unavailable title="Tokenized stock" source="CMC Real World Assets" message={q.unavailable.rwa} />;
  if (!u) return null;
  return (
    <div className="card">
      <div className="card-title row between">
        <span>
          {u.name} <span className="tiny dim">{u.symbol}</span>
        </span>
        <span className="tiny dim">CMC Real World Assets{sample ? ", recorded sample" : ""}</span>
      </div>
      <div className="market-facts">
        <div>
          <small>Avg tokenized price</small>
          <span>{priceText(u.average)}</span>
        </div>
        <div>
          <small>This token vs avg</small>
          <span className={u.gap && Math.abs(u.gap) > 0.5 ? "warn-text" : ""}>{gap(u.gap)}</span>
        </div>
        <div>
          <small>All tokens, market cap</small>
          <span>{bigUsd(u.tokenizedCap)}</span>
        </div>
      </div>
      <table className="table" style={{ marginTop: 12 }}>
        <thead>
          <tr>
            <th>Issuer</th>
            <th className="r">Price</th>
            <th className="r">vs avg</th>
            <th className="r hide-mobile">Market cap</th>
          </tr>
        </thead>
        <tbody>
          {u.tokens.map((t) => (
            <tr key={t.cryptoId}>
              <td>
                {t.issuer} <span className="tiny dim">{t.symbol}</span>
              </td>
              <td className="r mono">{priceText(t.price)}</td>
              <td className="r mono">{gap(t.gap)}</td>
              <td className="r mono hide-mobile">{bigUsd(t.cap)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="tiny dim" style={{ marginTop: 10 }}>
        The same stock trades as several tokens. A token far from the average is a worse price to buy at.
      </p>
    </div>
  );
}
