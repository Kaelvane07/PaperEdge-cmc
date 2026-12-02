import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { MessageCircle, Search } from "lucide-react";
import { useAction, useLive, useSession, type Person } from "../../lib/api";
import { PageHead } from "../../components/ui";
import { Avatar } from "../../components/practice/PostCard";
import { LoadError, RowsSkeleton } from "../../components/Skeleton";

export function PersonList({ path, empty }: { path: string; empty: string }) {
  const { busy, run } = useAction();
  const { data, error } = useLive<Person[]>(path);
  if (!data) return error ? <LoadError error={error} /> : <RowsSkeleton rows={6} size={40} />;
  if (!data.length) return <div className="empty">{empty}</div>;
  return (
    <div>
      {data.map((p) => (
        <div className="person" key={p.handle}>
          <Link to={`/u/${p.handle}`} className="row grow">
            <Avatar name={p.handle} size={40} />
            <span className="market-name">
              <b>@{p.handle}</b>
              <small>
                {p.followers} {p.followers === 1 ? "follower" : "followers"}, {p.calls}{" "}
                {p.calls === 1 ? "call" : "calls"}
              </small>
            </span>
          </Link>
          {!p.me && (
            <>
              <Link className="btn sm icon ghost" to={`/messages/${p.handle}`} aria-label={`Message ${p.handle}`}>
                <MessageCircle size={16} />
              </Link>
              <button
                className={`btn sm follow ${p.following ? "" : "primary"}`}
                disabled={busy}
                onClick={() => run(`users/${p.handle}/follow`)}
              >
                {p.following ? "Following" : "Follow"}
              </button>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

export function PeopleSearch() {
  const { handle, ready, askJoin } = useSession();
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setTerm(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);
  if (!ready) return <RowsSkeleton rows={5} size={40} />;
  if (!handle)
    return (
      <div className="empty">
        <p>Log in to find and follow traders.</p>
        <button className="btn primary" onClick={() => askJoin()}>
          Log in or sign up
        </button>
      </div>
    );
  return (
    <div className="col">
      <div className="search-box">
        <Search size={16} />
        <input
          className="input"
          aria-label="Search people"
          placeholder="Search by username"
          maxLength={21}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      <PersonList
        path={`people?q=${encodeURIComponent(term)}`}
        empty={term ? "Nobody by that name." : "Nobody else has joined yet."}
      />
    </div>
  );
}

export function ConnectionsPage() {
  const { handle = "", kind } = useParams();
  const followers = kind === "followers";
  return (
    <div className="feed">
      <PageHead title={followers ? "Followers" : "Following"} sub={`@${handle}`} />
      <PersonList
        path={`users/${encodeURIComponent(handle)}/${followers ? "followers" : "following"}`}
        empty="Nobody here yet."
      />
    </div>
  );
}
