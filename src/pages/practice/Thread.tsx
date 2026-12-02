import { useParams } from "react-router-dom";
import { useLive, type Post, type Reply } from "../../lib/api";
import { PageHead } from "../../components/ui";
import { PostCard } from "../../components/practice/PostCard";
import { Replies } from "../../components/practice/Replies";
import { LoadError, PostSkeleton } from "../../components/Skeleton";

export default function ThreadPage() {
  const { id = "" } = useParams();
  const { data, error } = useLive<{ post: Post; replies: Reply[] }>(`posts/${encodeURIComponent(id)}`, 10000);
  if (!data)
    return (
      <div className="feed">
        <PageHead title="Thesis" />
        {error ? <LoadError error={error} /> : <PostSkeleton count={1} />}
      </div>
    );
  return (
    <div className="feed col" style={{ gap: 14 }}>
      <PageHead title="Thesis" />
      <PostCard post={data.post} />
      <Replies replies={data.replies} open={data.post.comments} sendPath={`posts/${id}/reply`} />
    </div>
  );
}
