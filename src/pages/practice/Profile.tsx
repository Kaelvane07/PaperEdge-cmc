import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Ban, Flag, MessageCircle } from "lucide-react";
import { signed, toneOf, useAction, useLive, useSession, type Profile } from "../../lib/api";
import { Avatar, PostCard } from "../../components/practice/PostCard";
import { LoadError, ProfileSkeleton } from "../../components/Skeleton";
import { ReportModal } from "../../components/ReportModal";
import { NO_VALUE } from "../../lib/format";

export default function ProfilePage() {
  const { handle = "" } = useParams();
  const { busy, run } = useAction();
  const load = useSession((s) => s.load);
  const [reporting, setReporting] = useState(false);
  const { data, error } = useLive<Profile>(`users/${encodeURIComponent(handle)}`, 10000);
  if (!data) return error ? <LoadError error={error} /> : <ProfileSkeleton />;
  const logout = async () => {
    if (await run("logout")) await load();
  };
  const base = `users/${data.handle}`;
  const scores = [
    ["Average per call", signed(data.average), toneOf(data.average)],
    ["Calls in profit", data.inProfit === null ? NO_VALUE : `${data.inProfit.toFixed(0)}%`, ""],
    ["Best peak", signed(data.best), toneOf(data.best)],
    ["Targets hit", `${data.targets} of ${data.calls}`, ""],
  ];
  return (
    <div className="feed col feed-list">
      <div className="profile-head">
        <Avatar name={data.handle} size={60} />
        <div className="grow">
          <h1 className="page-title clip">@{data.handle}</h1>
          <div className="profile-counts">
            <Link to={`/u/${data.handle}/followers`}>
              <b>{data.followers}</b> {data.followers === 1 ? "follower" : "followers"}
            </Link>
            <Link to={`/u/${data.handle}/following`}>
              <b>{data.follows}</b> following
            </Link>
            <span>
              Joined {new Date(data.joined).toLocaleDateString(undefined, { month: "short", year: "numeric" })}
            </span>
          </div>
        </div>
      </div>
      <div className="profile-actions">
        {data.me ? (
          <>
            <Link className="btn" to="/settings">
              Settings
            </Link>
            <button className="btn ghost" disabled={busy} onClick={logout}>
              Log out
            </button>
          </>
        ) : (
          <>
            {!data.blocked && (
              <>
                <button
                  className={`btn ${data.following ? "" : "primary"}`}
                  disabled={busy}
                  onClick={() => run(`${base}/follow`)}
                >
                  {data.following ? "Following" : "Follow"}
                </button>
                <Link className="btn" to={`/messages/${data.handle}`}>
                  <MessageCircle size={15} /> Message
                </Link>
              </>
            )}
            <button
              className="btn ghost"
              disabled={busy}
              onClick={() =>
                (data.blocked ||
                  confirm(`Block @${data.handle}? Neither of you will be able to follow or message the other.`)) &&
                run(`${base}/block`)
              }
            >
              <Ban size={15} /> {data.blocked ? "Unblock" : "Block"}
            </button>
            <button className="btn ghost icon" aria-label="Report this person" onClick={() => setReporting(true)}>
              <Flag size={15} />
            </button>
          </>
        )}
      </div>
      {data.blocked ? (
        <div className="empty">You blocked this account.</div>
      ) : (
        <>
          <div className="stats-strip">
            {scores.map(([label, value, tone]) => (
              <div key={label}>
                <small>{label}</small>
                <b className={tone}>{value}</b>
              </div>
            ))}
          </div>
          <div className="tiny dim">Past calls, before fees. They don't predict future results and aren't advice.</div>
          {data.posts.map((p) => (
            <PostCard key={p.id} post={p} />
          ))}
          {!data.posts.length && <div className="empty">No theses yet.</div>}
        </>
      )}
      {reporting && <ReportModal target={{ kind: "user", id: data.handle }} onClose={() => setReporting(false)} />}
    </div>
  );
}
