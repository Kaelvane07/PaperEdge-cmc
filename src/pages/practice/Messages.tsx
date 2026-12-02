import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Flag, PenLine, Send } from "lucide-react";
import { api, timeAgo, useAction, useLive, useSession, type Conversation, type Thread } from "../../lib/api";
import { PageHead } from "../../components/ui";
import { Avatar } from "../../components/practice/PostCard";
import { ChatSkeleton, LoadError, RowsSkeleton } from "../../components/Skeleton";
import { ReportModal } from "../../components/ReportModal";
import { PeopleSearch } from "./People";

function Inbox({ active, onNew }: { active: string; onNew: () => void }) {
  const { data, error } = useLive<Thread[]>("messages", 6000);
  if (!data) return error ? <LoadError error={error} /> : <RowsSkeleton rows={6} size={40} />;
  if (!data.length)
    return (
      <div className="empty">
        <p>No messages yet.</p>
        <button className="btn sm" onClick={onNew}>
          Find someone
        </button>
      </div>
    );
  return (
    <>
      {data.map((t) => (
        <Link key={t.handle} to={`/messages/${t.handle}`} className={`thread ${active === t.handle ? "on" : ""}`}>
          <Avatar name={t.handle} size={40} />
          <span className="grow market-name">
            <b>@{t.handle}</b>
            <small>
              {t.request ? "Request: " : t.mine ? "You: " : ""}
              {t.last}
            </small>
          </span>
          <span className="thread-meta">
            <small>{timeAgo(t.created)}</small>
            {t.unread > 0 && <b className="badge">{t.unread}</b>}
          </span>
        </Link>
      ))}
    </>
  );
}

function Chat({ handle }: { handle: string }) {
  const { busy, run } = useAction();
  const load = useSession((s) => s.load);
  const { data, error } = useLive<Conversation>(`messages/${encodeURIComponent(handle)}`, 3000);
  const [body, setBody] = useState("");
  const [reporting, setReporting] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const newest = data?.messages[data.messages.length - 1]?.id;

  useEffect(() => {
    const el = scroller.current;

    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
    if (newest)
      api(`messages/${encodeURIComponent(handle)}/read`, {})
        .then(load)
        .catch(() => {});
  }, [newest, handle, load]);

  const send = async () => {
    const text = body.trim();
    if (!text || busy) return;
    atBottom.current = true;
    if (await run(`messages/${handle}`, { body: text })) setBody("");
  };

  return (
    <div className="dm-chat">
      <div className="dm-head">
        <Link to="/messages" className="btn icon ghost dm-back" aria-label="Back to messages">
          <ArrowLeft size={18} />
        </Link>
        <Link to={`/u/${handle}`} className="row grow">
          <Avatar name={handle} size={34} />
          <b className="clip">@{handle}</b>
        </Link>
      </div>
      {!data ? (
        error ? (
          <LoadError error={error} />
        ) : (
          <ChatSkeleton />
        )
      ) : (
        <div
          className="dm-scroll"
          ref={scroller}
          onScroll={(e) => {
            const el = e.currentTarget;
            atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
          }}
        >
          <div className="dm-notice">
            Never share passwords, seed phrases or send money to people you meet here. Messages are not end-to-end
            encrypted.
          </div>
          {data.messages.map((m) => (
            <div key={m.id} className={`dm ${m.mine ? "mine" : ""}`}>
              <p>{m.body}</p>
              <small>
                {new Date(m.created).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
                {m.mine && m.id === newest && (m.seen ? " · Seen" : " · Sent")}
                {!m.mine && (
                  <button onClick={() => setReporting(m.id)} aria-label="Report message">
                    <Flag size={11} />
                  </button>
                )}
              </small>
            </div>
          ))}
        </div>
      )}
      {data && data.left === 0 ? (
        <div className="dm-limit">You can send more when they reply or follow you.</div>
      ) : (
        <form
          className="composer dm-composer"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <textarea
            rows={1}
            maxLength={1000}
            placeholder="Message"
            aria-label="Message"
            value={body}
            disabled={!data}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <button className="btn primary icon" disabled={busy || !body.trim()} aria-label="Send">
            <Send size={17} />
          </button>
        </form>
      )}
      {reporting && <ReportModal target={{ kind: "message", id: reporting }} onClose={() => setReporting(null)} />}
    </div>
  );
}

export default function Messages() {
  const { handle = "" } = useParams();
  const { handle: me, ready, askJoin } = useSession();
  const [finding, setFinding] = useState(false);
  useEffect(() => setFinding(false), [handle]);

  if (!ready) return <RowsSkeleton size={40} />;
  if (!me) {
    return (
      <>
        <PageHead title="Messages" />
        <div className="card empty">
          <p>Log in to message other traders.</p>
          <button className="btn primary" onClick={() => askJoin()}>
            Log in or sign up
          </button>
        </div>
      </>
    );
  }
  return (
    <div className={`messages ${handle ? "in-chat" : ""}`}>
      <div className="dm-list">
        <div className="row between dm-title">
          <h1 className="page-title">{finding ? "New message" : "Messages"}</h1>
          <button className="btn sm" onClick={() => setFinding(!finding)}>
            {finding ? (
              "Cancel"
            ) : (
              <>
                <PenLine size={14} /> New
              </>
            )}
          </button>
        </div>
        {finding ? (
          <div className="dm-find">
            <PeopleSearch />
          </div>
        ) : (
          <Inbox active={handle} onNew={() => setFinding(true)} />
        )}
      </div>
      {handle ? (
        <Chat key={handle} handle={handle} />
      ) : (
        <div className="dm-chat dm-none">
          <span className="muted">Pick a conversation</span>
        </div>
      )}
    </div>
  );
}
