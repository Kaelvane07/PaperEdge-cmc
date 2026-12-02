import { useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowDownRight,
  ArrowUpRight,
  Flag,
  Heart,
  Link2,
  MessageCircle,
  MessageCircleOff,
  Trash2,
} from "lucide-react";
import {
  assetPath,
  dateTime,
  nativePrice,
  signed,
  timeAgo,
  toneOf,
  useAction,
  useLive,
  useSession,
  type Bar,
  type Call,
  type Post,
} from "../../lib/api";
import { Modal, SymbolDot } from "../ui";
import { PriceChart, type ChartLine } from "./PriceChart";
import { ChartSkeleton } from "../Skeleton";
import { ReportModal } from "../ReportModal";
import { ShareAttachmentCard } from "../share/ShareAttachment";

export const Avatar = ({ name, size = 38 }: { name: string; size?: number }) => (
  <span className="avatar" style={{ width: size, height: size }}>
    {name.slice(0, 2)}
  </span>
);

const INTEREST = { none: "No position", holding: "Has a position", paid: "Paid or sponsored" };
const STATUS = { open: "", target: "Target hit", stop: "Invalidated", closed: "Closed" };

function CallBox({ id, call, created }: { id: string; call: Call; created: number }) {
  const { data } = useLive<{ tf: string; bars: Bar[] }>(`posts/${id}/chart`, 60000);
  const currency = call.feed.currency;
  const long = call.side === "long";
  const lines = useMemo(() => {
    const out: ChartLine[] = [{ price: call.entry, label: "Posted", color: "#a0a0ab" }];
    if (call.target) out.push({ price: call.target, label: "Target", color: "#5dd4a8" });
    if (call.stop) out.push({ price: call.stop, label: "Invalidation", color: "#ff6b6b" });
    return out;
  }, [call.entry, call.target, call.stop]);
  const posted = useMemo(() => ({ t: created, price: call.entry }), [created, call.entry]);

  return (
    <div className="call">
      <div className="call-head">
        <Link to={assetPath(call.asset)} className="row grow">
          <SymbolDot asset={call.asset} symbol={call.symbol} />
          <span className="market-name">
            <b>{call.symbol}</b>
            <small>{call.name}</small>
          </span>
        </Link>
        <span className={`side-pill ${call.side}`}>
          {long ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />} {long ? "Up" : "Down"}
        </span>
        {call.status !== "open" && (
          <span className={`chip ${call.status === "target" ? "good" : call.status === "stop" ? "bad" : ""}`}>
            {STATUS[call.status]}
          </span>
        )}
      </div>
      <div className="call-numbers">
        <div>
          <small>Price when posted</small>
          <b>{nativePrice(call.entry, currency)}</b>
          <em>{call.afterHours ? "Last close" : dateTime(created)}</em>
        </div>
        <div>
          <small>{call.status === "open" ? "Price now" : "Price at exit"}</small>
          <b>{nativePrice(call.now, currency)}</b>
          <em className={toneOf(call.move)}>{signed(call.move)} since post</em>
        </div>
        {call.target ? (
          <div>
            <small>Target</small>
            <b>{nativePrice(call.target, currency)}</b>
            <em>
              {signed(call.upside, 1)} {long ? "upside" : "downside"}
              {call.left !== null && `, ${Math.abs(call.left).toFixed(1)}% left`}
            </em>
          </div>
        ) : (
          <div>
            <small>Best since post</small>
            <b className={toneOf(call.best)}>{signed(call.best)}</b>
            <em>Peak move their way</em>
          </div>
        )}
      </div>
      {data?.bars.length ? (
        <PriceChart bars={data.bars} height={160} kind="line" interactive={false} lines={lines} posted={posted} />
      ) : data ? (
        <div style={{ height: 160 }} />
      ) : (
        <ChartSkeleton height={160} />
      )}
      <div className="disclosure">
        <span>{call.purpose === "education" ? "Education" : "Personal opinion"}</span>
        <span className={call.interest === "paid" ? "warn-text" : ""}>
          {INTEREST[call.interest] ?? "Interest not disclosed"}
        </span>
        <span>High risk. Not advice.</span>
      </div>
      {!!call.upside && (
        <div className="call-progress">
          <div className="bar">
            <i style={{ width: `${Math.max(0, Math.min(100, (call.move / call.upside) * 100))}%` }} />
          </div>
          <div className="row between tiny dim">
            <span>{Math.round(Math.max(0, Math.min(100, (call.move / call.upside) * 100)))}% of the way to target</span>
            <span>Best {signed(call.best)}</span>
          </div>
        </div>
      )}
    </div>
  );
}

export function PostCard({ post }: { post: Post }) {
  const { busy, run } = useAction();
  const say = useSession((s) => s.say);
  const nav = useNavigate();
  const here = useLocation().pathname;
  const [reporting, setReporting] = useState(false);
  const [confirming, setConfirming] = useState<"delete" | "close" | null>(null);
  const { call } = post;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}${location.pathname}#/post/${post.id}`);
      say("Link copied");
    } catch {
      say("Couldn't copy the link", true);
    }
  };
  const confirm = async () => {
    if (!confirming) return;
    if (
      await run(
        `posts/${post.id}/${confirming}`,
        {},
        confirming === "delete" ? "Post deleted" : "Call closed at the current price",
      )
    ) {
      if (confirming === "delete" && here.startsWith("/post/")) nav("/feed");
      setConfirming(null);
    }
  };

  return (
    <article className="card post">
      <div className="row">
        <Link to={`/u/${post.author}`} className="row grow">
          <Avatar name={post.author} />
          <b className="clip">@{post.author}</b>
        </Link>
        {call && <b className={`post-move mono ${toneOf(call.move)}`}>{signed(call.move)}</b>}
        <span className="tiny dim">{timeAgo(post.created)}</span>
      </div>
      <p className="post-body">{post.body}</p>
      {call && <CallBox id={post.id} call={call} created={post.created} />}
      {post.share && <ShareAttachmentCard share={post.share} />}
      <div className="post-actions">
        <button
          className={post.liked ? "on" : ""}
          disabled={busy}
          onClick={() => run(`posts/${post.id}/like`)}
          aria-label="Like"
        >
          <Heart size={16} fill={post.liked ? "currentColor" : "none"} /> {post.likes}
        </button>
        <Link to={`/post/${post.id}`} aria-label={post.comments ? "Replies" : "Replies (turned off)"}>
          {post.comments ? <MessageCircle size={16} /> : <MessageCircleOff size={16} />} {post.replies}
        </Link>
        <button onClick={copy} aria-label="Copy link">
          <Link2 size={16} />
        </button>
        <span className="grow" />
        {!post.mine && (
          <button onClick={() => setReporting(true)} aria-label="Report post">
            <Flag size={15} />
          </button>
        )}
        {post.mine && (
          <button
            disabled={busy}
            onClick={() =>
              run(
                `posts/${post.id}/settings`,
                { comments: !post.comments },
                post.comments ? "Replies turned off" : "Replies turned on",
              )
            }
          >
            {post.comments ? "Turn replies off" : "Turn replies on"}
          </button>
        )}
        {post.mine && call?.status === "open" && <button onClick={() => setConfirming("close")}>Close call</button>}
        {post.canDelete && (
          <button onClick={() => setConfirming("delete")} aria-label="Delete">
            <Trash2 size={15} />
          </button>
        )}
      </div>
      <Modal
        open={!!confirming}
        onClose={() => setConfirming(null)}
        title={confirming === "delete" ? "Delete this post?" : "Close this call?"}
        width={420}
      >
        <div className="small muted">
          {confirming === "delete"
            ? "The post and its replies are removed for good."
            : "The result locks at the current price and stays on your track record."}
        </div>
        <button className="btn primary" disabled={busy} onClick={confirm}>
          {confirming === "delete" ? "Delete" : "Close call"}
        </button>
      </Modal>
      {reporting && <ReportModal target={{ kind: "post", id: post.id }} onClose={() => setReporting(false)} />}
    </article>
  );
}
