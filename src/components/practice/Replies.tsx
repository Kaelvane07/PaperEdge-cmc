import { useState } from "react";
import { Link } from "react-router-dom";
import { Flag, Trash2 } from "lucide-react";
import { timeAgo, useAction, useSession, type Reply } from "../../lib/api";
import { Avatar } from "./PostCard";
import { ReportModal, type ReportTarget } from "../ReportModal";

export function Replies({
  replies,
  open,
  sendPath,
  noun = "reply",
  linkAuthors = true,
}: {
  replies: Reply[];
  open: boolean;
  sendPath: string;
  noun?: "reply" | "comment";
  linkAuthors?: boolean;
}) {
  const { busy, run } = useAction();
  const handle = useSession((s) => s.handle);
  const [body, setBody] = useState("");
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const Noun = noun === "reply" ? "Reply" : "Comment";
  const send = async () => {
    if (await run(sendPath, { body })) setBody("");
  };
  return (
    <div className="col replies">
      {open ? (
        <div className="composer">
          <textarea
            rows={1}
            aria-label={Noun}
            maxLength={400}
            placeholder={handle ? Noun : `Log in to ${noun}`}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <button className="btn primary sm" disabled={busy || !body.trim()} onClick={send}>
            {Noun}
          </button>
        </div>
      ) : (
        <div className="replies-off tiny dim">The author turned {noun === "reply" ? "replies" : "comments"} off.</div>
      )}
      {replies.length === 0 && open && (
        <div className="tiny dim replies-empty">No {noun === "reply" ? "replies" : "comments"} yet.</div>
      )}
      {replies.map((r) => (
        <div className="reply" key={r.id}>
          <Avatar name={r.author} size={30} />
          <div className="grow">
            {linkAuthors ? (
              <Link to={`/u/${r.author}`}>
                <b>@{r.author}</b>
              </Link>
            ) : (
              <a href={`/#/u/${r.author}`}>
                <b>@{r.author}</b>
              </a>
            )}{" "}
            <span className="tiny dim">{timeAgo(r.created)}</span>
            <p className="post-body">{r.body}</p>
          </div>
          {r.mine ? (
            <button
              className="btn ghost icon sm"
              disabled={busy}
              aria-label={`Delete ${noun}`}
              onClick={() => confirm(`Delete this ${noun}?`) && run(`replies/${r.id}/delete`, {}, `${Noun} deleted`)}
            >
              <Trash2 size={14} />
            </button>
          ) : (
            handle && (
              <button
                className="btn ghost icon sm"
                aria-label={`Report ${noun}`}
                onClick={() => setReporting({ kind: "reply", id: r.id })}
              >
                <Flag size={14} />
              </button>
            )
          )}
        </div>
      ))}
      {reporting && <ReportModal target={reporting} onClose={() => setReporting(null)} />}
    </div>
  );
}
