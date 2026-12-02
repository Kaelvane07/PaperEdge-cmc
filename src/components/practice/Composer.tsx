import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowDownRight, ArrowUpRight, LineChart, Paperclip, Wallet, X } from "lucide-react";
import {
  api,
  inPortfolio,
  nativePrice,
  shortDate,
  signed,
  toneOf,
  useAction,
  useLive,
  useSession,
  type Quote,
  type Side,
} from "../../lib/api";
import { Modal, SymbolDot } from "../ui";
import { RowsSkeleton } from "../Skeleton";
import { Avatar } from "./PostCard";
import { SearchBox } from "./shared";
import { Select } from "../pickers/Select";

const PURPOSES = [
  { value: "opinion", label: "Personal opinion" },
  { value: "education", label: "Education" },
];

interface MyShare {
  id: string;
  kind: "portfolio" | "backtest";
  title: string;
  returnPct: number;
  created: number;
  attachable: boolean;
}

const INTERESTS = [
  { value: "none", label: "No position" },
  { value: "holding", label: "I have or plan a position" },
];

export function Composer() {
  const [params, setParams] = useSearchParams();
  const [body, setBody] = useState("");
  const [side, setSide] = useState<Side>("long");
  const [target, setTarget] = useState("");
  const [stop, setStop] = useState("");
  const [purpose, setPurpose] = useState("");
  const [interest, setInterest] = useState("");
  const [attached, setAttached] = useState<MyShare | null>(null);
  const [picking, setPicking] = useState(false);
  const [replies, setReplies] = useState(true);
  const { busy, run } = useAction();
  const handle = useSession((s) => s.handle);
  const id = params.get("asset");
  const { data: quote, error } = useLive<Quote>(id ? `quote?id=${encodeURIComponent(id)}&product=spot` : null, 5000);
  const long = side === "long";
  const upside = quote && Number(target) ? (Number(target) / quote.price - 1) * 100 * (long ? 1 : -1) : null;

  const choose = (asset: string | null) => {
    setTarget("");
    setStop("");
    setParams(asset ? { asset } : {}, { replace: true });
  };
  const post = async () => {
    const call = id ? { asset: id, side, target, stop, purpose, interest } : {};
    const extra = { comments: replies, ...(attached && { share: attached.id }) };
    if (await run("posts", { body, ...call, ...extra }, id ? "Posted. The price is locked in." : "Posted")) {
      setBody("");
      setAttached(null);
      setReplies(true);
      choose(null);
    }
  };

  return (
    <div className="card compose">
      <div className="row compose-top">
        <Avatar name={handle ?? "me"} />
        <textarea
          aria-label="Your thesis"
          maxLength={600}
          placeholder="What's your thesis?"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </div>
      {id ? (
        <div className="col compose-call">
          <div className="row">
            {quote && <SymbolDot asset={quote.asset.id} symbol={quote.asset.symbol} />}
            <div className="grow market-name">
              <b>{quote?.asset.symbol ?? "..."}</b>
              <small>
                {quote
                  ? `${nativePrice(quote.price, quote.currency)}${quote.open ? " now" : " at last close"}, saved when you post`
                  : error || "Getting the price..."}
              </small>
            </div>
            <button className="btn icon ghost" onClick={() => choose(null)} aria-label="Remove market">
              <X size={16} />
            </button>
          </div>
          <div className="dirs">
            <button className={`dir up ${long ? "on" : ""}`} onClick={() => setSide("long")}>
              <span>
                Going up <ArrowUpRight size={17} />
              </span>
            </button>
            <button className={`dir down ${long ? "" : "on"}`} onClick={() => setSide("short")}>
              <span>
                Going down <ArrowDownRight size={17} />
              </span>
            </button>
          </div>
          <div className="two">
            <label>
              <span className="label">Target price</span>
              <input
                className="input mono"
                inputMode="decimal"
                placeholder="Optional"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              />
            </label>
            <label>
              <span className="label">Wrong if it hits</span>
              <input
                className="input mono"
                inputMode="decimal"
                placeholder="Optional"
                value={stop}
                onChange={(e) => setStop(e.target.value)}
              />
            </label>
          </div>
          <div className="two">
            <label>
              <span className="label">This post is</span>
              <Select label="This post is" value={purpose} onChange={setPurpose} options={PURPOSES} />
            </label>
            <label>
              <span className="label">Your interest</span>
              <Select label="Your interest" value={interest} onChange={setInterest} options={INTERESTS} />
            </label>
          </div>
          <p className="tiny dim">
            Public. Your name and the exact time are shown. Paid or sponsored theses aren't allowed, and this isn't
            financial advice to anyone.
          </p>
          {upside !== null && (
            <div className={`small ${upside > 0 ? "pos" : "neg"}`}>
              {upside > 0
                ? `${signed(upside)} ${long ? "upside" : "downside"} to your target`
                : `A target for ${long ? "up" : "down"} must be ${long ? "above" : "below"} the price`}
            </div>
          )}
        </div>
      ) : (
        <SearchBox placeholder="Add a coin or stock to track it" onPick={(f) => choose(f.id)} />
      )}
      {attached ? (
        <div className="attach-chosen">
          {attached.kind === "portfolio" ? <Wallet size={15} /> : <LineChart size={15} />}
          <span className="grow clip">{attached.title}</span>
          <b className={`mono small ${toneOf(attached.returnPct)}`}>{signed(attached.returnPct, 1)}</b>
          <button className="btn icon ghost sm" onClick={() => setAttached(null)} aria-label="Remove attachment">
            <X size={15} />
          </button>
        </div>
      ) : null}
      <div className="row wrap compose-options">
        <button className="btn sm" onClick={() => (handle ? setPicking(true) : useSession.getState().askJoin())}>
          <Paperclip size={14} /> {attached ? "Change attachment" : "Attach portfolio or backtest"}
        </button>
        <label className="check">
          <input type="checkbox" checked={replies} onChange={(e) => setReplies(e.target.checked)} />
          <span>Allow replies</span>
        </label>
      </div>
      {picking && (
        <AttachPicker
          onPick={(s) => {
            setAttached(s);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}
      <div className="row between">
        <span className="tiny dim">{body.length}/600</span>
        <button
          className="btn primary"
          disabled={busy || !body.trim() || (!!id && (!quote || !purpose || !interest))}
          onClick={post}
        >
          {busy ? "Posting..." : "Post"}
        </button>
      </div>
    </div>
  );
}

function AttachPicker({ onPick, onClose }: { onPick: (s: MyShare) => void; onClose: () => void }) {
  const { data, error } = useLive<MyShare[]>("shares");
  const { busy, run } = useAction();
  const snapshot = async () => {
    const made = await run<{ id: string }>("shares", inPortfolio({ kind: "portfolio" }), "Portfolio snapshot created");
    if (!made) return;

    const list = await api<MyShare[]>("shares").catch(() => null);
    const found = list?.find((s) => s.id === made.id);
    if (found) onPick(found);
  };
  return (
    <Modal open onClose={onClose} title="Attach to your post" width={480}>
      <button className="btn primary" disabled={busy} onClick={snapshot}>
        <Wallet size={14} /> {busy ? "Creating..." : "Snapshot my portfolio now"}
      </button>
      <span className="tiny dim">
        Shows percentages only. To attach a backtest, run it on the Backtest page and press Share, then pick it here.
      </span>
      <div className="col attach-list">
        <span className="label">Your share links</span>
        {error ? (
          <span className="small dim">{error}</span>
        ) : !data ? (
          <RowsSkeleton rows={3} />
        ) : !data.length ? (
          <span className="small dim">No share links yet.</span>
        ) : (
          data.map((s) => (
            <button
              key={s.id}
              className="attach-option"
              disabled={!s.attachable}
              onClick={() => onPick(s)}
              title={s.attachable ? undefined : "This link is set to not appear in posts"}
            >
              {s.kind === "portfolio" ? <Wallet size={15} /> : <LineChart size={15} />}
              <span className="grow clip">{s.title}</span>
              <span className="tiny dim">{s.attachable ? shortDate(s.created) : "Not allowed in posts"}</span>
              <b className={`mono small ${toneOf(s.returnPct)}`}>{signed(s.returnPct, 1)}</b>
            </button>
          ))
        )}
      </div>
    </Modal>
  );
}
