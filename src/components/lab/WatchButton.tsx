import { useState } from "react";
import { Link } from "react-router-dom";
import { BellPlus, X } from "lucide-react";
import { useAction, useSession } from "../../lib/api";
import type { Frame, RuleStrategy } from "../../lib/lab";
import { describeStrategy } from "../../lib/lab";
import { Modal, SymbolDot } from "../ui";
import { SearchBox } from "../practice/shared";

export interface Watched {
  id: string;
  created: number;
  name: string;
  strategy: RuleStrategy;
  tf: Frame;
  assets: { id: string; symbol: string }[];
  active: boolean;
}

const MAX_MARKETS = 10;
const FRAMES: Frame[] = ["15m", "1h", "4h", "1d"];

export function MarketPicker({
  value,
  onChange,
}: {
  value: { id: string; symbol: string }[];
  onChange: (next: { id: string; symbol: string }[]) => void;
}) {
  return (
    <div className="col watch-markets">
      <div className="row wrap">
        {value.map((m) => (
          <span key={m.id} className="chip on watch-chip">
            <SymbolDot asset={m.id} symbol={m.symbol} size={16} />
            {m.symbol}
            {value.length > 1 && (
              <button aria-label={`Remove ${m.symbol}`} onClick={() => onChange(value.filter((x) => x.id !== m.id))}>
                <X size={12} />
              </button>
            )}
          </span>
        ))}
      </div>
      {value.length < MAX_MARKETS ? (
        <SearchBox
          placeholder="Add a coin"
          onPick={(f) => !value.some((x) => x.id === f.id) && onChange([...value, { id: f.id, symbol: f.symbol }])}
        />
      ) : (
        <span className="tiny dim">Up to {MAX_MARKETS} markets.</span>
      )}
    </div>
  );
}

export function WatchButton({
  strategy,
  asset,
  symbol,
  tf,
}: {
  strategy: RuleStrategy;
  asset: string;
  symbol: string;
  tf: Frame;
}) {
  const { handle, askJoin } = useSession();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn sm" onClick={() => (handle ? setOpen(true) : askJoin())}>
        <BellPlus size={14} /> Watch
      </button>
      {open && <WatchDialog strategy={strategy} start={{ id: asset, symbol }} tf={tf} onClose={() => setOpen(false)} />}
    </>
  );
}

function WatchDialog({
  strategy,
  start,
  tf: startTf,
  onClose,
}: {
  strategy: RuleStrategy;
  start: { id: string; symbol: string };
  tf: Frame;
  onClose: () => void;
}) {
  const { busy, run } = useAction();
  const [name, setName] = useState(strategy.name);
  const [tf, setTf] = useState<Frame>(startTf);
  const [markets, setMarkets] = useState([start]);
  const [saved, setSaved] = useState(false);

  const save = async () => {
    const out = await run<Watched>("watches", { name, strategy, tf, assets: markets.map((m) => m.id) });
    if (out) setSaved(true);
  };

  return (
    <Modal open onClose={onClose} title="Watch this strategy" width={480}>
      {saved ? (
        <div className="col">
          <p className="small">
            Saved. PaperEdge now checks {markets.map((m) => m.symbol).join(", ")} after every {tf} candle closes and
            alerts you when the entry rules start holding.
          </p>
          <div className="row wrap">
            <Link className="btn primary" to="/alerts" onClick={onClose}>
              See alerts
            </Link>
            <button className="btn" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <div className="col">
          <label>
            <span className="label">Name</span>
            <input className="input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <div>
            <span className="label">Entry rules</span>
            <p className="small muted">{describeStrategy(strategy)[0]}</p>
          </div>
          <div>
            <span className="label">Markets to watch</span>
            <MarketPicker value={markets} onChange={setMarkets} />
          </div>
          <div>
            <span className="label">Check on every</span>
            <div className="seg">
              {FRAMES.map((f) => (
                <button key={f} className={tf === f ? "on" : ""} onClick={() => setTf(f)}>
                  {f} close
                </button>
              ))}
            </div>
          </div>
          <span className="tiny dim">
            You get an alert, not a trade: nothing is bought or sold for you. The strategy was tested on {start.symbol}{" "}
            {startTf}, so other markets and timeframes are untested. Alerts are information, not financial advice.
          </span>
          <button className="btn primary" disabled={busy || !name.trim()} onClick={save}>
            {busy ? "Checking..." : "Start watching"}
          </button>
        </div>
      )}
    </Modal>
  );
}
