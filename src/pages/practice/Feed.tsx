import { useState } from "react";
import { useLive, usePortfolio, useSession, type Post } from "../../lib/api";
import { PageHead } from "../../components/ui";
import { PostCard } from "../../components/practice/PostCard";
import { AccountButton } from "../../components/practice/shared";
import { Composer } from "../../components/practice/Composer";
import { LoadError, PostSkeleton } from "../../components/Skeleton";
import { PeopleSearch } from "./People";

export default function Feed() {
  const [tab, setTab] = useState<"latest" | "top" | "following" | "people">("latest");
  const { handle, askJoin } = useSession();
  const { data: account } = usePortfolio();
  const { data, error } = useLive<Post[]>(tab === "people" ? null : `posts?tab=${tab}`, 10000);
  const empty = {
    latest: "No theses yet. Write the first one.",
    top: "The best calls rank here once someone posts one.",
    following: "Follow people to see their theses here.",
    people: "",
  }[tab];
  return (
    <div className="feed">
      <PageHead
        title="Thesis"
        sub="Post your call. The price gets saved. The market keeps score."
        right={<AccountButton equity={account?.equity} />}
      />
      {tab !== "people" && <Composer />}
      <div className="tabs">
        {(["latest", "top", "following", "people"] as const).map((t) => (
          <button
            key={t}
            className={`tab ${tab === t ? "on" : ""}`}
            onClick={() => (t === "following" && !handle ? askJoin() : setTab(t))}
          >
            {{ latest: "Latest", top: "Top moves", following: "Following", people: "People" }[t]}
          </button>
        ))}
      </div>
      {tab === "people" ? (
        <PeopleSearch />
      ) : (
        <div className="col feed-list">
          {data?.map((p) => (
            <PostCard key={p.id} post={p} />
          ))}
          {!data && (error ? <LoadError error={error} /> : <PostSkeleton />)}
          {data?.length === 0 && <div className="empty">{empty}</div>}
        </div>
      )}
    </div>
  );
}
