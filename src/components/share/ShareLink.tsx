import { useState } from "react";
import { Check, Copy, ExternalLink, Link2, Trash2 } from "lucide-react";
import { shortDate, useAction, useLive, useSession } from "../../lib/api";
import { Modal } from "../ui";
import { RowsSkeleton } from "../Skeleton";

type ShareRequest =
  | { kind: "portfolio"; portfolio?: string }
  | { kind: "backtest"; asset: string; tf: string; fees: unknown; strategy: unknown; label: string };

interface MyShare {
  id: string;
  kind: string;
  title: string;
  note: string;
  created: number;
}

export const shareUrl = (id: string) => `${location.origin}/s/${id}`;
export const postOnX = (id: string, text: string) =>
  `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareUrl(id))}`;

export function ShareButton({ request, className = "btn" }: { request: ShareRequest; className?: string }) {
  const { handle, askJoin } = useSession();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={className} onClick={() => (handle ? setOpen(true) : askJoin())}>
        <Link2 size={14} /> Share
      </button>
      {open && <ShareDialog request={request} onClose={() => setOpen(false)} />}
    </>
  );
}

function ShareDialog({ request, onClose }: { request: ShareRequest; onClose: () => void }) {
  const { busy, run } = useAction();
  const [note, setNote] = useState("");
  const [name, setName] = useState("");
  const [amounts, setAmounts] = useState(false);
  const [comments, setComments] = useState(true);
  const [attachable, setAttachable] = useState(true);
  const social = useSession((s) => !!s.config?.social);
  const [made, setMade] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const title = request.kind === "portfolio" ? "Share your portfolio" : `Share ${request.label}`;

  const create = async () => {
    const out = await run<{ id: string }>(
      "shares",
      { ...request, title: name.trim(), note, showAmounts: amounts, comments, attachable },
      "Link created",
    );
    if (out) setMade(out.id);
  };
  const copy = (id: string) =>
    navigator.clipboard.writeText(shareUrl(id)).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      },
      () => undefined,
    );

  return (
    <Modal open onClose={onClose} title={title} width={480}>
      {made ? (
        <div className="col share-made">
          <span className="label">Your link</span>
          <div className="share-url">
            <input className="input mono" readOnly value={shareUrl(made)} onFocus={(e) => e.target.select()} />
            <button className="btn" onClick={() => copy(made)}>
              {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <div className="row wrap">
            <a
              className="btn primary"
              href={postOnX(made, note || "My PaperEdge results")}
              target="_blank"
              rel="noopener noreferrer"
            >
              Post on X
            </a>
            <a className="btn" href={shareUrl(made)} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={14} /> Open
            </a>
          </div>
          <span className="tiny dim">
            The numbers are a snapshot from now. Delete the link any time under Your links.
          </span>
        </div>
      ) : (
        <div className="col">
          <label>
            <span className="label">Name (optional)</span>
            <input
              className="input"
              maxLength={60}
              value={name}
              placeholder={request.kind === "portfolio" ? "e.g. My swing trades, Q4" : request.label}
              onChange={(e) => setName(e.target.value)}
            />
            <span className="tiny dim">Shown as the title on the link and its preview on X.</span>
          </label>
          <label>
            <span className="label">Your take (optional)</span>
            <textarea
              className="textarea"
              rows={4}
              maxLength={500}
              value={note}
              placeholder={
                request.kind === "portfolio"
                  ? "What worked, what didn't, what you'd do differently..."
                  : "Why you think this setup works, or why it doesn't..."
              }
              onChange={(e) => setNote(e.target.value)}
            />
            <span className="tiny dim">{note.length}/500</span>
          </label>
          {request.kind === "portfolio" && (
            <label className="check">
              <input type="checkbox" checked={amounts} onChange={(e) => setAmounts(e.target.checked)} />
              <span>Show dollar amounts (off: only percentages are shown)</span>
            </label>
          )}
          {social && (
            <>
              <label className="check">
                <input type="checkbox" checked={comments} onChange={(e) => setComments(e.target.checked)} />
                <span>Allow comments on the link</span>
              </label>
              <label className="check">
                <input type="checkbox" checked={attachable} onChange={(e) => setAttachable(e.target.checked)} />
                <span>Can be attached to your Thesis posts</span>
              </label>
            </>
          )}
          <span className="tiny dim">
            Anyone with the link can see this. Your journal notes are never included, and the numbers come straight from
            the server, so they can't be edited. Practice money only, not financial advice.
          </span>
          <button className="btn primary" disabled={busy} onClick={create}>
            {busy ? "Creating..." : "Create link"}
          </button>
        </div>
      )}
      <MyLinks />
    </Modal>
  );
}

function MyLinks() {
  const { data, error } = useLive<MyShare[]>("shares");
  const { run } = useAction();
  if (error) return null;
  if (!data) return <RowsSkeleton rows={2} />;
  if (!data.length) return null;
  return (
    <div className="col share-list">
      <span className="label">Your links</span>
      {data.map((s) => (
        <div key={s.id} className="share-row">
          <a href={shareUrl(s.id)} target="_blank" rel="noopener noreferrer">
            {s.title}
          </a>
          <span className="tiny dim">{shortDate(s.created)}</span>
          <button
            className="btn sm ghost icon"
            aria-label={`Delete link: ${s.title}`}
            onClick={() => void run(`shares/${s.id}/delete`, {}, "Link deleted")}
          >
            <Trash2 size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
